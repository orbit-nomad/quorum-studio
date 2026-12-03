import { createHash } from 'node:crypto';
import { toolInputs } from '@quorum/core/protocol';
import type { JsonValue,ToolDescriptor } from '@quorum/core/protocol';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { ZodObject } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { DaemonClient,DaemonError } from './daemon-client.ts';

export function registerTools(server:McpServer,daemon:DaemonClient,descriptors:ToolDescriptor[],owner:AbortSignal,scope:string):void {
  for(const descriptor of descriptors){
    const name=descriptor.name;
    server.registerTool(name,{description:descriptor.description,inputSchema:toolInputs[name] as ZodObject},async(args,extra):Promise<CallToolResult>=>{
      const signal=AbortSignal.any([owner,extra.signal]);
      const callId=createHash('sha256').update(scope+'|'+String(extra.requestId)).digest('hex');
      try {
        const result=await daemon.invoke(name,args as Record<string,JsonValue>,signal,callId);
        const structuredContent=result!==null&&typeof result==='object'&&!Array.isArray(result) ? result : {result};
        return {content:[{type:'text',text:JSON.stringify(result)}],structuredContent};
      } catch(error) {
        const payload=error instanceof DaemonError ? {code:error.code,message:error.message} : {code:'E_TOOL_FAILED',message:'Quorum tool call failed'};
        return {content:[{type:'text',text:JSON.stringify(payload)}],structuredContent:payload,isError:true};
      }
    });
  }
}
