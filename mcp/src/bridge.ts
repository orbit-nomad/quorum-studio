import { createHash,randomUUID,timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import type { IncomingMessage,ServerResponse } from 'node:http';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { DaemonClient } from './daemon-client.ts';
import { mcpServer } from './server.ts';

const hash=(value:string)=>createHash('sha256').update(value).digest();
const limit=1048576;

export async function serveBridge(options:{daemon:DaemonClient;secret:string;port:number;origins:string[]}) {
  if(!/^[A-Za-z0-9_-]{43}$/.test(options.secret))throw new Error('Invalid bridge endpoint secret');
  const endpoint='/mcp/'+options.secret,expected=hash(endpoint);
  const requests=new Map<string,{started:number;count:number}>();
  const owner=new AbortController();
  const pending=new Set<Promise<void>>();
  const handle=async(request:IncomingMessage,response:ServerResponse)=>{
    if(owner.signal.aborted){response.writeHead(503).end();return;}
    const raw=request.url ?? '/';
    response.setHeader('Cache-Control','no-store');
    if(!timingSafeEqual(expected,hash(raw))){response.writeHead(404).end();return;}
    if(request.headers.origin && !options.origins.includes(request.headers.origin)){
      response.writeHead(403).end();return;
    }
    const ip=request.socket.remoteAddress ?? '';
    const now=Date.now();
    for(const [address,bucket] of requests)if(now-bucket.started>=60000)requests.delete(address);
    const bucket=requests.get(ip) ?? {started:now,count:0};
    requests.set(ip,bucket);
    if(++bucket.count>60){response.writeHead(429,{'Retry-After':'60'}).end();return;}
    if(request.method!=='POST'){response.writeHead(405,{Allow:'POST'}).end();return;}
    if(Number(request.headers['content-length'])>limit){response.writeHead(413).end();return;}
    const controller=new AbortController();
    const finished=new Promise<void>(resolve=>{
      response.once('close',()=>{controller.abort();resolve();});
      response.once('finish',resolve);
    });
    const signal=AbortSignal.any([controller.signal,owner.signal]);
    let transport: StreamableHTTPServerTransport|undefined;
    let protocol:Awaited<ReturnType<typeof mcpServer>>|undefined;
    try{
      const chunks:Buffer[]=[];
      let size=0;
      for await(const chunk of request.iterator({destroyOnReturn:false})){
        const bytes=Buffer.isBuffer(chunk) ? chunk:Buffer.from(chunk);
        size+=bytes.length;
        if(size>limit){request.resume();response.writeHead(413).end();return;}
        chunks.push(bytes);
      }
      let input:unknown;
      try{input=JSON.parse(Buffer.concat(chunks,size).toString());}
      catch{response.writeHead(400).end();return;}
      const header=request.headers['idempotency-key'];
      const scope=typeof header==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(header) ? 'bridge:'+header:'bridge:'+randomUUID();
      transport=new StreamableHTTPServerTransport({enableJsonResponse:true});
      protocol=await mcpServer(options.daemon,transport,signal,scope);
      await transport.handleRequest(request,response,input);
    }catch{
      if(!response.headersSent&&!response.destroyed){
        if(owner.signal.aborted)response.setHeader('Connection','close');
        response.writeHead(503).end();
      }
    }finally{
      await finished;
      controller.abort();
      await protocol?.close().catch(()=>{});
      await transport?.close().catch(()=>{});
    }
  };
  const server=createServer((request,response)=>{
    const task=handle(request,response).catch(()=>{response.destroy();});
    pending.add(task);
    void task.then(()=>pending.delete(task));
  });
  server.requestTimeout=30000;server.headersTimeout=10000;
  await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(options.port,'127.0.0.1',()=>{server.off('error',reject);resolve();});});
  let closing:Promise<void>|undefined;
  const close=()=>closing??=(async()=>{
    owner.abort();
    const deadline=setTimeout(()=>server.closeAllConnections(),5000);
    deadline.unref();
    try{
      await new Promise<void>(resolve=>server.close(()=>resolve()));
      await Promise.allSettled(pending);
    }finally{clearTimeout(deadline);}
  })();
  return {server,endpoint,close};
}
