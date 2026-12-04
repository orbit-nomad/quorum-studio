import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { toolCatalog, toolInputs } from '../protocol/index.ts';
import type { Approval, ApprovalDecision, DeviceScope, JsonValue, ResolveApprovalRequest, ToolInvokeRequest, ToolInvokeResponse, ToolName, Workspace } from '../protocol/index.ts';
import { ApiError, canonical, decode, digest, encode, id, requireValue } from '../store/repo.ts';
import type { Repo } from '../store/repo.ts';

type Context = ToolInvokeRequest['context'];
export interface RunBinding extends Context { v: 1; nodeRunId: string; tools: ToolName[]; expiresAt: number }
export interface Caller { id: string; name: string; scope: DeviceScope | 'mcp' | 'bridge'; binding?: RunBinding; local?: boolean }

export function equalSecret(left: string,right: string): boolean {
  const a=Buffer.from(left), b=Buffer.from(right);
  return a.length===b.length && timingSafeEqual(a,b);
}

export class RunTokens {
  #secret=randomBytes(32);
  #active=new Map<string,{binding:RunBinding;controller:AbortController}>();
  #sign(payload: string) { return createHmac('sha256',this.#secret).update(payload).digest('base64url'); }
  issue(binding: Omit<RunBinding,'v'>): string {
    const entry: RunBinding={ v:1,...binding };
    const payload=Buffer.from(encode(entry)).toString('base64url');
    this.revoke(entry.nodeRunId);
    this.#active.set(entry.nodeRunId,{binding:entry,controller:new AbortController()});
    return payload+'.'+this.#sign(payload);
  }
  revoke(runId: string) { this.#active.get(runId)?.controller.abort(); this.#active.delete(runId); }
  signal(runId:string):AbortSignal|undefined { return this.#active.get(runId)?.controller.signal; }
  verify(token: string): RunBinding | undefined {
    const parts=token.split('.');
    if (parts.length!==2 || !parts[0] || !parts[1] || !equalSecret(this.#sign(parts[0]),parts[1])) return;
    const binding=JSON.parse(Buffer.from(parts[0],'base64url').toString()) as RunBinding;
    const current=this.#active.get(binding.nodeRunId);
    if (current && binding.expiresAt>Date.now() && canonical(binding)===canonical(current.binding)) return binding;
  }
}

interface ApprovalResult { approval: Approval; grantIterations?: number }
export class Approvals {
  #repo: Repo;
  #pending=new Map<string,(result: ApprovalResult) => void>();
  constructor(repo: Repo) { this.#repo=repo; }
  get(approvalId: string): Approval {
    const row=requireValue(this.#repo.get('SELECT body_json FROM approvals WHERE id=?',approvalId),'Approval');
    return decode(row.body_json);
  }
  list(state?:'pending'|'resolved'):Approval[] {
    const filter=state==='pending' ? " WHERE state='pending'" : state==='resolved' ? " WHERE state<>'pending'" : '';
    return this.#repo.all('SELECT body_json FROM approvals'+filter+' ORDER BY requested_at DESC,id').map(row=>decode(row.body_json));
  }
  async ask(request: Omit<Approval,'id'|'state'|'requestedAt'>,signal: AbortSignal,timeoutSec=900): Promise<ApprovalResult> {
    signal.throwIfAborted();
    const requestedAt=Date.now();
    const approval: Approval={...request,id:id('apr'),state:'pending',requestedAt,expiresAt:requestedAt+timeoutSec*1000};
    return new Promise(resolve => {
      const finish=(result: ApprovalResult) => {
        clearTimeout(timer);
        signal.removeEventListener('abort',abort);
        this.#pending.delete(approval.id);
        resolve(result);
      };
      const settle=(state: 'cancelled'|'expired') => {
        const updated: Approval={...approval,state,resolvedAt:Date.now()};
        this.#repo.writeApproval(updated);
        finish({approval:updated});
      };
      const abort=()=>settle('cancelled');
      const timer=setTimeout(()=>settle('expired'),timeoutSec*1000);
      this.#pending.set(approval.id,finish);
      signal.addEventListener('abort',abort,{once:true});
      try { this.#repo.writeApproval(approval); }
      catch (error) { clearTimeout(timer); signal.removeEventListener('abort',abort); this.#pending.delete(approval.id); throw error; }
    });
  }
  resolve(approvalId: string,request: ResolveApprovalRequest,caller: Caller): Approval {
    const resolved=this.#repo.transaction(() => {
      const row=requireValue(this.#repo.get('SELECT body_json,idempotency_key FROM approvals WHERE id=?',approvalId),'Approval');
      const approval=decode<Approval>(row.body_json);
      const key=caller.id+':'+request.idempotencyKey+'|'+digest(canonical(request));
      if (approval.state!=='pending') {
        if (row.idempotency_key===key && approval.decision===request.decision && approval.note===request.note) return approval;
        throw new ApiError(409,'conflict','Approval already resolved',{ approval:JSON.parse(encode(approval)) });
      }
      if (request.decision==='always_allow' && (!approval.allowAlways || caller.scope!=='full') ||
          request.grantIterations !== undefined && (!approval.allowGrantIterations || caller.scope!=='full' || request.decision!=='allow_once')) throw new ApiError(403,'forbidden','Decision is not offered');
      const updated: Approval={...approval,state:request.decision==='deny' ? 'denied':'allowed',decision:request.decision,resolvedAt:Date.now(),
        resolvedBy:{deviceId:caller.id,deviceName:caller.name},...(request.note === undefined ? {} : {note:request.note})};
      this.#repo.writeApproval(updated,key);
      if (request.decision==='always_allow' && approval.tool) this.#repo.run(`INSERT INTO policy_rules(tool,workspace_id,agent_id,provenance,decision,created_at)
        VALUES(?,?,?,?,'allow',?) ON CONFLICT DO UPDATE SET decision=excluded.decision,created_at=excluded.created_at`,
        approval.tool,approval.workspaceId ?? null,approval.agentId ?? null,approval.provenance,Date.now());
      return updated;
    });
    this.#pending.get(approvalId)?.({ approval:resolved,...(request.grantIterations === undefined ? {} : {grantIterations:request.grantIterations}) });
    return resolved;
  }
}

export interface Invocation { request: ToolInvokeRequest; caller: Caller; workspace?: Workspace; signal: AbortSignal }
export type ToolExecutor = (invocation: Invocation) => Promise<JsonValue>;
export class Tools {
  #repo: Repo;
  #approvals: Approvals;
  #workspace: (key: string) => Workspace;
  #execute: ToolExecutor;
  #waiting:(binding:RunBinding,active:boolean)=>void;
  #pending = new Map<string,Promise<ToolInvokeResponse>>();
  constructor(repo: Repo,approvals: Approvals,workspace: (key: string) => Workspace,execute: ToolExecutor,waiting:(binding:RunBinding,active:boolean)=>void=()=>{}) {
    this.#repo=repo; this.#approvals=approvals; this.#workspace=workspace; this.#execute=execute;this.#waiting=waiting;
  }
  list(caller: Caller) {
    return toolCatalog.filter(tool => caller.scope==='mcp' ? caller.binding?.tools.includes(tool.name) : caller.scope==='bridge' || !tool.name.startsWith('quorum_bridge_'));
  }
  async invoke(input: ToolInvokeRequest,caller: Caller,signal: AbortSignal): Promise<ToolInvokeResponse> {
    if (!['full','mcp','bridge'].includes(caller.scope)) throw new ApiError(403,'forbidden','Tool scope required');
    const { binding }=caller;
    if (caller.scope==='mcp') {
      const context={...input.context};
      if (!binding || !binding.tools.includes(input.tool) || (['taskId','nodeRunId','sessionId','workspaceId'] as const).some(key=>context[key]!==binding[key])) {
        throw new ApiError(403,'forbidden','Tool invocation is outside the active run binding');
      }
    }
    const args=toolInputs[input.tool].safeParse(input.args);
    if (!args.success) throw new ApiError(422,'validation_failed','Invalid tool arguments',{issues:args.error.issues.map(issue=>({path:issue.path.map(String),message:issue.message}))});
    const explicit='workspaceId' in args.data ? args.data.workspaceId : undefined;
    const workspaceId=binding?.workspaceId ?? input.context.workspaceId ?? explicit;
    if (explicit && explicit!==workspaceId || caller.scope==='mcp' && workspaceId!==binding?.workspaceId) throw new ApiError(403,'forbidden','Cross-workspace tool invocation');
    const workspace=workspaceId ? this.#workspace(workspaceId) : undefined;
    const provenance=caller.scope==='bridge' ? 'chatgpt_bridge' : caller.scope==='mcp' ? 'mcp' : 'user';
    const request: ToolInvokeRequest={...input,provenance,args:input.args,context:{...input.context,...(workspaceId ? {workspaceId} : {})}};
    const bridgeOnly=input.tool.startsWith('quorum_bridge_');
    if (bridgeOnly && caller.scope!=='bridge') throw new ApiError(403,'forbidden','Bridge-only tool');
    const descriptor=toolCatalog.find(tool=>tool.name===input.tool)!;
    const writes=descriptor.writes && !(input.tool==='quorum_run_codex' && input.args.mode==='read');
    const holder=workspace?.lock.holder;
    if (input.tool==='quorum_run_codex' && writes && caller.scope==='mcp' && holder?.id!==binding?.nodeRunId) throw new ApiError(403,'forbidden','Caller does not hold the write lock');
    const agent=binding && this.#repo.get('SELECT agent_id FROM node_runs WHERE id=?',binding.nodeRunId)?.agent_id;
    const agentId=typeof agent==='string' ? agent:undefined;
    const rule=this.#repo.get('SELECT decision FROM policy_rules WHERE tool=? AND workspace_id IS ? AND provenance=? AND (agent_id IS NULL OR agent_id=?) ORDER BY agent_id IS NULL,id DESC LIMIT 1',
      input.tool,workspaceId ?? null,provenance,agentId ?? null);
    let policy=rule?.decision ?? workspace?.policy.tools[input.tool] ?? (input.tool==='quorum_run_codex' && writes && (!binding || holder?.id!==binding.nodeRunId) ? 'ask' : descriptor.defaultPolicy);
    if (workspace && !workspace.policy.allowNetwork && (input.tool==='quorum_search_papers' || input.tool==='quorum_run_experiment' && input.args.runtime && typeof input.args.runtime==='object' && !Array.isArray(input.args.runtime) && input.args.runtime.kind==='ssh')) policy='deny';
    if (caller.scope==='bridge') {
      const bridge=workspace?.policy.bridge ?? 'read';
      if (bridge==='deny' || writes && bridge==='read' || !bridgeOnly && !writes && !['quorum_inspect_diff','quorum_search_papers','quorum_experiment_status'].includes(input.tool)) policy='deny';
      else if (writes && bridge==='write_with_approval') policy='ask';
      else if (writes && bridge==='write') policy='allow';
    }
    if (policy==='deny') throw new ApiError(403,'forbidden','Tool policy denied this operation',{toolCode:'E_POLICY_DENIED'});
    const key=caller.id+'\0'+input.callId, hash=digest(canonical(request));
    const row=this.#repo.get('SELECT request_hash,response_json FROM tool_calls WHERE caller_id=? AND call_id=?',caller.id,input.callId);
    if (row) {
      if (row.request_hash!==hash) throw new ApiError(409,'conflict','Tool call id was reused with different arguments');
      if (row.response_json) return decode(row.response_json);
      const pending=this.#pending.get(key);
      if (pending) return pending;
      throw new ApiError(409,'conflict','Previous tool attempt was interrupted');
    }
    const started=Date.now();
    this.#repo.run('INSERT INTO tool_calls(caller_id,call_id,request_hash,tool,node_run_id,provenance,args_json,created_at) VALUES(?,?,?,?,?,?,?,?)',caller.id,input.callId,hash,input.tool,binding?.nodeRunId ?? null,provenance,'{}',started);
    const combined=AbortSignal.any([signal,AbortSignal.timeout((request.timeoutSec ?? 600)*1000)]);
    const promise=(async (): Promise<ToolInvokeResponse> => {
      let approvalId: string | undefined;
      try {
        if (policy==='ask') {
          if(binding)this.#waiting(binding,true);
          const { approval }=await this.#approvals.ask({kind:caller.scope==='bridge' ? 'bridge_write':'tool_call',risk:caller.scope==='bridge' ? 'high':writes ? 'medium':'low',
            title:input.tool,summary:'Allow '+input.tool+'?',provenance,files:[],allowAlways:caller.scope!=='bridge',allowGrantIterations:false,
            ...(agentId ? {agentId} : {}),...(workspaceId ? {workspaceId} : {}),...(request.context.taskId ? {taskId:request.context.taskId} : {}),...(request.context.sessionId ? {sessionId:request.context.sessionId} : {})},combined).finally(()=>{if(binding)this.#waiting(binding,false);});
          approvalId=approval.id;
          if (approval.state!=='allowed') throw new ApiError(403,'forbidden','Tool approval denied or expired');
        }
        combined.throwIfAborted();
        const result=await this.#execute({request,caller,...(workspace ? {workspace} : {}),signal:combined});
        return {callId:input.callId,ok:true,result,...(approvalId ? {approvalId} : {})};
      } catch (error) {
        const message=error instanceof ApiError ? error.message : combined.aborted ? 'Tool invocation interrupted':'Tool execution failed';
        return {callId:input.callId,ok:false,error:{code:error instanceof ApiError ? error.code:'E_TOOL_FAILED',message},...(approvalId ? {approvalId} : {})};
      }
    })().then(response => {
      this.#repo.run('UPDATE tool_calls SET ok=?,error_code=?,response_json=?,duration_ms=? WHERE caller_id=? AND call_id=?',Number(response.ok),response.error?.code ?? null,encode(response),Date.now()-started,caller.id,input.callId);
      return response;
    }).finally(()=>this.#pending.delete(key));
    this.#pending.set(key,promise);
    return promise;
  }
}

export function decision(approval: Approval): ApprovalDecision { return approval.decision ?? 'deny'; }
