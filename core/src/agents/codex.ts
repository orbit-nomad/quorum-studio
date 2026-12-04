import { spawn, execFile } from 'node:child_process';
import { createInterface } from 'node:readline';
import { promisify } from 'node:util';
import { readFile } from 'node:fs/promises';
import type { AgentAdapter, AgentEventSink, AgentRunRequest, AgentRunResult } from './adapter.ts';
import { usageFrom } from './adapter.ts';
import type { ClientRequest } from './codex-protocol/ClientRequest.ts';
import type { ClientNotification } from './codex-protocol/ClientNotification.ts';
import type { ServerRequest } from './codex-protocol/ServerRequest.ts';
import type { GetAccountRateLimitsResponse } from './codex-protocol/v2/GetAccountRateLimitsResponse.ts';
import type { RateLimitSnapshot } from './codex-protocol/v2/RateLimitSnapshot.ts';
import type { ThreadTokenUsageUpdatedNotification } from './codex-protocol/v2/ThreadTokenUsageUpdatedNotification.ts';
import type { TurnCompletedNotification } from './codex-protocol/v2/TurnCompletedNotification.ts';
import type { JsonValue as CodexJson } from './codex-protocol/serde_json/JsonValue.ts';
import type { QuotaWindow,UsageTotals } from '../protocol/index.ts';

type Method='initialize'|'thread/start'|'thread/resume'|'turn/start'|'turn/steer'|'turn/interrupt'|'account/rateLimits/read';
type Params<M extends Method>=Extract<ClientRequest,{method:M}>['params'];
const initialized={method:'initialized'} satisfies ClientNotification;
const approvalMethods=['item/commandExecution/requestApproval','item/fileChange/requestApproval'] satisfies ServerRequest['method'][];
const identity={clientInfo:{name:'quorumd',title:'Quorum Studio',version:'0.1.0'},capabilities:null} satisfies Params<'initialize'>;

export function codexWindows(raw: GetAccountRateLimitsResponse | RateLimitSnapshot): QuotaWindow[] {
  const snapshot = 'rateLimits' in raw ? raw.rateLimits : raw;
  return [snapshot?.primary,snapshot?.secondary].flatMap(window => {
    if (!window || !Number.isFinite(window.usedPercent)) return [];
    const reset = window.resetsAt;
    return [{ window:window.windowDurationMins===300 ? '5h' : window.windowDurationMins===10080 ? '7d' : 'custom',usedPercent:Math.max(0,Math.min(100,window.usedPercent)),
      source:'cli_status',...(typeof reset === 'number' ? { resetAt:reset < 1e12 ? reset*1000 : reset } : {}) }];
  });
}

export class CodexAdapter implements AgentAdapter {
  readonly kind = 'codex_app_server';
  #command: string;
  #args:string[];
  #turns = new Map<string,(text: string) => Promise<void>>();

  constructor(command='codex',args:string[] = []) { this.#command=command;this.#args=args; }
  async available() {
    try {
      const {stdout} = await promisify(execFile)(this.#command,['--version'],{timeout:5000});
      return {ok:true,version:stdout.trim()};
    } catch (error) { return {ok:false,reason:(error as NodeJS.ErrnoException).code === 'ENOENT' ? 'binary_missing' : 'probe_failed'}; }
  }

  async steer(sessionId: string,text: string): Promise<void> {
    const steer = this.#turns.get(sessionId);
    if (!steer) throw new Error('No active Codex turn');
    await steer(text);
  }

  async #connect(cwd: string,env: NodeJS.ProcessEnv,overrides: string[], handle: (event: any, send: (event: object) => void) => void,log?:(text:string)=>void) {
    const child = spawn(this.#command,['app-server',...this.#args,...overrides],{cwd,env,detached:true});
    const lines = createInterface({input:child.stdout});
    const pending = new Map<number,{ resolve: (value:any) => void; reject: (reason:unknown) => void }>();
    let sequence=0, stopped=false;
    const send=(event: object) => { if (!stopped && child.stdin.writable) child.stdin.write(JSON.stringify(event)+'\n'); };
    const request=<M extends Method>(method:M,...args:undefined extends Params<M> ? [params?:Params<M>] : [params:Params<M>]):Promise<any> => new Promise((resolve,reject) => {
      if (stopped) { reject(new Error('Codex app-server stopped')); return; }
      const id=++sequence;
      pending.set(id,{resolve,reject});
      const [params]=args;
      send({id,method,...(params ? {params} : {})});
    });
    const done=new Promise<void>(resolve => {
      child.once('error',() => {});
      child.once('close',() => {
        stopped=true;
        for (const promise of pending.values()) promise.reject(new Error('Codex app-server stopped'));
        pending.clear();
        resolve();
      });
    });
    if(log)child.stderr.on('data',(data:Buffer)=>log(data.toString()));
    else child.stderr.resume();
    child.stdin.on('error',() => {});
    lines.on('line',line => {
      let event: any;
      try { event=JSON.parse(line); } catch { log?.(line); return; }
      if (!event || typeof event !== 'object') return;
      if (event.method) handle(event,send);
      else {
        const promise=pending.get(event.id);
        if (promise) {
          pending.delete(event.id);
          if (event.error) promise.reject(new Error(String(event.error.message ?? 'Codex RPC failed')));
          else promise.resolve(event.result);
        }
      }
    });
    const kill=(signal: NodeJS.Signals) => { if (!stopped && child.pid) try { process.kill(-child.pid,signal); } catch {} };
    return {request,send,done,kill,pid:child.pid,close:() => { lines.close(); child.stdin.end(); kill('SIGTERM'); } };
  }

  async limits(env: NodeJS.ProcessEnv): Promise<QuotaWindow[]> {
    const rpc=await this.#connect(process.cwd(),{...process.env,...env},[],()=>{});
    const timer=setTimeout(() => rpc.kill('SIGKILL'),5000);
    try {
      await rpc.request('initialize',identity);
      rpc.send(initialized);
      return codexWindows(await rpc.request('account/rateLimits/read'));
    } finally { clearTimeout(timer); rpc.close(); }
  }

  async run(req: AgentRunRequest,sink: AgentEventSink,signal: AbortSignal): Promise<AgentRunResult> {
    const overrides: string[] = [];
    const env={...process.env,...req.account?.env,...req.env};
    if (req.mcpConfigPath) {
      const { mcpServers:{quorum} }=JSON.parse(await readFile(req.mcpConfigPath,'utf8')) as {mcpServers:{quorum:{command:string;args:string[];env:Record<string,string>}}};
      for (const [key,value] of Object.entries(quorum)) {
        if (key==='env') {
          const variables=value as Record<string,string>;
          Object.assign(env,variables);
          overrides.push('-c','mcp_servers.quorum.env_vars='+JSON.stringify(Object.keys(variables)));
        } else overrides.push('-c','mcp_servers.quorum.'+key+'='+JSON.stringify(value));
      }
    }
    if (signal.aborted) return { status:'interrupted',finalText:'' };
    let finalText='', threadId='',turnId='',latestUsage:UsageTotals|undefined;
    let terminal: (status:string) => void = () => {};
    const completed=new Promise<string>(resolve => { terminal=resolve; });
    const rpc=await this.#connect(req.cwd,env,overrides,(event,send) => {
      const params=event.params ?? {};
      if (event.id !== undefined) {
        if (approvalMethods.some(method=>event.method===method)) {
          void sink.requestApproval({kind:event.method.includes('command') ? 'command':'file_change',risk:'high',title:'Codex permission request',summary:String(params.command ?? params.reason ?? 'Allow this change?').slice(0,140),
            files:[],provenance:'agent',allowAlways:false,allowGrantIterations:false}).then(decision => send({id:event.id,result:{decision:decision==='deny' ? 'decline':'accept'}}),() => send({id:event.id,result:{decision:'decline'}}));
        } else send({id:event.id,error:{code:-32601,message:'Method not supported'}});
        return;
      }
      switch (event.method) {
        case 'item/agentMessage/delta': finalText+=params.delta ?? ''; sink.delta('text',params.delta ?? ''); break;
        case 'item/reasoning/summaryTextDelta':
        case 'item/reasoning/textDelta': sink.delta('reasoning',params.delta ?? ''); break;
        case 'item/commandExecution/outputDelta': sink.delta('tool_result',params.delta ?? ''); break;
        case 'thread/tokenUsage/updated': {
          const usage=(params as ThreadTokenUsageUpdatedNotification).tokenUsage;
          if(usage?.last)latestUsage=usageFrom(usage.last);
          break;
        }
        case 'account/rateLimits/updated': {
          const windows=codexWindows(params);
          sink.rateLimit(windows);
          if (params.rateLimits?.rateLimitReachedType || windows.some(window => window.usedPercent>=100)) sink.exhaustion('app_server_rate_limit',windows.find(window=>window.usedPercent>=100)?.resetAt);
          break;
        }
        case 'turn/completed': terminal((params as TurnCompletedNotification).turn?.status ?? 'failed'); break;
      }
    },sink.log);
    if(rpc.pid)req.onProcess?.(rpc.pid);
    let term: NodeJS.Timeout | undefined, kill: NodeJS.Timeout | undefined;
    const abort=() => {
      if (turnId) void rpc.request('turn/interrupt',{threadId,turnId}).catch(()=>{});
      else rpc.kill('SIGTERM');
      term=setTimeout(() => rpc.kill('SIGTERM'),10000);
      kill=setTimeout(() => rpc.kill('SIGKILL'),14500);
    };
    signal.addEventListener('abort',abort,{once:true});
    if (signal.aborted) abort();
    try {
      await rpc.request('initialize',identity);
      rpc.send(initialized);
      const threadParams={cwd:req.cwd,model:req.model,sandbox:req.access==='write' ? 'workspace-write':'read-only',approvalPolicy:'on-request',developerInstructions:req.systemPrompt} satisfies Params<'thread/start'>;
      const thread=req.resumeRef ? await rpc.request('thread/resume',{threadId:req.resumeRef,excludeTurns:true,...threadParams}):await rpc.request('thread/start',threadParams);
      threadId=String(thread.thread.id);
      sink.nativeRef(threadId);
      const turn=await rpc.request('turn/start',{threadId,input:[{type:'text',text:req.userPrompt,text_elements:[]}],...(req.reasoningEffort ? {effort:req.reasoningEffort} : {}),...(req.outputSchema ? {outputSchema:req.outputSchema as CodexJson} : {})});
      turnId=String(turn.turn.id);
      this.#turns.set(req.sessionId,async text => { await rpc.request('turn/steer',{threadId,expectedTurnId:turnId,input:[{type:'text',text,text_elements:[]}]}); });
      if (signal.aborted) void rpc.request('turn/interrupt',{threadId,turnId}).catch(()=>{});
      const status=await Promise.race([completed,rpc.done.then(()=>'failed')]);
      if(latestUsage)sink.usage(latestUsage);
      return status==='completed' ? {status:'completed',finalText} : status==='interrupted' || signal.aborted ? {status:'interrupted',finalText} : {status:'failed',finalText,errorCode:'E_ADAPTER_CRASH'};
    } catch (error) {
      const message=String((error as Error).message);
      if (/usage limit|quota exhausted|insufficient.quota/i.test(message)) { sink.exhaustion('app_server_rate_limit'); return {status:'failed',finalText,errorCode:'E_QUOTA_EXHAUSTED'}; }
      return signal.aborted ? {status:'interrupted',finalText} : {status:'failed',finalText,errorCode:/model.*(not found|unsupported)/i.test(message) ? 'E_MODEL_NOT_FOUND' : /auth|login/i.test(message) ? 'E_AUTH' : 'E_ADAPTER_CRASH'};
    } finally {
      signal.removeEventListener('abort',abort);
      clearTimeout(term); clearTimeout(kill);
      this.#turns.delete(req.sessionId);
      rpc.close();
      const hardKill=setTimeout(() => rpc.kill('SIGKILL'),1000);
      await rpc.done;
      clearTimeout(hardKill);
    }
  }
}
