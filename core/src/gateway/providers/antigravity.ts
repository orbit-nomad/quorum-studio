import { execFile } from 'node:child_process';
import { request as httpsRequest } from 'node:https';
import { Readable } from 'node:stream';
import { promisify } from 'node:util';
import { join } from 'node:path';
import { localJson } from './context.ts';
import type { ProbeContext, ProbeResult } from './context.ts';
import { epoch, number, object, objects, ProbeError, providerUrl, request, responseObject, str } from './http.ts';
import { quotaWindow } from './pace.ts';

const exec = promisify(execFile);
const rpc = '/exa.language_server_pb.LanguageServerService/GetUserStatus';
const unavailable = 'Antigravity is unavailable. Open Antigravity or configure a local quota endpoint.';

export interface AntigravityProcess { pid: string; token: string | undefined }

export async function antigravityProcesses(signal: AbortSignal): Promise<AntigravityProcess[]> {
  if (process.platform === 'win32' || !process.getuid) return [];
  const {stdout} = await exec('/bin/ps', ['-awwx', '-o', 'uid=,pid=,command='], {
    signal, timeout:750, killSignal:'SIGKILL', maxBuffer:2 * 1024 * 1024,
  }).catch(() => ({stdout:''}));
  const uid = process.getuid();
  return stdout.split('\n').flatMap(line => {
    const match = /^\s*(\d+)\s+(\d+)\s+(.+)$/i.exec(line);
    if (!match || Number(match[1]) !== uid) return [];
    const command = match[3]!;
    const desktop = /(?:antigravity(?: ide)?\.app\/|\/gemini\.app\/|\/antigravity\/).*?language[_-]server/i.test(command);
    const cli = /(?:^|\/)(?:antigravity[-_]cli|agy)(?:\s|\/|$)/i.test(command.split(/\s--/)[0] ?? '');
    const token = command.match(/(?:^|\s)--csrf_token[=\s]+(\S+)/)?.[1];
    return cli || desktop && token ? [{pid:match[2]!, token}] : [];
  }).slice(0, 3);
}

async function listeningPorts(pid: string, signal: AbortSignal): Promise<string[]> {
  const binary = process.platform === 'darwin' ? '/usr/sbin/lsof' : '/usr/bin/lsof';
  const {stdout} = await exec(binary, ['-nP', '-a', '-p', pid, '-iTCP', '-sTCP:LISTEN', '-Fn'], {
    signal, timeout:550, killSignal:'SIGKILL', maxBuffer:16384,
  }).catch(() => ({stdout:''}));
  return [...new Set([...stdout.matchAll(/^n(?:127\.0\.0\.1|\[::1\]|\*):(\d+)$/gm)].map(match => match[1]!))].slice(0, 3);
}

// Only used for ports owned by a detected same-user Antigravity process. The stock
// desktop server uses a self-signed certificate. Configured URLs use normal fetch TLS.
const loopbackHttps = ((input: URL, init: RequestInit): Promise<Response> => new Promise((resolve, reject) => {
  const url = providerUrl(input.href, undefined, true);
  if (url.protocol !== 'https:') { reject(new ProbeError(unavailable)); return; }
  const outgoing = httpsRequest(url, {
    method:'POST', headers:Object.fromEntries(new Headers(init.headers)),
    signal:init.signal ?? undefined, rejectUnauthorized:false,
  }, response => {
    if ((response.statusCode ?? 500) >= 300 && (response.statusCode ?? 500) < 400) {
      response.destroy();
      reject(new ProbeError(unavailable));
      return;
    }
    resolve(new Response(Readable.toWeb(response) as ReadableStream<Uint8Array>, {status:response.statusCode ?? 500}));
  });
  outgoing.on('error', reject);
  outgoing.end(init.body as string);
})) as typeof fetch;

export const antigravityFile = (env: NodeJS.ProcessEnv, home: string) =>
  env.ANTIGRAVITY_QUOTA_FILE ?? join(home, '.gemini', 'antigravity', 'quota.json');

export async function antigravity(context: ProbeContext, findProcesses = antigravityProcesses, injectedFetch?: typeof fetch): Promise<ProbeResult> {
  const {env, resolved, signal, now} = context;
  const configured = resolved.account.balanceProbe.url ?? env.ANTIGRAVITY_QUOTA_URL;
  const body = JSON.stringify({metadata:{ideName:'antigravity', extensionName:'antigravity', ideVersion:'unknown', locale:'en'}});
  const init = (token?: string) => ({
    method:'POST', headers:{'Content-Type':'application/json', 'Connect-Protocol-Version':'1', 'Content-Length':String(Buffer.byteLength(body)),
      ...(token ? {'X-Codeium-Csrf-Token':token} : {})}, body,
  });
  let data;
  if (configured) {
    const url = providerUrl(configured, undefined, true);
    if (url.pathname === '/') url.pathname = rpc;
    const token = str(resolved.secret ?? env.ANTIGRAVITY_CSRF_TOKEN);
    if (token) context.sensitive.add(token);
    data = responseObject(await context.request(url, init(token)));
  } else {
    data = await localJson(antigravityFile(env, context.userHome), signal);
    if (!Object.keys(data).length) {
      const running = await findProcesses(signal);
      const endpoints = (await Promise.all(running.map(async process => {
        if (process.token) context.sensitive.add(process.token);
        return (await listeningPorts(process.pid, signal)).map(port => ({port, token:process.token}));
      }))).flat();
      if (!endpoints.length) throw new ProbeError(unavailable);
      const cancel = new AbortController();
      const localSignal = AbortSignal.any([signal, cancel.signal]);
      try {
        data = await Promise.any(endpoints.flatMap(({port, token}) => ['https', 'http'].map(async scheme => {
          const url = providerUrl(scheme + '://127.0.0.1:' + port + rpc, undefined, true);
          const fetcher = injectedFetch ?? (scheme === 'https' ? loopbackHttps : fetch);
          const response = responseObject(await request(fetcher, localSignal, url, init(token)));
          if (!response.userStatus) throw new ProbeError(unavailable);
          return response;
        })));
      } catch { throw new ProbeError(unavailable); }
      finally { cancel.abort(); }
    }
  }
  const status = object(data.userStatus ?? data);
  const plan = object(object(status.planStatus).planInfo);
  const models = objects(object(status.cascadeModelConfigData).clientModelConfigs ?? status.clientModelConfigs ?? status.buckets);
  const source = 'local_probe';
  const windows = models.flatMap(model => {
    const info = object(model.quotaInfo ?? model);
    const fraction = number(info.remainingFraction);
    const modelId = str(object(model.modelOrAlias).model ?? model.modelId);
    return quotaWindow({label:str(model.label) ?? modelId ?? 'Model quota', modelId, source, now,
      usedPercent:fraction === undefined || fraction > 1 ? undefined : (1 - fraction) * 100,
      resetAt:epoch(info.resetTime), minutes:number(info.windowMinutes) || undefined});
  });
  return {source, sourceLabel:'local-probe', windows, identity:{
    accountEmail:str(status.email), plan:str(object(status.userTier).name ?? plan.planDisplayName ?? plan.planName),
    loginMethod:'Antigravity local',
  }, ...(windows.length ? {} : {error:'Antigravity returned no supported quota windows'})};
}
