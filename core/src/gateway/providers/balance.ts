import type { Money } from '../../protocol/index.ts';
import type { ProbeContext, ProbeResult } from './context.ts';
import { bearer } from './context.ts';
import { number, object, objects, providerUrl, responseObject } from './http.ts';
import { quotaWindow } from './pace.ts';

const defaults = {
  openrouter_key:'https://openrouter.ai/api/v1/key', deepseek_balance:'https://api.deepseek.com/user/balance',
  newapi_user:'/api/user/self', litellm_key:'/key/info', openai_billing:'/dashboard/billing/subscription', custom_json:undefined,
};

export async function balanceProbe(context: ProbeContext): Promise<ProbeResult | undefined> {
  const {account, secret} = context.resolved;
  const probe = account.balanceProbe;
  const resource = probe.url ?? defaults[probe.kind as keyof typeof defaults];
  if (!resource) return;
  const url = providerUrl(resource, account.baseUrl ?? 'https://api.openai.com');
  const headers = secret ? bearer(secret) : {};
  const raw = responseObject(await context.request(url, {headers}));
  const config = probe.kind === 'newapi_user' ? object(raw.data) : raw;
  const read = (path?: string) => path ? number(path.split('.').reduce<unknown>((value, part) =>
    Object.hasOwn(object(value), part) ? object(value)[part] : undefined, config)) : undefined;
  let used = read(probe.usedPath), total = read(probe.totalPath), remaining = read(probe.remainingPath);
  let balance: Money | undefined;
  let credits: ProbeResult['credits'];
  if (probe.kind === 'openrouter_key') {
    used = read('data.usage'); total = read('data.limit'); remaining = read('data.limit_remaining');
    const data = object(raw.data);
    const unlimited = data.limit === null;
    if (unlimited || total !== undefined || remaining !== undefined) credits = {
      limit:total, remaining:remaining ?? (total !== undefined && used !== undefined ? Math.max(0, total - used) : undefined),
      unit:'USD', ...(unlimited ? {unlimited:true} : {}),
    };
    if (remaining !== undefined && total !== undefined) used ??= Math.max(0, total - remaining);
    if (remaining !== undefined && total !== undefined) balance = {amount:remaining, currency:'USD'};
  }
  if (probe.kind === 'litellm_key') { used = read('info.spend'); total = read('info.max_budget'); }
  if (probe.kind === 'newapi_user') { used = read('used_quota'); remaining = read('quota'); }
  if (probe.kind === 'deepseek_balance') {
    const values = objects(raw.balance_infos);
    const first = values.find(item => item.currency === 'USD') ?? values[0];
    const amount = number(first?.total_balance);
    if (amount !== undefined && (first?.currency === 'CNY' || first?.currency === 'USD')) {
      balance = {amount, currency:first.currency};
      credits = {remaining:amount, unit:first.currency};
    }
    if (raw.is_available === false) { total = 1; used = 1; }
  }
  if (probe.kind === 'openai_billing') {
    total = read('hard_limit_usd');
    const date = (days: number) => new Date(context.now + days * 86400000).toISOString().slice(0, 10);
    const usageUrl = providerUrl('/dashboard/billing/usage?start_date=' + date(-99) + '&end_date=' + date(1), url.href);
    const usage = responseObject(await context.request(usageUrl, {headers}));
    const amount = number(usage.total_usage);
    if (amount === undefined) return;
    used = amount / 100;
  }

  const source = 'balance_api';
  const now = context.now;
  const windows: ProbeResult['windows'] = [];
  total ??= used !== undefined && remaining !== undefined ? used + remaining : undefined;
  used ??= total !== undefined && remaining !== undefined && remaining <= total ? total - remaining : undefined;
  if (total !== undefined && Number.isFinite(total) && used !== undefined && (total > 0 || used === 0)) {
    if (!balance && ['usd','cny','credits',undefined].includes(probe.unit)) {
      const divisor = probe.kind === 'newapi_user' ? 500000 : 1;
      balance = {amount:Math.max(0, (total - used) / divisor), currency:probe.unit === 'cny' ? 'CNY' : probe.unit === 'credits' ? 'credits' : 'USD'};
    }
    const usedPercent = total === 0 ? 100 : Math.min(100, Math.max(0, used / total * 100));
    // Legacy billing samples are intentionally unlabelled.
    windows.push({window:'billing_period', source, usedPercent});
  }
  // OpenRouter reports rolling spend against the key cap, with no separate daily or weekly limit.
  if (probe.kind === 'openrouter_key' && total) {
    for (const [path, label, minutes] of [['data.usage_daily', 'Daily spend', 1440], ['data.usage_weekly', 'Weekly spend', 10080]] as const) {
      const spend = read(path);
      if (spend !== undefined) windows.push(...quotaWindow({label, minutes, source, now, usedPercent:spend / total * 100}));
    }
  }
  if (windows.length || balance || credits) return {windows, source, sourceLabel:'balance-api', balance, credits};
}
