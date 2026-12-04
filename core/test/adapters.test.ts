import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { mkdtemp,readFile,writeFile,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';
import { CodexAdapter } from '../src/agents/codex.ts';
import { CliAdapter } from '../src/agents/cli.ts';
import { HttpAdapter } from '../src/agents/http-llm.ts';
import type { AgentEventSink,AgentRunRequest } from '../src/agents/adapter.ts';
import type { Account,QuotaWindow,UsageTotals } from '../src/protocol/index.ts';

function recorder() {
  const events=new EventEmitter(),usage:UsageTotals[]=[],windows:QuotaWindow[]=[];
  let text='',native='';
  const sink:AgentEventSink={delta:(part,value)=>{if(part==='text')text+=value;events.emit('delta',part,value);},usage:entry=>usage.push(entry),
    rateLimit:entry=>windows.push(...entry),exhaustion:()=>{},requestApproval:async()=>{events.emit('approval');return 'allow_once';},nativeRef:value=>{native=value;}};
  return {sink,events,usage,windows,get text(){return text;},get native(){return native;}};
}
const request=(cwd:string):AgentRunRequest=>({runId:'run_recorded',sessionId:'ses_recorded',profile:{id:'fixture',displayName:'Fixture',adapter:'codex_app_server',model:'fixture-model',accountPool:[],fallbackAdapters:[],enabled:true},
  cwd,model:'fixture-model',access:'read',systemPrompt:'System',userPrompt:'Prompt',timeoutMs:7000,env:{}});

test('Codex app-server handshake, approval, steering and terminal status through stdio',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'quorum-app-server-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const executable=join(dir,'fake-codex');
  await writeFile(executable,'#!'+process.execPath+'\n'+`
const rl=require('node:readline').createInterface({input:process.stdin});
const send=value=>process.stdout.write(JSON.stringify(value)+'\\n');
let phase=0,approved=false,steered=false;
const finish=()=>{if(steered && approved) send({method:'turn/completed',params:{turn:{id:'T',status:process.env.FAIL_TURN ? 'failed':'completed'}}});};
if(process.argv[2]==='--version'){console.log('codex fixture');process.exit();}
rl.on('line',line=>{
  const message=JSON.parse(line);
  const {id,method,params,result}=message;
  const answer=(value)=>send({id,result:value});
  if(method==='initialize'&&phase===0&&params.clientInfo.name==='quorumd'){phase=1;answer({});}
  else if(method==='initialized'&&phase===1){phase=2;}
  else if(method==='thread/start'&&phase===2&&params.model==='fixture-model'&&params.sandbox==='read-only'){phase=3;answer({thread:{id:'TH'}});}
  else if(method==='turn/start'&&phase===3&&params.threadId==='TH'){
    answer({turn:{id:'T'}});
    send({id:'approval',method:'item/commandExecution/requestApproval',params:{command:'git status'}});
    send({method:'item/agentMessage/delta',params:{delta:'Hello'}});
    send({method:'thread/tokenUsage/updated',params:{tokenUsage:{last:{inputTokens:17,outputTokens:3,cachedInputTokens:2,reasoningOutputTokens:1}}}});
  }else if(id==='approval'){approved=result?.decision==='accept';finish();}
  else if(method==='turn/steer'&&params.expectedTurnId==='T'){steered=true;answer({turnId:'T'});finish();}
  else if(method==='account/rateLimits/read'&&phase===2){answer({rateLimits:{primary:{usedPercent:72,windowDurationMins:300,resetsAt:1800000000}}});}
  else if(method)send({id,error:{message:'Unexpected '+method}});
});
`,{mode:0o755});
  const adapter=new CodexAdapter(executable);
  assert.equal((await adapter.available()).ok,true);
  const quota=await adapter.limits({});
  assert.deepEqual(quota,[{window:'5h',usedPercent:72,source:'cli_status',resetAt:1800000000000}]);
  for(const fail of [false,true]){
    const capture=recorder();
    const req=request(dir);
    if(fail)req.env.FAIL_TURN='1';
    const steering=new Promise<void>((resolve,reject)=>capture.events.once('delta',()=>{
      setImmediate(()=>{void adapter.steer(req.sessionId,'Retain the exact model').then(resolve,reject);});
    }));
    const result=await adapter.run(req,capture.sink,AbortSignal.timeout(6000));
    await steering;
    assert.equal(result.status,fail ? 'failed':'completed');
    assert.equal(capture.text,'Hello');
    assert.equal(capture.native,'TH');
    assert.equal(capture.usage[0]?.inputTokens,17);
  }
});

test('Claude CLI streams NDJSON and receives structured schema as one argument',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'quorum-cli-fixture-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const executable=join(dir,'fake-claude');
  await writeFile(executable,'#!'+process.execPath+'\n'+`
const args=process.argv.slice(2);
if(args[0]==='--version'){console.log('Claude fixture');process.exit();}
const schema=JSON.parse(args[args.indexOf('--json-schema')+1]);
if(schema.type!=='object'||args[args.indexOf('--permission-mode')+1]!=='plan')process.exit(1);
process.stdin.resume();
process.stdin.once('end',()=>{
  console.log('diagnostic, not JSON');
  console.log(JSON.stringify({type:'stream_event',session_id:'native-claude',event:{delta:{text:'Draft'}}}));
  console.log(JSON.stringify({type:'result',result:'Final',structured_output:{text:'Final'},usage:{input_tokens:8,output_tokens:4,cache_read_input_tokens:3}}));
});
`,{mode:0o755});
  const capture=recorder(),adapter=new CliAdapter('claude_cli',executable);
  const result=await adapter.run({...request(dir),outputSchema:{type:'object'}},capture.sink,AbortSignal.timeout(6000));
  assert.deepEqual(result,{status:'completed',finalText:'Final',structured:{text:'Final'}});
  assert.equal(capture.native,'native-claude');
  assert.equal(capture.text,'Draft');
  assert.equal(capture.usage[0]?.cachedInputTokens,3);
});

test('OpenAI-compatible SSE preserves exact model and runs scoped function tools before structured output',async t=>{
  const bodies:Record<string,any>[]=[];
  const server=createServer(async(req,res)=>{
    const chunks:Buffer[]=[];
    for await(const chunk of req)chunks.push(Buffer.from(chunk));
    const body=JSON.parse(Buffer.concat(chunks).toString());
    bodies.push(body);
    const batches=[
      [{choices:[{delta:{tool_calls:[{index:0,id:'call_fixture',function:{name:'quorum_inspect_diff',arguments:'{"format":'}}]}}]},
        {choices:[{delta:{tool_calls:[{index:0,function:{arguments:'"stat"}'}}]}}]}],
      [{choices:[{delta:{content:'I inspected the diff.'}}],usage:{prompt_tokens:18,completion_tokens:6}}],
      [{choices:[{delta:{content:'{"text":"complete"}'}}],usage:{prompt_tokens:21,completion_tokens:9}}],
    ];
    res.writeHead(200,{'content-type':'text/event-stream','x-ratelimit-limit-requests':'100','x-ratelimit-remaining-requests':'25','x-ratelimit-reset-requests':'6m20ms'});
    for(const event of batches[bodies.length-1] ?? [])res.write('data: '+JSON.stringify(event)+'\r\n\r\n');
    res.end('data: [DONE]\n\n');
  });
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>{server.closeAllConnections();return new Promise<void>(resolve=>server.close(()=>resolve()));});
  const port=(server.address() as {port:number}).port;
  const account:Account={id:'acct_fixture',kind:'relay',provider:'custom',dialect:'openai',baseUrl:'http://127.0.0.1:'+port+'/v1',label:'Fixture',
    models:['fixture-model'],modelAliases:{alias:'fixture-model'},priority:0,enabled:true,hasSecret:true,balanceProbe:{kind:'none',intervalSec:300},windowLimits:[],
    health:'healthy',createdAt:Date.now(),updatedAt:Date.now()};
  const capture=recorder();
  const result=await new HttpAdapter('openai_api').run({...request(process.cwd()),account:{account,upstreamModel:'fixture-model',secret:'synthetic-test-secret',env:{}},
    tools:['quorum_inspect_diff'],outputSchema:{type:'object'},invokeTool:async(name,args,id)=>{
      assert.equal(name,'quorum_inspect_diff');
      assert.deepEqual(args,{format:'stat'});
      assert.equal(id,'call_fixture');
      return {files:0};
    },
  },capture.sink,AbortSignal.timeout(6000));
  assert.deepEqual(result,{status:'completed',finalText:'{"text":"complete"}'});
  assert.equal(bodies.length,3);
  assert.ok(bodies.every(body=>body.model==='fixture-model'));
  assert.equal(bodies[0]?.response_format,undefined);
  assert.equal(bodies[1]?.messages.at(-1)?.content,'{"files":0}');
  assert.ok(bodies[2]?.response_format);
  assert.equal(bodies[2]?.tools,undefined);
  assert.equal(capture.windows[0]?.usedPercent,75);
  assert.equal(capture.usage.reduce((sum,item)=>sum+item.inputTokens,0),39);
});

test('all tool-enabled CLI adapters pass through the scoped MCP server and token',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'quorum-cli-mcp-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const executable=join(dir,'fixture-cli');
  const mcpConfigPath=join(dir,'mcp.json');
  const defaults=join(dir,'gemini-defaults.json');
  await writeFile(executable,'#!'+process.execPath+'\n'+"\nconst fs=require('node:fs');\nconst args=process.argv.slice(2);\nconst option=key=>args[args.indexOf(key)+1];\nlet server;\nif(process.env.QUORUM_FIXTURE_KIND==='gemini_cli'){\n  const settings=JSON.parse(fs.readFileSync(process.env.GEMINI_CLI_SYSTEM_DEFAULTS_PATH,'utf8'));\n  server=settings.mcpServers[option('--allowed-mcp-server-names')];\n  if(settings.general?.fixture!==true || process.env.GEMINI_CLI_SYSTEM_SETTINGS_PATH!=='leave-admin-settings-alone')process.exit(4);\n}else if(process.env.QUORUM_FIXTURE_KIND==='deepseek_cli'){\n  const patch=JSON.parse(fs.readFileSync(option('--patch'),'utf8'));\n  const row=patch[0].insert[0];\n  if(row.name!=='@deepseek-ai/dsh-mcp-client'||row.config.transport!=='stdio'||!row.config.failOnStartupError)process.exit(5);\n  server=row.config;\n}else{\n  const flag=process.env.QUORUM_FIXTURE_KIND==='claude_cli' ? '--mcp-config':'--settings';\n  server=JSON.parse(fs.readFileSync(option(flag),'utf8')).mcpServers.quorum;\n}\nif(server.command!=='node'||server.args.join(' ')!=='fixture-mcp.ts --stdio'||server.env.QUORUM_TOKEN!=='synthetic-token'||server.env.QUORUM_URL!=='http://127.0.0.1:1234')process.exit(6);\nprocess.stdin.resume();\nconsole.log(JSON.stringify({type:'result',result:'MCP config received'}));\n",{mode:0o755});
  await writeFile(mcpConfigPath,JSON.stringify({mcpServers:{quorum:{command:'node',args:['fixture-mcp.ts','--stdio'],
    env:{QUORUM_TOKEN:'synthetic-token',QUORUM_URL:'http://127.0.0.1:1234'}}}}),{mode:0o600});
  await writeFile(defaults,JSON.stringify({general:{fixture:true}}));
  for(const kind of ['claude_cli','agy_cli','gemini_cli','deepseek_cli'] as const){
    const adapter=new CliAdapter(kind,executable);
    const req={...request(dir),tools:['quorum_inspect_diff' as const],env:{
      QUORUM_FIXTURE_KIND:kind,GEMINI_CLI_SYSTEM_SETTINGS_PATH:'leave-admin-settings-alone',GEMINI_CLI_SYSTEM_DEFAULTS_PATH:defaults,
    }};
    const failed=await adapter.run(req,recorder().sink,AbortSignal.timeout(5000));
    assert.equal(failed.errorCode,'E_ADAPTER_CRASH',kind);
    const result=await adapter.run({...req,mcpConfigPath},recorder().sink,AbortSignal.timeout(5000));
    assert.equal(result.status,'completed',kind);
    assert.equal(result.finalText,'MCP config received',kind);
  }
});

test('Codex limits reaps a child that ignores SIGTERM and CLI callback failures stop their child',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'quorum-adapter-shutdown-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const executable=join(dir,'stubborn-agent'),pidPath=join(dir,'pid');
  await writeFile(executable,'#!'+process.execPath+'\n'+[
    "const fs=require('node:fs');",
    "process.on('SIGTERM',()=>{});",
    "setInterval(()=>{},1000);",
    "if(process.argv[2]==='app-server'){",
    "  fs.writeFileSync(process.env.QUORUM_TEST_PID,String(process.pid));",
    "  const lines=require('node:readline').createInterface({input:process.stdin});",
    "  lines.on('line',line=>{const {id,method}=JSON.parse(line);if(id)console.log(JSON.stringify({id,result:method==='initialize'?{}:{rateLimits:{primary:{usedPercent:20}}}}));});",
    "}else console.log(JSON.stringify({type:'delta',text:'partial output'}));",
  ].join('\n'),{mode:0o755});
  const code=new CodexAdapter(executable);
  assert.equal((await code.limits({QUORUM_TEST_PID:pidPath}))[0]?.usedPercent,20);
  const pid=Number(await readFile(pidPath,'utf8'));
  assert.throws(()=>process.kill(pid,0),{code:'ESRCH'});
  const cli=new CliAdapter('claude_cli',executable);
  const {sink}=recorder();
  let child:number|undefined;
  sink.delta=()=>{throw new Error('Output consumer failed');};
  const result=await cli.run({...request(dir),onProcess:pid=>{child=pid;}},sink,AbortSignal.timeout(3000));
  assert.equal(result.errorMessage,'Could not handle agent CLI output');
  assert.ok(child);
  assert.throws(()=>process.kill(child!,0),{code:'ESRCH'});
  const missing=await new CliAdapter('claude_cli',join(dir,'missing')).run(request(dir),recorder().sink,AbortSignal.timeout(3000));
  assert.equal(missing.errorMessage,'Agent CLI executable is unavailable');
});

test('HTTP adapter identifies broken SSE and never replays an interrupted stream',async t=>{
  let calls=0;
  const server=createServer((req,res)=>{
    ++calls;
    req.resume();
    res.writeHead(200,{'content-type':'text/event-stream'});
    res.end('data: {"choices":[{"delta":{"content":"partial"}}]}\n\ndata: {"choices":[');
  });
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>{server.closeAllConnections();return new Promise<void>(resolve=>server.close(()=>resolve()));});
  const account:Account={id:'acct_broken',kind:'relay',provider:'custom',dialect:'openai',baseUrl:'http://127.0.0.1:'+(server.address() as {port:number}).port,
    label:'Broken fixture',models:['fixture-model'],modelAliases:{},priority:0,enabled:true,hasSecret:false,balanceProbe:{kind:'none',intervalSec:300},
    windowLimits:[],health:'unknown',createdAt:Date.now(),updatedAt:Date.now()};
  const capture=recorder();
  const result=await new HttpAdapter('openai_api').run({...request(process.cwd()),account:{account,upstreamModel:'fixture-model',env:{}}},capture.sink,AbortSignal.timeout(3000));
  assert.equal(result.errorCode,'E_ADAPTER_CRASH');
  assert.match(result.errorMessage ?? '',/stream ended unexpectedly/);
  assert.equal(capture.text,'partial');
  assert.equal(calls,1);
});
