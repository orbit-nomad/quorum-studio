import { randomUUID } from 'node:crypto';
import { ToolInvokeResponseSchema,ToolDescriptorSchema } from '@quorum/core/protocol';
import type { JsonValue,ToolDescriptor,ToolInvokeRequest,ToolName } from '@quorum/core/protocol';
import { z } from 'zod';

const daemonFailureSchema=z.object({error:z.object({code:z.string(),message:z.string()})});
const catalogSchema=z.strictObject({items:z.array(ToolDescriptorSchema)});
export class DaemonError extends Error {
  readonly code: string;
  constructor(code:string,message:string){super(message);this.code=code;}
}
export class DaemonClient {
  #url:string;
  #token:string;
  #context:ToolInvokeRequest['context']={};
  #bridge:boolean;

  constructor(url:string,token:string,bridge=false){
    const parsed=new URL(url);
    if(!['http:','https:'].includes(parsed.protocol)||!['127.0.0.1','[::1]','localhost'].includes(parsed.hostname)||parsed.username||parsed.password)throw new Error('MCP daemon URL must use loopback');
    this.#url=parsed.origin+'/api/v1';this.#token=token;this.#bridge=bridge;
    if(!bridge&&token.includes('.')){
      try{
        const decoded=JSON.parse(Buffer.from(token.split('.')[0]!,'base64url').toString()) as Record<string,unknown>;
        for(const key of ['taskId','nodeRunId','sessionId','workspaceId'] as const)if(typeof decoded[key]==='string')this.#context[key]=decoded[key];
      }catch{}
    }
  }
  async #request(path:string,method:string,signal:AbortSignal,body?:unknown):Promise<unknown>{
    let response:Response;
    try{
      response=await fetch(this.#url+path,{method,redirect:'error',headers:{authorization:'Bearer '+this.#token,...(body===undefined ? {} : {'content-type':'application/json'})},
        ...(body===undefined ? {} : {body:JSON.stringify(body)}),signal});
    }catch(error){throw new DaemonError(signal.aborted ? 'E_CANCELLED':'E_DAEMON_UNAVAILABLE',signal.aborted ? 'MCP call cancelled':'Could not reach quorumd');}
    let result:unknown;
    try{result=await response.json();}
    catch{
      if(signal.aborted)throw new DaemonError('E_CANCELLED','MCP call cancelled');
      throw new DaemonError('E_DAEMON_PROTOCOL','quorumd returned invalid JSON (HTTP '+response.status+')');
    }
    if(!response.ok){
      const error=daemonFailureSchema.safeParse(result);
      if(error.success)throw new DaemonError(error.data.error.code,error.data.error.message);
      throw new DaemonError('E_DAEMON','quorumd returned HTTP '+response.status);
    }
    return result;
  }

  async list(signal:AbortSignal):Promise<ToolDescriptor[]> {
    const result=await this.#request('/tools','GET',signal);
    const parsed=catalogSchema.safeParse(result);
    if(!parsed.success)throw new DaemonError('E_DAEMON_PROTOCOL','quorumd returned an incompatible tool catalog');
    return parsed.data.items as ToolDescriptor[];
  }

  async invoke(tool:ToolName,args:Record<string,JsonValue>,signal:AbortSignal,callId=randomUUID() as string){
    const context={...this.#context,...(this.#bridge && typeof args.workspaceId==='string' ? {workspaceId:args.workspaceId} : {})};
    const request:ToolInvokeRequest={tool,args,callId,context,provenance:this.#bridge ? 'chatgpt_bridge':'mcp'};
    const parsed=ToolInvokeResponseSchema.safeParse(await this.#request('/tools/invoke','POST',signal,request));
    if(!parsed.success)throw new DaemonError('E_DAEMON_PROTOCOL','quorumd returned an incompatible tool result');
    const result=parsed.data;
    if(!result.ok)throw new DaemonError(result.error?.code ?? 'E_TOOL_FAILED',result.error?.message ?? 'Quorum tool failed');
    return result.result ?? null;
  }
}
