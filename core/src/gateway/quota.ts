import type { Account, Money, QuotaHistory, QuotaHistoryPoint, QuotaOverview, QuotaSnapshot, QuotaWindow, Severity, UsageTotals } from '../protocol/index.ts';
import type { ResolvedAccount } from './accounts.ts';
import { encode } from '../store/repo.ts';
import type { Repo } from '../store/repo.ts';
import { probeProvider } from './providers/index.ts';
import type { ProbeResult, QuotaProbeOptions } from './providers/index.ts';
import { number as quantity } from './providers/http.ts';
import { projectedWindowExhaustion } from './providers/pace.ts';

export { providerBody } from './providers/http.ts';
export { computeWindowPace } from './providers/pace.ts';

const hour = 3600000;
const periods = { '5h':5*hour,'24h':24*hour,'7d':168*hour,'30d':720*hour };
const buckets = { '5m':300000,'1h':hour,'1d':24*hour };
const percent = (value: number) => Math.min(100,Math.max(0,value));

export function severity(usedPercent: number | undefined, exhausted: boolean): Severity {
  return exhausted || (usedPercent ?? 0) >= 90 ? 'red' : usedPercent === undefined ? 'gray' : usedPercent >= 70 ? 'yellow' : 'green';
}

export function classify(status: number, body: string): 'ok' | 'transient' | 'exhausted' | 'auth' {
  if (status === 401 || status === 403) return 'auth';
  if (status === 408 || status === 425 || status >= 500) return 'transient';
  if (status === 402 || /insufficient.quota|billing_hard_limit_reached|quota_exceeded|credit balance/i.test(body) ||
      status === 429 && /RESOURCE_EXHAUSTED/.test(body) && /PerDay|per_day/i.test(body)) return 'exhausted';
  return status === 429 ? 'transient' : 'ok';
}
export const cliExhaustion = /usage limit|you['’]ve hit your (usage )?limit|quota (exceeded|exhausted)|insufficient[_ ]quota|credit balance is too low|RESOURCE_EXHAUSTED|rate limit reached.*(try again|resets?) (at|in)/i;

export function retryAfter(value: string | null, now = Date.now()): number | undefined {
  if (!value?.trim()) return;
  const seconds=quantity(value);
  const result=seconds!==undefined ? now+1000*seconds :
    /^(?:\w{3}, |\d{4}-\d{2}-\d{2}T)/.test(value.trim()) ? Date.parse(value):NaN;
  const epoch=Math.round(result);
  return Number.isSafeInteger(epoch)&&epoch>=0 ? epoch:undefined;
}

function resetTime(value: string | null, now: number): number | undefined {
  if (!value) return;
  if (/^(\d+(?:\.\d+)?(ms|s|m|h|d))+$/.test(value)) {
    const duration = [...value.matchAll(/(\d+(?:\.\d+)?)(ms|s|m|h|d)/g)].reduce((sum,match) => sum+Number(match[1])*({ms:1,s:1000,m:60000,h:hour,d:24*hour}[match[2]!] ?? 0),0);
    const epoch=now+Math.round(duration);
    return Number.isSafeInteger(epoch) ? epoch:undefined;
  }
  return retryAfter(value,now);
}

export function quotaHeaders(headers: Headers, now = Date.now()): QuotaWindow[] {
  const groups = [
    ['x-ratelimit-limit-requests','x-ratelimit-remaining-requests','x-ratelimit-reset-requests','rpm'],
    ['x-ratelimit-limit-tokens','x-ratelimit-remaining-tokens','x-ratelimit-reset-tokens','tpm'],
    ...['requests','tokens','input-tokens','output-tokens'].map(kind => [
      'anthropic-ratelimit-'+kind+'-limit','anthropic-ratelimit-'+kind+'-remaining','anthropic-ratelimit-'+kind+'-reset',kind === 'requests' ? 'rpm' : 'tpm',
    ]),
  ];
  return groups.flatMap(([limit,left,reset,kind]) => {
    const total=quantity(headers.get(limit!)),remaining=quantity(headers.get(left!));
    if (!total || remaining===undefined) return [];
    const resetAt = resetTime(headers.get(reset!),now);
    return [{ window:kind as 'rpm'|'tpm',usedPercent:percent((1-remaining/total)*100),source:'rate_limit_headers',label:limit!,...(resetAt === undefined ? {} : { resetAt }) }];
  });
}

interface SampleDetails {
  label?: string;
  balance?: Money;
  windowDetails?: Pick<QuotaWindow,'windowMinutes'|'resetDescription'|'modelId'|'pacePercent'|'paceStatus'>;
  providerProbe?: Account['balanceProbe']['kind'];
  result?: ProbeResult;
}

export class Quotas {
  #repo: Repo;
  #now: () => number;
  #options: QuotaProbeOptions;
  constructor(repo: Repo,now: () => number = Date.now,options: QuotaProbeOptions = {}) {
    this.#repo=repo; this.#now=now; this.#options=options;
  }

  record(usage: UsageTotals, context: { accountId?: string; agentId: string; model: string; sessionId: string; nodeRunId?: string }) {
    this.#repo.run('INSERT INTO usage_ledger(account_id,agent_id,model,session_id,node_run_id,input_tokens,output_tokens,cached_input_tokens,reasoning_tokens,cost_usd,ts) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
      context.accountId ?? null,context.agentId,context.model,context.sessionId,context.nodeRunId ?? null,usage.inputTokens,usage.outputTokens,usage.cachedInputTokens,usage.reasoningTokens,usage.costUsd ?? null,this.#now());
  }

  samples(account: Account, windows: QuotaWindow[], raw?: unknown, balance?:Money): void {
    const valid=windows.filter(window=>Number.isFinite(window.usedPercent)&&window.usedPercent>=0&&window.usedPercent<=100);
    if(!valid.length&&!balance)return;
    const before=this.snapshot(account),now=this.#now();
    this.#repo.transaction(() => {
      for (const window of valid.length ? valid:[undefined]) this.#repo.run('INSERT INTO quota_samples(account_id,source,window,used_percent,reset_at,raw_json,sampled_at) VALUES(?,?,?,?,?,?,?)',
        account.id,window?.source ?? 'balance_api',window?.window ?? 'billing_period',window?.usedPercent ?? null,window?.resetAt ?? null,
        encode({label:window?.label,raw,balance,windowDetails:window && {
          windowMinutes:window.windowMinutes,resetDescription:window.resetDescription,modelId:window.modelId,
          pacePercent:window.pacePercent,paceStatus:window.paceStatus,
        }}),now);
      const after = this.snapshot(account);
      if ((before.balance?.amount!==after.balance?.amount || before.balance?.currency!==after.balance?.currency) || before.severity !== after.severity || before.exhausted !== after.exhausted || Math.abs((before.usedPercent ?? -1)-(after.usedPercent ?? -1)) >= 1) this.#repo.appendEvent('quota.updated','quota',after);
    });
  }

  #totals(accountId: string, since: number,now:number) {
    const row = this.#repo.get('SELECT COUNT(*) AS requests,SUM(input_tokens+output_tokens) AS tokens,SUM(cost_usd) AS cost FROM usage_ledger WHERE account_id=? AND ts>? AND ts<=?',accountId,since,now);
    return { tokens:Number(row?.tokens ?? 0),requests:Number(row?.requests ?? 0),cost:quantity(row?.cost) };
  }

  snapshot(account: Account): QuotaSnapshot {
    const now = this.#now();
    const windows: QuotaWindow[] = [];
    const seen = new Set<string>();
    let balance:Money|undefined;
    let providerResult:ProbeResult|undefined;
    let providerError:ProbeResult|undefined;
    let providerSampledAt:number|undefined;
    let providerDataAt:number|undefined;
    let providerSampleId=0;
    const legacyIds=new Map<string,number>();
    const windowKey=(window:Pick<QuotaWindow,'source'|'window'|'label'|'modelId'>) =>
      JSON.stringify([window.source,window.window,window.label,window.modelId]);
    for (const row of this.#repo.all('SELECT rowid AS sample_id,* FROM quota_samples WHERE account_id=? AND sampled_at>? AND sampled_at<=? ORDER BY sampled_at DESC,rowid DESC',account.id,now-Math.max(600000,account.balanceProbe.intervalSec*2000),now)) {
      const source = row.source as QuotaWindow['source'];
      const details:SampleDetails=row.raw_json ? JSON.parse(String(row.raw_json)) : {};
      const observed=Number(row.sampled_at);
      if (details.providerProbe) {
        if (details.providerProbe !== account.balanceProbe.kind || !details.result ||
            now-observed>=account.balanceProbe.intervalSec*2000 || providerResult) continue;
        if (details.result.error && !details.result.windows.length && !details.result.balance && !details.result.credits) {
          providerError ??= details.result;
          providerSampledAt ??= observed;
          continue;
        }
        providerResult=details.result;
        providerDataAt=observed;
        providerSampleId=Number(row.sample_id);
        providerSampledAt ??= observed;
        continue;
      }
      const label=details.label;
      const window=row.window as QuotaWindow['window'];
      const key=windowKey({source,window,modelId:details.windowDetails?.modelId,...(label ? {label} : {})});
      if (seen.has(key)) continue;
      seen.add(key);
      const resetAt = row.reset_at === null ? undefined : Number(row.reset_at);
      const freshness = source === 'balance_api' || source === 'cli_status' ? account.balanceProbe.intervalSec*2000 : 600000;
      if (resetAt !== undefined && resetAt<=now || now-observed>=freshness) continue;
      if(details.balance && !balance)balance=details.balance;
      if(row.used_percent===null)continue;
      legacyIds.set(key,Number(row.sample_id));
      windows.push({window,source,usedPercent:Number(row.used_percent),...details.windowDetails,
        ...(label ? {label} : {}),...(resetAt === undefined ? {} : {resetAt})});
    }
    if (providerResult) {
      const preferred=providerResult.windows.filter(window=>(legacyIds.get(windowKey(window)) ?? 0)<providerSampleId);
      const resultKeys=new Set(preferred.map(windowKey));
      const otherWindows=windows.filter(window=>!resultKeys.has(windowKey(window)));
      windows.length=0;
      windows.push(...preferred.filter(window=>window.resetAt===undefined || window.resetAt>now),...otherWindows);
      balance=providerResult.balance ?? balance;
    }
    const tokenRemaining:number[]=[];
    const totalsByWindow=new Map<string,{tokens:number;requests:number;cost:number|undefined}>();
    for (const limit of account.windowLimits) {
      const totals=totalsByWindow.get(limit.window) ?? this.#totals(account.id,now-periods[limit.window],now);
      totalsByWindow.set(limit.window,totals);
      if(limit.tokens && limit.tokens>0)tokenRemaining.push(limit.tokens-totals.tokens);
      for (const [label,used,max] of [['tokens',totals.tokens,limit.tokens],['requests',totals.requests,limit.requests],['cost',totals.cost,limit.costUsd]] as const) {
        if (max && max>0 && used !== undefined) windows.push({ window:limit.window,source:'ledger_estimate',label,usedPercent:percent(used/max*100) });
      }
    }
    const highest = [...windows].sort((a,b) => b.usedPercent-a.usedPercent)[0];
    const exhausted = account.health === 'exhausted' && (account.cooldownUntil ?? Infinity) > now || windows.some(window => window.window !== 'rpm' && window.window !== 'tpm' && window.usedPercent >= 100);
    const burn=this.#totals(account.id,now-900000,now);
    const ledgerProjection=burn.tokens>0 && tokenRemaining.length ? now+Math.round(Math.max(0,Math.min(...tokenRemaining))*900000/burn.tokens):Infinity;
    // Project from the sample's consumption rate, and drop expired windows from the forecast.
    const providerProjection=providerDataAt===undefined ? [] : windows.flatMap(window=>{
      const projected=projectedWindowExhaustion(window,providerDataAt);
      return projected===undefined ? [] : [Math.max(now,projected)];
    });
    const projection=Math.min(ledgerProjection,...providerProjection);
    const metadata=providerResult ?? providerError;
    const error=providerError?.error ?? metadata?.error;
    const primarySource=highest?.source ?? metadata?.source ?? 'ledger_estimate';
    const confidence=primarySource === 'ledger_estimate' ? 'estimate' : primarySource === 'rate_limit_headers' ? 'high' : 'exact';
    const staleInterval=account.balanceProbe.intervalSec*2000;
    return { accountId:account.id,provider:account.provider,label:account.label,windows,exhausted,severity:severity(highest?.usedPercent,exhausted),
      ...(highest ? { usedPercent:highest.usedPercent } : {}),...(balance ? {balance} : {}),primarySource,confidence,
      ...(metadata?.identity ? {identity:metadata.identity} : {}),...(metadata?.credits ? {credits:metadata.credits} : {}),
      ...(metadata?.providerStatus ? {providerStatus:metadata.providerStatus} : {}),
      ...(metadata?.sourceLabel ? {sourceLabel:metadata.sourceLabel} : {}),
      ...(error ? {error} : {}),
      burnRate:{ tokensPerMin:burn.tokens/15,...(burn.cost === undefined ? {} : { costUsdPerHour:burn.cost*4 }) },
      ...(Number.isSafeInteger(projection) ? { projectedExhaustAt:projection } : {}),
      sampledAt:providerSampledAt ?? now,staleAt:(providerSampledAt ?? now)+staleInterval };
  }

  overview(accounts: Account[]): QuotaOverview {
    const items = accounts.filter(account => account.enabled).map(account => this.snapshot(account));
    const order = ['gray','green','yellow','red'] as const;
    const worst = [...items].sort((a,b) => order.indexOf(b.severity)-order.indexOf(a.severity))[0];
    const highest = [...items].filter(item => item.usedPercent !== undefined).sort((a,b) => b.usedPercent!-a.usedPercent!)[0];
    return { items,overall:{ severity:worst?.severity ?? 'gray',...(highest ? { maxUsedPercent:highest.usedPercent!,accountId:highest.accountId } : {}) } };
  }

  history(accountId: string, window: QuotaHistory['window'], bucket: keyof typeof buckets): QuotaHistory {
    const bucketMs = buckets[bucket], now = this.#now();
    const cutoff=now-periods[window],start=Math.floor(cutoff/bucketMs)*bucketMs;
    // SQLite binds JavaScript numbers as REAL, so cast the divisor to floor timestamps to bucket boundaries.
    const results = this.#repo.all('SELECT (ts / CAST(? AS INTEGER)) * ? AS t,SUM(input_tokens) AS input,SUM(output_tokens) AS output,SUM(cost_usd) AS cost FROM usage_ledger WHERE account_id=? AND ts>? AND ts<=? GROUP BY t ORDER BY t',bucketMs,bucketMs,accountId,cutoff,now);
    const byTime = new Map(results.map(row => [Number(row.t),row]));
    const used=new Map(this.#repo.all('SELECT (sampled_at / CAST(? AS INTEGER)) * ? AS t,MAX(used_percent) AS used FROM quota_samples WHERE account_id=? AND sampled_at>? AND sampled_at<=? GROUP BY t',bucketMs,bucketMs,accountId,cutoff,now)
      .flatMap(row=>row.used==null ? []:[[Number(row.t),Number(row.used)] as const]));
    const points: QuotaHistoryPoint[] = [];
    for (let t=start;t<=now;t+=bucketMs) {
      const row = byTime.get(t);
      points.push({ t,inputTokens:Number(row?.input ?? 0),outputTokens:Number(row?.output ?? 0),...(row?.cost == null ? {} : { costUsd:Number(row.cost) }),...(used.has(t) ? {usedPercent:used.get(t)!} : {}) });
    }
    return { accountId,window,bucketMs,points };
  }

  async probe(resolved: ResolvedAccount, external?: AbortSignal): Promise<boolean> {
    const result=await probeProvider(resolved,this.#options,this.#now(),external);
    if (!result || external?.aborted) return false;
    this.saveProbe(resolved.account,result);
    return !result.error;
  }

  saveProbe(account: Account, result: ProbeResult): void {
    const now=this.#now();
    const before=this.snapshot(account);
    this.#repo.transaction(()=>{
      // Keep one indexed row per window for history and one full, ordered result for snapshot reconstruction.
      const rows=result.windows.length ? [...result.windows].reverse() : [undefined];
      for (const [index,window] of rows.entries()) {
        const raw:SampleDetails={providerProbe:account.balanceProbe.kind,
          ...(index===rows.length-1 ? {result} : {})};
        this.#repo.run('INSERT INTO quota_samples(account_id,source,window,used_percent,reset_at,raw_json,sampled_at) VALUES(?,?,?,?,?,?,?)',
          account.id,window?.source ?? result.source,window?.window ?? 'billing_period',window?.usedPercent ?? null,
          window?.resetAt ?? null,encode(raw),now);
      }
      const after=this.snapshot(account);
      const fingerprint=({sampledAt,staleAt,burnRate,projectedExhaustAt,...data}:QuotaSnapshot)=>encode(data);
      if (fingerprint(before)!==fingerprint(after)) this.#repo.appendEvent('quota.updated','quota',after);
    });
  }
}
