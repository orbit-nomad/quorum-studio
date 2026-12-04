import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { mkdir,readFile,stat,writeFile,chmod,rm } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import type { Approval,ExperimentRun,ExperimentSpec,ServerFrame,TaskDetail,ToolInvokeResponse } from '../src/protocol/index.ts';
import { startDaemon } from '../src/main.ts';
import { EventHub } from '../src/api/ws.ts';
import { classify } from '../src/gateway/quota.ts';
import { pairingProof } from '../src/sync/pairing.ts';
import { openDatabase } from '../src/store/db.ts';
import { id,Repo } from '../src/store/repo.ts';
import { agent,command,fixture,until,workflow } from './fixture.ts';

const create=(workflowId:string,workspaceId:string,title='Review fixture')=>({title,prompt:title,workflowId,workspaceId,attachments:[]});
const api='/api/v1';

test('global quota holds queued and newly submitted tasks across a restart until approval',async t=>{
  const first=Promise.withResolvers<void>(), release=Promise.withResolvers<void>();
  let calls=0,resetAt=0;
  const d=await fixture(t,async(_req,sink)=>{
    if(++calls===1) {
      first.resolve();
      await release.promise;
      resetAt=Date.now()+1300;
      sink.exhaustion('app_server_rate_limit',resetAt);
      return {status:'interrupted',finalText:''};
    }
    return {status:'completed',finalText:'done'};
  });
  t.after(()=>release.resolve());
  const def=workflow('quota-review','serial_shared',[agent('write')]);
  await d.json('POST','/workflows',{definition:def},201);
  const a=await d.json<TaskDetail>('POST','/tasks',create(def.id,d.workspace.id,'first'),201);
  await first.promise;
  const b=await d.json<TaskDetail>('POST','/tasks',create(def.id,d.workspace.id,'queued'),201);
  assert.equal(b.task.state,'queued');
  release.resolve();
  await until(()=>d.engine.task(a.task.id).task.state,value=>value==='paused');
  assert.equal(d.engine.task(b.task.id).task.pauseReason,'quota_exhausted');
  const event=await until(()=>d.repo.events(0,Number.MAX_SAFE_INTEGER).find(event=>event.type==='quota.exhausted'),Boolean);
  assert.ok(event?.type==='quota.exhausted' && event.payload.affectedTaskIds.includes(b.task.id));
  await d.close();
  const restarted=await startDaemon({home:d.home,secrets:d.secrets,adapters:d.adapters,config:d.config,loopbackPort:0});
  try {
    const c=restarted.engine.createTask(create(def.id,d.workspace.id,'arrived during pause'));
    assert.equal(c.task.pauseReason,'quota_exhausted');
    assert.equal(calls,1);
    await until(Date.now,now=>now>=resetAt);
    const approval=restarted.approvals.list().find(item=>item.kind==='quota_resume'&&item.state==='pending')!;
    assert.ok(approval);
    restarted.approvals.resolve(approval.id,{decision:'allow_once',idempotencyKey:'release-project'},{id:'fixture',name:'Fixture',scope:'full'});
    const ids=[a.task.id,b.task.id,c.task.id];
    await until(()=>ids.map(id=>restarted.engine.task(id).task.state),states=>states.every(state=>state==='completed'),10000);
    assert.equal(calls,4);
  }finally{await restarted.close();}
});

test('write nodes restore ignored files, Quorum settings, and protected Git metadata',async t=>{
  const d=await fixture(t,async req=>{
    await writeFile(join(req.cwd,'.env.local'),'changed\n');
    await chmod(join(req.cwd,'.env.local'),0o644);
    await rm(join(req.cwd,'.quorum','settings'));
    await writeFile(join(req.cwd,'.quorum','new-file'),'fixture\n');
    await writeFile(join(req.cwd,'.git','hooks','fixture-note'),'changed\n');
    return {status:'completed',finalText:'done'};
  });
  await writeFile(join(d.checkout,'.gitignore'),'.env*\n');
  await writeFile(join(d.checkout,'.env.local'),'original\n',{mode:0o600});
  await mkdir(join(d.checkout,'.quorum'));
  await writeFile(join(d.checkout,'.quorum','settings'),'original settings\n');
  const metadata=join(d.checkout,'.git','hooks','fixture-note');
  await writeFile(metadata,'original metadata\n');
  const def=workflow('protected-review','single',[agent('write')]);
  await d.json('POST','/workflows',{definition:def},201);
  const task=await d.json<TaskDetail>('POST','/tasks',create(def.id,d.workspace.id),201);
  const failed=await until(()=>d.engine.task(task.task.id),item=>item.task.state==='failed');
  assert.equal(failed.nodes[0]?.error?.code,'E_POLICY_DENIED');
  assert.equal(await readFile(join(d.checkout,'.env.local'),'utf8'),'original\n');
  assert.equal((await stat(join(d.checkout,'.env.local'))).mode & 0o777,0o600);
  assert.equal(await readFile(join(d.checkout,'.quorum','settings'),'utf8'),'original settings\n');
  await assert.rejects(stat(join(d.checkout,'.quorum','new-file')),{code:'ENOENT'});
  assert.equal(await readFile(metadata,'utf8'),'original metadata\n');
  assert.equal(d.locks.state(d.workspace.id).held,false);
  const start=d.engine.checkpoints(task.task.id).find(cp=>cp.reason==='task_start')!;
  assert.equal((await d.gitCommand('ls-tree','-r',start.sha,'--','.env.local')).stdout,'');
});

test('read-only exports have no live Git metadata and detect changes to the exported files',async t=>{
  const d=await fixture(t);
  const before=await d.gitCommand('for-each-ref','refs/heads');
  const checkpoint=await d.git.checkpoint(d.workspace,'manual','snapshot verification');
  const snapshot=await d.git.readOnlySnapshot(d.workspace,checkpoint);
  try {
    assert.equal(await readFile(join(snapshot.path,'README.md'),'utf8'),'baseline\n');
    await assert.rejects(stat(join(snapshot.path,'.git')),{code:'ENOENT'});
    await assert.rejects(command('git',['-C',snapshot.path,'rev-parse','--git-common-dir']));
    assert.equal((await d.gitCommand('for-each-ref','refs/heads')).stdout,before.stdout);
    const exported=join(snapshot.path,'README.md');
    await chmod(exported,0o644);
    await writeFile(exported,'different fixture copy\n');
    await assert.rejects(snapshot.close(),/E_READ_ONLY_VIOLATION/);
    assert.equal(await readFile(join(d.checkout,'README.md'),'utf8'),'baseline\n');
  }finally{await snapshot.close();}
});

test('pairing limits unmatched guesses per source and burns the offer at the global limit',async t=>{
  const d=await fixture(t);
  t.mock.timers.enable({apis:['Date']});
  const offer=d.pairing.offer('read',120);
  const qr=new URL(offer.qrPayload);
  const devicePublicKey=generateKeyPairSync('ed25519').publicKey.export({format:'jwk'}).x!;
  const deviceAgreementKey=generateKeyPairSync('x25519').publicKey.export({format:'jwk'}).x!;
  const body={code:offer.code==='000001' ? '000002':'000001',method:'qr',deviceName:'Fixture phone',platform:'ios',
    devicePublicKey,deviceAgreementKey,proof:'fixture'};
  const pair=(input:typeof body,source:string)=>d.router.dispatch('POST',api+'/sync/pair',{},input,'remote',new AbortController().signal,source);
  for(let index=0;index<5;index++)assert.equal((await pair(body,'192.0.2.1')).status,401);
  const limited=await pair(body,'192.0.2.1');
  assert.equal(limited.status,429);
  assert.equal(limited.headers?.['Retry-After'],'60');
  for(let index=0;index<4;index++)assert.equal((await pair(body,'192.0.2.2')).status,401);
  assert.equal((await pair(body,'192.0.2.2')).status,429);
  const valid={...body,code:offer.code,proof:pairingProof(Buffer.from(qr.searchParams.get('s')!,'base64url'),d.health().daemonId,d.status().certFingerprint,devicePublicKey,deviceAgreementKey)};
  assert.equal((await pair(valid,'192.0.2.3')).status,429);
  t.mock.timers.tick(60001);
  assert.equal((await pair(valid,'192.0.2.3')).status,401);
  assert.equal(d.pairing.devices().length,0);
});

test('bridge experiment launch requires a workspace-bound approval and obeys its budget, and status is workspace-scoped',async t=>{
  const spec:ExperimentSpec={hypothesis:'A fixture writes metrics',datasets:[],baselines:[],metrics:[{name:'score',goal:'max'}],
    command:'node run-review.cjs',envLockPath:'fixture.lock',seeds:[12],runtime:{kind:'local'},budget:{maxRuns:1,maxWallClockMin:1}};
  const d=await fixture(t,async()=>({status:'completed',finalText:'',structured:spec}),true);
  await d.json('PATCH','/workspaces/'+d.workspace.id,{policy:{bridge:'write'}});
  await writeFile(join(d.checkout,'fixture.lock'),'fixed\n');
  await writeFile(join(d.checkout,'run-review.cjs'),"require('node:fs').writeFileSync('metrics.json','{\"score\":1}');\n");
  const token=(await d.secrets.get('studio.quorum.bridge','token'))!;
  const invoke=(tool:string,args:Record<string,unknown>)=>d.json<ToolInvokeResponse>('POST','/tools/invoke',
    {tool,args,callId:id('test'),context:{},provenance:'chatgpt_bridge'},200,token);
  const args={workspaceId:d.workspace.id,command:spec.command,envLockPath:spec.envLockPath,seed:12,runtime:spec.runtime,wait:true};
  assert.equal((await invoke('quorum_run_experiment',args)).error?.code,'forbidden');
  const def=workflow('experiment-review','serial_shared',[
    {...agent('spec','none'),output:'experiment_spec'},
    {id:'gate',kind:'gate',needs:['spec'],inputs:{spec:{from:'spec',kinds:['experiment_spec'],select:'latest'}},
      output:'gate_decision',approval:{title:'Approve experiment fixture',summary:'Approve the one-run budget.',risk:'medium'}},
  ]);
  await d.json('POST','/workflows',{definition:def},201);
  const task=await d.json<TaskDetail>('POST','/tasks',create(def.id,d.workspace.id),201);
  const approved={...args,taskId:task.task.id};
  const gate=await until(()=>d.approvals.list().find(item=>item.taskId===task.task.id&&item.state==='pending'),Boolean);
  assert.equal((await invoke('quorum_run_experiment',approved)).error?.code,'forbidden');
  d.approvals.resolve(gate!.id,{decision:'allow_once',idempotencyKey:'approve-fixture'},{id:'fixture',name:'Fixture',scope:'full'});
  await until(()=>d.engine.task(task.task.id).task.state,value=>value==='completed');
  assert.equal((await invoke('quorum_run_experiment',{...approved,seed:13})).error?.code,'forbidden');
  const result=await invoke('quorum_run_experiment',approved);
  assert.equal(result.ok,true,JSON.stringify(result));
  const run=result.result as unknown as ExperimentRun;
  assert.equal(run.status,'succeeded',JSON.stringify(run));
  assert.equal((await invoke('quorum_run_experiment',approved)).error?.code,'conflict');
  const status=await invoke('quorum_experiment_status',{workspaceId:d.workspace.id,runId:run.runId});
  assert.equal(status.ok,true);
  assert.deepEqual((status.result as unknown as ExperimentRun).metrics,{score:1});
  const elsewhere=join(d.root,'other');
  await mkdir(elsewhere);
  const other=await d.json<{id:string}>('POST','/workspaces',{name:'Different',path:elsewhere,kind:'directory'},201);
  await d.json('PATCH','/workspaces/'+other.id,{policy:{bridge:'write'}});
  assert.equal((await invoke('quorum_experiment_status',{workspaceId:other.id,runId:run.runId})).error?.code,'not_found');
  assert.equal((await invoke('quorum_run_experiment',{...approved,workspaceId:other.id})).error?.code,'forbidden');
});

test('checkpoint resume reruns downstream work and supersedes evidence from the discarded timeline',async t=>{
  const started=Promise.withResolvers<void>();
  let aRuns=0,bRuns=0;
  const d=await fixture(t,async(req,_sink,signal)=>{
    if(req.userPrompt==='First step')await writeFile(join(req.cwd,'A.txt'),String(++aRuns));
    else {
      assert.equal(await readFile(join(req.cwd,'A.txt'),'utf8'),String(aRuns));
      if(++bRuns===1){
        started.resolve();
        if(!signal.aborted)await new Promise<void>(resolve=>signal.addEventListener('abort',()=>resolve(),{once:true}));
        return {status:'interrupted',finalText:''};
      }
    }
    return {status:'completed',finalText:'done'};
  });
  const def=workflow('rewind-review','serial_shared',[
    {...agent('first'),prompt:'First step'},
    {...agent('second','write',['first']),prompt:'Second step',inputs:{earlier:{from:'first',kinds:['text'],select:'latest'}}},
  ]);
  await d.json('POST','/workflows',{definition:def},201);
  const task=await d.json<TaskDetail>('POST','/tasks',create(def.id,d.workspace.id),201);
  const key=task.task.id;
  await started.promise;
  await d.engine.pause(key);
  const old=d.engine.artifacts(key).find(item=>item.nodeId==='first')!;
  const baseline=d.engine.checkpoints(key).find(item=>item.reason==='task_start')!;
  await d.engine.resume(key,{fromCheckpointId:baseline.id});
  await until(()=>d.engine.task(key),item=>item.task.state==='completed');
  assert.deepEqual([aRuns,bRuns],[2,2]);
  const artifacts=d.engine.artifacts(key);
  assert.ok(artifacts.find(item=>item.id===old.id)?.supersededBy);
  assert.equal(artifacts.filter(item=>item.nodeId==='first'&&!item.supersededBy).length,1);
  assert.equal(await readFile(join(d.checkout,'A.txt'),'utf8'),'2');
});

test('adapter exceptions mark their sessions failed, persist usage and retry the node',async t=>{
  let attempts=0;
  const d=await fixture(t,async(_req,sink)=>{
    if(++attempts===1){
      sink.usage({inputTokens:2,outputTokens:1,cachedInputTokens:0,reasoningTokens:0});
      throw new Error('fixture adapter exception');
    }
    return {status:'completed',finalText:'recovered'};
  });
  const def=workflow('adapter-review','single',[{...agent('run','none'),maxRetries:1}]);
  await d.json('POST','/workflows',{definition:def},201);
  const task=await d.json<TaskDetail>('POST','/tasks',create(def.id,d.workspace.id),201);
  const key=task.task.id;
  const failure=await until(()=>d.engine.task(key).nodes[0],node=>node?.state==='failed');
  assert.equal(failure?.error?.code,'E_ADAPTER_CRASH');
  const session=d.engine.session(failure!.sessionId!).session;
  assert.equal(session.state,'failed');
  assert.equal(session.usage.inputTokens,2);
  await until(()=>d.engine.task(key),item=>item.task.state==='completed',10000);
  assert.equal(attempts,2);
});

const pending=(scope:Partial<Approval>={}):Approval=>({
  id:id('apr'),title:'Fixture rule',summary:'Approve a fixture permission.',kind:'tool_call',state:'pending',
  risk:'low',files:[],provenance:'mcp',allowAlways:true,allowGrantIterations:false,
  tool:'quorum_create_checkpoint',requestedAt:Date.now(),...scope,
});

test('always-allow resolution upserts exact and nullable policy scopes',async t=>{
  const d=await fixture(t);
  for(const fields of [{workspaceId:d.workspace.id,agentId:'codex'},{}]) {
    for(let index=0;index<2;index++) {
      const item=pending(fields);
      d.repo.writeApproval(item);
      const resolved=await d.json<Approval>('POST','/approvals/'+item.id+'/resolve',{decision:'always_allow',idempotencyKey:id('key')});
      assert.equal(resolved.state,'allowed');
    }
  }
  assert.equal(d.repo.all('SELECT * FROM policy_rules').length,2);
});

test('failed durable event delivery requests resync and reconnect can replay the event',()=>{
  const repo=new Repo(openDatabase(':memory:'));
  const hub=new EventHub(repo,'fixture-daemon');
  const actor={id:'fixture',name:'Fixture',scope:'read' as const};
  try{
    const frames:ServerFrame[]=[],closed:number[]=[];
    const failed=hub.open(actor,{send:frame=>{if(frame.op==='event')return false;frames.push(frame);return true;},
      close:code=>{closed.push(code);},bufferedAmount:()=>0});
    failed.receive({op:'subscribe',topics:['approvals']});
    frames.length=0;
    repo.writeApproval(pending());
    hub.drain();
    assert.deepEqual(frames.map(frame=>frame.op),['resync_required']);
    assert.deepEqual(closed,[4008]);
    assert.equal(hub.size,0);
    const replay:ServerFrame[]=[];
    const resumed=hub.open(actor,{send:frame=>{replay.push(frame);return true;},close:()=>{},bufferedAmount:()=>0});
    resumed.receive({op:'subscribe',topics:['approvals'],sinceSeq:0});
    assert.deepEqual(replay.map(frame=>frame.op),['hello','event','replay_done']);
  }finally{hub.close();repo.db.close();}
});

test('HTTP classifier recognizes transient timeouts and gateway failures',()=>{
  for(const status of [408,425,429,500,502,503,504,529])assert.equal(classify(status,''),'transient',String(status));
  for(const status of [200,400,404,422])assert.equal(classify(status,''),'ok');
  assert.equal(classify(429,'insufficient_quota'),'exhausted');
  assert.equal(classify(403,''),'auth');
});
