import { stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import type { Account, BalanceProbeKind } from '../../protocol/index.ts';
import type { ResolvedAccount } from '../accounts.ts';
import { antigravity, antigravityFile, antigravityProcesses } from './antigravity.ts';
import { copilot, cursor, kimi, minimax, zai } from './api.ts';
import { balanceProbe } from './balance.ts';
import { probeContext, sanitizeResult } from './context.ts';
import type { ProbeContext, ProbeResult, QuotaProbeOptions } from './context.ts';
import { abortable, ProbeError, str } from './http.ts';
import { claude, claudeCredentialPath, codex, codexCredentialPath, gemini, geminiCredentialPaths } from './oauth.ts';

export type { ProbeResult, QuotaMetadata, QuotaProbeOptions } from './context.ts';
export const discoveryCacheMs = 30_000;

const probes: Partial<Record<BalanceProbeKind, (context: ProbeContext) => Promise<ProbeResult>>> = {
  gemini_oauth:gemini, codex_oauth:codex, claude_oauth:claude,
  copilot_api:copilot, cursor_api:cursor, kimi_api:kimi, minimax_api:minimax, zai_api:zai,
};

export function probeTimeout(options: QuotaProbeOptions, external?: AbortSignal, local = false): AbortSignal {
  return AbortSignal.any([AbortSignal.timeout(options.timeoutMs ?? (local ? 2000 : 5000)), ...(external ? [external] : [])]);
}

export async function probeProvider(resolved: ResolvedAccount, options: QuotaProbeOptions, now: number, external?: AbortSignal): Promise<ProbeResult | undefined> {
  const kind = resolved.account.balanceProbe.kind;
  if (kind === 'none' || kind === 'codex_app_server') return;
  const signal = probeTimeout(options, external, kind === 'antigravity_local');
  const context = probeContext(resolved, options, now, signal);
  const run = probes[kind];
  try {
    const work = kind === 'antigravity_local' ? antigravity(context, options.antigravityProcesses, options.fetch) : run ? run(context) : balanceProbe(context);
    const result = await abortable(work, signal);
    if (!result) return;
    return sanitizeResult(result, context.sensitive);
  } catch (error) {
    if (external?.aborted || !run && kind !== 'antigravity_local') return;
    const source = kind === 'antigravity_local' ? 'local_probe' : kind.endsWith('_oauth') ? 'oauth_api' : 'balance_api';
    const sourceLabel = source.replace('_', '-');
    return {source, sourceLabel, windows:[], error:signal.aborted ? 'Quota probe timed out' :
      error instanceof ProbeError ? error.message : 'Quota provider is unavailable'};
  }
}

export async function discoverProviders(options: QuotaProbeOptions, external: AbortSignal, now: number): Promise<ResolvedAccount[]> {
  const env = options.env ?? process.env;
  const home = options.userHome ?? homedir();
  const signal = probeTimeout(options, external, true);
  const exists = (path:string) => abortable(stat(path).then(result => result.isFile(), () => false), signal);
  const [codexFound, claudeFound, geminiFound, antigravityFound] = await Promise.all([
    exists(codexCredentialPath(env, home)),
    exists(claudeCredentialPath(env, home)),
    Promise.all(geminiCredentialPaths(env, home).map(exists)).then(items => items.some(Boolean)),
    str(env.ANTIGRAVITY_QUOTA_URL) ? true : exists(antigravityFile(env, home)).then(found =>
      found || (options.antigravityProcesses ?? antigravityProcesses)(signal).then(processes => processes.length > 0)),
  ]);
  const candidates: [id: string, label: string, provider: Account['provider'], kind: BalanceProbeKind, available: boolean][] = [
    ['codex','Codex','openai','codex_oauth',codexFound],
    ['claude','Claude','anthropic','claude_oauth',claudeFound],
    ['gemini','Gemini','gemini','gemini_oauth',geminiFound],
    ['antigravity','Antigravity','antigravity','antigravity_local',antigravityFound],
    ['copilot','Copilot','copilot','copilot_api',Boolean(str(env.GITHUB_TOKEN) ?? str(env.GH_TOKEN))],
    ['cursor','Cursor','cursor','cursor_api',Boolean(str(env.CURSOR_USAGE_URL) && (str(env.CURSOR_SESSION_TOKEN) ?? str(env.CURSOR_TOKEN)))],
    ['deepseek','DeepSeek','deepseek','deepseek_balance',Boolean(str(env.DEEPSEEK_API_KEY))],
    ['openrouter','OpenRouter','openrouter','openrouter_key',Boolean(str(env.OPENROUTER_API_KEY))],
    ['kimi','Kimi','kimi','kimi_api',Boolean(str(env.KIMI_API_KEY) ?? str(env.KIMI_CODE_API_KEY))],
    ['minimax','MiniMax','minimax','minimax_api',Boolean(str(env.MINIMAX_API_KEY))],
    ['zai','Z.ai','zai','zai_api',Boolean(str(env.Z_AI_API_KEY) ?? str(env.ZAI_API_KEY))],
  ];
  return candidates.flatMap(([id, label, provider, kind, available]) => {
    if (!available) return [];
    const secret = id === 'deepseek' ? str(env.DEEPSEEK_API_KEY) : id === 'openrouter' ? str(env.OPENROUTER_API_KEY) : undefined;
    return [{account:{
      id:'discovered-' + id, label, provider, kind:kind.endsWith('_oauth') || kind === 'antigravity_local' ? 'official_cli' : 'official_api',
      models:[], modelAliases:{}, priority:0, enabled:true, hasSecret:Boolean(secret),
      balanceProbe:{kind, intervalSec:discoveryCacheMs / 1000}, windowLimits:[], health:'unknown', createdAt:now, updatedAt:now,
    }, ...(secret ? {secret} : {}), upstreamModel:'', env:{}}];
  });
}
