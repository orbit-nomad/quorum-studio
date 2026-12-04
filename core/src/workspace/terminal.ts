import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import type { CreateTerminalRequest, TerminalInfo, Workspace } from '../protocol/index.ts';
import { ApiError,id,requireValue } from '../store/repo.ts';
import type { Repo } from '../store/repo.ts';
import { workspacePath } from './git.ts';

interface Pty {
  write(data:Buffer):void;
  resize(cols:number,rows:number):void;
  kill(signal:string):void;
  onExit(handler:(event:{exitCode:number})=>void):void;
  onData(handler:(chunk:Buffer|string)=>void):void;
}
interface PtyModule {
  spawn(command:string,args:string[],options:{name:string;cwd:string;cols:number;rows:number;env:NodeJS.ProcessEnv;encoding:null}):Pty;
}
interface Terminal {
  info:TerminalInfo;
  send:(chunk:Buffer)=>void;
  resize?:(cols:number,rows:number)=>void;
  kill:(signal:'SIGHUP'|'SIGKILL')=>void;
  buffer:Buffer<ArrayBufferLike>;
  offset:number;
  finished:Promise<void>;
  killTimer:NodeJS.Timeout|undefined;
}

function optionalPty():PtyModule|undefined {
  try { return createRequire(import.meta.url)('node-pty') as PtyModule; }
  catch { return undefined; }
}

export class Terminals {
  #repo:Repo;
  #pty:PtyModule|undefined;
  #terminals=new Map<string,Terminal>();
  #closing:Promise<void>|undefined;
  constructor(repo:Repo,enablePty=true) { this.#repo=repo; this.#pty=enablePty ? optionalPty():undefined; }
  get supportsPty(){return !!this.#pty;}

  async create(ws:Workspace,request:CreateTerminalRequest,taskId?:string):Promise<TerminalInfo>{
    const command=request.command ?? [process.env.SHELL ?? '/bin/zsh','-l'];
    const executable=command[0];
    if(!executable)throw new ApiError(422,'validation_failed','Terminal command is empty');
    const cwd=request.cwd ? await workspacePath(ws.path,request.cwd):ws.path;
    if(this.#closing)throw new ApiError(503,'unavailable','Terminal service is shutting down');
    const env={...process.env,...request.env};
    const info:TerminalInfo={id:id('term'),workspaceId:ws.id,...(taskId ? {taskId} : {}),command,cols:request.cols,rows:request.rows,pty:false,state:'running',createdAt:Date.now()};
    const {promise:finished,resolve:finish}=Promise.withResolvers<void>();
    const terminal:Terminal={info,buffer:Buffer.alloc(0),offset:0,send:()=>{},kill:()=>{},finished,killTimer:undefined};
    this.#terminals.set(info.id,terminal);
    const emit=(stream:'pty'|'stdout'|'stderr',data:Buffer,exitCode?:number)=>{
      if(info.state==='exited'&&exitCode===undefined)return;
      this.#repo.emitVolatile('terminal.output','terminal:'+info.id,{terminalId:info.id,workspaceId:ws.id,...(taskId ? {taskId} : {}),
        offset:terminal.offset,dataB64:data.toString('base64'),stream,gap:false,...(exitCode===undefined ? {} : {exitCode})});
      terminal.offset+=data.length;
      terminal.buffer=Buffer.concat([terminal.buffer,data]).subarray(-262144);
    };
    const exit=(stream:'pty'|'stdout',code:number)=>{
      if(info.state==='exited')return;
      clearTimeout(terminal.killTimer);
      info.state='exited';info.exitCode=code;
      try{emit(stream,Buffer.alloc(0),code);}finally{finish();}
    };
    if(this.#pty){
      try {
        const pty=this.#pty.spawn(executable,command.slice(1),{name:'xterm-256color',cwd,cols:request.cols,rows:request.rows,env,encoding:null});
        terminal.send=chunk=>pty.write(chunk);
        terminal.resize=(cols,rows)=>pty.resize(cols,rows);
        terminal.kill=signal=>pty.kill(signal);
        pty.onData(chunk=>emit('pty',Buffer.isBuffer(chunk) ? chunk:Buffer.from(chunk)));
        pty.onExit(({exitCode})=>exit('pty',exitCode));
        info.pty=true;
        return info;
      } catch { this.#pty=undefined; }
    }
    const child=spawn(executable,command.slice(1),{cwd,env,detached:true});
    terminal.send=chunk=>{child.stdin.write(chunk);};
    terminal.kill=signal=>{if(child.pid)process.kill(-child.pid,signal);};
    child.stdout.on('data',(chunk:Buffer)=>emit('stdout',chunk));
    child.stderr.on('data',(chunk:Buffer)=>emit('stderr',chunk));
    child.stdin.on('error',()=>{});
    child.once('error',error=>emit('stderr',Buffer.from(error.message)));
    child.once('close',code=>exit('stdout',code ?? 1));
    return info;
  }

  #get(ws:string,terminalId:string):Terminal{
    const terminal=this.#terminals.get(terminalId);
    return requireValue(terminal?.info.workspaceId===ws ? terminal:undefined,'Terminal');
  }

  scrollback(ws:string,terminalId:string){
    const terminal=this.#get(ws,terminalId);
    return {offset:terminal.offset-terminal.buffer.length,dataB64:terminal.buffer.toString('base64')};
  }

  input(ws:string,terminalId:string,dataB64:string):void{
    const terminal=this.#get(ws,terminalId);
    if(terminal.info.state!=='running')throw new ApiError(409,'conflict','Terminal exited');
    terminal.send(Buffer.from(dataB64,'base64'));
  }

  resize(ws:string,terminalId:string,cols:number,rows:number):void{
    const terminal=this.#get(ws,terminalId);
    if(terminal.info.state==='running')terminal.resize?.(cols,rows);
    Object.assign(terminal.info,{cols,rows});
  }

  kill(ws:string,terminalId:string):void{
    const terminal=this.#get(ws,terminalId);
    if(terminal.info.state!=='running'||terminal.killTimer)return;
    try{terminal.kill('SIGHUP');}catch{}
    terminal.killTimer=setTimeout(()=>{if(terminal.info.state==='running')try{terminal.kill('SIGKILL');}catch{}},2000);
    terminal.killTimer.unref();
  }

  close():Promise<void>{
    if(this.#closing)return this.#closing;
    const {promise,resolve}=Promise.withResolvers<void>();
    this.#closing=promise;
    const active=[...this.#terminals.values()].filter(terminal=>terminal.info.state==='running');
    for(const {info} of active)this.kill(info.workspaceId,info.id);
    const deadline=setTimeout(()=>{
      for(const {info,killTimer} of active){clearTimeout(killTimer);info.state='exited';}
      resolve();
    },4000);
    deadline.unref();
    void Promise.all(active.map(terminal=>terminal.finished)).then(()=>{clearTimeout(deadline);resolve();});
    return promise;
  }
}
