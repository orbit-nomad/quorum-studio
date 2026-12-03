#!/usr/bin/env node
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join,resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DaemonClient } from './daemon-client.ts';
import { serveBridge } from './bridge.ts';
import { stdio } from './server.ts';

async function keychain(account:string):Promise<string>{
  try{
    const {stdout}=await promisify(execFile)('/usr/bin/security',['find-generic-password','-s','studio.quorum.bridge','-a',account,'-w'],{timeout:3000,maxBuffer:65536});
    const value=stdout.trim();
    if(!value)throw new Error('Bridge secret is empty');
    return value;
  }catch{throw new Error('Bridge credentials are unavailable from Keychain');}
}

async function main(){
  if(!/^24\./.test(process.versions.node))throw new Error('quorum-mcp requires Node 24');
  const [mode='--stdio']=process.argv.slice(2);
  const home=process.env.QUORUM_HOME ?? (process.platform==='darwin' ? join(homedir(),'Library','Application Support','QuorumStudio'):join(homedir(),'.local','share','quorum'));
  const config=JSON.parse(await readFile(join(home,'config.json'),'utf8').catch(error=>{if(error.code==='ENOENT')return '{}';throw error;})) as {
    server?:{loopbackPort?:number};bridge?:{enabled?:boolean;port?:number;allowedOrigins?:string[]};
  };
  const url=process.env.QUORUM_URL ?? 'http://127.0.0.1:'+(config.server?.loopbackPort ?? 47200);
  if(mode==='--stdio'){
    const token=process.env.QUORUM_TOKEN;
    if(!token)throw new Error('QUORUM_TOKEN is required for stdio');
    await stdio(new DaemonClient(url,token));return;
  }
  if(mode==='--bridge'){
    if(!config.bridge?.enabled)throw new Error('Bridge is disabled in daemon config');
    const [token,secret]=await Promise.all([keychain('token'),keychain('path')]);
    const bridge=await serveBridge({daemon:new DaemonClient(url,token,true),secret,port:config.bridge.port ?? 47210,
      origins:config.bridge.allowedOrigins ?? ['https://chatgpt.com','https://chat.openai.com']});
    console.error('quorum-mcp bridge listening on loopback');
    const stop=()=>{void bridge.close().catch(()=>{});};
    process.once('SIGINT',stop);process.once('SIGTERM',stop);return;
  }
  throw new Error('Usage: quorum-mcp --stdio | --bridge');
}

if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href)void main().catch(error=>{
  console.error(error instanceof Error ? error.message : 'quorum-mcp failed');
  process.exitCode=1;
});
