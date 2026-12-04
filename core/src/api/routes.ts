import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';
import * as wire from '../protocol/index.ts';
import type { Accounts } from '../gateway/accounts.ts';
import type { Quotas } from '../gateway/quota.ts';
import type { Engine } from '../orchestrator/engine.ts';
import { planDeletion,validate } from '../orchestrator/dag.ts';
import { parseWorkflow,saveWorkflow,workflowDocument } from '../orchestrator/templates.ts';
import { ApiError,encode,requireValue } from '../store/repo.ts';
import type { Repo } from '../store/repo.ts';
import type { GitManager } from '../workspace/git.ts';
import type { Terminals } from '../workspace/terminal.ts';
import type { BridgeAdapter } from '../agents/bridge.ts';
import type { Approvals,Caller,Tools } from '../tools/invoke.ts';
import type { Pairing } from '../sync/pairing.ts';
import type { Route,RouteContext } from './http.ts';

interface Services {
  repo:Repo; engine:Engine; accounts:Accounts; quotas:Quotas; git:GitManager; terminals:Terminals; approvals:Approvals;
  tools:Tools; bridge:BridgeAdapter; pairing:Pairing; health:()=>wire.Health; syncStatus:()=>wire.SyncStatus;
  updateSync:(patch:wire.SyncSettingsPatch)=>Promise<wire.SyncStatus>;
  quotaProviders:(accounts:wire.Account[], force:boolean)=>Promise<wire.QuotaOverview>;
  refresh:(accountIds?:string[],includeDiscovered?:boolean)=>void;
  testAccount:(id:string)=>Promise<wire.AccountTestResult>;
}

const read:Caller['scope'][]=['full','read'];
const approve:Caller['scope'][]=['full','read','approve'];
const operations:Caller['scope'][]=['full','mcp','bridge'];
const full:Caller['scope'][]=['full'];
const bridge:Caller['scope'][]=['bridge','full'];
const approvalWrite:Caller['scope'][]=['full','approve'];
const jsonObject=z.strictObject({});
const attachments={attachments:z.array(wire.AttachmentRefSchema).default([])};
const submission=z.strictObject({yaml:z.string().optional(),definition:z.json().optional(),baseRevision:z.int().positive().optional()})
  .refine(input=>(input.yaml!==undefined)!==(input.definition!==undefined),'Provide exactly one of yaml or definition');
const relativePath=z.string().min(1);
const base64=z.base64();
const idParam=(context:RouteContext)=>context.params.id!;

function integer(query:URLSearchParams,key:string,min:number,max:number,fallback:number):number {
  const raw=query.get(key);
  const value=raw===null ? fallback : /^\d+$/.test(raw) ? Number(raw):NaN;
  if(!Number.isSafeInteger(value)||value<min||value>max)throw new ApiError(422,'validation_failed','Invalid query parameter '+key);
  return value;
}
function option<T extends string>(query:URLSearchParams,key:string,choices:readonly T[],fallback:T):T {
  const value=query.get(key) ?? fallback;
  if(!choices.includes(value as T))throw new ApiError(422,'validation_failed','Invalid query parameter '+key);
  return value as T;
}
function page<T>(items:T[],query:URLSearchParams,maximum=200):wire.Page<T> {
  const limit=integer(query,'limit',1,maximum,Math.min(50,maximum));
  const raw=query.get('cursor');
  const cursor=raw ? Buffer.from(raw,'base64url').toString():'0';
  if(!/^\d+$/.test(cursor)||!Number.isSafeInteger(Number(cursor)))throw new ApiError(422,'validation_failed','Invalid cursor');
  const offset=Number(cursor);
  return {items:items.slice(offset,offset+limit),...(offset+limit<items.length ? {nextCursor:Buffer.from(String(offset+limit)).toString('base64url')} : {})};
}

export function routes(s:Services):Route[] {
  const {repo,engine,git,terminals,accounts,quotas,approvals,tools,pairing}=s;
  const workflowRow=(id:string)=>requireValue(repo.get('SELECT * FROM workflows WHERE id=?',id),'Workflow');
  const workflow=(id:string)=>workflowDocument(workflowRow(id),accounts.profiles());
  const list:Route[]=[];
  const add=(method:Route['method'],pattern:string,scopes:Route['scopes'],handler:Route['handler'],options:Partial<Pick<Route,'bodySchema'|'transport'|'status'|'anonymous'>>={})=>
    list.push({method,pattern,scopes,handler,...options});
  const post=(pattern:string,handler:Route['handler'],bodySchema:z.ZodType=jsonObject,status=200,scopes=full)=>add('POST',pattern,scopes,handler,{bodySchema,status});

  add('GET','/health',[],s.health,{anonymous:true});
  add('GET','/agents',read,c=>page([...accounts.profiles().values()],c.query));
  add('PUT','/agents/:id',full,c=>{
    const body=c.body<wire.AgentProfile>();
    if(body.id!==idParam(c))throw new ApiError(422,'validation_failed','Agent id does not match route');
    return accounts.saveProfile(body);
  },{bodySchema:wire.AgentProfileSchema});
  add('GET','/workflows',read,c=>page(repo.all('SELECT * FROM workflows ORDER BY updated_at DESC,id').map(row=>workflowDocument(row,accounts.profiles()).summary),c.query));
  add('GET','/workflows/:id',read,c=>workflow(idParam(c)));
  post('/workflows/validate',c=>validate(parseWorkflow(c.body()),accounts.profiles()),submission);
  post('/workflows',c=>saveWorkflow(repo,parseWorkflow(c.body()),accounts.profiles()),submission,201);
  add('PUT','/workflows/:id',full,c=>{
    const body=c.body<wire.SaveWorkflowRequest>(),definition=parseWorkflow(body);
    workflowRow(idParam(c));
    if(definition?.id!==idParam(c)||body.baseRevision===undefined)throw new ApiError(422,'validation_failed','Workflow id and base revision are required');
    return saveWorkflow(repo,definition,accounts.profiles(),body.baseRevision);
  },{bodySchema:submission});
  post('/workflows/:id/clone',c=>{
    const {newId,name}=c.body<{newId:string;name:string}>();
    return saveWorkflow(repo,{...workflow(idParam(c)).definition,id:newId,name},accounts.profiles());
  },z.strictObject({newId:z.string().min(1),name:z.string().min(1)}),201);
  add('DELETE','/workflows/:id',full,c=>{
    const key=idParam(c);
    const row=workflowRow(key);
    if(row.builtin)throw new ApiError(403,'forbidden','Built-in workflow is read-only');
    if(repo.get("SELECT id FROM tasks WHERE workflow_id=? AND state NOT IN ('completed','failed','cancelled')",key))throw new ApiError(409,'conflict','Workflow is in use');
    repo.run('DELETE FROM workflows WHERE id=?',key);
  },{status:204});
  post('/workflows/:id/nodes/:node/delete',c=>{
    const body=c.body<wire.DeleteNodeRequest>(),current=workflow(idParam(c));
    if(current.summary.builtin&&!body.dryRun)throw new ApiError(403,'forbidden','Clone the built-in workflow before applying changes');
    if(body.baseRevision!==current.summary.revision)throw new ApiError(409,'conflict','Workflow revision conflict',{currentRevision:current.summary.revision});
    const {definition,plan}=requireValue(planDeletion(current.definition,c.params.node!,body.rewire,accounts.profiles()),'Workflow node');
    plan.dryRun=body.dryRun;
    plan.revision=current.summary.revision;
    if(body.dryRun)return plan;
    if(!plan.validation.valid||plan.unsatisfiedInputs.length)throw new ApiError(422,'validation_failed','Deletion leaves an invalid workflow',{plan:JSON.parse(encode(plan))});
    plan.revision=saveWorkflow(repo,definition,accounts.profiles(),body.baseRevision).summary.revision;
    plan.applied=true;
    return plan;
  },wire.DeleteNodeRequestSchema.refine(request=>request.force!==true,{path:['force'],message:'Force cannot bypass workflow validation'}));

  add('GET','/tasks',approve,c=>page(engine.tasks().filter(task=>[['state',task.state],['workspaceId',task.workspaceId],['workflowId',task.workflowId]].every(([key,value])=>!c.query.has(key!)||c.query.get(key!)===value)),c.query));
  post('/tasks',c=>engine.createTask(c.body()),wire.CreateTaskRequestSchema.extend(attachments),201);
  add('GET','/tasks/:id',approve,c=>engine.task(idParam(c)));
  post('/tasks/:id/pause',c=>engine.pause(idParam(c)),z.strictObject({reason:z.string().optional()}),202,approvalWrite);
  post('/tasks/:id/resume',c=>{
    const request=c.body<wire.ResumeTaskRequest>();
    if(c.caller.scope==='approve'&&Object.keys(request).length)throw new ApiError(403,'forbidden','Delegated scope can only resume normally');
    return engine.resume(idParam(c),request);
  },wire.ResumeTaskRequestSchema,202,approvalWrite);
  post('/tasks/:id/cancel',c=>engine.cancel(idParam(c)),jsonObject,202);
  post('/tasks/:id/nodes/:node/retry',c=>engine.retry(idParam(c),c.params.node!),jsonObject,202);
  add('GET','/tasks/:id/artifacts',read,c=>page(engine.artifacts(idParam(c)).filter(item=>(!c.query.has('nodeId')||c.query.get('nodeId')===item.nodeId)&&(!c.query.has('kind')||c.query.get('kind')===item.kind)),c.query));
  add('GET','/tasks/:id/checkpoints',read,c=>page(engine.checkpoints(idParam(c)),c.query));
  post('/tasks/:id/rollback',c=>engine.rollback(idParam(c),c.body<{checkpointId:string}>().checkpointId),z.strictObject({checkpointId:z.string()}));
  post('/tasks/:id/merge',c=>engine.merge(idParam(c),c.body(),c.signal),wire.MergeRequestSchema);
  post('/tasks/:id/pull-request',c=>engine.pullRequest(idParam(c),c.body(),c.signal),z.strictObject({title:z.string().optional(),body:z.string().optional(),draft:z.boolean().optional()}));

  add('GET','/sessions',read,c=>page(engine.sessions().filter(item=>[['state',item.state],['taskId',item.taskId],['agentId',item.agentId]].every(([key,value])=>!c.query.has(key!)||c.query.get(key!)===value)),c.query));
  post('/sessions',c=>engine.createSession(c.body()),wire.CreateSessionRequestSchema,201);
  add('GET','/sessions/:id',read,c=>engine.session(idParam(c)));
  add('GET','/sessions/:id/messages',read,c=>{
    const key=idParam(c);engine.session(key);
    const after=integer(c.query,'afterSeq',0,Number.MAX_SAFE_INTEGER,0),limit=integer(c.query,'limit',1,200,50);
    return {items:repo.messages(key,after,limit)};
  });
  post('/sessions/:id/messages',c=>engine.message(idParam(c),c.body()),wire.SendMessageRequestSchema.extend(attachments),202);
  post('/sessions/:id/steer',c=>engine.steer(idParam(c),c.body<{text:string}>().text),z.strictObject({text:z.string().min(1)}),202);
  post('/sessions/:id/interrupt',c=>engine.interrupt(idParam(c)),jsonObject,202);
  add('DELETE','/sessions/:id',full,c=>engine.interrupt(idParam(c),true),{status:204});

  add('GET','/workspaces',read,async c=>{
    const result=page(engine.workspaces(),c.query);
    return {...result,items:await Promise.all(result.items.map(ws=>engine.workspaceStatus(ws.id)))};
  });
  post('/workspaces',c=>{
    const body=c.body<wire.CreateWorkspaceRequest>();
    if(body.policy?.bridge==='write'&&c.transport!=='loopback')throw new ApiError(403,'forbidden','Bridge write mode requires local confirmation');
    return engine.createWorkspace(body);
  },wire.CreateWorkspaceRequestSchema,201);
  add('GET','/workspaces/:id',read,c=>engine.workspaceStatus(idParam(c)));
  add('PATCH','/workspaces/:id',full,c=>{
    const body=c.body<wire.UpdateWorkspaceRequest>();
    if(body.policy?.bridge==='write'&&c.transport!=='loopback')throw new ApiError(403,'forbidden','Bridge write mode requires local confirmation');
    return engine.updateWorkspace(idParam(c),body);
  },{bodySchema:wire.UpdateWorkspaceRequestSchema});
  const revertWorkspace:Route['handler']=c=>{
    const {path,checkpointId}=c.body<{path?:string;checkpointId:string}>();
    return engine.revert(idParam(c),checkpointId,path);
  };
  const revertInput=z.strictObject({path:relativePath,checkpointId:z.string().min(1)});
  post('/workspaces/:id/files/revert',revertWorkspace,revertInput);
  post('/workspaces/:id/revert',revertWorkspace,revertInput.partial({path:true}));
  add('DELETE','/workspaces/:id',full,c=>engine.removeWorkspace(idParam(c),option(c.query,'removeWorktree',['true','false'],'false')==='true'),{status:204});
  add('GET','/workspaces/:id/diff',read,c=>git.diff(engine.workspace(idParam(c)),c.query.get('base') ?? 'HEAD',option(c.query,'format',['stat','patch'] as const,'stat'),c.query.getAll('path'),integer(c.query,'maxBytes',1,1048576,131072)));
  add('GET','/workspaces/:id/lock',read,c=>engine.workspace(idParam(c)).lock);
  post('/workspaces/:id/terminals',c=>terminals.create(engine.workspace(idParam(c)),c.body()),wire.CreateTerminalRequestSchema.extend({cols:z.int().min(1).max(1000),rows:z.int().min(1).max(1000),command:z.array(z.string()).min(1).optional()}),201);
  add('GET','/workspaces/:id/terminals/:terminal/scrollback',full,c=>terminals.scrollback(idParam(c),c.params.terminal!));
  post('/workspaces/:id/terminals/:terminal/input',c=>terminals.input(idParam(c),c.params.terminal!,c.body<{dataB64:string}>().dataB64),z.strictObject({dataB64:base64}),204);
  post('/workspaces/:id/terminals/:terminal/resize',c=>{
    const {cols,rows}=c.body<{cols:number;rows:number}>();
    terminals.resize(idParam(c),c.params.terminal!,cols,rows);
  },z.strictObject({cols:z.int().min(1).max(1000),rows:z.int().min(1).max(1000)}),204);
  add('DELETE','/workspaces/:id/terminals/:terminal',full,c=>terminals.kill(idParam(c),c.params.terminal!),{status:204});

  add('GET','/accounts',full,c=>page(accounts.all(),c.query));
  post('/accounts',c=>accounts.save(c.body()),wire.CreateAccountRequestSchema,201);
  add('PATCH','/accounts/:id',full,c=>accounts.save(c.body(),idParam(c)),{bodySchema:wire.UpdateAccountRequestSchema});
  add('DELETE','/accounts/:id',full,c=>accounts.remove(idParam(c)),{status:204});
  post('/accounts/:id/test',c=>s.testAccount(idParam(c)));
  add('POST','/accounts/:id/login',full,async c=>{
    const account=accounts.get(idParam(c));
    if(account.kind!=='official_cli'||!account.cliTool)throw new ApiError(422,'validation_failed','Account is not an official CLI profile');
    const resolved=await accounts.resolve(account,account.models[0] ?? '');
    const path=Object.values(resolved.env)[0]!;
    const command={codex:['codex','login'],claude:['claude','auth','login'],gemini:['gemini'],agy:['agy','auth','login'],deepseek:['dsh','login']}[account.cliTool];
    const time=Date.now();
    return terminals.create({id:'login-'+account.id,name:account.label,path,kind:'scratch',dirty:false,lock:{held:false,waiters:0},policy:{bridge:'deny',tools:{},allowNetwork:true,protectedPaths:[]},createdAt:time,updatedAt:time},
      {command,cols:100,rows:30,env:resolved.env});
  },{transport:'loopback',bodySchema:jsonObject,status:201});

  add('GET','/quotas/providers',approvalWrite,c=>s.quotaProviders(accounts.all(),c.query.get('refresh')==='true'));
  add('GET','/quotas',approve,c=>{
    const activeIds=engine.activeQuotaAccounts();
    const all=accounts.all();
    const selected=activeIds.size ? all.filter(account=>activeIds.has(account.id)):all;
    if (c.query.get('includeDiscovered')==='true') {
      if (!approvalWrite.includes(c.caller.scope)) throw new ApiError(403,'forbidden','Provider discovery requires approve scope');
      return s.quotaProviders(selected,c.query.get('refresh')==='true');
    }
    return quotas.overview(selected);
  });
  add('GET','/quotas/:id/history',approve,c=>{
    const key=idParam(c);accounts.get(key);
    return quotas.history(key,option(c.query,'window',['24h','7d','30d'],'24h'),option(c.query,'bucket',['5m','1h','1d'],'1h'));
  });
  const refreshQuotas=z.strictObject({accountIds:z.array(z.string()).optional(),includeDiscovered:z.boolean().optional()});
  post('/quotas/refresh',c=>{
    const {accountIds,includeDiscovered}=c.body<z.infer<typeof refreshQuotas>>();
    s.refresh(accountIds,includeDiscovered);
  },refreshQuotas,202);
  add('GET','/approvals',approve,c=>{
    const state=c.query.has('state') ? option(c.query,'state',['pending','resolved'],'pending') : undefined;
    return page(approvals.list(state),c.query);
  });
  add('GET','/approvals/:id',approve,c=>approvals.get(idParam(c)));
  post('/approvals/:id/resolve',c=>approvals.resolve(idParam(c),c.body(),c.caller),wire.ResolveApprovalRequestSchema.extend({idempotencyKey:z.string().min(1).max(128)}),200,approvalWrite);

  add('GET','/sync/status',read,s.syncStatus);
  add('PATCH','/sync/settings',full,c=>s.updateSync(c.body()),{bodySchema:wire.SyncSettingsPatchSchema});
  add('POST','/sync/pairing',full,c=>{
    const body=c.body<{scope:wire.DeviceScope;ttlSec?:number}>();
    return pairing.offer(body.scope,body.ttlSec);
  },{transport:'loopback',bodySchema:z.strictObject({scope:wire.DeviceScopeSchema,ttlSec:z.int().min(60).max(600).optional()}),status:201});
  add('POST','/sync/pair',[],c=>pairing.pair(c.body(),c.source),{transport:'remote',anonymous:true,bodySchema:wire.PairRequestSchema.extend({code:z.string().regex(/^\d{6}$/),deviceName:z.string().min(1).max(100)}),status:201});
  add('GET','/sync/devices',full,c=>page(pairing.devices(),c.query));
  add('DELETE','/sync/devices/:id',full,c=>pairing.revoke(idParam(c)),{status:204});
  post('/sync/devices/delegate',c=>pairing.delegate(c.body(),c.caller),wire.DelegateDeviceRequestSchema,201);

  add('GET','/tools',operations,c=>({items:tools.list(c.caller)}));
  post('/tools/invoke',c=>tools.invoke(c.body(),c.caller,c.signal),wire.ToolInvokeRequestSchema.extend({timeoutSec:z.int().min(1).max(3600).optional(),callId:z.string().min(1).max(160)}),200,operations);
  add('GET','/bridge/outbox',bridge,async c=>{
    const after=integer(c.query,'afterSeq',0,Number.MAX_SAFE_INTEGER,0),wait=integer(c.query,'waitSec',0,25,0),until=Date.now()+wait*1000;
    for(;;){
      const messages=s.bridge.inbox(after);
      if(messages.length||Date.now()>=until)return {items:messages};
      await sleep(Math.min(200,until-Date.now()),undefined,{signal:c.signal});
    }
  });
  post('/bridge/reply',c=>s.bridge.reply(c.body()),wire.BridgeReplyRequestSchema,202,bridge);
  return list;
}
