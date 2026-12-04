import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdir,writeFile,readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fixture,until } from './fixture.ts';
import { Research } from '../src/tools/research.ts';

test('SSH runner stages a fresh checkpoint, collects metrics and cleans up cancelled jobs',async t=>{
  const d=await fixture(t);
  const bin=join(d.root,'ssh-fixture-bin'),remote=join(d.root,'remote');
  await Promise.all([mkdir(bin),mkdir(remote)]);
  const shim=async(name:string,source:string)=>writeFile(join(bin,name),'#!'+process.execPath+'\n'+source,{mode:0o755});
  await Promise.all([
    shim('ssh',`const cp=require('node:child_process');
 const args=process.argv.slice(2);
 if(args[0]!=='-o'||args[1]!=='BatchMode=yes'||args[3]!=='fixture-host')process.exit(98);
 const child=cp.spawn('/bin/sh',['-c',args[4]],{stdio:'inherit'});
 child.on('exit',code=>{process.exitCode=code??1;});`),
    shim('scp',`const fs=require('node:fs');
 const args=process.argv.slice(2);
 if(args[0]!=='-o'||args[1]!=='BatchMode=yes'||!args[4].startsWith('fixture-host:'))process.exit(98);
 fs.copyFileSync(args[3],args[4].slice('fixture-host:'.length));`),
    shim('setsid',`const cp=require('node:child_process');
 const child=cp.spawn(process.argv[2],process.argv.slice(3),{stdio:'inherit',detached:true});
 child.on('exit',code=>{process.exitCode=code??1;});`),
  ]);
  const path=process.env.PATH ?? '';
  process.env.PATH=bin+':'+path;
  await writeFile(join(d.checkout,'runner.lock'),'pinned\n');
  await writeFile(join(d.checkout,'metrics.json'),'{"stale":42}');
  await writeFile(join(d.checkout,'experiment.mjs'),"import {writeFile} from 'node:fs/promises'; await writeFile('metrics.json', JSON.stringify({seed: Number(process.env.QUORUM_SEED)}));\n");
  const checkpoint=await d.git.checkpoint(d.workspace,'manual','SSH run baseline');
  const research=new Research(d.repo,d.git,d.secrets,d.home);
  const runtime={kind:'ssh' as const,host:'fixture-host',remoteDir:remote};
  const launch={command:'node experiment.mjs',seed:13,envLockPath:'runner.lock',runtime,wait:true,timeoutSec:10};
  try{
    const success=await research.launch(launch,d.workspace,checkpoint,AbortSignal.timeout(10000));
    assert.equal(success.status,'succeeded');
    assert.deepEqual(success.metrics,{seed:13});
    assert.match(success.envLock,/^runner\.lock#sha256=[0-9a-f]{64}$/);
    assert.deepEqual(await readdir(remote),[]);
    const controller=new AbortController();
    const paused=await research.launch({...launch,wait:false,command:'sleep 15'},d.workspace,checkpoint,AbortSignal.timeout(10000),undefined,controller.signal);
    await until(()=>readdir(join(remote,paused.runId)).catch(():string[]=>[]),files=>files.includes('.quorum.pid'));
    controller.abort();
    const result=await until(()=>research.status(paused.runId,d.workspace.id),item=>item.status==='cancelled',8000);
    assert.equal(result.status,'cancelled');
    assert.deepEqual(await readdir(remote),[]);
  }finally{
    await research.close();
    process.env.PATH=path;
  }
});
