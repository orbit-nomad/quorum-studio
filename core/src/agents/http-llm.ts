import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import type { AgentAdapter, AgentEventSink, AgentRunRequest, AgentRunResult } from './adapter.ts';
import { usageFrom } from './adapter.ts';
import { classify, providerBody as readProviderBody, quotaHeaders, retryAfter } from '../gateway/quota.ts';
import { toolCatalog,ToolNameSchema } from '../protocol/index.ts';
import type { JsonValue,ToolName } from '../protocol/index.ts';

type Kind = 'openai_api'|'anthropic_api'|'gemini_api';
const defaults = {openai_api:'https://api.openai.com/v1',anthropic_api:'https://api.anthropic.com/v1',gemini_api:'https://generativelanguage.googleapis.com/v1beta'};
type ToolCall={id:string;name:string;argumentsJson:string};
type Completed={text:string;calls:ToolCall[]};
class ProviderError extends Error {
  code:string;
  constructor(code:string,message=code){super(message);this.code=code;}
}

export async function* sse(response: Response): AsyncGenerator<any> {
  if (!response.body) return;
  const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending='';
  try {
    for (;;) {
      const {value,done}=await reader.read();
      if (done) break;
      pending+=value;
      if (pending.length>4*1024*1024) throw new Error('SSE frame exceeded size limit');
      let next: RegExpExecArray | null;
      while ((next=/\r?\n\r?\n/.exec(pending))) {
        const line=pending.slice(0,next.index).split(/\r?\n/).filter(item=>item.startsWith('data:')).map(item=>item.slice(5).trimStart()).join('\n');
        pending=pending.slice(next.index+next[0].length);
        if (line==='[DONE]') return;
        if (line) yield JSON.parse(line);
      }
    }
    if (pending.trimStart().startsWith('data:')) {
      const data=pending.trim().slice(5).trimStart();
      if (data && data!=='[DONE]') yield JSON.parse(data);
    }
  } finally { await reader.cancel().catch(()=>{}); reader.releaseLock(); }
}

function allowedTools(names:ToolName[]) {
  return toolCatalog.filter(tool=>names.includes(tool.name)).map(({name,description,inputSchema})=>{
    const {$schema,...schema}=inputSchema;
    return {name,description,schema};
  });
}

function providerBody(kind:Kind,req:AgentRunRequest,model:string,messages:object[],tools:ReturnType<typeof allowedTools>,schema?:object,responses=false):object {
  if(responses)return {model,instructions:req.systemPrompt,input:messages,stream:true,
    ...(tools.length ? {tools:tools.map(({name,description,schema})=>({type:'function',name,description,parameters:schema}))} : {}),
    ...(schema ? {text:{format:{type:'json_schema',name:'quorum_artifact',schema,strict:false}}} : {})};
  if(kind==='anthropic_api')return {model,system:req.systemPrompt,messages,max_tokens:8192,stream:true,
    ...(tools.length ? {tools:tools.map(({name,description,schema})=>({name,description,input_schema:schema}))} : {}),
    ...(schema ? {output_config:{format:{type:'json_schema',schema}}} : {})};
  if(kind==='gemini_api')return {systemInstruction:{parts:[{text:req.systemPrompt}]},contents:messages,
    ...(tools.length ? {tools:[{functionDeclarations:tools.map(({name,description,schema})=>({name,description,parametersJsonSchema:schema}))}]} : {}),
    ...(schema ? {generationConfig:{responseMimeType:'application/json',responseJsonSchema:schema}} : {})};
  return {model,messages:[{role:'system',content:req.systemPrompt},...messages],stream:true,stream_options:{include_usage:true},
    ...(tools.length ? {tools:tools.map(({name,description,schema})=>({type:'function',function:{name,description,parameters:schema}}))} : {}),
    ...(schema ? {response_format:{type:'json_schema',json_schema:{name:'quorum_artifact',schema}}} : {})};
}

const userMessage=(kind:Kind,text:string)=>kind==='gemini_api' ? {role:'user',parts:[{text}]} : {role:'user',content:text};

export class HttpAdapter implements AgentAdapter {
  readonly kind:Kind;
  #preferResponses:boolean;
  constructor(kind:Kind,preferResponses=false){this.kind=kind;this.#preferResponses=preferResponses;}
  async available(){return {ok:true};}

  async #request(url:string,headers:Record<string,string>,body:object,sink:AgentEventSink,signal:AbortSignal,schema:boolean):Promise<Response> {
    for(let attempt=0;;attempt++){
      const response=await fetch(url,{method:'POST',headers,body:JSON.stringify(body),redirect:'error',signal});
      sink.rateLimit(quotaHeaders(response.headers));
      if(response.ok)return response;
      let message='';
      if(response.status>=500||response.status===408)await response.body?.cancel().catch(()=>{});
      else{
        try{message=await readProviderBody(response);}
        catch(error){
          if(signal.aborted)throw error;
          if(response.status===400)throw new ProviderError('E_ADAPTER_CRASH','Could not read the provider error response');
        }
      }
      const type=classify(response.status,message);
      const reset=retryAfter(response.headers.get('retry-after'));
      if(type==='exhausted'){
        sink.exhaustion(response.status===402 ? 'http_402' : /RESOURCE_EXHAUSTED/.test(message) ? 'resource_exhausted' : 'http_429_quota',reset,response.status);
        throw new ProviderError('E_QUOTA_EXHAUSTED');
      }
      if(type==='transient'&&attempt<3){
        const delay=Math.max((2**attempt)*1000*(0.8+0.4*Math.random()),(reset ?? 0)-Date.now());
        await sleep(Math.min(delay,2147483647),undefined,{signal});
        continue;
      }
      if(schema&&response.status===400&&/schema|response.format|output.config|responseMimeType/i.test(message))throw new ProviderError('E_SCHEMA_UNSUPPORTED');
      const code=type==='auth' ? 'E_AUTH' : response.status===429 ? 'E_RATE_LIMITED' : /model.*not found|model_not_found/i.test(message) ? 'E_MODEL_NOT_FOUND' : 'E_ADAPTER_CRASH';
      throw new ProviderError(code,'Provider returned HTTP '+response.status);
    }
  }

  async #collect(response:Response,sink:AgentEventSink,responses=false):Promise<Completed> {
    let text='';
    const calls=new Map<number,ToolCall>(), usage:Record<string,unknown>={};
    let received=false;
    const tool=(index:number,callId:string|undefined,name:string|undefined,args:string|undefined)=>{
      const item=calls.get(index) ?? {id:callId ?? randomUUID(),name:'',argumentsJson:''};
      if(callId)item.id=callId;
      if(name)item.name+=name;
      if(args)item.argumentsJson+=args;
      calls.set(index,item);
      sink.delta('tool_call','',{callId:item.id,name:item.name,...(args ? {argumentsJsonDelta:args} : {})});
    };
    const part=(delta:unknown)=>{
      if(typeof delta==='string'&&delta){text+=delta;sink.delta('text',delta);}
    };
    for await(const event of sse(response)){
      if(!event||typeof event!=='object'||Array.isArray(event))throw new ProviderError('E_ADAPTER_CRASH','Provider sent an invalid stream event');
      if(event.error)throw new ProviderError('E_ADAPTER_CRASH','Provider reported an error in the stream');
      received=true;
      if(responses){
        if(event.type==='response.failed'||event.type==='response.incomplete')throw new ProviderError('E_ADAPTER_CRASH','Provider could not complete the response');
        if(event.type==='response.output_text.delta')part(event.delta);
        if(event.type==='response.reasoning_summary_text.delta'&&typeof event.delta==='string')sink.delta('reasoning',event.delta);
        if(event.type==='response.output_item.added'&&event.item?.type==='function_call')tool(Number(event.output_index),event.item.call_id,event.item.name,event.item.arguments);
        if(event.type==='response.function_call_arguments.delta')tool(Number(event.output_index),undefined,undefined,event.delta);
        if(event.type==='response.completed')Object.assign(usage,event.response?.usage);
      }else if(this.kind==='openai_api'){
        const chunk=event.choices?.[0]?.delta ?? {};
        part(chunk.content);
        if(typeof chunk.reasoning_content==='string')sink.delta('reasoning',chunk.reasoning_content);
        for(const call of chunk.tool_calls ?? [])tool(Number(call.index ?? 0),call.id,call.function?.name,call.function?.arguments);
      }else if(this.kind==='anthropic_api'){
        const block=event.content_block,delta=event.delta;
        if(block?.type==='tool_use')tool(Number(event.index),block.id,block.name,Object.keys(block.input ?? {}).length ? JSON.stringify(block.input) : undefined);
        if(delta?.type==='input_json_delta')tool(Number(event.index),undefined,undefined,delta.partial_json);
        part(delta?.text);
        if(typeof delta?.thinking==='string')sink.delta('reasoning',delta.thinking);
      }else{
        for(const item of event.candidates?.[0]?.content?.parts ?? []){
          if(item.functionCall)tool(calls.size,item.functionCall.id,item.functionCall.name,JSON.stringify(item.functionCall.args ?? {}));
          else if(item.thought && typeof item.text==='string')sink.delta('reasoning',item.text);
          else part(item.text);
        }
      }
      Object.assign(usage,event.message?.usage,event.usage,event.usageMetadata);
    }
    if(!received)throw new ProviderError('E_ADAPTER_CRASH','Provider returned an empty stream');
    if(Object.keys(usage).length)sink.usage(usageFrom(usage));
    return {text,calls:[...calls.values()]};
  }

  #continuation(completed:Completed,results:{call:ToolCall;value:JsonValue}[],responses=false):object[] {
    if(responses)return [
      ...(completed.text ? [{role:'assistant',content:completed.text}] : []),
      ...completed.calls.map(call=>({type:'function_call',call_id:call.id,name:call.name,arguments:call.argumentsJson || '{}'})),
      ...results.map(({call,value})=>({type:'function_call_output',call_id:call.id,output:JSON.stringify(value)})),
    ];
    const args=(call:ToolCall)=>{try{return JSON.parse(call.argumentsJson || '{}');}catch{return {};}};
    if(this.kind==='anthropic_api')return [
      {role:'assistant',content:[...(completed.text ? [{type:'text',text:completed.text}] : []),...completed.calls.map(call=>({type:'tool_use',id:call.id,name:call.name,input:args(call)}))]},
      {role:'user',content:results.map(({call,value})=>({type:'tool_result',tool_use_id:call.id,content:JSON.stringify(value)}))},
    ];
    if(this.kind==='gemini_api')return [
      {role:'model',parts:[...(completed.text ? [{text:completed.text}] : []),...completed.calls.map(call=>({functionCall:{name:call.name,args:args(call)}}))]},
      {role:'user',parts:results.map(({call,value})=>({functionResponse:{name:call.name,response:{result:value}}}))},
    ];
    return [
      {role:'assistant',content:completed.text || null,tool_calls:completed.calls.map(call=>({type:'function',id:call.id,function:{name:call.name,arguments:call.argumentsJson || '{}'}}))},
      ...results.map(({call,value})=>({role:'tool',tool_call_id:call.id,content:JSON.stringify(value)})),
    ];
  }

  async run(req:AgentRunRequest,sink:AgentEventSink,signal:AbortSignal):Promise<AgentRunResult>{
    if(!req.account)return {status:'failed',finalText:'',errorCode:'E_AUTH',errorMessage:'HTTP adapter requires an account'};
    const {secret,account}=req.account,model=req.account.upstreamModel;
    const responses=this.#preferResponses&&this.kind==='openai_api'&&account.provider==='openai';
    const endpoint=new URL(account.baseUrl ?? defaults[this.kind]);
    if(endpoint.pathname==='/')endpoint.pathname=this.kind==='gemini_api' ? '/v1beta':'/v1';
    const base=endpoint.href.replace(/\/$/,'');
    const headers:Record<string,string>={'content-type':'application/json'};
    let url:string;
    if(this.kind==='anthropic_api'){Object.assign(headers,{'x-api-key':secret ?? '','anthropic-version':'2023-06-01'});url=base+'/messages';}
    else if(this.kind==='gemini_api'){headers['x-goog-api-key']=secret ?? '';url=base+'/models/'+encodeURIComponent(model)+':streamGenerateContent?alt=sse';}
    else {headers.authorization='Bearer '+(secret ?? '');url=base+(responses ? '/responses':'/chat/completions');}
    const messages:object[]=[userMessage(this.kind,req.userPrompt)];
    let tools=allowedTools(req.invokeTool ? req.tools ?? [] : []);
    let schema=tools.length ? undefined:req.outputSchema,finalText='';
    try{
      for(let round=0;round<8;round++){
        let response:Response;
        try{response=await this.#request(url,headers,providerBody(this.kind,req,model,messages,tools,schema,responses),sink,signal,!!schema);}
        catch(error){
          if(!(error instanceof ProviderError)||error.code!=='E_SCHEMA_UNSUPPORTED')throw error;
          schema=undefined;
          response=await this.#request(url,headers,providerBody(this.kind,req,model,messages,tools,undefined,responses),sink,signal,false);
        }
        const completed=await this.#collect(response,sink,responses).catch(error=>{
          if(signal.aborted||error instanceof ProviderError)throw error;
          throw new ProviderError('E_ADAPTER_CRASH','Provider stream ended unexpectedly or contained invalid data');
        });
        finalText=completed.text;
        if(completed.calls.length){
          if(completed.calls.length>16)throw new ProviderError('E_TOOL_BUDGET');
          const results:{call:ToolCall;value:JsonValue}[]=[];
          for(const call of completed.calls){
            const name=ToolNameSchema.safeParse(call.name);
            const callId=call.id.slice(0,140);
            let value:JsonValue={error:'Invalid or unavailable tool'};
            if(name.success&&tools.some(tool=>tool.name===name.data)&&req.invokeTool){
              try{
                const args:unknown=JSON.parse(call.argumentsJson || '{}');
                if(args&&typeof args==='object'&&!Array.isArray(args))value=await req.invokeTool(name.data,args as Record<string,JsonValue>,callId);
              }catch{value={error:'Tool invocation failed'};}
            }
            results.push({call,value});
            sink.delta('tool_result',JSON.stringify(value),{callId:call.id,name:call.name});
          }
          messages.push(...this.#continuation(completed,results,responses));
        }else if(tools.length&&req.outputSchema){
          tools=[];schema=req.outputSchema;
          messages.push(...(completed.text ? [this.kind==='gemini_api' ? {role:'model',parts:[{text:completed.text}]} : {role:'assistant',content:completed.text}] : []),
            userMessage(this.kind,'Finish with the structured artifact using the evidence gathered above.'));
        }else return {status:'completed',finalText};
      }
      return {status:'failed',finalText,errorCode:'E_TOOL_BUDGET'};
    }catch(error){
      if(signal.aborted)return {status:'interrupted',finalText};
      if(error instanceof ProviderError)return {status:'failed',finalText,errorCode:error.code,errorMessage:error.message};
      return {status:'failed',finalText,errorCode:'E_ADAPTER_CRASH',errorMessage:'Could not reach the configured provider'};
    }
  }
}
