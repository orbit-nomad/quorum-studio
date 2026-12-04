import { randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import type { DaemonClient } from './daemon-client.ts';
import { registerTools } from './tools.ts';

export async function mcpServer(daemon:DaemonClient,transport:Transport,signal:AbortSignal,scope:string) {
  const server=new McpServer({name:'quorum-mcp',version:'0.1.0'});
  const tools=await daemon.list(AbortSignal.any([signal,AbortSignal.timeout(5000)]));
  registerTools(server,daemon,tools,signal,scope);
  await server.connect(transport);
  return server;
}

export async function stdio(daemon:DaemonClient):Promise<void>{
  const owner=new AbortController();
  const transport=new StdioServerTransport();
  const stop=()=>owner.abort();
  process.stdin.once('end',stop);
  process.stdin.once('close',stop);
  process.once('SIGINT',stop);
  process.once('SIGTERM',stop);
  let server:Awaited<ReturnType<typeof mcpServer>>|undefined;
  try{
    server=await mcpServer(daemon,transport,owner.signal,randomUUID());
    if(!owner.signal.aborted)await new Promise<void>(resolve=>owner.signal.addEventListener('abort',()=>resolve(),{once:true}));
  }catch(error){
    if(!owner.signal.aborted)throw error;
  }finally{
    process.stdin.off('end',stop);
    process.stdin.off('close',stop);
    process.off('SIGINT',stop);
    process.off('SIGTERM',stop);
    await server?.close();
  }
}
