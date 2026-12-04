import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { createServer as createTlsServer } from 'node:https';
import type { IncomingMessage,Server,ServerResponse } from 'node:http';
import type { z } from 'zod';
import type { ApiErrorBody,JsonValue } from '../protocol/index.ts';
import { ApiError,canonical,decode,digest,encode } from '../store/repo.ts';
import type { Repo } from '../store/repo.ts';
import type { Caller } from '../tools/invoke.ts';

export type Transport='loopback'|'remote'|'relay';
export interface RouteContext {
  params: Record<string,string>; query:URLSearchParams; caller:Caller; signal:AbortSignal; transport:Transport; source?:string;
  body<T>():T;
}
type Method='GET'|'POST'|'PUT'|'PATCH'|'DELETE';
export interface Route {
  method:Method; pattern:string; scopes:Caller['scope'][]; anonymous?:boolean; transport?:Transport; bodySchema?:z.ZodType;
  status?:number; handler:(context:RouteContext)=>unknown;
}
type Response={status:number;body?:JsonValue;headers?:Record<string,string>};
const noCaller: Caller={id:'anonymous',name:'Anonymous',scope:'read'};
const sizeLimit=2*1024*1024;
const idempotencyTtl=86400000;

export function errorResponse(error:unknown): Response {
  let fault: ApiError;
  if(error instanceof ApiError) fault=error;
  else {
    const logRef=randomUUID();
    console.error('Request failed',logRef,error instanceof Error ? error.name : 'unknown');
    fault=new ApiError(500,'internal','Internal error',{logRef});
  }
  const body: ApiErrorBody={error:{code:fault.code,message:fault.message,...(fault.details ? {details:fault.details} : {})}};
  return {status:fault.status,body:JSON.parse(encode(body)),...(fault.code==='rate_limited' ? {headers:{'Retry-After':'60'}} : {})};
}

export class Router {
  #routes: {route:Route; pattern:RegExp;keys:string[]}[];
  #repo: Repo;
  #auth: (token:string,transport:Transport)=>Caller|undefined;
  #available:()=>boolean;
  #pending=new Map<string,{hash:string;response:Promise<Response>}>();
  #inflight=new Set<Promise<Response>>();
  #shutdown=new AbortController();
  constructor(routes:Route[],repo:Repo,auth:(token:string,transport:Transport)=>Caller|undefined,available=()=>true) {
    this.#routes=routes.map(route=>{
      const keys:string[]=[];
      const pattern=route.pattern.replace(/:([A-Za-z]+)/g,(_,key:string)=>{keys.push(key);return key==='node' ? '([A-Za-z0-9_-]+(?:\\.(?:maker|checker|worker))?)' : '([A-Za-z0-9_-]+)';});
      return {route,keys,pattern:new RegExp('^/api/v1'+pattern+'$')};
    });
    this.#repo=repo;this.#auth=auth;this.#available=available;
  }

  authenticate(token: string|undefined,transport:Transport): Caller|undefined { return token ? this.#auth(token,transport) : undefined; }

  dispatch(method:string,path:string,headers:Record<string,string|undefined>,input:unknown,transport:Transport,signal:AbortSignal,source?:string):Promise<Response> {
    if(this.#shutdown.signal.aborted)return Promise.resolve(this.#interrupted());
    const result=this.#dispatch(method,path,headers,input,transport,AbortSignal.any([signal,this.#shutdown.signal]),source);
    this.#inflight.add(result);
    return result.finally(()=>this.#inflight.delete(result));
  }

  get draining():boolean{return this.#shutdown.signal.aborted;}

  #interrupted():Response {return errorResponse(new ApiError(503,'unavailable','Request interrupted'));}

  async drain():Promise<void>{
    this.#shutdown.abort();
    await Promise.allSettled(this.#inflight);
  }

  async #dispatch(method:string,path:string,headers:Record<string,string|undefined>,input:unknown,transport:Transport,signal:AbortSignal,source?:string):Promise<Response> {
    try {
      if (!path.startsWith('/')||path.startsWith('//')) throw new ApiError(400,'bad_request','Invalid request path');
      const url=new URL(path,'http://localhost');
      const matched=this.#routes.find(item=>item.route.method===method && item.pattern.test(url.pathname));
      if (!matched) throw new ApiError(404,'not_found','Route not found');
      const {route,pattern,keys}=matched;
      if(!this.#available() && route.pattern!=='/health')throw new ApiError(503,'unavailable','Daemon is starting or shutting down');
      if (route.transport && route.transport!==transport) throw new ApiError(403,'forbidden','Route is unavailable over this transport');
      const auth=/^Bearer ([^\s]+)$/i.exec(headers.authorization ?? '')?.[1];
      const caller=this.authenticate(auth,transport) ?? (route.anonymous ? noCaller : undefined);
      if (!caller) throw new ApiError(401,'unauthorized','Invalid or missing bearer token');
      if (!route.anonymous && !route.scopes.includes(caller.scope)) throw new ApiError(403,'forbidden','Token scope does not allow this route');
      if (signal.aborted) throw new ApiError(503,'unavailable','Request disconnected');
      let body=input;
      if (route.bodySchema) {
        const parsed=route.bodySchema.safeParse(input ?? {});
        if (!parsed.success) throw new ApiError(422,'validation_failed','Invalid request body',{issues:parsed.error.issues.map(issue=>({path:issue.path.map(String),message:issue.message}))});
        body=parsed.data;
      } else if (input!==undefined && method!=='GET' && method!=='DELETE') throw new ApiError(422,'validation_failed','This route has no request body');
      const match=pattern.exec(url.pathname)!;
      const params=Object.fromEntries(keys.map((key,index)=>[key,match[index+1]!]));
      const invoke=async ():Promise<Response>=>{
        try {
          const payload=await route.handler({params,query:url.searchParams,caller,signal,transport,...(source ? {source} : {}),body:()=>body as never});
          const status=route.status ?? 200;
          return {status,...(status===204 || payload===undefined ? {} : {body:JSON.parse(encode(payload)) as JsonValue})};
        } catch(error){return signal.aborted && !(error instanceof ApiError) ? this.#interrupted():errorResponse(error);}
      };
      const key=method==='POST' && !route.anonymous && route.pattern!=='/sync/pairing' && route.pattern!=='/sync/devices/delegate' ? headers['idempotency-key']:undefined;
      if (!key) return await invoke();
      if (!/^[A-Za-z0-9_-]{1,128}$/.test(key)) throw new ApiError(422,'validation_failed','Invalid idempotency key');
      const hash=digest(canonical({query:[...url.searchParams].sort(),body:body ?? null}));
      const pathKey=url.pathname;
      const scope=[caller.id,method,pathKey,key].join('\0');
      const stored=this.#repo.get('SELECT * FROM idempotency WHERE caller_id=? AND method=? AND path=? AND key=? AND created_at>?',caller.id,method,pathKey,key,Date.now()-idempotencyTtl);
      const pending=this.#pending.get(scope);
      if (stored && stored.request_hash!==hash || pending && pending.hash!==hash) throw new ApiError(409,'conflict','Idempotency key was reused for a different request');
      if (stored) return decode(stored.response_json);
      if (pending) return await pending.response;
      const response=invoke().then(result=>{
        if(result.status>=200 && result.status<300) this.#repo.run('INSERT OR REPLACE INTO idempotency VALUES(?,?,?,?,?,?,?,?)',caller.id,method,pathKey,key,hash,result.status,encode(result),Date.now());
        return result;
      }).finally(()=>this.#pending.delete(scope));
      this.#pending.set(scope,{hash,response});
      return await response;
    } catch(error){return signal.aborted && !(error instanceof ApiError) ? this.#interrupted():errorResponse(error);}
  }
}

async function parseBody(request:IncomingMessage):Promise<unknown> {
  if(Number(request.headers['content-length'])>sizeLimit) throw new ApiError(413,'payload_too_large','Request body exceeds 2 MiB');
  const buffers:Buffer[]=[];
  let length=0;
  const iterator=request.iterator({destroyOnReturn:false});
  for await(const chunk of iterator) {
    const bytes=Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    length+=bytes.length;
    if(length>sizeLimit) {request.resume();throw new ApiError(413,'payload_too_large','Request body exceeds 2 MiB');}
    buffers.push(bytes);
  }
  if(!length)return undefined;
  try{return JSON.parse(Buffer.concat(buffers,length).toString('utf8'));}
  catch{throw new ApiError(400,'bad_request','Invalid JSON body');}
}

export function listener(router:Router,transport:Transport,tls?:{key:Buffer;cert:Buffer}):Server {
  const requestHandler=async(request:IncomingMessage,response:ServerResponse)=>{
    const controller=new AbortController();
    response.once('close',()=>controller.abort());
    let result:Response;
    try {
      const body=await parseBody(request);
      result=await router.dispatch(request.method ?? 'GET',request.url ?? '/',{
        authorization:request.headers.authorization,'idempotency-key':typeof request.headers['idempotency-key']==='string' ? request.headers['idempotency-key']:undefined,
      },body,transport,controller.signal,request.socket.remoteAddress);
    } catch(error){if(response.destroyed)return;result=errorResponse(error);}
    if(response.destroyed)return;
    response.writeHead(result.status,{'Cache-Control':'no-store',...(router.draining ? {Connection:'close'} : {}),...(result.body===undefined ? {} : {'Content-Type':'application/json; charset=utf-8'}),...result.headers});
    response.end(result.body===undefined ? '' : encode(result.body));
  };
  const server=tls ? createTlsServer(tls,(req,res)=>void requestHandler(req,res)) : createServer((req,res)=>void requestHandler(req,res));
  server.requestTimeout=30000;
  server.headersTimeout=10000;
  return server;
}

export async function listen(server:Server,port:number,host:string):Promise<void> {
  await new Promise<void>((resolve,reject)=>{
    server.once('error',reject);
    server.listen(port,host,()=>{server.off('error',reject);resolve();});
  });
}

export async function stopListener(server:Server):Promise<void> {
  const deadline=setTimeout(()=>server.closeAllConnections(),5000);
  deadline.unref();
  try{await new Promise<void>(resolve=>server.close(()=>resolve()));}
  finally{clearTimeout(deadline);}
}
