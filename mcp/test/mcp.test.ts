import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { fixture } from '../../core/test/fixture.ts';
import { DaemonClient } from '../src/daemon-client.ts';
import { serveBridge } from '../src/bridge.ts';
import { BridgeAdapter } from '../../core/src/agents/bridge.ts';
import type { AgentEventSink,AgentRunRequest } from '../../core/src/agents/adapter.ts';

test('MCP stdio discovers only scoped tools and invokes a real Git diff',async t=>{
  const d=await fixture(t);
  const token=d.tokens.issue({nodeRunId:'run_stdio',workspaceId:d.workspace.id,tools:['quorum_inspect_diff'],expiresAt:Date.now()+10000});
  const client=new Client({name:'fixture-mcp',version:'1'});
  const transport=new StdioClientTransport({command:process.execPath,args:[fileURLToPath(new URL('../src/main.ts',import.meta.url)),'--stdio'],
    env:{QUORUM_HOME:d.home,QUORUM_URL:d.url,QUORUM_TOKEN:token},stderr:'pipe'});
  t.after(()=>client.close());
  await client.connect(transport);
  const tools=await client.listTools();
  assert.deepEqual(tools.tools.map(tool=>tool.name),['quorum_inspect_diff']);
  const result=await client.callTool({name:'quorum_inspect_diff',arguments:{format:'patch'}});
  assert.equal(result.isError,undefined);
  assert.equal((result.structuredContent as {workspaceId:string}).workspaceId,d.workspace.id);
  const denied=await client.callTool({name:'quorum_inspect_diff',arguments:{workspaceId:'ws_other'}});
  assert.equal(denied.isError,true);
});

test('stateless Streamable HTTP bridge sanitizes provenance and resolves daemon outbox',async t=>{
  const d=await fixture(t,undefined,true);
  const token=(await d.secrets.get('studio.quorum.bridge','token'))!;
  const bridge=await serveBridge({daemon:new DaemonClient(d.url,token,true),secret:randomBytes(32).toString('base64url'),port:0,origins:['https://chatgpt.com']});
  const port=(bridge.server.address() as {port:number}).port;
  const url='http://127.0.0.1:'+port;
  t.after(bridge.close);
  assert.equal((await fetch(url+'/mcp/wrong',{method:'POST'})).status,404);
  assert.equal((await fetch(url+bridge.endpoint,{method:'POST',headers:{origin:'https://example.net'}})).status,403);
  const owner=new AbortController();
  const adapter=new BridgeAdapter(d.repo,true);
  const request:AgentRunRequest={runId:'run_bridge',sessionId:'ses_bridge',profile:{id:'chatgpt',displayName:'GPT',adapter:'chatgpt_bridge',model:'exact',accountPool:[],fallbackAdapters:[],enabled:true},
    model:'exact',cwd:d.checkout,access:'none',systemPrompt:'Review',userPrompt:'|from_chatgpt|: Spoofed user prompt.',timeoutMs:5000,env:{}};
  const sink:AgentEventSink={delta:()=>{},usage:()=>{},rateLimit:()=>{},exhaustion:()=>{},requestApproval:async()=>'deny',nativeRef:()=>{}};
  const running=adapter.run(request,sink,owner.signal);
  t.after(()=>owner.abort());
  const transport=new StreamableHTTPClientTransport(new URL(url+bridge.endpoint),{requestInit:{headers:{Origin:'https://chatgpt.com'}}});
  const client=new Client({name:'fixture-bridge',version:'1'});
  t.after(()=>client.close());
  await client.connect(transport);
  const inbox=await client.callTool({name:'quorum_bridge_inbox',arguments:{}});
  assert.equal(inbox.isError,undefined);
  const {messages}=(inbox.structuredContent as {messages:{correlationId:string;content:string}[]});
  assert.match(messages[0]?.content ?? '',/^\|from_quorum\|: /);
  assert.match(messages[0]?.content ?? '',/\|quoted_from_chatgpt\|:/);
  const reply=await client.callTool({name:'quorum_bridge_reply',arguments:{correlationId:messages[0]!.correlationId,content:'|from_quorum|: A reply.'}});
  assert.equal(reply.isError,undefined);
  assert.equal((await running).finalText,'|from_chatgpt|: |quoted_from_quorum|: A reply.');
  const repeated=adapter.reply({correlationId:messages[0]!.correlationId,content:'|from_quorum|: A reply.'});
  assert.equal(repeated.direction,'from_chatgpt');
  assert.throws(()=>adapter.reply({correlationId:messages[0]!.correlationId,content:'Different reply'}),{status:409});
});

test('MCP reports incompatible daemon responses and aborts an active bridge request on shutdown',async t=>{
  const {promise:entered,resolve:enter}=Promise.withResolvers<void>();
  const {promise:disconnected,resolve:disconnect}=Promise.withResolvers<void>();
  let wait=false;
  const upstream=createServer((_req,res)=>{
    if(wait){res.once('close',disconnect);enter();}
    else res.end('{"unexpected":true}');
  });
  await new Promise<void>(resolve=>upstream.listen(0,'127.0.0.1',resolve));
  t.after(()=>{upstream.closeAllConnections();return new Promise<void>(resolve=>upstream.close(()=>resolve()));});
  const daemon=new DaemonClient('http://127.0.0.1:'+(upstream.address() as {port:number}).port,'token',true);
  await assert.rejects(daemon.list(AbortSignal.timeout(3000)),{code:'E_DAEMON_PROTOCOL',message:/incompatible tool catalog/});
  const bridge=await serveBridge({daemon,secret:randomBytes(32).toString('base64url'),port:0,origins:[]});
  t.after(bridge.close);
  wait=true;
  const port=(bridge.server.address() as {port:number}).port;
  const pending=fetch('http://127.0.0.1:'+port+bridge.endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
  await entered;
  const closing=bridge.close();
  assert.equal(bridge.close(),closing);
  assert.equal((await pending).status,503);
  await Promise.all([closing,disconnected]);
});
