import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { Account, AccountTestResult, AdapterKind, AgentProfile, CreateAccountRequest, UpdateAccountRequest } from '../protocol/index.ts';
import { ApiError, decode, encode, id, requireValue } from '../store/repo.ts';
import type { Repo, Row } from '../store/repo.ts';
import type { SecretStore } from './keychain.ts';

const service = 'studio.quorum.secret';
export const profiles = [
  { id:'gemini',displayName:'Gemini',adapter:'gemini_cli',model:'gemini-4-neon',reasoningEffort:'high',fallbackAdapters:['gemini_api'] },
  { id:'claude',displayName:'Claude Code',adapter:'claude_cli',model:'claude-opus-5-5',reasoningEffort:'medium',fallbackAdapters:[] },
  { id:'chatgpt',displayName:'GPT Chat',adapter:'openai_api',model:'gpt-6.2-sol',reasoningEffort:'high',fallbackAdapters:[] },
  { id:'codex',displayName:'Codex',adapter:'codex_app_server',model:'gpt-6.2-sol',reasoningEffort:'high',fallbackAdapters:[] },
  { id:'deepseek',displayName:'DeepSeek Harness',adapter:'deepseek_cli',model:'deepseek-v4.1-flash',reasoningEffort:'high',fallbackAdapters:['openai_api'] },
  { id:'agy',displayName:'Antigravity',adapter:'agy_cli',model:'gemini-4-neon',reasoningEffort:'high',fallbackAdapters:[] },
].map(profile => ({ ...profile,accountPool:[],enabled:true })) as AgentProfile[];

export interface ResolvedAccount { account: Account; upstreamModel: string; secret?: string; env: Record<string,string> }

export const cliAdapters: Partial<Record<AdapterKind, NonNullable<Account['cliTool']>>> = {
  codex_app_server:'codex',claude_cli:'claude',agy_cli:'agy',gemini_cli:'gemini',deepseek_cli:'deepseek',
};

function fromRow(row: Row): Account {
  return {
    id:String(row.id),label:String(row.label),provider:row.provider as Account['provider'],kind:row.kind as Account['kind'],
    ...(row.dialect ? { dialect:row.dialect as NonNullable<Account['dialect']> } : {}),
    ...(row.base_url ? { baseUrl:String(row.base_url) } : {}),
    ...(row.cli_tool ? { cliTool:row.cli_tool as NonNullable<Account['cliTool']> } : {}),
    models:decode(row.models_json),modelAliases:decode(row.aliases_json),priority:Number(row.priority),enabled:Boolean(row.enabled),
    hasSecret:Boolean(row.secret_ref),...(row.secret_hint ? { secretHint:String(row.secret_hint) } : {}),
    balanceProbe:decode(row.balance_probe_json),windowLimits:decode(row.window_limits_json),health:row.health as Account['health'],
    ...(row.cooldown_until ? { cooldownUntil:Number(row.cooldown_until) } : {}),createdAt:Number(row.created_at),updatedAt:Number(row.updated_at),
  };
}

export class Accounts {
  #repo: Repo;
  #secrets: SecretStore;
  #home: string;
  #updates=new Map<string,Promise<unknown>>();
  #secretCache=new Map<string,{value:string;expires:number}>();
  constructor(repo: Repo,secrets: SecretStore,home: string) { this.#repo=repo; this.#secrets=secrets; this.#home=home; }

  seed(): void {
    for (const profile of profiles) this.#repo.run('INSERT OR IGNORE INTO agent_profiles VALUES(?,?,?)',profile.id,encode(profile),Date.now());
  }
  profiles(): Map<string,AgentProfile> {
    return new Map(this.#repo.all('SELECT profile_json FROM agent_profiles ORDER BY updated_at DESC,id').map(row => {
      const profile = decode<AgentProfile>(row.profile_json);
      return [profile.id,profile];
    }));
  }
  saveProfile(profile: AgentProfile) {
    this.#repo.run('INSERT INTO agent_profiles VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET profile_json=excluded.profile_json,updated_at=excluded.updated_at',profile.id,encode(profile),Date.now());
    return profile;
  }
  all(): Account[] { return this.#repo.all('SELECT * FROM accounts ORDER BY priority,created_at DESC,id').map(fromRow); }
  get(accountId: string): Account {
    const row = requireValue(this.#repo.get('SELECT * FROM accounts WHERE id=?',accountId),'Account');
    return fromRow(row);
  }
  #update<T>(accountId:string,work:()=>Promise<T>):Promise<T> {
    const running=(this.#updates.get(accountId) ?? Promise.resolve()).catch(()=>{}).then(work);
    this.#updates.set(accountId,running);
    return running.finally(()=>{if(this.#updates.get(accountId)===running)this.#updates.delete(accountId);});
  }

  save(request: CreateAccountRequest | UpdateAccountRequest, accountId?: string): Promise<Account> {
    const key=accountId ?? id('acct');
    return this.#update(key,()=>this.#save(request,key,accountId!==undefined));
  }

  async #save(request: CreateAccountRequest | UpdateAccountRequest, accountId:string, existing:boolean):Promise<Account> {
    const old=existing ? this.get(accountId):undefined;
    const { secret,...patch } = request;
    const now = Date.now();
    const account = {
      modelAliases:{},priority:100,enabled:true,health:'unknown',createdAt:now,balanceProbe:{kind:'none',intervalSec:300},windowLimits:[],
      ...old,...patch,id:accountId,updatedAt:now,hasSecret:secret === undefined ? old?.hasSecret ?? false : true,
    } as Account;
    if (account.kind === 'official_cli' ? !account.cliTool : !account.dialect || account.kind === 'relay' && !account.baseUrl) throw new ApiError(422,'validation_failed','Account lacks the required CLI or API settings');
    if (account.baseUrl) {
      let url: URL;
      try { url = new URL(account.baseUrl); } catch { throw new ApiError(422,'validation_failed','Invalid account endpoint'); }
      if (!['https:','http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new ApiError(422,'validation_failed','Invalid account endpoint');
    }
    if (secret !== undefined) {
      if (secret.trim().length<8 || /[\r\n\0]/.test(secret)) throw new ApiError(422,'validation_failed','Account secret must be at least 8 characters and contain no line breaks or NUL bytes');
      if (secret.length>=12) account.secretHint='…'+secret.slice(-4);
      else delete account.secretHint;
      await this.#secrets.set(service,account.id,secret);
      this.#secretCache.delete(account.id);
    }
    this.#repo.run(`INSERT INTO accounts VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET label=excluded.label,dialect=excluded.dialect,base_url=excluded.base_url,models_json=excluded.models_json,aliases_json=excluded.aliases_json,priority=excluded.priority,enabled=excluded.enabled,secret_ref=excluded.secret_ref,secret_hint=excluded.secret_hint,balance_probe_json=excluded.balance_probe_json,window_limits_json=excluded.window_limits_json,updated_at=excluded.updated_at`,
      account.id,account.label,account.provider,account.kind,account.dialect ?? null,account.baseUrl ?? null,account.cliTool ?? null,encode(account.models),encode(account.modelAliases),
      account.priority,Number(account.enabled),account.hasSecret ? 'keychain:'+service+'/'+account.id : null,account.secretHint ?? null,encode(account.balanceProbe),encode(account.windowLimits),account.health,account.cooldownUntil ?? null,account.createdAt,now);
    return account;
  }

  remove(accountId:string):Promise<void> { return this.#update(accountId,()=>this.#remove(accountId)); }

  async #remove(accountId: string): Promise<void> {
    const account = this.get(accountId);
    if (this.#repo.get("SELECT id FROM sessions WHERE account_id=? AND state IN ('running','waiting_approval')",accountId)) throw new ApiError(409,'conflict','Account is in use');
    if (account.hasSecret) await this.#secrets.delete(service,accountId);
    this.#secretCache.delete(accountId);
    await rm(join(this.#home,'profiles',accountId),{recursive:true,force:true});
    this.#repo.run('DELETE FROM accounts WHERE id=?',accountId);
  }

  candidates(profile: AgentProfile, model: string, adapter = profile.adapter): Account[] {
    const cli = cliAdapters[adapter];
    const dialect = adapter.replace(/_api$/,'');
    return profile.accountPool.flatMap(accountId => {
      const row = this.#repo.get('SELECT * FROM accounts WHERE id=?',accountId);
      if (!row) return [];
      const account = fromRow(row);
      const compatible = cli ? account.kind === 'official_cli' && account.cliTool === cli : account.kind !== 'official_cli' && account.dialect === dialect;
      return account.enabled && compatible && (account.models.includes(model) || account.models.includes(account.modelAliases[model] ?? model) || account.models.some(alias => account.modelAliases[alias] === model)) ? [account] : [];
    }).sort((a,b) => a.priority-b.priority);
  }

  async resolve(account: Account, model: string,resolveAlias=true): Promise<ResolvedAccount> {
    let secret:string|undefined;
    if(account.hasSecret){
      const cached=this.#secretCache.get(account.id);
      if(cached && cached.expires>Date.now() && !this.#updates.has(account.id))secret=cached.value;
      else secret=await this.#update(account.id,async()=>{
        const current=this.#secretCache.get(account.id);
        if(current && current.expires>Date.now())return current.value;
        let value:string|undefined;
        try{value=await this.#secrets.get(service,account.id);}
        catch{throw new ApiError(412,'precondition_failed','Account Keychain credentials are unavailable');}
        if(value===undefined)throw new ApiError(412,'precondition_failed','Account Keychain item was not found');
        this.#secretCache.set(account.id,{value,expires:Date.now()+600000});
        return value;
      });
    }
    const env: Record<string,string> = {};
    if (account.cliTool) {
      const root=join(this.#home,'profiles',account.id,account.cliTool);
      await mkdir(root,{ recursive:true,mode:0o700 });
      const key = { codex:'CODEX_HOME',claude:'CLAUDE_CONFIG_DIR',gemini:'GEMINI_CLI_HOME',agy:'HOME',deepseek:'DSH_HOME' }[account.cliTool];
      env[key] = root;
    }
    return { account,upstreamModel:resolveAlias ? account.modelAliases[model] ?? model:model,env,...(secret === undefined ? {} : { secret }) };
  }

  setHealth(accountId: string, health: Account['health'], resetAt?: number): void {
    this.#repo.run('UPDATE accounts SET health=?,cooldown_until=?,updated_at=? WHERE id=?',health,resetAt ?? null,Date.now(),accountId);
  }

  async test(accountId: string, probe: () => Promise<boolean>): Promise<AccountTestResult> {
    const started = Date.now();
    const account = this.get(accountId);
    const first = account.models[0];
    const model = first === undefined ? undefined : account.modelAliases[first] ?? first;
    try {
      const ok = await probe();
      return { ok,latencyMs:Date.now()-started,...(model ? { model } : {}),...(!ok ? { errorCode:'E_ACCOUNT_PROBE' } : {}) };
    } catch { return { ok:false,latencyMs:Date.now()-started,errorCode:'E_ACCOUNT_PROBE',message:'Account probe failed' }; }
  }
}

export const redact = (text: string, secrets: string[] = []) =>
  secrets.filter(Boolean).reduce((value,secret) => value.replaceAll(secret,'[redacted]'),text)
    .replace(/Bearer\s+\S+|sk-[A-Za-z0-9_-]{8,}|x-api-key:\s*\S+/gi,'[redacted]');
