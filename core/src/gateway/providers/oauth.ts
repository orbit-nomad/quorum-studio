import { realpath } from 'node:fs/promises';
import { delimiter, dirname, join } from 'node:path';
import { abortable, epoch, flag, number, object, objects, ProbeError, providerUrl, responseObject, str } from './http.ts';
import { bearer, credentialDirectory, credentials, endpoint, firstLocalJson, jwtClaims, localText } from './context.ts';
import type { ProbeContext, ProbeResult } from './context.ts';
import { quotaWindow } from './pace.ts';

const geminiBase = 'https://cloudcode-pa.googleapis.com/';
const geminiLogin = 'Not logged in to Gemini CLI. Run gemini and sign in again.';
const geminiExpired = 'Gemini CLI OAuth credentials expired. Sign in again, or configure the Gemini OAuth client for refresh.';
const geminiDeprecation = 'Gemini CLI is no longer supported for this consumer tier. Use Antigravity or sign in with a supported Code Assist or Workspace account.';

export function geminiCredentialPaths(env: NodeJS.ProcessEnv, home: string): string[] {
  const directory = credentialDirectory(env, home, 'GEMINI_CLI_HOME', '.gemini');
  // Installations use either a direct directory or a home containing .gemini.
  return [join(directory, 'oauth_creds.json'), join(directory, '.gemini', 'oauth_creds.json')];
}

export const codexCredentialPath = (env: NodeJS.ProcessEnv, home: string) =>
  join(credentialDirectory(env, home, 'CODEX_HOME', '.codex'), 'auth.json');
export const claudeCredentialPath = (env: NodeJS.ProcessEnv, home: string) =>
  join(credentialDirectory(env, home, 'CLAUDE_CONFIG_DIR', '.claude'), '.credentials.json');

export function isConsumerTierDeprecationSignal(text: string): boolean {
  const normalized = text.toLowerCase();
  return normalized.includes('unsupported_client') || normalized.includes('ineligibletiererror') ||
    normalized.includes('no longer supported') && normalized.includes('gemini code assist') ||
    normalized.includes('migrate') && normalized.includes('antigravity') && normalized.includes('gemini');
}

async function geminiClient(context: ProbeContext, values: Record<string, unknown>, settings: Record<string, unknown>) {
  const configured = object(object(object(settings.security).auth).oauth);
  const clientId = str(context.env.GEMINI_OAUTH_CLIENT_ID) ?? str(values.client_id) ?? str(configured.clientId);
  const clientSecret = str(context.env.GEMINI_OAUTH_CLIENT_SECRET) ?? str(values.client_secret) ?? str(configured.clientSecret);
  if (clientId && clientSecret) return {clientId, clientSecret};

  const explicitPath = str(context.env.GEMINI_OAUTH2_JS_PATH);
  const installPaths = (context.env.PATH ?? '').split(delimiter).filter(Boolean).map(path => join(path, 'gemini'));
  const binaries = explicitPath ? [] : await Promise.all(installPaths.map(path =>
    abortable(realpath(path).catch(() => undefined), context.signal)));
  const files = explicitPath ? [explicitPath] : binaries.flatMap(binary => binary ? [
    binary,
    join(dirname(binary), '..', 'node_modules', '@google', 'gemini-cli-core', 'dist', 'src', 'code_assist', 'oauth2.js'),
    join(dirname(binary), '..', '..', 'gemini-cli-core', 'dist', 'src', 'code_assist', 'oauth2.js'),
    join(dirname(binary), '..', 'node_modules', '@google', 'gemini-cli-core', 'dist', 'code_assist', 'oauth2.js'),
  ] : []);
  for (const file of new Set(files)) {
    const source = await localText(file, context.signal);
    const id = clientId ?? source?.match(/\bOAUTH_CLIENT_ID\s*=\s*['"]([^'"]+)['"]/)?.[1];
    const secret = clientSecret ?? source?.match(/\bOAUTH_CLIENT_SECRET\s*=\s*['"]([^'"]+)['"]/)?.[1];
    if (id && secret) return {clientId: id, clientSecret: secret};
  }
}

function geminiResetHint(status: number, body: string) {
  if (isConsumerTierDeprecationSignal(body)) throw new ProbeError(geminiDeprecation);
  if (status === 401) throw new ProbeError(geminiLogin);
}

export async function gemini(context: ProbeContext): Promise<ProbeResult> {
  const {env, userHome, sensitive, now, signal} = context;
  const paths = geminiCredentialPaths(env, userHome);
  const values = await credentials(context, paths);
  let access = str(values.access_token ?? values.accessToken);
  const refresh = str(values.refresh_token ?? values.refreshToken);
  let idToken = str(values.id_token ?? values.idToken);
  for (const token of [access, refresh, idToken]) if (token) sensitive.add(token);
  const settingsPaths = paths.map(path => join(dirname(path), 'settings.json'));
  const settings = await firstLocalJson(settingsPaths, signal);
  const authType = str(object(object(settings.security).auth).selectedType);
  if (!context.resolved.secret && ['api-key', 'gemini-api-key', 'vertex-ai'].includes(authType ?? ''))
    throw new ProbeError('Gemini Code Assist quotas require Google sign-in. Select Login with Google in Gemini CLI.');
  const expiry = number(values.expiry_date) ?? epoch(values.expires_at ?? values.expiresAt) ?? epoch(jwtClaims(access).exp);
  async function renew() {
    if (!refresh) throw new ProbeError(access ? geminiExpired : geminiLogin);
    const client = await geminiClient(context, values, settings);
    if (!client) throw new ProbeError(geminiExpired);
    sensitive.add(client.clientSecret);
    const response = await context.request(providerUrl('https://oauth2.googleapis.com/token'), {
      method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'},
      body: new URLSearchParams({
        grant_type: 'refresh_token', refresh_token: refresh, client_id: client.clientId, client_secret: client.clientSecret,
      }),
    });
    if (response.status === 400 && /invalid_grant|invalid_client/i.test(response.body)) throw new ProbeError(geminiExpired);
    const updated = responseObject(response, geminiExpired);
    access = str(updated.access_token);
    if (!access) throw new ProbeError(geminiExpired);
    idToken = str(updated.id_token) ?? idToken;
    sensitive.add(access);
    if (idToken) sensitive.add(idToken);
  }
  let refreshed = !access || expiry !== undefined && expiry <= now;
  if (refreshed) await renew();

  const post = (url: URL, data: object) => context.request(url, {
    method: 'POST', headers: {...bearer(access!), 'Content-Type': 'application/json'}, body: JSON.stringify(data),
  });
  const loadUrl = providerUrl(env.GEMINI_LOAD_CODE_ASSIST_URL ?? '/v1internal:loadCodeAssist', geminiBase);
  const load = () => post(loadUrl, {metadata: {ideType: 'GEMINI_CLI', pluginType: 'GEMINI'}});
  let response = await load();
  if (response.status === 401 && refresh && !refreshed && !isConsumerTierDeprecationSignal(response.body)) {
    await renew();
    refreshed = true;
    response = await load();
  }
  if (!response.ok) geminiResetHint(response.status, response.body);
  const assist = responseObject(response);
  const claims = jwtClaims(idToken);
  const organization = str(claims.hd);
  const accountEmail = str(claims.email);
  const tier = str(object(assist.currentTier).id ?? assist.currentTier);
  const paidTier = str(object(assist.paidTier).name);
  const consumerUnsupported = !paidTier && !organization && objects(assist.ineligibleTiers).some(t =>
    [t.reasonCode, t.reasonMessage].some(reason => isConsumerTierDeprecationSignal(str(reason) ?? '')));
  if (!tier && consumerUnsupported) throw new ProbeError(geminiDeprecation);

  const projectValue = assist.cloudaicompanionProject;
  const projectObject = object(projectValue);
  const project = str(projectValue) ?? str(projectObject.id ?? projectObject.projectId) ??
    str(env.GOOGLE_CLOUD_PROJECT ?? env.GOOGLE_CLOUD_PROJECT_ID ?? settings.projectId ?? settings.project);
  const quotaUrl = endpoint(context, geminiBase + 'v1internal:retrieveUserQuota', env.GEMINI_RETRIEVE_QUOTA_URL);
  let usage = await post(quotaUrl, project ? {project} : {});
  if (usage.status === 401 && refresh && !refreshed && !isConsumerTierDeprecationSignal(usage.body)) {
    await renew();
    usage = await post(quotaUrl, project ? {project} : {});
  }
  if (!usage.ok) geminiResetHint(usage.status, usage.body);
  if (usage.status === 403 && consumerUnsupported && tier !== 'standard-tier') throw new ProbeError(geminiDeprecation);
  const buckets = objects(responseObject(usage, geminiLogin).buckets).flatMap(bucket => {
    const modelId = str(bucket.modelId);
    const fraction = number(bucket.remainingFraction);
    return modelId && fraction !== undefined && fraction <= 1 ? [{modelId, fraction, resetAt: epoch(bucket.resetTime)}] : [];
  }).sort((a, b) => a.fraction - b.fraction || (a.modelId < b.modelId ? -1 : a.modelId > b.modelId ? 1 : 0));

  const source = 'oauth_api';
  const windows = [
    ['Pro', /pro/i], ['Flash', /^(?!.*flash-lite).*flash/i], ['Flash Lite', /flash-lite/i],
  ] as const;
  const grouped = windows.flatMap(([label, match]) => {
    const bucket = buckets.find(item => match.test(item.modelId));
    return bucket ? quotaWindow({label, usedPercent:(1 - bucket.fraction) * 100, resetAt:bucket.resetAt,
      minutes:1440, modelId:bucket.modelId, source, now}) : [];
  });
  const plan = paidTier ?? (tier === 'free-tier' ? organization ? 'Workspace' : 'Free' :
    tier === 'standard-tier' ? 'Paid' : tier === 'legacy-tier' ? 'Legacy' : str(object(assist.currentTier).name) ??
    (tier === 'Workspace' || tier === 'Google One AI Pro' ? tier : undefined));
  return {source, sourceLabel:'oauth-api', windows:grouped, identity:{accountEmail, organization, plan, loginMethod:'Gemini CLI OAuth'},
    ...(grouped.length ? {} : {error: consumerUnsupported && tier !== 'standard-tier' ? geminiDeprecation : 'Gemini returned no supported quota buckets'})};
}

export async function codex(context: ProbeContext): Promise<ProbeResult> {
  const {env, userHome, now, sensitive} = context;
  const values = await credentials(context, [codexCredentialPath(env, userHome)]);
  const tokens = object(values.tokens ?? values);
  const access = str(tokens.access_token ?? tokens.accessToken);
  if (!access) throw new ProbeError('Not logged in to Codex CLI. Run codex login.');
  const idToken = str(tokens.id_token);
  for (const token of [access, idToken, str(tokens.refresh_token)]) if (token) sensitive.add(token);
  const claims = jwtClaims(idToken);
  const auth = object(claims['https://api.openai.com/auth']);
  const accountId = str(tokens.account_id ?? tokens.accountId ?? values.account_id ?? auth.chatgpt_account_id);
  const response = await context.request(endpoint(context, 'https://chatgpt.com/backend-api/wham/usage', env.CODEX_USAGE_URL),
    {headers:{...bearer(access), ...(accountId ? {'ChatGPT-Account-Id':accountId} : {})}});
  const data = responseObject(response, 'Codex OAuth credentials are invalid or expired. Run codex login again.');
  const source = 'oauth_api';
  const rate = object(data.rate_limit);
  const windows = ([['Session (5h)', 300, rate.primary_window], ['Weekly', 10080, rate.secondary_window]] as const)
    .flatMap(([label, minutes, value]) => {
      const window = object(value);
      const seconds = number(window.reset_after_seconds);
      const relative = seconds === undefined ? NaN : now + Math.round(seconds * 1000);
      const resetAt = epoch(window.reset_at ?? window.resets_at) ?? (Number.isSafeInteger(relative) ? relative : undefined);
      return quotaWindow({label, minutes, resetAt, usedPercent:number(window.used_percent), source, now});
    });
  const credit = object(data.credits);
  const credits = Object.keys(credit).length ? {
    remaining:number(credit.balance) ?? (credit.has_credits === false ? 0 : undefined),
    unlimited:flag(credit.unlimited), unit:'credits',
  } : undefined;
  return {source, sourceLabel:'oauth-api', windows, credits, identity:{
    accountEmail:str(claims.email), plan:str(data.plan_type), loginMethod:'Codex CLI OAuth',
  }};
}

export async function claude(context: ProbeContext): Promise<ProbeResult> {
  const {env, userHome, now, sensitive} = context;
  const values = await credentials(context, [claudeCredentialPath(env, userHome)]);
  const tokens = object(values.claudeAiOauth ?? values);
  const access = str(tokens.accessToken ?? tokens.access_token);
  if (!access) throw new ProbeError('Not logged in to Claude CLI. Run claude and sign in.');
  for (const token of [access, str(tokens.refreshToken ?? tokens.refresh_token)]) if (token) sensitive.add(token);
  const response = await context.request(endpoint(context, 'https://api.anthropic.com/api/oauth/usage', env.CLAUDE_USAGE_URL), {
    headers:{...bearer(access), 'anthropic-beta':'oauth-2025-04-20', Accept:'application/json'},
  });
  const data = responseObject(response, 'Claude OAuth credentials are invalid or expired. Sign in again with Claude CLI.');
  const source = 'oauth_api';
  const windows = ([
    ['five_hour', 'Session (5h)', 300], ['seven_day', 'Weekly', 10080],
    ['seven_day_opus', 'Opus', 10080], ['seven_day_sonnet', 'Sonnet', 10080],
  ] as const).flatMap(([key, label, minutes]) => {
    const window = object(data[key]);
    return quotaWindow({label, minutes, usedPercent:number(window.utilization), resetAt:epoch(window.resets_at), source, now});
  });
  const extra = object(data.extra_usage);
  const limit = number(extra.monthly_limit), used = number(extra.used_credits);
  const credits = extra.is_enabled === true || extra.is_enabled === undefined && Object.keys(extra).length ? {
    limit:limit === undefined ? undefined : limit / 100,
    remaining:limit === undefined || used === undefined ? undefined : Math.max(0, limit - used) / 100,
    unit:str(extra.currency) ?? 'USD',
  } : undefined;
  const utilization = number(extra.utilization) ?? (limit && used !== undefined ? used / limit * 100 : undefined);
  if (credits) windows.push(...quotaWindow({label:'Extra usage', minutes:43200, kind:'billing_period', usedPercent:utilization,
    resetAt:epoch(extra.resets_at), source, now}));
  return {source, sourceLabel:'oauth-api', windows, credits, identity:{
    plan:str(tokens.subscriptionType ?? data.plan), accountEmail:str(data.email), loginMethod:'Claude CLI OAuth',
  }};
}
