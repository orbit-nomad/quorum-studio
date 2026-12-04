export function abortable<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, {once: true});
    void work.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
    if (signal.aborted) abort();
  });
}

export async function providerBody(response: Response, maxBytes = 65536, signal?: AbortSignal): Promise<string> {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let length = 0;
  let text = '';
  try {
    for (;;) {
      signal?.throwIfAborted();
      const read = reader.read();
      const {done, value} = await (signal ? abortable(read, signal) : read);
      if (done) return text + decoder.decode();
      length += value.byteLength;
      if (length > maxBytes) throw new Error('Provider response exceeds the configured size limit');
      text += decoder.decode(value, {stream: true});
    }
  } finally {
    // A provider or injected transport can leave cancellation pending indefinitely.
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export function providerUrl(resource: string, base?: string, local = false): URL {
  let url: URL;
  try { url = new URL(resource, base); }
  catch { throw new ProbeError('Invalid quota endpoint URL'); }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password)
    throw new ProbeError('Invalid quota endpoint URL');
  if (local && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
    throw new ProbeError('Antigravity quota endpoint must use localhost');
  if (local && url.hostname === 'localhost') url.hostname = '127.0.0.1';
  return url;
}

export class ProbeError extends Error {}

export interface ProviderResponse { status: number; ok: boolean; body: string }
export async function request(fetcher: typeof fetch, signal: AbortSignal, url: URL, init?: RequestInit): Promise<ProviderResponse> {
  signal.throwIfAborted();
  const response = await abortable(fetcher(url, {...init, signal, redirect: 'error'}), signal);
  return {status: response.status, ok: response.ok, body: await providerBody(response, 65536, signal)};
}

export function responseObject(response: ProviderResponse, loginHint?: string): JsonObject {
  if (!response.ok) {
    if (loginHint && (response.status === 401 || response.status === 403)) throw new ProbeError(loginHint);
    throw new ProbeError('Quota provider returned HTTP ' + response.status);
  }
  const data = parseObject(response.body);
  if (!data) throw new ProbeError('Quota provider returned invalid JSON');
  return data;
}

export type JsonObject = Record<string, unknown>;
export const object = (value: unknown): JsonObject => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as JsonObject : {};
export const objects = (value: unknown): JsonObject[] => Array.isArray(value) ? value.map(object) : [];
export const str = (value: unknown): string | undefined => typeof value === 'string' ? value.trim() || undefined : undefined;
export const flag = (value: unknown): boolean | undefined => typeof value === 'boolean' ? value : undefined;
export function parseObject(text: string): JsonObject | undefined {
  try {
    const value: unknown = JSON.parse(text);
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) return object(value);
  } catch {}
}
export function number(value: unknown): number | undefined {
  const parsed = typeof value === 'number' ? value :
    typeof value === 'string' && /^\+?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value.trim()) ? Number(value) : NaN;
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

export function epoch(value: unknown): number | undefined {
  const numeric = number(value);
  const text = str(value);
  const date = numeric === undefined ? text && /^\d{4}-\d{2}-\d{2}/.test(text) ? Date.parse(text) : NaN :
    numeric < 1e12 ? numeric * 1000 : numeric;
  const result = Math.round(date);
  return Number.isSafeInteger(result) && result >= 0 ? result : undefined;
}
