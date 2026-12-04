import assert from 'node:assert/strict';
import { once } from 'node:events';
import { appendFile,readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as sleep } from 'node:timers/promises';
import test from 'node:test';
import { WebSocket } from 'ws';
import { Quotas,quotaHeaders,retryAfter } from '../src/gateway/quota.ts';
import { AccountSchema,CheckpointSchema,NodeDeletionPlanSchema,QuotaHistorySchema,SessionDetailSchema,TaskDetailSchema,WorkflowDocumentSchema } from '../src/protocol/index.ts';
import type { Account } from '../src/protocol/index.ts';
import { agent,fixture,until,workflow } from './fixture.ts';

const accountInput={kind:'official_api',provider:'openai',dialect:'openai',label:'Fixture API',models:['fixture-model']} as const;
const taskInput=(workspaceId:string,workflowId:string)=>({workspaceId,workflowId,title:'Fixture task',prompt:'Update the workspace'});

test('account POST and PATCH enforce safe hints and preserve concurrent edits',async t=>{
  const d=await fixture(t);
  await d.json('POST','/accounts',{...accountInput,secret:'short'},422);
  const account=AccountSchema.parse(await d.json('POST','/accounts',{...accountInput,secret:'abcdefgh'},201));
  assert.equal(account.hasSecret,true);
  assert.equal(account.secretHint,undefined);
  const path='/accounts/'+account.id;
  const longSecret='synthetic-key-abcd';
  const rotated=await d.json<Record<string,unknown>>('PATCH',path,{secret:longSecret});
  assert.equal(AccountSchema.parse(rotated).secretHint,'…abcd');
  assert.equal(JSON.stringify(rotated).includes(longSecret),false);
  await Promise.all([
    d.json('PATCH',path,{label:'Rotated key',secret:'abcd1234'}),
    d.json('PATCH',path,{priority:3}),
  ]);
  const saved=await d.json<{items:unknown[]}>('GET','/accounts');
  const current=AccountSchema.parse(saved.items.find(item=>AccountSchema.parse(item).id===account.id));
  assert.equal(current.secretHint,undefined);
  assert.equal(current.label,'Rotated key');
  assert.equal(current.priority,3);
});

test('self-refine worker removal and unsupported force return deterministic errors',async t=>{
  const d=await fixture(t);
  const document=WorkflowDocumentSchema.parse(await d.json('POST','/workflows/research-experiment/clone',{newId:'audit-research',name:'Audit research'},201));
  const worker='/workflows/audit-research/nodes/experiment_loop.worker/delete';
  const input={baseRevision:document.summary.revision,rewire:'suggested',dryRun:true};
  const plan=NodeDeletionPlanSchema.parse(await d.json('POST',worker,input));
  assert.equal(plan.validation.valid,false);
  assert.equal(plan.validation.issues[0]?.nodeId,'experiment_loop.worker');
  assert.equal(plan.validation.issues[0]?.code,'E_LOOP_CONFIG');
  assert.deepEqual(plan.removedEdges,[]);
  await d.json('POST',worker,{...input,dryRun:false},422);
  await d.json('POST','/tasks',{...taskInput(d.workspace.id,'audit-research'),overrides:{nodes:{'experiment_loop.worker':{disabled:true}}}},422);
  const untouched=WorkflowDocumentSchema.parse(await d.json('GET','/workflows/audit-research'));
  assert.deepEqual(untouched,document);

  const definition=workflow('audit-deletion','serial_shared',[agent('one','read'),agent('two','read')]);
  const removable=WorkflowDocumentSchema.parse(await d.json('POST','/workflows',{definition},201));
  const route='/workflows/audit-deletion/nodes/two/delete';
  const apply={...input,baseRevision:removable.summary.revision,dryRun:false};
  const denied=await d.json<{error:{details:{issues:{path:string[]}[]}}}>('POST',route,{...apply,force:true},422);
  assert.deepEqual(denied.error.details.issues[0]?.path,['force']);
  assert.equal(NodeDeletionPlanSchema.parse(await d.json('POST',route,{...apply,force:false})).applied,true);
});

test('checkpoint-free workflows and read sessions use fresh isolated trees, and workspace revert works both ways',async t=>{
  const d=await fixture(t,async(req)=>{
    const file=join(req.cwd,'README.md');
    if(req.access==='write')await appendFile(file,'writer\n');
    return {status:'completed',finalText:await readFile(file,'utf8')};
  });
  const baseline=await d.git.checkpoint(d.workspace,'manual','Fixture baseline');
  const definition=workflow('audit-checkpoints','serial_shared',[agent('writer'),agent('reader','read',['writer'])]);
  definition.policy.checkpointOn=[];
  await d.json('POST','/workflows',{definition},201);
  const started=TaskDetailSchema.parse(await d.json('POST','/tasks',taskInput(d.workspace.id,definition.id),201));
  const taskId=started.task.id;
  await until(()=>d.engine.task(taskId).task.state,state=>state==='completed');
  assert.deepEqual(d.engine.checkpoints(taskId),[]);
  assert.ok(d.engine.artifacts(taskId).some(item=>item.nodeId==='reader'&&JSON.stringify(item.body).includes('writer')));

  const session=SessionDetailSchema.parse(await d.json('POST','/sessions',{
    agentId:'codex',workspaceId:d.workspace.id,mount:'read',initialMessage:'Read the updated tree',
  },201));
  await until(()=>d.repo.messages(session.session.id,0,10),messages=>messages.some(message=>message.role==='assistant'&&JSON.stringify(message).includes('writer')));
  const revert='/workspaces/'+d.workspace.id+'/revert';
  assert.equal(CheckpointSchema.parse(await d.json('POST',revert,{checkpointId:baseline.id,path:'README.md'})).reason,'pre_rollback');
  const file=join(d.checkout,'README.md');
  assert.equal(await readFile(file,'utf8'),'baseline\n');
  await appendFile(file,'changes\n');
  await d.json('POST',revert,{checkpointId:baseline.id});
  assert.equal(await readFile(file,'utf8'),'baseline\n');
  assert.equal(d.repo.get("SELECT COUNT(*) AS count FROM checkpoints WHERE reason='pre_rollback'")?.count,2);
});

test('daemon drains long polls, WebSockets, terminals and in-flight requests before closing SQLite',async t=>{
  const d=await fixture(t,undefined,true);
  const token=(await d.secrets.get('studio.quorum.bridge','token'))!;
  const socket=new WebSocket(d.url.replace(/^http/,'ws')+'/ws','quorum.v1',{headers:{authorization:'Bearer '+d.token}});
  t.after(()=>socket.terminate());
  await once(socket,'open');
  const socketExit=once(socket,'close');
  const {id:terminal}=await d.json<{id:string}>('POST','/workspaces/'+d.workspace.id+'/terminals',{
    cols:80,rows:24,command:[process.execPath,'-e','setInterval(()=>{},1000)'],
  },201);
  const exited=Promise.withResolvers<void>();
  const unsubscribe=d.repo.onVolatile(event=>{
    if(event.type==='terminal.output'&&event.payload.terminalId===terminal&&event.payload.exitCode!==undefined)exited.resolve();
  });
  t.after(unsubscribe);
  const request=d.call('GET','/bridge/outbox?waitSec=25',undefined,token);
  await sleep(70);
  const first=d.close();
  assert.equal(d.close(),first);
  const result=await request;
  assert.equal(result.status,503);
  assert.equal((await socketExit)[0],1001);
  await first;
  await exited.promise;
  assert.throws(()=>d.repo.get('SELECT 1'));
});

test('quota history and burn rate exclude usage outside their exact windows',async t=>{
  const d=await fixture(t);
  const account=await d.json<Account>('POST','/accounts',{...accountInput,windowLimits:[{window:'24h',tokens:900}]},201);
  AccountSchema.parse(account);
  const now=Date.now(),day=86400000,minute=60000;
  let clock=now;
  const quotas=new Quotas(d.repo,()=>clock);
  for(const [ts,inputTokens] of [[now-day-1000,900],[now-day+30000,200],[now-15*minute,500],[now-10*minute,30],[now,60],[now+minute,900]] as const){
    clock=ts;
    quotas.record({inputTokens,outputTokens:0,cachedInputTokens:0,reasoningTokens:0},{accountId:account.id,agentId:'codex',model:'fixture-model',sessionId:'sessions-fixture'});
  }
  clock=now;
  const snapshot=quotas.snapshot(account);
  assert.equal(snapshot.burnRate?.tokensPerMin,6);
  assert.equal(snapshot.projectedExhaustAt,now+1100000);
  assert.equal(snapshot.usedPercent,790/900*100);
  const route='/quotas/'+account.id+'/history?window=24h&bucket=1h';
  const history=QuotaHistorySchema.parse(await d.json('GET',route));
  assert.equal(history.points.reduce((sum,row)=>sum+row.inputTokens,0),790);
  await d.json('GET','/quotas/'+account.id+'/history?bucket=10m',undefined,422);
});

test('provider probes reject malformed balances, keep valid zeroes and cancel stalled bodies',async t=>{
  const d=await fixture(t);
  let payload:unknown={balance_infos:[{currency:'USD',total_balance:' '}]};
  let stalled=false;
  const {promise:started,resolve:start}=Promise.withResolvers<void>();
  const {promise:disconnected,resolve:disconnect}=Promise.withResolvers<void>();
  const server=createServer((_req,res)=>{
    res.setHeader('Content-Type','application/json');
    if(stalled){
      res.once('close',disconnect);
      res.write('{');
      start();
    }else res.end(JSON.stringify(payload));
  });
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>{server.closeAllConnections();return new Promise<void>(resolve=>server.close(()=>resolve()));});
  const account=await d.json<Account>('POST','/accounts',{...accountInput,balanceProbe:{
    kind:'deepseek_balance',intervalSec:300,url:'http://127.0.0.1:'+(server.address() as {port:number}).port,
  }},201);
  AccountSchema.parse(account);
  const quotas=new Quotas(d.repo);
  const resolved={account,upstreamModel:'fixture-model',env:{}};
  assert.equal(await quotas.probe(resolved),false);
  payload={balance_infos:[{currency:'USD',total_balance:'0.00'}]};
  assert.equal(await quotas.probe(resolved),true);
  assert.deepEqual(quotas.snapshot(account).balance,{currency:'USD',amount:0});
  assert.equal(quotas.snapshot(account).usedPercent,undefined);
  assert.deepEqual(quotaHeaders(new Headers({'x-ratelimit-limit-requests':'100','x-ratelimit-remaining-requests':' '})),[]);
  assert.equal(retryAfter('1e50'),undefined);
  stalled=true;
  const owner=new AbortController();
  const probe=quotas.probe(resolved,owner.signal);
  await started;
  owner.abort();
  assert.equal(await probe,false);
  await disconnected;
});

test('success and manual checkpoints can be independently selected',async t=>{
  const d=await fixture(t,async(req,_sink,signal)=>{
    await appendFile(join(req.cwd,'README.md'),req.userPrompt+'\n');
    if(req.userPrompt==='Hold until paused')await sleep(15000,undefined,{signal});
    return {status:'completed',finalText:'done'};
  });
  const definition=workflow('audit-selective','single',[agent('write')]);
  definition.policy.checkpointOn=['node_succeeded'];
  await d.json('POST','/workflows',{definition},201);
  const input=taskInput(d.workspace.id,definition.id);
  const completed=TaskDetailSchema.parse(await d.json('POST','/tasks',input,201));
  await until(()=>d.engine.task(completed.task.id).task.state,state=>state==='completed');
  assert.deepEqual(d.engine.checkpoints(completed.task.id).map(checkpoint=>checkpoint.reason),['node_succeeded']);

  const paused=TaskDetailSchema.parse(await d.json('POST','/tasks',{...input,
    prompt:'Hold until paused',overrides:{policy:{checkpointOn:['manual']}},
  },201));
  await until(()=>readFile(join(d.checkout,'README.md'),'utf8'),text=>text.includes('Hold until paused'));
  await d.json('POST','/tasks/'+paused.task.id+'/pause',{},202);
  assert.deepEqual(d.engine.checkpoints(paused.task.id).map(checkpoint=>checkpoint.reason),['manual']);
});

test('shutdown waits for a paused writer to finish its manual checkpoint and cleanup',{timeout:10000},async t=>{
  const entered=Promise.withResolvers<void>(),aborting=Promise.withResolvers<void>(),release=Promise.withResolvers<void>();
  const d=await fixture(t,async(_req,_sink,signal)=>{
    const interrupted=new Promise<void>(resolve=>signal.addEventListener('abort',()=>resolve(),{once:true}));
    entered.resolve();
    await interrupted;
    aborting.resolve();
    await release.promise;
    return {status:'interrupted',finalText:''};
  });
  const definition=workflow('audit-shutdown-writer','single',[agent('writer')]);
  definition.policy.checkpointOn=['manual'];
  await d.json('POST','/workflows',{definition},201);
  const started=TaskDetailSchema.parse(await d.json('POST','/tasks',taskInput(d.workspace.id,definition.id),201));
  const key=started.task.id;
  await entered.promise;
  const pausing=d.engine.pause(key);
  await aborting.promise;
  const closing=d.close();
  let closed=false;
  void closing.then(()=>{closed=true;});
  try{
    await sleep(80);
    assert.equal(closed,false);
    assert.equal(d.engine.task(key).task.state,'paused');
  }finally{release.resolve();}
  assert.equal((await pausing).state,'paused');
  await closing;
  const reader=new DatabaseSync(join(d.home,'quorum.db'),{readOnly:true});
  try{assert.equal(reader.prepare("SELECT reason FROM checkpoints WHERE task_id=?").get(key)?.reason,'manual');}
  finally{reader.close();}
});
