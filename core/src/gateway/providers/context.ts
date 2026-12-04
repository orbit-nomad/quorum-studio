import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { QuotaSnapshot, QuotaSource, QuotaWindow } from '../../protocol/index.ts';
import type { ResolvedAccount } from '../accounts.ts';
import type { AntigravityProcess } from './antigravity.ts';
import { abortable, parseObject, providerUrl, request, str } from './http.ts';
import type { JsonObject } from './http.ts';

export interface QuotaProbeOptions {
  fetch?: typeof fetch;
  env?: NodeJS.ProcessEnv;
  userHome?: string;
  timeoutMs?: number;
  antigravityProcesses?: (signal:AbortSignal) => Promise<AntigravityProcess[]>;
}

export interface ProbeContext {
  resolved: ResolvedAccount;
  env: NodeJS.ProcessEnv;
  userHome: string;
  signal: AbortSignal;
  now: number;
  request: (url: URL, init?: RequestInit) => ReturnType<typeof request>;
  sensitive: Set<string>;
}

export type QuotaMetadata = Pick<QuotaSnapshot, 'identity' | 'credits' | 'providerStatus' | 'sourceLabel' | 'error'>;
export interface ProbeResult extends QuotaMetadata {
  windows: QuotaWindow[];
  source: QuotaSource;
  balance?: QuotaSnapshot['balance'] | undefined;
}

export function probeContext(resolved: ResolvedAccount, options: QuotaProbeOptions, now: number, signal: AbortSignal): ProbeContext {
  const env = {...(options.env ?? process.env), ...resolved.env};
  const sensitive = new Set<string>();
  if (resolved.secret) sensitive.add(resolved.secret);
  return {
    resolved, env, now, signal, sensitive, userHome: options.userHome ?? homedir(),
    request: (url, init) => request(options.fetch ?? fetch, signal, url, init),
  };
}

export function endpoint(context: ProbeContext, fallback: string, override?: string): URL {
  const {account} = context.resolved;
  const url = account.balanceProbe.url ?? override;
  return providerUrl(url ?? fallback, url ? account.baseUrl ?? fallback : undefined);
}

export const bearer = (token: string) => ({Authorization: 'Bearer ' + token});

export function credentialDirectory(env: NodeJS.ProcessEnv, home: string, key: string, name: string): string {
  return str(env[key]) ?? join(home, name);
}

const localFileLimit = 512 * 1024;
async function readFile(path: string): Promise<string | undefined> {
  // Non-blocking open avoids waiting on a FIFO in a configurable directory.
  const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > localFileLimit) return;
    const buffer = Buffer.alloc(stat.size + 1);
    const {bytesRead} = await file.read(buffer, 0, buffer.length, 0);
    if (bytesRead <= stat.size) return buffer.toString('utf8', 0, bytesRead);
  } finally {
    await file.close();
  }
}

export async function localText(path: string, signal: AbortSignal): Promise<string | undefined> {
  signal.throwIfAborted();
  return abortable(readFile(path).catch(() => undefined), signal);
}

export async function localJson(path: string, signal: AbortSignal): Promise<JsonObject> {
  return parseObject(await localText(path, signal) ?? '') ?? {};
}

export async function firstLocalJson(paths: string[], signal: AbortSignal): Promise<JsonObject> {
  for (const path of paths) {
    const data = await localJson(path, signal);
    if (Object.keys(data).length) return data;
  }
  return {};
}

export async function credentials(context: ProbeContext, paths: string[]): Promise<JsonObject> {
  const secret = str(context.resolved.secret);
  if (secret) return parseObject(secret) ?? (secret.startsWith('{') ? {} : {access_token: secret});
  return firstLocalJson(paths, context.signal);
}

export function jwtClaims(value: unknown): JsonObject {
  const payload = str(value)?.split('.')[1];
  return payload ? parseObject(Buffer.from(payload, 'base64url').toString('utf8')) ?? {} : {};
}

export function sanitizeResult(result: ProbeResult, sensitive: Set<string>): ProbeResult {
  const safe = (value?: string) => value && ![...sensitive].some(secret => value.includes(secret)) ? value : undefined;
  const identity = result.identity && {
    accountEmail: safe(result.identity.accountEmail), organization: safe(result.identity.organization),
    loginMethod: safe(result.identity.loginMethod), plan: safe(result.identity.plan),
  };
  const credits = result.credits && {...result.credits, unit:safe(result.credits.unit)};
  return {...result, identity, credits, windows: result.windows.map(({label, modelId, ...window}) => {
    const safeLabel = safe(label);
    return {...window, modelId:safe(modelId), ...(safeLabel ? {label:safeLabel} : {})};
  })};
}
