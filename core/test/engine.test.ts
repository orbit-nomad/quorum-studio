import { startDaemon } from '../src/main.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { appendFile,readFile,writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { agent,fixture,until,workflow } from './fixture.ts';
import type { Account,AgentProfile,Approval,NodeDeletionPlan,TaskDetail,WorkflowDocument,WorkflowNode } from '../src/protocol/index.ts';

const create=(workflowId:string,workspaceId:string)=>({title:'Fixture run',prompt:'Write the requested output',workflowId,workspaceId});
const taskState=(d:Awaited<ReturnType<typeof fixture>>,key:string)=>d.engine.task(key).task.state;
const completed=async(d:Awaited<ReturnType<typeof fixture>>,key:string)=>until(()=>taskState(d,key),state=>['completed','failed','paused'].includes(state));

test('single session streams and persists both messages before final delta',async t=>{
  const d=await fixture(t,async(req,sink)=>{
    await appendFile(join(req.cwd,'README.md'),'session\n');sink.delta('text','Worked');
    sink.usage({inputTokens:40,outputTokens:4,cachedInputTokens:0,reasoningTokens:0});
    return {status:'completed',finalText:'Worked'};
  });
  const session=await d.json<{session:{id:string}}>('POST','/sessions',{agentId:'codex',workspaceId:d.workspace.id,mount:'write'},201);
  const key=session.session.id;
  const finals:number[]=[];
  const unsubscribe=d.repo.onVolatile(event=>{
    if(event.type==='session.delta'&&event.payload.done)finals.push(d.engine.session(key).messageCount);
  });
  t.after(unsubscribe);
  await d.json('POST','/sessions/'+key+'/messages',{text:'Update the README'},202);
  await until(()=>d.engine.session(key).session.state,state=>state==='idle'||state==='failed');
  await d.engine.waitSession(key);
  assert.deepEqual(finals,[2]);
  assert.deepEqual(d.repo.messages(key,0,10).map(message=>[message.seq,message.role]),[[1,'user'],[2,'assistant']]);
  assert.equal(d.engine.session(key).session.usage.inputTokens,40);
  assert.match(await readFile(join(d.checkout,'README.md'),'utf8'),/session/);
  assert.equal(d.locks.state(d.workspace.id).held,false);
});

test('serial_shared runs planners in parallel and hands off one writer at a time',async t=>{
  let readers=0,maxReaders=0,writers=0;
  const paths=new Set<string>();
  const d=await fixture(t,async(req,_sink,signal)=>{
    if(req.access==='read'){
      paths.add(req.cwd);readers++;maxReaders=Math.max(readers,maxReaders);
      await sleep(90,undefined,{signal});readers--;
    }else{
      assert.equal(writers++,0);
      await appendFile(join(req.cwd,'README.md'),req.userPrompt+'\n');
      await sleep(30,undefined,{signal});writers--;
    }
    return {status:'completed',finalText:'done'};
  });
  const def=workflow('serial','serial_shared',[agent('p1','read'),agent('p2','read'),agent('w1','write',['p1','p2']),agent('w2','write',['w1'])]);
  await d.json('POST','/workflows',{definition:def},201);
  const result=await d.json<TaskDetail>('POST','/tasks',create(def.id,d.workspace.id),201);
  assert.equal(await completed(d,result.task.id),'completed',JSON.stringify(d.engine.task(result.task.id)));
  assert.equal(maxReaders,2);
  assert.equal(paths.size,2);
  assert.ok(!paths.has(d.checkout));
  assert.equal(d.engine.task(result.task.id).task.progress.done,4);
  assert.ok(d.engine.checkpoints(result.task.id).some(item=>item.reason==='node_succeeded'));
  const status=await d.gitCommand('status','--porcelain');
  assert.equal(status.stdout.trim(),'M README.md');
});

test('parallel_worktree creates isolated lanes and merges them into an unchecked branch',async t=>{
  const d=await fixture(t,async req=>{
    await writeFile(join(req.cwd,req.userPrompt+'.txt'),req.userPrompt+'\n');
    return {status:'completed',finalText:'done'};
  });
  const def=workflow('parallel','parallel_worktree',[
    {...agent('left'),lane:'main',prompt:'left'},{...agent('right'),lane:'review',prompt:'right'},
  ]);
  def.policy.requireApprovalFor=[];
  await d.json('POST','/workflows',{definition:def},201);
  const result=await d.json<TaskDetail>('POST','/tasks',create(def.id,d.workspace.id),201);
  const key=result.task.id;
  assert.equal(await completed(d,key),'completed',JSON.stringify(d.engine.task(key)));
  const lanes=d.engine.workspaces().filter(ws=>ws.parentWorkspaceId===d.workspace.id);
  assert.equal(lanes.length,2);
  assert.equal(lanes.filter(ws=>ws.branch?.endsWith('--review')).length,1);
  assert.equal((await d.gitCommand('status','--porcelain')).stdout,'');
  await d.json('POST','/tasks/'+key+'/merge',{strategy:'merge'},409);
  await d.gitCommand('branch','integration');
  const merged=await d.json<{mergedSha:string}>('POST','/tasks/'+key+'/merge',{strategy:'merge',targetBranch:'integration'});
  assert.ok(merged.mergedSha);
  for(const name of ['left','right'])assert.equal((await d.gitCommand('show','integration:'+name+'.txt')).stdout,name+'\n');
});

test('maker_checker and self_refine use verified checkpoint evidence',async t=>{
  let reviews=0,polish=0;
  const d=await fixture(t,async req=>{
    if(req.systemPrompt.includes('kind="patch_checkpoint"')){
      await appendFile(join(req.cwd,'README.md'),'maker\n');
      return {status:'completed',finalText:'',structured:{summary:'Patch',addressedIssueIds:[],notes:[]}};
    }
    if(req.systemPrompt.includes('kind="review_verdict"')){
      reviews++;
      return {status:'completed',finalText:'',structured:{subject:'patch',decision:reviews===1 ? 'request_changes':'approve',summary:'Review',issues:[],criteriaResults:[],confidence:0.85}};
    }
    polish++;
    return {status:'completed',finalText:'',structured:{scores:{functional:polish===1 ? 6:9,aesthetic:9,interaction:9},defects:[],fixesApplied:[],screenshots:[]}};
  });
  const maker={agent:'local',access:'write' as const,prompt:'Fix the patch',tools:[],output:'patch_checkpoint' as const,verify:[]};
  const checker={agent:'local',access:'read' as const,prompt:'Review {{loop.makerArtifact}}',tools:[],output:'review_verdict' as const,verify:[]};
  const nodes:WorkflowNode[]=[
    {id:'review',kind:'loop',needs:[],inputs:{},loopType:'maker_checker',maxIterations:3,onExhausted:'fail',stagnationWindow:2,maker,checker,exit:{}},
    {id:'polish',kind:'loop',needs:['review'],inputs:{patch:{from:'review',kinds:['patch_checkpoint']}},loopType:'self_refine',maxIterations:3,onExhausted:'fail',stagnationWindow:2,
      worker:{...maker,output:'test_polish_report',prompt:'Polish {{inputs.patch}}'},exit:{minScores:{functional:8,aesthetic:8,interaction:8}}},
  ];
  const def=workflow('loops','serial_shared',nodes);
  await d.json('POST','/workflows',{definition:def},201);
  const result=await d.json<TaskDetail>('POST','/tasks',create(def.id,d.workspace.id),201);
  assert.equal(await completed(d,result.task.id),'completed',JSON.stringify(d.engine.task(result.task.id)));
  assert.deepEqual([reviews,polish],[2,2]);
  const artifacts=d.engine.artifacts(result.task.id);
  assert.equal(artifacts.filter(item=>item.nodeId==='review.checker').length,2);
  const report=artifacts.findLast(item=>item.nodeId==='polish');
  assert.equal(report?.kind,'test_polish_report');
  assert.equal((report?.body as {passed:boolean}).passed,true);
  assert.equal(d.engine.checkpoints(result.task.id).some(item=>item.id===(report?.body as {checkpointId:string}).checkpointId),true);
});

test('stagnating loop pauses and accepts a human decision',async t=>{
  const d=await fixture(t,async()=>({status:'completed',finalText:'',structured:{scores:{functional:2,aesthetic:2,interaction:2},defects:[],fixesApplied:[],screenshots:[]}}));
  const def=workflow('stagnation','serial_shared',[{id:'polish',kind:'loop',needs:[],inputs:{},loopType:'self_refine',maxIterations:4,onExhausted:'fail',stagnationWindow:2,
    worker:{agent:'local',access:'write',prompt:'polish',tools:[],output:'test_polish_report',verify:[]},exit:{minScores:{functional:8}}}]);
  await d.json('POST','/workflows',{definition:def},201);
  const response=await d.json<TaskDetail>('POST','/tasks',create(def.id,d.workspace.id),201),key=response.task.id;
  const approval=await until(()=>d.approvals.list().find(item=>item.taskId===key),Boolean) as Approval;
  assert.equal(d.engine.task(key).task.pauseReason,'loop_stagnation');
  assert.equal(approval.allowGrantIterations,true);
  await d.json('POST','/approvals/'+approval.id+'/resolve',{decision:'allow_once',idempotencyKey:'accept-iteration'});
  assert.equal(await completed(d,key),'completed');
});

for(const strict of [true,false]){
  test(strict ? 'strict quota pauses after checkpoint without switching accounts' : 'quota failover attempts the next exact-model account only',async t=>{
    const attempts:string[]=[];
    const d=await fixture(t,async(req,sink)=>{
      attempts.push(req.account!.account.label);
      assert.equal(req.model,'gpt-6.2-sol');
      await appendFile(join(req.cwd,'README.md'),req.account!.account.label+'\n');
      if(req.account?.account.label==='primary'){
        sink.exhaustion('app_server_rate_limit',Date.now()+600000);
        return {status:'interrupted',finalText:''};
      }
      return {status:'completed',finalText:'done'};
    });
    const add=async(label:string,models:string[],priority:number)=>d.json<Account>('POST','/accounts',{label,models,priority,kind:'official_cli',provider:'openai',cliTool:'codex'},201);
    const primary=await add('primary',['gpt-6.2-sol'],0), wrong=await add('wrong-model',['other'],1), backup=await add('backup',['gpt-6.2-sol'],2);
    const {items}=await d.json<{items:AgentProfile[]}>('GET','/agents');
    const profile=items.find(item=>item.id==='codex')!;
    await d.json('PUT','/agents/codex',{...profile,accountPool:[backup.id,wrong.id,primary.id]});
    const def=workflow('quota','serial_shared',[agent('write')]);
    def.policy.pauseOnQuotaExhausted=strict;
    if(strict)def.policy.checkpointOn=[];
    await d.json('POST','/workflows',{definition:def},201);
    const task=await d.json<TaskDetail>('POST','/tasks',create(def.id,d.workspace.id),201),key=task.task.id;
    assert.equal(await completed(d,key),strict ? 'paused':'completed');
    const outbox=await until(()=>d.repo.events(0,Number.MAX_SAFE_INTEGER).find(event=>event.type==='quota.exhausted'),Boolean);
    assert.deepEqual(attempts,strict ? ['primary']:['primary','backup']);
    assert.equal(outbox?.type==='quota.exhausted' && outbox.payload.action,strict ? 'paused':'failover');
    if(strict){
      assert.equal(d.locks.state(d.workspace.id).held,false);
      assert.deepEqual(d.engine.checkpoints(key).map(cp=>cp.reason),['quota_pause']);
      assert.ok(Number(outbox?.ts)-task.task.createdAt<15000);
    }
  });
}

test('held tasks remain queued until resume, and workflow revisions stay pinned',async t=>{
  const d=await fixture(t);
  const def=workflow('held','single',[agent('step','none')]);
  await d.json('POST','/workflows',{definition:def},201);
  const result=await d.json<TaskDetail>('POST','/tasks',{...create(def.id,d.workspace.id),startImmediately:false},201);
  const key=result.task.id;
  await d.json('PUT','/workflows/held',{baseRevision:1,definition:{...def,name:'Changed'}});
  await sleep(50);
  assert.equal(taskState(d,key),'queued');
  await d.json('POST','/tasks/'+key+'/resume',{},202);
  assert.equal(await completed(d,key),'completed');
  assert.equal(d.engine.task(key).task.workflowRevision,1);
});

test('REST deletion checks revision and rejects invalid apply without mutation',async t=>{
  const d=await fixture(t);
  const path='/workflows/default-six-agent/clone';
  await d.json<WorkflowDocument>('POST',path,{newId:'review-copy',name:'Copy'},201);
  const remove='/workflows/review-copy/nodes/code_review_loop.checker/delete';
  const preview=await d.json<NodeDeletionPlan>('POST',remove,{dryRun:true,rewire:'suggested',baseRevision:1});
  assert.deepEqual(preview.collapsedLoops,['code_review_loop']);
  await d.json('POST',remove,{dryRun:false,rewire:'suggested',baseRevision:2},409);
  const applied=await d.json<NodeDeletionPlan>('POST',remove,{dryRun:false,rewire:'suggested',baseRevision:1});
  assert.equal(applied.applied,true);
  assert.equal(applied.revision,2);
});

test('daemon recovery clears abandoned locks and pauses previously active work',async t=>{
  const d=await fixture(t);
  const def=workflow('restart','single',[agent('node','none')]);
  await d.json('POST','/workflows',{definition:def},201);
  const task=await d.json<TaskDetail>('POST','/tasks',{...create(def.id,d.workspace.id),startImmediately:false},201);
  const key=task.task.id;
  d.repo.run("UPDATE tasks SET state='running',start_requested=1 WHERE id=?",key);
  d.repo.run("UPDATE node_runs SET state='running' WHERE task_id=?",key);
  d.repo.run("INSERT INTO locks VALUES(?,'node_run','stale',?,NULL,NULL,?)",d.workspace.id,key,Date.now());
  await d.close();
  const second=await startDaemon({home:d.home,secrets:d.secrets,adapters:d.adapters,config:d.config,loopbackPort:0});
  try{
    const resumed=second.engine.task(key);
    assert.equal(resumed.task.state,'paused');
    assert.equal(resumed.task.pauseReason,'daemon_restart');
    assert.equal(resumed.nodes[0]?.state,'paused');
    assert.deepEqual(second.locks.state(d.workspace.id),{held:false,waiters:0});
    assert.equal(second.repo.all('SELECT * FROM locks').length,0);
    await second.engine.resume(key,{});
    await until(()=>second.engine.task(key).task.state,state=>state==='completed');
  }finally{await second.close();}
});
