import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import { generateKeyPairSync,randomBytes,sign,verify } from 'node:crypto';
import { join } from 'node:path';
import { appendFile,writeFile,readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import WebSocket from 'ws';
import { fixture,until,agent,workflow } from './fixture.ts';
import type { Approval,ClientFrame,PairResponse,ServerFrame,TaskDetail } from '../src/protocol/index.ts';
import { PairResponseSchema } from '../src/protocol/index.ts';
import { pairingProof,publicKey } from '../src/sync/pairing.ts';
import { helloText,relayServer } from '../src/sync/relay-server.ts';
import type { RelayFrame } from '../src/sync/relay-server.ts';
import { h1Text,h2Text,RelayCipher,relayKeys } from '../src/sync/relay-client.ts';
import { parseTailscale } from '../src/sync/discovery.ts';
import { quotaHeaders,severity } from '../src/gateway/quota.ts';
import { openDatabase } from '../src/store/db.ts';
import { Repo } from '../src/store/repo.ts';

const bearer=(token:string)=>({authorization:'Bearer '+token});
const pending=(id:string):Approval=>({id,kind:'gate',state:'pending',risk:'low',title:'Review fixture',summary:'Approve this test fixture.',files:[],provenance:'quorum',allowAlways:false,allowGrantIterations:false,requestedAt:Date.now()});
const send=(ws:WebSocket,frame:ClientFrame)=>ws.send(JSON.stringify(frame));

test('REST idempotency is authenticated, caller scoped, and rejects changed payloads',async t=>{
  const d=await fixture(t);
  const def=workflow('idem','single',[agent('node','none')]);
  await d.json('POST','/workflows',{definition:def},201);
  const request={title:'Idempotent task',prompt:'Hold',workflowId:def.id,workspaceId:d.workspace.id,startImmediately:false};
  const headers={'Idempotency-Key':'fixture-idem'};
  const responses=await Promise.all([d.call('POST','/tasks',request,d.token,headers),d.call('POST','/tasks',request,d.token,headers)]);
  assert.deepEqual(responses.map(item=>item.status),[201,201]);
  const [first,second]=await Promise.all(responses.map(item=>item.json())) as TaskDetail[];
  assert.equal(first?.task.id,second?.task.id);
  assert.equal((await d.call('POST','/tasks',{...request,title:'Changed'},d.token,headers)).status,409);
  assert.equal((await d.call('POST','/tasks',request,'garbage',headers)).status,401);
  assert.equal(d.engine.tasks().length,1);
});

test('WebSocket replays ordered sparse events, advances cursor, replaces topics, and recovers stale cursors',async t=>{
  const d=await fixture(t);
  d.repo.run("INSERT INTO sqlite_sequence(name,seq) VALUES('events',4294967300)");
  d.repo.writeApproval(pending('apr_1'));
  const def=workflow('sparse','single',[agent('node','none')]);
  await d.json('POST','/workflows',{definition:def},201);
  const task=await d.json<TaskDetail>('POST','/tasks',{title:'Sparse',prompt:'Hold',workflowId:def.id,workspaceId:d.workspace.id,startImmediately:false},201);
  const ws=new WebSocket(d.url.replace('http','ws')+'/ws','quorum.v1',{headers:bearer(d.token)});
  t.after(()=>ws.terminate());
  const frames:ServerFrame[]=[];
  ws.on('message',data=>frames.push(JSON.parse(data.toString())));
  await once(ws,'open');
  const hello=await until(()=>frames.find(frame=>frame.op==='hello'),Boolean);
  assert.ok(hello?.op==='hello'&&hello.lastSeq>2**32);
  send(ws,{op:'subscribe',topics:['approvals'],sinceSeq:4294967300});
  const replay=await until(()=>frames.find(frame=>frame.op==='replay_done'),Boolean);
  assert.equal(replay?.op==='replay_done'&&replay.lastSeq,hello?.op==='hello'&&hello.lastSeq);
  assert.deepEqual(frames.filter(frame=>frame.op==='event').map(frame=>frame.type),['approval.requested']);
  send(ws,{op:'subscribe',topics:['task:*']});
  await until(()=>frames.filter(frame=>frame.op==='replay_done').length,count=>count===2);
  d.repo.writeApproval(pending('apr_2'));
  await d.json('POST','/tasks/'+task.task.id+'/cancel',{},202);
  await until(()=>frames.some(frame=>frame.op==='event'&&frame.type==='task.state'),Boolean);
  assert.equal(frames.filter(frame=>frame.op==='event'&&frame.type==='approval.requested').length,1);
  send(ws,{op:'subscribe',topics:['approvals'],sinceSeq:1});
  const resync=await until(()=>frames.find(frame=>frame.op==='resync_required'),Boolean);
  assert.equal(resync?.op==='resync_required'&&resync.reason,'since_too_old');
});

test('wrong WebSocket subprotocol closes and unauthenticated upgrade is denied',async t=>{
  const d=await fixture(t);
  const url=d.url.replace('http','ws')+'/ws';
  const ws=new WebSocket(url,'wrong.v1',{headers:bearer(d.token)});
  const [code]=await once(ws,'close');
  assert.equal(code,4009);
  const unauthorized=new WebSocket(url,'quorum.v1');
  unauthorized.on('error',()=>{});
  const response=await new Promise<number>(resolve=>unauthorized.on('unexpected-response',(_request,value)=>{
    value.resume();resolve(value.statusCode!);
  }));
  assert.equal(response,401);
});

test('tool scope rejects spoofing and approval retries execute a side effect once',async t=>{
  const d=await fixture(t);
  const workspaceId=d.workspace.id;
  const token=d.tokens.issue({nodeRunId:'run_fixture',workspaceId,tools:['quorum_create_checkpoint'],expiresAt:Date.now()+5000});
  await d.json('PATCH','/workspaces/'+workspaceId,{policy:{tools:{quorum_create_checkpoint:'ask'}}});
  const body={tool:'quorum_create_checkpoint',callId:'checkpoint-call',args:{label:'MCP point'},context:{nodeRunId:'run_fixture',workspaceId},provenance:'user'};
  assert.equal((await d.call('POST','/tools/invoke',{...body,context:{...body.context,workspaceId:'ws_other'}},token)).status,403);
  assert.equal((await d.call('POST','/tools/invoke',{...body,tool:'quorum_inspect_diff',args:{}},token)).status,403);
  const requests=[d.call('POST','/tools/invoke',body,token),d.call('POST','/tools/invoke',body,token)];
  const approval=await until(()=>d.approvals.list().find(item=>item.state==='pending'),Boolean);
  assert.equal(approval?.provenance,'mcp');
  const conflict=await d.call('POST','/tools/invoke',{...body,args:{label:'Different'}},token);
  assert.equal(conflict.status,409);
  const resolution={decision:'allow_once',idempotencyKey:'fixture-allow-once'};
  await d.json('POST','/approvals/'+approval?.id+'/resolve',resolution);
  await d.json('POST','/approvals/'+approval?.id+'/resolve',resolution);
  const resolved=await Promise.all(requests.map(async request=>(await request).json()));
  assert.deepEqual(resolved[0],resolved[1]);
  assert.equal(resolved[0].ok,true);
  assert.equal(d.repo.all('SELECT * FROM checkpoints WHERE workspace_id=?',workspaceId).length,1);
  d.tokens.revoke('run_fixture');
  assert.equal((await d.call('POST','/tools/invoke',body,token)).status,401);
});

test('real Git checkpoints preserve the index and support literal per-file rollback',async t=>{
  const d=await fixture(t);
  const path=join(d.checkout,'README.md');
  await writeFile(path,'staged\n');
  await d.gitCommand('add','README.md');
  await appendFile(path,'working\n');
  const checkpoint=await d.git.checkpoint(d.workspace,'manual','Save both staged and unstaged content');
  const head=(await d.gitCommand('rev-parse','HEAD')).stdout;
  const staged=(await d.gitCommand('diff','--cached')).stdout;
  await writeFile(path,'changed\n');
  await writeFile(join(d.checkout,'other.txt'),'keep me\n');
  const rollback=await d.engine.revert(d.workspace.id,checkpoint.id,'README.md');
  assert.equal(rollback.reason,'pre_rollback');
  assert.equal(await readFile(path,'utf8'),'staged\nworking\n');
  assert.equal(await readFile(join(d.checkout,'other.txt'),'utf8'),'keep me\n');
  assert.equal((await d.gitCommand('rev-parse','HEAD')).stdout,head);
  assert.equal((await d.gitCommand('diff','--cached')).stdout,staged);
  await assert.rejects(d.engine.revert(d.workspace.id,checkpoint.id,'../outside'),{status:422});
});

test('workspace FIFO lock excludes 50 concurrent writers',async t=>{
  const d=await fixture(t);
  let concurrent=0;
  const observed:number[]=[];
  await Promise.all(Array.from({length:50},(_,index)=>(async()=>{
    const release=await d.locks.acquire(d.workspace.id,{kind:'user',id:'holder_'+index},{wait:true});
    try{
      assert.equal(concurrent++,0);
      observed.push(index);
      await sleep((index*17)%4);
      concurrent--;
    }finally{release();}
  })()));
  assert.deepEqual(observed,Array.from({length:50},(_,index)=>index));
  assert.deepEqual(d.locks.state(d.workspace.id),{held:false,waiters:0});
});

test('outbox transaction rolls back events and preserves monotonic sequence after pruning',()=>{
  const repo=new Repo(openDatabase(':memory:'));
  assert.throws(()=>repo.transaction(()=>{repo.writeApproval(pending('rollback'));throw new Error('rollback');}),/rollback/);
  assert.equal(repo.events(0,99).length,0);
  assert.equal(repo.all('SELECT * FROM approvals').length,0);
  repo.writeApproval(pending('committed'));
  const before=repo.eventBounds();
  repo.prune(Date.now()+8*86400000);
  assert.equal(repo.eventBounds().lastSeq,before.lastSeq);
  repo.writeApproval(pending('next'));
  assert.ok(repo.eventBounds().lastSeq>before.lastSeq);
  repo.db.close();
});

test('pairing, Watch delegation and actual E2EE relay REST round-trip',async t=>{
  const d=await fixture(t);
  const service=await relayServer({host:'127.0.0.1',port:0,data:join(d.root,'relay')});
  t.after(service.close);
  const address=service.server.address() as {port:number};
  const relay='ws://127.0.0.1:'+address.port;
  await d.json('PATCH','/sync/settings',{relayEnabled:true,relayUrl:relay});
  await until(()=>d.status().relay.connected,Boolean);
  const offer=d.pairing.offer('full');
  const qr=new URL(offer.qrPayload);
  const signing=generateKeyPairSync('ed25519').privateKey, agreement=generateKeyPairSync('x25519').privateKey;
  const pub=signing.export({format:'jwk'}).x!, x=agreement.export({format:'jwk'}).x!;
  const proof=pairingProof(Buffer.from(qr.searchParams.get('s')!,'base64url'),d.health().daemonId,d.status().certFingerprint,pub,x);
  const request={code:offer.code,method:'qr',deviceName:'Test iPhone',platform:'ios',devicePublicKey:pub,deviceAgreementKey:x,proof};
  const forbidden=await d.router.dispatch('POST','/api/v1/sync/pair',{},request,'relay',new AbortController().signal);
  assert.equal(forbidden.status,403);
  const direct=await d.router.dispatch('POST','/api/v1/sync/pair',{},request,'remote',new AbortController().signal);
  assert.equal(direct.status,201);
  const paired=PairResponseSchema.parse(direct.body);
  const watch=await d.json<PairResponse>('POST','/sync/devices/delegate',{deviceName:'Test Watch',platform:'watchos',scope:'approve',devicePublicKey:pub,deviceAgreementKey:x},201,paired.deviceToken);
  assert.equal(watch.scope,'approve');
  await sleep(40);
  const ws=new WebSocket(relay+'/v1/link');
  t.after(()=>ws.terminate());
  const inbox:RelayFrame[]=[];
  ws.on('message',data=>inbox.push(JSON.parse(data.toString())));
  await once(ws,'open');
  const deviceId=paired.deviceId,roomId=paired.relayRoomId!;
  const hello={role:'device' as const,deviceId,roomId,ts:Date.now(),nonce:randomBytes(18).toString('base64url')};
  ws.send(JSON.stringify({op:'hello',...hello,pub,sig:sign(null,Buffer.from(helloText(hello)),signing).toString('base64url')}));
  await until(()=>inbox.some(frame=>frame.op==='welcome'),Boolean);
  const ephemeral=generateKeyPairSync('x25519').privateKey,eph=ephemeral.export({format:'jwk'}).x!,ts=Date.now();
  const h1={t:'h1',eph,ts,sig:sign(null,Buffer.from(h1Text(eph,roomId,deviceId,ts)),signing).toString('base64url')};
  ws.send(JSON.stringify({op:'frame',from:deviceId,to:'daemon',n:'',ct:JSON.stringify(h1)}));
  const hello2=await until(()=>inbox.find(frame=>frame.op==='frame'&&frame.n===''),Boolean);
  assert.equal(hello2?.op,'frame');
  if(hello2?.op!=='frame')return;
  const h2=JSON.parse(hello2.ct) as {t:string;eph:string;ts:number;sig:string};
  assert.equal(h2.t,'h2');
  assert.ok(verify(null,Buffer.from(h2Text(h2.eph,eph,roomId,deviceId,h2.ts)),publicKey('ed25519',paired.identityPublicKey),Buffer.from(h2.sig,'base64url')));
  const keys=relayKeys(ephemeral,h2.eph,agreement,paired.agreementPublicKey,roomId,deviceId);
  const cipher=new RelayCipher(keys,deviceId,'daemon');
  ws.send(JSON.stringify(cipher.seal({t:'req',id:'status',method:'GET',path:'/api/v1/sync/status',auth:paired.deviceToken})));
  const reply=await until(()=>inbox.find(frame=>frame.op==='frame'&&frame.n!==''),Boolean);
  assert.equal(reply?.op,'frame');
  if(reply?.op==='frame'){
    const decoded=cipher.open(reply);
    assert.equal(decoded.t,'res');
    if(decoded.t==='res')assert.equal(decoded.status,200);
  }
  const disconnected=once(ws,'close');
  await d.call('DELETE','/sync/devices/'+paired.deviceId);
  assert.equal((await disconnected)[0],4001);
  assert.equal((await d.call('GET','/tasks',undefined,watch.deviceToken)).status,401);
});

test('quota severity and reset units, Tailscale parsing',()=>{
  assert.deepEqual([severity(undefined,false),severity(69.9,false),severity(70,false),severity(90,false),severity(undefined,true)],['gray','green','yellow','red','red']);
  const headers=new Headers({'x-ratelimit-limit-requests':'100','x-ratelimit-remaining-requests':'20','x-ratelimit-reset-requests':'6m20ms',
    'anthropic-ratelimit-input-tokens-limit':'1000','anthropic-ratelimit-input-tokens-remaining':'50','anthropic-ratelimit-input-tokens-reset':'2026-12-04T03:00:00Z'});
  const windows=quotaHeaders(headers,1796339307000);
  assert.equal(windows[0]?.resetAt,1796339667020);
  assert.equal(windows[0]?.usedPercent,80);
  assert.equal(windows[1]?.usedPercent,95);
  assert.deepEqual(parseTailscale({BackendState:'Running',Self:{DNSName:'example.ts.net.',TailscaleIPs:['100.64.0.5']}}),
    {detected:true,magicDnsName:'example.ts.net',ips:['100.64.0.5'],backendState:'Running'});
});

test('terminal pipe mode emits ordered output and retains only the recent 256 KiB',async t=>{
  const d=await fixture(t);
  const {Terminals}=await import('../src/workspace/terminal.ts');
  const terminals=new Terminals(d.repo,false);
  t.after(()=>terminals.close());
  const chunks:number[]=[];
  let exitCode:number|undefined;
  const release=d.repo.onVolatile(frame=>{
    if(frame.type==='terminal.output'){
      chunks.push(frame.payload.offset);
      if(frame.payload.exitCode!==undefined)exitCode=frame.payload.exitCode;
    }
  });
  try{
    const info=await terminals.create(d.workspace,{command:[process.execPath,'-e','process.stdout.write(Buffer.alloc(300000, 97))'],rows:20,cols:80});
    assert.equal(info.pty,false);
    await until(()=>exitCode,value=>value===0);
    const scrollback=terminals.scrollback(d.workspace.id,info.id);
    assert.equal(scrollback.offset,300000-262144);
    assert.deepEqual(Buffer.from(scrollback.dataB64,'base64'),Buffer.alloc(262144,97));
    assert.deepEqual(chunks,[...chunks].sort((a,b)=>a-b));
    assert.equal(chunks.at(-1),300000);
    assert.throws(()=>terminals.input(d.workspace.id,info.id,'YQ=='),{status:409});
  }finally{release();}
});
