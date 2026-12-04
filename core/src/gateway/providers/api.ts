import { bearer, endpoint } from './context.ts';
import type { ProbeContext, ProbeResult } from './context.ts';
import { epoch, flag, number, object, objects, ProbeError, providerUrl, responseObject, str } from './http.ts';
import type { JsonObject } from './http.ts';
import { quotaWindow } from './pace.ts';

const source = 'balance_api';
const sourceLabel = 'balance-api';
type Window = ProbeResult['windows'][number];

function secret(context: ProbeContext, keys: string[], hint: string): string {
  const value = str(context.resolved.secret) ?? keys.map(key => str(context.env[key])).find(Boolean);
  if (!value) throw new ProbeError(hint);
  context.sensitive.add(value);
  return value;
}

function usagePercent(data: JsonObject, total = number(data.limit)): number | undefined {
  const used = number(data.used);
  const remaining = number(data.remaining);
  return total && used !== undefined ? used / total * 100 :
    total && remaining !== undefined ? (1 - remaining / total) * 100 : undefined;
}

export async function copilot(context: ProbeContext): Promise<ProbeResult> {
  const token = secret(context, ['GITHUB_TOKEN', 'GH_TOKEN'], 'Configure GitHub authentication for Copilot quotas.');
  const data = responseObject(await context.request(endpoint(context, 'https://api.github.com/copilot_internal/user', context.env.COPILOT_USAGE_URL), {
    headers:{...bearer(token), Accept:'application/json', 'X-GitHub-Api-Version':'2022-11-28'},
  }), 'GitHub credentials cannot access Copilot quotas. Check your Copilot subscription and token.');
  const resetAt = epoch(data.quota_reset_date_utc ?? data.quota_reset_date);
  const startAt = epoch(data.quota_reset_date_start ?? data.quota_cycle_start);
  const minutes = startAt !== undefined && resetAt !== undefined && resetAt > startAt ? (resetAt - startAt) / 60000 : undefined;
  const quotas = object(data.quota_snapshots);
  const windows = ([
    ['premium_interactions', 'Premium interactions'], ['chat', 'Chat'], ['completions', 'Completions'],
  ] as const).flatMap(([key, label]) => {
    const quota = object(quotas[key]);
    const left = number(quota.percent_remaining);
    if (quota.unlimited === true || quota.entitlement === 0 && quota.remaining === 0 && left === 0) return [];
    return quotaWindow({label, kind:'billing_period', minutes, usedPercent:left === undefined ?
      usagePercent(quota, number(quota.entitlement)) : 100 - left, resetAt, source, now:context.now});
  });
  const premium = object(quotas.premium_interactions);
  const credits = Object.keys(premium).length ? {
    remaining:number(premium.remaining), limit:number(premium.entitlement),
    unlimited:flag(premium.unlimited), unit:'requests',
  } : undefined;
  return {source, sourceLabel, windows, credits, identity:{plan:str(data.copilot_plan), loginMethod:'GitHub token'}};
}

export async function cursor(context: ProbeContext): Promise<ProbeResult> {
  const url = context.resolved.account.balanceProbe.url ?? context.env.CURSOR_USAGE_URL;
  if (!url) throw new ProbeError('Configure a Cursor usage summary endpoint to query quotas.');
  const token = secret(context, ['CURSOR_SESSION_TOKEN', 'CURSOR_TOKEN'], 'Configure a Cursor session token to query quotas.');
  const endpointUrl = endpoint(context, 'https://cursor.com/api/usage-summary', url);
  const headers = token.includes('WorkosCursorSessionToken=') ? {Cookie:token} :
    endpointUrl.hostname === 'cursor.com' || endpointUrl.hostname === 'www.cursor.com' ?
      {Cookie:'WorkosCursorSessionToken=' + token} : bearer(token);
  const data = responseObject(await context.request(endpointUrl, {headers}), 'Cursor rejected the session. Update the Cursor session token.');
  const individual = object(data.individualUsage);
  const team = object(data.teamUsage);
  const plan = object(individual.plan ?? individual.overall ?? team.pooled);
  const onDemand = object(individual.onDemand ?? team.onDemand);
  const startAt = epoch(data.billingCycleStart);
  const resetAt = epoch(data.billingCycleEnd);
  const minutes = resetAt !== undefined && startAt !== undefined && resetAt > startAt ? (resetAt - startAt) / 60000 : undefined;
  const reported = [number(plan.autoPercentUsed), number(plan.apiPercentUsed)].filter(value => value !== undefined);
  const planUsed = number(plan.totalPercentUsed) ?? (reported.length ? reported.reduce((a, b) => a + b, 0) / reported.length : usagePercent(plan));
  const windows = ([['Included', data.isUnlimited === true ? undefined : planUsed], ['On-demand', usagePercent(onDemand)]] as const)
    .flatMap(([label, usedPercent]) => quotaWindow({label, kind:'billing_period', minutes, usedPercent, resetAt, source, now:context.now}));
  const limit = number(plan.limit), used = number(plan.used);
  const remaining = number(plan.remaining) ?? (limit !== undefined && used !== undefined ? Math.max(0, limit - used) : undefined);
  const credits = limit !== undefined || remaining !== undefined || data.isUnlimited === true ? {
    remaining:remaining === undefined ? undefined : remaining / 100, limit:limit === undefined ? undefined : limit / 100,
    unit:'USD', unlimited:flag(data.isUnlimited),
  } : undefined;
  return {source, sourceLabel, windows, credits, identity:{plan:str(data.membershipType), loginMethod:'Cursor session'}};
}

export async function kimi(context: ProbeContext): Promise<ProbeResult> {
  const token = secret(context, ['KIMI_API_KEY', 'KIMI_CODE_API_KEY'], 'Configure a Kimi Code API key to query quotas.');
  const fallback = 'https://api.kimi.com/coding/v1/usages';
  const url = endpoint(context, fallback, context.env.KIMI_USAGE_URL);
  const raw = responseObject(await context.request(url, {
    headers:{...bearer(token), 'User-Agent':'KimiCLI/1.0', Accept:'application/json'},
  }), 'Kimi rejected the credentials. Check your Kimi Code API key.');
  const data = object(raw.data ?? raw);
  const user = object(data.user);
  const window = (detail: JsonObject, minutes: number | undefined, label: string): Window[] => quotaWindow({
    label, minutes, usedPercent:usagePercent(detail), source, now:context.now,
    resetAt:epoch(detail.resetTime ?? detail.reset_time ?? detail.resetAt ?? detail.reset_at),
  });
  const feature = objects(data.usages).find(item => item.scope === 'FEATURE_CODING') ?? {};
  const windows = objects(data.limits ?? feature.limits).flatMap(limit => {
    const duration = object(limit.window);
    const unit = str(duration.timeUnit ?? duration.time_unit) ?? '';
    const multiplier = ({TIME_UNIT_MINUTE:1, TIME_UNIT_HOUR:60, TIME_UNIT_DAY:1440} as Record<string, number>)[unit];
    const amount = number(duration.duration);
    const minutes = amount && multiplier ? amount * multiplier : undefined;
    return window(object(limit.detail ?? limit), minutes, minutes === 300 ? 'Session (5h)' : minutes === 10080 ? 'Weekly' : 'Coding');
  });
  const weekly = object(data.usage ?? feature.usage ?? feature.detail ?? feature);
  if (!windows.some(item => item.window === '7d')) windows.push(...window(weekly, 10080, 'Weekly'));
  const pools = object(data.usages);
  const meteredPools = ([
    ['limit_5h',300,'Session (5h)'], ['limit_7d',10080,'Weekly'], ['limit_month_total',43200,'Monthly'],
  ] as const).flatMap(([key,minutes,label])=>{
    const pool=object(pools[key]);
    const ratio=number(pool.used_ratio);
    return quotaWindow({label,minutes,source,now:context.now,resetAt:epoch(pool.reset_time),
      usedPercent:ratio===undefined ? undefined : ratio*100});
  });
  const availableWindows=[...meteredPools,...windows.filter(item=>!meteredPools.some(pool=>pool.windowMinutes===item.windowMinutes))];
  const limit = number(weekly.limit), remaining = number(weekly.remaining);
  const credits = limit !== undefined || remaining !== undefined ? {limit, remaining, unit:'requests'} : undefined;
  const level=str(object(user.membership).level ?? user.membershipLevel ?? user.membership_level);
  const planNames:Record<string,string>={LEVEL_FREE:'Adagio',LEVEL_TRIAL:'Andante',LEVEL_BASIC:'Moderato',
    LEVEL_INTERMEDIATE:'Allegretto',LEVEL_ADVANCED:'Allegro'};
  const plan=level && level!=='LEVEL_UNSPECIFIED' ?
    (!data.version || data.version==='GOODS_VERSION_V1' ? planNames[level] ?? level : level) : str(data.plan);
  return {source, sourceLabel, windows:availableWindows, credits, identity:{plan},
    ...(availableWindows.length ? {} : {error:'Kimi returned no supported quota windows'})};
}

export async function minimax(context: ProbeContext): Promise<ProbeResult> {
  const token = secret(context, ['MINIMAX_API_KEY'], 'Configure a MiniMax API key to query quotas.');
  const defaultOrigin = context.env.MINIMAX_REGION === 'cn' ? 'https://api.minimaxi.com' : 'https://api.minimax.io';
  const configured = context.resolved.account.balanceProbe.url ?? context.env.MINIMAX_REMAINS_URL;
  const url = endpoint(context, defaultOrigin + '/v1/token_plan/remains', configured);
  const get = (target: URL) => context.request(target, {headers:bearer(token)});
  let response = await get(url);
  if (!configured && [400, 404, 405].includes(response.status))
    response = await get(providerUrl('/v1/api/openplatform/coding_plan/remains', url.origin));
  const raw = responseObject(response, 'MiniMax rejected the credentials. Check your MiniMax API key.');
  if ((number(object(raw.base_resp).status_code) ?? 0) !== 0) throw new ProbeError('MiniMax could not return Coding Plan quotas.');
  const data = object(raw.data ?? raw);
  const models = objects(data.model_remains ?? data.modelRemains);
  const windows = models.flatMap(model => {
    const modelId = str(model.model_name);
    return ([
      ['interval', '', 300, 'Session (5h)'], ['weekly', 'weekly_', 10080, 'Weekly'],
    ] as const).flatMap(([period, timePrefix, duration, label]) => {
      const prefix = 'current_' + period + '_';
      const total = number(model[prefix + 'total_count']);
      // MiniMax names the remaining allotment "*_usage_count" in this endpoint.
      const remaining = number(model[prefix + 'usage_count']);
      const remainingPercent = number(model[prefix + 'remaining_percent']);
      const start = epoch(model[timePrefix + 'start_time']);
      const end = epoch(model[timePrefix + 'end_time']);
      const remains = number(model[timePrefix + 'remains_time']);
      const relative = remains ? context.now + Math.round(remains > 1_000_000 ? remains : remains * 1000) : NaN;
      const resetAt = end !== undefined && end > context.now ? end : Number.isSafeInteger(relative) ? relative : undefined;
      const minutes = start !== undefined && resetAt !== undefined && resetAt > start ? (resetAt - start) / 60000 : duration;
      const usedPercent = remainingPercent !== undefined ? 100 - remainingPercent : number(model[prefix + 'used_percent']) ??
        (total && remaining !== undefined ? (1 - remaining / total) * 100 : undefined);
      return quotaWindow({label, modelId, minutes, resetAt, usedPercent, source, now:context.now});
    });
  });
  return {source, sourceLabel, windows, identity:{plan:str(data.current_subscribe_title ?? data.plan_name ?? data.current_plan_title ?? data.plan)},
    ...(windows.length ? {} : {error:'MiniMax returned no supported quota windows'})};
}

export async function zai(context: ProbeContext): Promise<ProbeResult> {
  const token = secret(context, ['Z_AI_API_KEY', 'ZAI_API_KEY'], 'Configure a Z.ai API key to query quotas.');
  const origin = context.env.Z_AI_REGION === 'bigmodel-cn' ? 'https://open.bigmodel.cn' : 'https://api.z.ai';
  const url = endpoint(context, origin + '/api/monitor/usage/quota/limit', context.env.Z_AI_QUOTA_ENDPOINT);
  const response = await context.request(url, {headers:bearer(token)});
  const raw = responseObject(response, 'Z.ai rejected the credentials. Check your Z.ai API key.');
  if (raw.success === false) throw new ProbeError('Z.ai could not return Coding Plan quotas.');
  const data = object(raw.data ?? raw);
  const limits = objects(data.limits).filter(limit => ['TOKENS_LIMIT', 'CREDIT_LIMIT', 'TIME_LIMIT'].includes(str(limit.type) ?? ''));
  const windows = limits.flatMap(limit => {
    const type = str(limit.type);
    const unit = number(limit.unit);
    const count = number(limit.number);
    const multiplier = unit === undefined ? undefined : ({1:1440, 3:60, 5:1, 6:10080} as Record<number, number>)[unit];
    const minutes = type === 'TIME_LIMIT' && unit === 5 && count === 1 ? 43200 :
      multiplier && count ? multiplier * count : undefined;
    const total = number(limit.usage ?? limit.limit), remaining = number(limit.remaining), current = number(limit.currentValue);
    const used = remaining !== undefined && total !== undefined ? Math.max(total - remaining, current ?? 0) : current;
    return quotaWindow({label:type === 'TIME_LIMIT' ? 'MCP' : minutes === 300 ? 'Session (5h)' : minutes === 10080 ? 'Weekly' : 'Coding',
      minutes, resetAt:epoch(limit.nextResetTime), usedPercent:total && used !== undefined ? used / total * 100 : number(limit.percentage),
      source, now:context.now});
  });
  return {source, sourceLabel, windows, identity:{plan:str(data.plan ?? data.planName)},
    ...(windows.length ? {} : {error:'Z.ai returned no supported quota windows'})};
}
