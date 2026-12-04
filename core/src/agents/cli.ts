import { execFile, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { promisify } from 'node:util';
import { dirname, join } from 'node:path';
import { readFile,writeFile } from 'node:fs/promises';
import { z } from 'zod';
import type { AgentAdapter, AgentEventSink, AgentRunRequest, AgentRunResult } from './adapter.ts';
import { usageFrom } from './adapter.ts';
import { cliExhaustion } from '../gateway/quota.ts';

type Kind = 'claude_cli'|'agy_cli'|'gemini_cli'|'deepseek_cli';
const mcpConfigSchema=z.object({mcpServers:z.object({quorum:z.object({
  command:z.string().min(1),args:z.array(z.string()),env:z.object({QUORUM_URL:z.string().min(1),QUORUM_TOKEN:z.string().min(1)}),
})})});
const commands = { claude_cli:'claude',agy_cli:'agy',gemini_cli:'gemini',deepseek_cli:'dsh' };

export class CliAdapter implements AgentAdapter {
  readonly kind: Kind;
  #command: string;
  #args:string[]|undefined;
  #patterns:RegExp[];
  constructor(kind:Kind,command=commands[kind],args?:string[],patterns?:string[]) {
    this.kind=kind;this.#command=command;this.#args=args;this.#patterns=patterns?.map(pattern=>new RegExp(pattern,'i')) ?? [cliExhaustion];
  }

  async available(signal?:AbortSignal) {
    try {
      const {stdout} = await promisify(execFile)(this.#command,['--version'],{timeout:5000,maxBuffer:65536,killSignal:'SIGKILL',...(signal ? {signal} : {})});
      return { ok:true,version:stdout.trim().slice(0,200) };
    } catch (error) { return { ok:false,reason:(error as NodeJS.ErrnoException).code === 'ENOENT' ? 'binary_missing' : 'probe_failed' }; }
  }

  async run(req: AgentRunRequest,sink: AgentEventSink,signal: AbortSignal): Promise<AgentRunResult> {
    const prompt = req.systemPrompt+'\n\n'+req.userPrompt;
    const read = req.access !== 'write';
    let args: string[];
    switch (this.kind) {
      case 'claude_cli':
        args=['-p','--output-format','stream-json','--verbose','--include-partial-messages','--model',req.model,'--permission-mode',read ? 'plan' : 'acceptEdits','--strict-mcp-config',...(req.mcpConfigPath ? ['--mcp-config',req.mcpConfigPath] : []),...(req.outputSchema ? ['--json-schema',JSON.stringify(req.outputSchema)] : []),...(req.resumeRef ? ['--resume',req.resumeRef] : [])]; break;
      case 'agy_cli': {
        const path = req.outputSchema && req.mcpConfigPath ? join(dirname(req.mcpConfigPath),'schema.json') : undefined;
        if (path) await writeFile(path,JSON.stringify(req.outputSchema),{mode:0o600});
        args=['-p',prompt,'--output-format','stream-json','--model',req.model,'--mode',read ? 'plan' : 'accept-edits','--add-dir',req.cwd,
          ...(read ? ['--sandbox'] : []),...(req.reasoningEffort ? ['--effort',req.reasoningEffort] : []),
          ...(req.mcpConfigPath ? ['--settings',req.mcpConfigPath] : []),...(path ? ['--json-schema',path] : []),...(req.resumeRef ? ['--conversation',req.resumeRef] : [])];
        break;
      }
      case 'gemini_cli':
        args=['-p',prompt,'--output-format','stream-json','-m',req.model,'--approval-mode',read ? 'plan' : 'default']; break;
      case 'deepseek_cli':
        args=['--profile','headless','--json','--permission-mode',read ? 'read-only' : 'workspace-write','--approval-policy','never',...(req.resumeRef ? ['--session-id',req.resumeRef] : []),'-']; break;
    }
    if(this.#args) {
      const values:Record<string,string>={model:req.model,prompt,cwd:req.cwd,effort:req.reasoningEffort ?? '',mcpConfig:req.mcpConfigPath ?? '',
        resumeRef:req.resumeRef ?? '',permissionMode:read ? 'read-only':'workspace-write'};
      args=this.#args.map(arg=>arg.replace(/\{([A-Za-z]+)\}/g,(match,key:string)=>values[key] ?? match));
    }
    if (signal.aborted) return { status:'interrupted',finalText:'' };
    const env={...process.env,...req.account?.env,...req.env,NO_COLOR:'1'} as NodeJS.ProcessEnv;
    if(req.tools?.length) {
      try {
        if(!req.mcpConfigPath)throw new Error('Missing run MCP configuration');
        const {mcpServers:{quorum}}=mcpConfigSchema.parse(JSON.parse(await readFile(req.mcpConfigPath,'utf8')));
        const runDir=dirname(req.mcpConfigPath);
        if(this.kind==='gemini_cli') {
          const serverName='quorum_'+req.runId.slice(-12).replace(/[^A-Za-z0-9_-]/g,'_');
          const configPath=join(runDir,'gemini-mcp.json');
          const original=env.GEMINI_CLI_SYSTEM_DEFAULTS_PATH ??
            (process.platform==='darwin' ? '/Library/Application Support/GeminiCli/system-defaults.json':'/etc/gemini-cli/system-defaults.json');
          const defaults=await readFile(original,'utf8').then(text=>z.record(z.string(),z.unknown()).parse(JSON.parse(text)),error=>{
            if(error.code==='ENOENT')return {};
            throw error;
          });
          await writeFile(configPath,JSON.stringify({...defaults,mcpServers:{[serverName]:quorum}}),{mode:0o600});
          env.GEMINI_CLI_SYSTEM_DEFAULTS_PATH=configPath;
          args.push('--allowed-mcp-server-names',serverName);
        } else if(this.kind==='deepseek_cli') {
          const patch=join(runDir,'deepseek-mcp.json');
          await writeFile(patch,JSON.stringify([{insert:[{id:'quorum-run-mcp',name:'@deepseek-ai/dsh-mcp-client',
            config:{transport:'stdio',serverName:'quorum',cwd:runDir,...quorum,failOnStartupError:true}}]}]),{mode:0o600});
          args.unshift('--patch',patch);
        } else if(!args.includes(req.mcpConfigPath)) {
          args.push(this.kind==='claude_cli' ? '--mcp-config':'--settings',req.mcpConfigPath);
        }
      } catch {
        return {status:'failed',finalText:'',errorCode:'E_ADAPTER_CRASH',errorMessage:'Could not configure the requested CLI tools'};
      }
    }
    if (signal.aborted) return {status:'interrupted',finalText:''};
    const child = spawn(this.#command,args,{cwd:req.cwd,env,detached:true});
    let finalText = '', errorText = '', structured: unknown, failed = false, exhausted = false;
    let term: NodeJS.Timeout | undefined, kill: NodeJS.Timeout | undefined;
    const send = (name: NodeJS.Signals) => { if (child.pid) try { process.kill(-child.pid,name); } catch {} };
    const interrupt = () => {
      send('SIGINT');
      term=setTimeout(() => send('SIGTERM'),10000);
      kill=setTimeout(() => send('SIGKILL'),14500);
    };
    const detect = (line: string) => {
      if (!exhausted && this.#patterns.some(pattern=>pattern.test(line))) {
        exhausted=true;
        const duration = /(?:resets?|try again) in (\d+)\s*(minute|hour)/i.exec(line);
        sink.exhaustion('cli_limit_message',duration ? Date.now()+Number(duration[1])*(duration[2]?.toLowerCase()==='hour' ? 3600000 : 60000) : undefined);
      }
    };
    signal.addEventListener('abort',interrupt,{ once:true });
    if(signal.aborted)interrupt();
    const streams = [createInterface({input:child.stdout}),createInterface({input:child.stderr})];
    let outputFailed=false, missing=false;
    const onLine=(handle:(line:string)=>void)=>(line:string)=>{
      if(outputFailed)return;
      try{handle(line);}catch{outputFailed=true;send('SIGKILL');}
    };
    streams[0]!.on('line',onLine(line=>{
      let event: Record<string,any>;
      try { event=JSON.parse(line); } catch { sink.log?.(line); detect(line); return; }
      if (!event || typeof event !== 'object') return;
      if (typeof event.session_id === 'string') sink.nativeRef(event.session_id);
      if (event.type==='result') {
        failed=event.is_error === true || event.status==='error';
        if (typeof event.result==='string') { finalText=event.result; if (failed) detect(event.result); }
        structured=event.structured_output ?? event.structured ?? structured;
        if (event.usage) sink.usage(usageFrom(event.usage));
      }
      const chunk = event.event?.delta?.text ?? (event.role==='assistant' || event.type==='delta' ? event.content ?? event.text : undefined);
      if (typeof chunk==='string') { finalText+=chunk; sink.delta('text',chunk); }
      const reasoning = event.event?.delta?.thinking;
      if (typeof reasoning==='string') sink.delta('reasoning',reasoning);
      if (event.type==='error') { failed=true; errorText=String(event.message ?? event.error?.message ?? ''); detect(errorText); }
    }));
    streams[1]!.on('line',onLine(line=>{sink.log?.(line);errorText=(errorText+'\n'+line).slice(-4096);detect(line);}));
    child.stdin.on('error',() => {});
    const exit = new Promise<number>(resolve => {
      child.once('error',(error:NodeJS.ErrnoException)=>{missing=error.code==='ENOENT';});
      child.once('close',code => resolve(code ?? 1));
    });
    try {
      try{if(child.pid)req.onProcess?.(child.pid);}
      catch{outputFailed=true;send('SIGKILL');}
      child.stdin.end(this.kind==='claude_cli'||this.kind==='deepseek_cli' ? prompt:undefined);
      const code = await exit;
      if (signal.aborted && !exhausted) return { status:'interrupted',finalText };
      if (code || failed || exhausted || outputFailed) return { status:'failed',finalText,errorCode:exhausted ? 'E_QUOTA_EXHAUSTED' : /model.*not found|invalid model/i.test(errorText) ? 'E_MODEL_NOT_FOUND' : /not logged in|unauthorized/i.test(errorText) ? 'E_AUTH' : 'E_ADAPTER_CRASH',errorMessage:missing ? 'Agent CLI executable is unavailable' : outputFailed ? 'Could not handle agent CLI output' : 'Agent CLI exited unsuccessfully' };
      return { status:'completed',finalText,...(structured === undefined ? {} : { structured }) };
    } finally {
      signal.removeEventListener('abort',interrupt);
      clearTimeout(term); clearTimeout(kill);
      for (const stream of streams) stream.close();
    }
  }
}
