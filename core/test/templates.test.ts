import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdir,writeFile,readFile,appendFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { fixture,until } from './fixture.ts';
import type { AgentProfile,ExperimentRun,ExperimentSpec,PlanArtifact,TaskDetail } from '../src/protocol/index.ts';

const plan:PlanArtifact={title:'Fixture plan',summary:'Complete the work',goals:['Verify the result'],nonGoals:[],assumptions:[],architecture:'Small scripted change',
  steps:[{id:'S1',title:'Update fixture',detail:'Write a verification marker',files:['README.md'],dependsOn:[]}],risks:[],
  acceptanceCriteria:[{id:'AC1',description:'The fixture can be verified',verification:'test'}],filesToTouch:['README.md'],openQuestions:[],status:'approved'};
const spec:ExperimentSpec={hypothesis:'Fixture can compute deterministic results',datasets:['Synthetic fixture'],baselines:['Fixture baseline'],
  metrics:[{name:'accuracy',goal:'max',target:0.9}],command:'node experiment.mjs',envLockPath:'deps.lock',configPath:'experiment.json',seeds:[11,42,81],
  runtime:{kind:'local'},budget:{maxRuns:3,maxWallClockMin:1}};

for(const template of ['default-six-agent','research-experiment'] as const)test(template+' runs end to end with scripted adapters, Git and MCP',async t=>{
  const recorded:ExperimentRun[]=[];
  const calls:string[]=[];
  const d=await fixture(t,async req=>{
    const mcp=async(name:string,args:Record<string,unknown>)=>{
      const {mcpServers:{quorum}}=JSON.parse(await readFile(req.mcpConfigPath!,'utf8')) as {mcpServers:{quorum:{command:string;args:string[];env:Record<string,string>}}};
      const client=new Client({name:'template-fixture',version:'1'});
      try{
        await client.connect(new StdioClientTransport({...quorum,stderr:'pipe'}));
        const result=await client.callTool({name,arguments:args});
        assert.equal(result.isError,undefined,JSON.stringify(result));
        calls.push(name);
        return result.structuredContent;
      }finally{await client.close();}
    };
    const kind=/kind="([^"]+)"/.exec(req.systemPrompt)?.[1];
    let structured:unknown;
    switch(kind){
      case 'plan':
        structured=plan;
        if(req.userPrompt.includes('independent software architect'))await mcp('quorum_inspect_diff',{});
        break;
      case 'review_verdict':{
        const subject=req.userPrompt.includes('plan arbiter') ? 'plan':req.userPrompt.includes('final acceptance') ? 'acceptance':req.userPrompt.includes('Evaluate the experiment results') ? 'experiment':'patch';
        structured={subject,decision:'approve',summary:'Fixture verification passed',issues:[],criteriaResults:[{criterionId:'AC1',met:true,evidence:'Fixture scripts'}],confidence:0.95,
          ...(subject==='plan' ? {approvedPlan:plan} : {})};
        break;
      }
      case 'patch_checkpoint':
        await appendFile(join(req.cwd,'README.md'),'Reviewed patch\n');
        await mcp('quorum_create_checkpoint',{label:'MCP checkpoint'});
        structured={summary:'Patch complete',addressedIssueIds:[],notes:[]};
        break;
      case 'test_polish_report':
        await appendFile(join(req.cwd,'README.md'),'Final polish\n');
        structured={scores:{functional:9,aesthetic:9,interaction:9},defects:[],fixesApplied:['Final polish'],screenshots:[]};
        break;
      case 'literature_review':
        structured={query:'Synthetic fixture',papers:[],synthesis:'Test metadata',gaps:[],bibtex:''};
        break;
      case 'experiment_spec':structured=spec;break;
      case 'experiment_run':
        for(const seed of spec.seeds){
          const started=await mcp('quorum_run_experiment',{command:spec.command,configPath:spec.configPath,envLockPath:spec.envLockPath,seed,runtime:spec.runtime,wait:false}) as unknown as ExperimentRun;
          const item=await until(()=>mcp('quorum_experiment_status',{runId:started.runId,tailBytes:64}) as unknown as Promise<ExperimentRun>,run=>!['queued','running'].includes(run.status));
          assert.equal(item.status,'succeeded',JSON.stringify(item));
          recorded.push(item);
        }
        structured={runId:recorded.at(-1)!.runId};
        break;
      case 'experiment_report':{
        assert.ok(req.userPrompt.includes(String(spec.seeds[0])));
        assert.ok(req.userPrompt.includes(recorded[2]!.runId));
        const sample=recorded[0]!;
        structured={summary:'Results',runs:[],table:[],reproducibility:{commitSha:sample.commitSha,configHash:sample.configHash,seeds:[],command:sample.command,envLock:sample.envLock,runtime:sample.runtime},conclusions:['Metric passed'],limitations:['Fixture only']};
        break;
      }
      default:throw new Error('Unexpected fixture schema '+kind);
    }
    return {status:'completed',finalText:'',structured};
  });
  await mkdir(join(d.checkout,'.quorum'));
  await writeFile(join(d.checkout,'.quorum','verify.sh'),'#!/bin/sh\ntest -f README.md\n',{mode:0o755});
  await writeFile(join(d.checkout,'.quorum','e2e.sh'),'#!/bin/sh\ngrep -q "Final polish" README.md\n',{mode:0o755});
  await writeFile(join(d.checkout,'deps.lock'),'frozen fixture dependencies\n');
  await writeFile(join(d.checkout,'experiment.json'),'{"test":"fixture"}\n');
  await writeFile(join(d.checkout,'experiment.mjs'),"import {writeFile} from 'node:fs/promises'; await new Promise(resolve=>setTimeout(resolve,150)); await writeFile('metrics.json', JSON.stringify({accuracy: 0.9+Number(process.env.QUORUM_SEED)/10000}));\n");
  await d.gitCommand('add','-A');
  await d.gitCommand('commit','-m','Built-in workflow test scripts');
  const {items}=await d.json<{items:AgentProfile[]}>('GET','/agents');
  for(const profile of items)await d.json('PUT','/agents/'+profile.id,{...profile,adapter:'codex_app_server',fallbackAdapters:[]});
  const task=await d.json<TaskDetail>('POST','/tasks',{title:'Built-in fixture',prompt:'Run the fixture without live providers',workflowId:template,workspaceId:d.workspace.id},201);
  const key=task.task.id;
  const timer=setInterval(()=>{
    for(const approval of d.approvals.list().filter(item=>item.state==='pending'&&item.taskId===key)){
      d.approvals.resolve(approval.id,{decision:'allow_once',idempotencyKey:'fixture:'+approval.id},{id:'test',name:'Fixture operator',scope:'full'});
    }
  },20);
  try {
    const final=await until(()=>d.engine.task(key),item=>['completed','failed'].includes(item.task.state),20000);
    assert.equal(final.task.state,'completed',JSON.stringify(final));
    assert.deepEqual(final.task.progress,{done:7,total:7});
    assert.ok(calls.includes('quorum_create_checkpoint'));
    if(template==='research-experiment'){
      assert.equal(calls.filter(name=>name==='quorum_run_experiment').length,3);
      const report=d.engine.artifacts(key).find(item=>item.kind==='experiment_report')!.body as {runs:ExperimentRun[];reproducibility:{seeds:number[]}};
      assert.deepEqual(report.reproducibility.seeds,spec.seeds);
      assert.equal(new Set(report.runs.map(run=>run.checkpointId)).size,1);
    }
  }finally{clearInterval(timer);}
});
