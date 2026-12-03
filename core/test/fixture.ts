import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp,mkdir,writeFile,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { setTimeout as sleep } from 'node:timers/promises';
import type { TestContext } from 'node:test';
import { startDaemon } from '../src/main.ts';
import { MemorySecrets } from '../src/gateway/keychain.ts';
import { Adapters,ScriptedAdapter } from '../src/agents/adapter.ts';
import type { AgentAdapter } from '../src/agents/adapter.ts';
import type { AgentNode,WorkflowDefinition,WorkflowMode } from '../src/protocol/index.ts';
import { defaultPolicy } from '../src/orchestrator/templates.ts';
import { loadConfig } from '../src/config.ts';

export const command=promisify(execFile);
export async function fixture(context:TestContext,script:AgentAdapter['run']=async()=>({status:'completed',finalText:'done'}),bridge=false){
  const root=await mkdtemp(join(tmpdir(),'quorum-test-'));
  const home=join(root,'daemon'), checkout=join(root,'checkout');
  const secrets=new MemorySecrets(), adapters=new Adapters();
  adapters.register(new ScriptedAdapter('codex_app_server',script));
  const config=await loadConfig(home);
  config.bridge.enabled=bridge;
  const daemon=await startDaemon({home,secrets,adapters,config,loopbackPort:0});
  context.after(async()=>{await daemon.close();await rm(root,{recursive:true,force:true});});
  await mkdir(checkout);
  const git=(...args:string[])=>command('git',['-C',checkout,...args]);
  await git('init','-b','main');
  await git('config','user.name','Fixture');
  await git('config','user.email','fixture@localhost');
  await writeFile(join(checkout,'README.md'),'baseline\n');
  await git('add','README.md');
  await git('commit','-m','baseline');
  const call=(method:string,path:string,body?:unknown,token=daemon.token,headers:Record<string,string>={})=>fetch(daemon.url+'/api/v1'+path,{
    method,headers:{authorization:'Bearer '+token,...(body===undefined ? {} : {'content-type':'application/json'}),...headers},...(body===undefined ? {} : {body:JSON.stringify(body)}),
  });
  const json=async <T>(method:string,path:string,body?:unknown,status=200,token?:string):Promise<T>=>{
    const response=await call(method,path,body,token);
    const value=await response.json();
    assert.equal(response.status,status,JSON.stringify(value));
    return value as T;
  };
  const workspace=await json<import('../src/protocol/index.ts').Workspace>('POST','/workspaces',{name:'Fixture',path:checkout,kind:'repo'},201);
  return {...daemon,root,home,checkout,secrets,adapters,config,workspace,call,json,gitCommand:git};
}

export async function until<T>(read:()=> T|Promise<T>,predicate:(value:T)=>boolean,timeout=6000):Promise<T>{
  const deadline=Date.now()+timeout;
  let value=await read();
  while(!predicate(value)&&Date.now()<deadline){await sleep(25);value=await read();}
  assert.ok(predicate(value),JSON.stringify(value));
  return value;
}

export const agent=(id:string,access:AgentNode['access']='write',needs:string[]=[]):AgentNode=>({
  id,kind:'agent',agent:'local',role:'fixture',access,needs,inputs:{task:{from:'$task',kinds:['task_input']}},prompt:'{{task.prompt}}',tools:[],output:'text',verify:[],maxRetries:0,
});

export const workflow=(id:string,mode:WorkflowMode,nodes:WorkflowDefinition['nodes']):WorkflowDefinition=>({
  schemaVersion:1,id,name:id,description:'Fixture workflow',mode,agents:{local:{profile:'codex'}},nodes,policy:{...defaultPolicy},
});
