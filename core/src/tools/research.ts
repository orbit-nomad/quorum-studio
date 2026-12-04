import { execFile } from 'node:child_process';
import { mkdir, readFile, rm, writeFile, lstat } from 'node:fs/promises';
import { join, isAbsolute } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';
import type { z } from 'zod';
import { toolInputs } from '../protocol/index.ts';
import type { Checkpoint, ExperimentRun, ExperimentSpec, WorkflowDefinition, Paper, Workspace } from '../protocol/index.ts';
import { ApiError, canonical, decode, digest, encode, id, requireValue } from '../store/repo.ts';
import type { Repo } from '../store/repo.ts';
import type { SecretStore } from '../gateway/keychain.ts';
import { workspacePath } from '../workspace/git.ts';
import type { GitManager } from '../workspace/git.ts';
import { shell } from '../orchestrator/engine.ts';

const exec=promisify(execFile);
type Search=z.output<typeof toolInputs.quorum_search_papers>;
type Run=z.output<typeof toolInputs.quorum_run_experiment>;
const xml=(value: string)=>value.replace(/&(?:amp|lt|gt|quot|apos);/g,entity=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"})[entity] ?? entity).replace(/\s+/g,' ').trim();
const quote=(value: string)=>"'"+value.replaceAll("'","'\\''")+"'";
const tag=(sample: string,name: string)=>xml(new RegExp('<'+name+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+name+'>').exec(sample)?.[1] ?? '');

export class Research {
  #repo: Repo;
  #git: GitManager;
  #secrets: SecretStore;
  #home: string;
  #arxivSlot=0;
  #jobs=new Set<Promise<void>>();
  #abort=new AbortController();
  constructor(repo: Repo,git: GitManager,secrets: SecretStore,home: string) { this.#repo=repo; this.#git=git; this.#secrets=secrets; this.#home=home; }

  async search(input: Search,signal: AbortSignal): Promise<{papers:Paper[]}> {
    const limit=input.limit ?? 10;
    const sources=input.sources ?? ['arxiv','semantic_scholar'];
    const jobs=sources.map(async source=>{
      const combined=AbortSignal.any([signal,AbortSignal.timeout(15000)]);
      if (source==='arxiv') {
        const slot=Math.max(this.#arxivSlot,Date.now()); this.#arxivSlot=slot+3000;
        await sleep(slot-Date.now(),undefined,{signal:combined});
        const url=new URL('https://export.arxiv.org/api/query');
        url.search=new URLSearchParams({search_query:'all:'+input.query,max_results:String(limit)}).toString();
        const response=await fetch(url,{signal:combined});
        if (!response.ok) throw new ApiError(503,'unavailable','arXiv search failed');
        const text=await response.text();
        return [...text.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([,sample='']): Paper=>{
          const url=tag(sample,'id');
          const year=Number(tag(sample,'published').slice(0,4));
          const identifier=url.split('/abs/')[1]?.replace(/v\d+$/,'') ?? '';
          const pdfUrl=/<link[^>]+href="([^"]+)"[^>]+(?:title="pdf"|type="application\/pdf")/.exec(sample)?.[1];
          return {id:'arxiv:'+identifier,title:tag(sample,'title'),authors:[...sample.matchAll(/<author>([\s\S]*?)<\/author>/g)].map(match=>tag(match[1] ?? '','name')),
            ...(year ? {year} : {}),abstract:tag(sample,'summary'),url,...(pdfUrl ? {pdfUrl} : {})};
        });
      }
      const url=new URL('https://api.semanticscholar.org/graph/v1/paper/search');
      url.search=new URLSearchParams({query:input.query,limit:String(limit),fields:'title,authors,year,venue,abstract,url,openAccessPdf,citationCount,externalIds'}).toString();
      const token=await this.#secrets.get('studio.quorum.secret','s2').catch(()=>undefined);
      const response=await fetch(url,{signal:combined,headers:token ? {'x-api-key':token} : {}});
      if (!response.ok) throw new ApiError(503,'unavailable','Semantic Scholar search failed');
      const result=await response.json() as {data?: {paperId:string;title:string;authors?:{name:string}[];year?:number;venue?:string;abstract?:string;url?:string;openAccessPdf?:{url:string};citationCount?:number;externalIds?:{ArXiv?:string}}[]};
      return (result.data ?? []).map((item): Paper=>({
        id:item.externalIds?.ArXiv ? 'arxiv:'+item.externalIds.ArXiv : 's2:'+item.paperId,title:item.title,authors:(item.authors ?? []).map(author=>author.name),
        ...(item.year ? {year:item.year} : {}),...(item.venue ? {venue:item.venue} : {}),abstract:item.abstract ?? '',url:item.url ?? 'https://www.semanticscholar.org/paper/'+item.paperId,
        ...(item.openAccessPdf?.url ? {pdfUrl:item.openAccessPdf.url} : {}),...(item.citationCount == null ? {} : {citationCount:item.citationCount}),
      }));
    });
    const settled=await Promise.allSettled(jobs);
    const available=settled.filter(item=>item.status==='fulfilled');
    if (!available.length && jobs.length) throw new ApiError(503,'unavailable','Paper search providers failed');
    const papers: Paper[]=[];
    const identities=new Set<string>(),titles=new Set<string>();
    for (const paper of available.flatMap(item=>item.value)) {
      const normalized=paper.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
      if (identities.has(paper.id) || titles.has(normalized) || input.yearFrom!==undefined && (paper.year ?? 0)<input.yearFrom || input.yearTo!==undefined && (paper.year ?? Infinity)>input.yearTo) continue;
      identities.add(paper.id); titles.add(normalized); papers.push(paper);
    }
    return {papers:papers.slice(0,limit)};
  }

  authorize(taskId:string,ws:Workspace,input:Run): ExperimentSpec {
    const task=this.#repo.get("SELECT overrides_json FROM tasks WHERE id=? AND (workspace_id=? OR EXISTS (SELECT 1 FROM task_lanes WHERE task_id=tasks.id AND workspace_id=?))",taskId,ws.id,ws.id);
    if (!task) throw new ApiError(403,'forbidden','Experiment task does not belong to this workspace');
    const row=this.#repo.get("SELECT node_id,body_json,created_at FROM artifacts WHERE task_id=? AND kind='experiment_spec' AND superseded_by IS NULL ORDER BY rowid DESC LIMIT 1",taskId);
    if (!row) throw new ApiError(403,'forbidden','Experiment needs an approved spec');
    const {definition}=decode<{definition:WorkflowDefinition}>(task.overrides_json);
    const source=String(row.node_id).split('.')[0];
    const downstream=new Set([source]);
    let discovered=true;
    while(discovered) {
      discovered=false;
      for(const node of definition.nodes)if(!downstream.has(node.id)&&node.needs.some(parent=>downstream.has(parent))){
        downstream.add(node.id);discovered=true;
      }
    }
    const gates=new Set(definition.nodes.filter(node=>node.kind==='gate'&&downstream.has(node.id)).map(node=>node.id));
    const approved=this.#repo.all(`SELECT node_id FROM artifacts
      WHERE task_id=? AND kind='gate_decision' AND superseded_by IS NULL AND json_extract(body_json,'$.decision') IN ('allow_once','always_allow')
      AND EXISTS (SELECT 1 FROM approvals WHERE approvals.task_id=artifacts.task_id AND kind='gate' AND state='allowed'
        AND requested_at>=? AND json_extract(approvals.body_json,'$.nodeId')=artifacts.node_id)`,taskId,Number(row.created_at));
    if(!approved.some(gate=>gates.has(String(gate.node_id))))throw new ApiError(403,'forbidden','Experiment needs an approved spec');
    const spec=decode<ExperimentSpec>(row.body_json);
    if (spec.command!==input.command || spec.envLockPath!==input.envLockPath || spec.configPath!==input.configPath ||
      canonical(spec.runtime)!==canonical(input.runtime) || !spec.seeds.includes(input.seed) || Object.keys(input.env ?? {}).length) {
      throw new ApiError(403,'forbidden','Run differs from the approved experiment spec');
    }
    return spec;
  }

  #save(run: ExperimentRun,ws: Workspace,taskId?: string): void {
    const time=Date.now();
    this.#repo.run('INSERT INTO experiment_runs VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET body_json=excluded.body_json,updated_at=excluded.updated_at',
      run.runId,taskId ?? null,ws.id,encode(run),time,time);
  }

  async launch(input: Run,ws: Workspace,checkpoint: Checkpoint,signal: AbortSignal,taskId?: string,backgroundSignal?:AbortSignal): Promise<ExperimentRun> {
    signal=AbortSignal.any([signal,this.#abort.signal]);
    signal.throwIfAborted();
    if (checkpoint.workspaceId!==ws.id || taskId && checkpoint.taskId!==taskId) throw new ApiError(403,'forbidden','Experiment checkpoint is outside the approved task');
    if (taskId) this.authorize(taskId,ws,input);
    for (const path of [input.configPath,input.envLockPath,input.metricsFile ?? 'metrics.json']) if (path) await workspacePath(ws.path,path);
    const root=join(this.#home,'experiments',id('exp'));
    await mkdir(root,{recursive:true,mode:0o700});
    const runId=root.split('/').at(-1)!;
    const archive=join(root,'checkpoint.tar'), cwd=join(root,'tree');
    await mkdir(cwd);
    try {
      await this.#git.archive(ws,checkpoint.sha,archive);
      await exec('tar',['-xf',archive,'-C',cwd],{signal});
      const file=async (path: string)=>{
        const resolved=await workspacePath(cwd,path);
        if (!(await lstat(resolved)).isFile()) throw new ApiError(422,'validation_failed','Experiment files must be regular files');
        return readFile(resolved);
      };
      const configHash=digest(input.configPath ? await file(input.configPath) : '');
      const envLock=input.envLockPath+'#sha256='+digest(await file(input.envLockPath));
      const run: ExperimentRun={runId,status:'queued',commitSha:checkpoint.sha,checkpointId:checkpoint.id,configHash,seed:input.seed,
        runtime:input.runtime as ExperimentRun['runtime'],command:input.command,envLock,metrics:{},logsPath:join(root,'run.log'),durationMs:0};
      signal.throwIfAborted();
      const booked=this.#repo.transaction(()=>{
        const spec=taskId ? this.authorize(taskId,ws,input) : undefined;
        const previous=taskId ? this.#repo.all('SELECT body_json FROM experiment_runs WHERE task_id=?',taskId).map(row=>decode<ExperimentRun>(row.body_json)) : [];
        if (spec && (previous.length>=spec.budget.maxRuns || previous.some(item=>item.status==='running' || item.status==='queued'))) throw new ApiError(409,'conflict','Experiment budget or runner is busy');
        const remaining=spec ? spec.budget.maxWallClockMin*60000-previous.reduce((total,item)=>total+item.durationMs,0) : 86400000;
        if (remaining<=0) throw new ApiError(409,'conflict','Experiment wall-clock budget exhausted');
        this.#save(run,ws,taskId);
        return Math.min(remaining,(input.timeoutSec ?? 3600)*1000);
      });
      const job=this.#run(input,run,ws,cwd,archive,booked,input.wait ? signal:backgroundSignal ?? this.#abort.signal,taskId);
      this.#jobs.add(job);
      void job.finally(()=>this.#jobs.delete(job)).catch(()=>{});
      if (input.wait) await job;
      return {...run};
    } catch (error) {
      await rm(root,{recursive:true,force:true});
      throw error;
    }
  }

  async #run(input: Run,run: ExperimentRun,ws: Workspace,cwd:string,archive:string,budget:number,external:AbortSignal,taskId?: string) {
    const signal=AbortSignal.any([external,this.#abort.signal,AbortSignal.timeout(budget)]);
    const start=Date.now();
    run.status='running'; this.#save(run,ws,taskId);
    const metrics=input.metricsFile ?? 'metrics.json';
    const env: Record<string,string>={...input.env,QUORUM_SEED:String(input.seed),...(input.runtime.gpus ? {CUDA_VISIBLE_DEVICES:input.runtime.gpus} : {})};
    let log='';
    try {
      const metricsPath=await workspacePath(cwd,metrics);
      await rm(metricsPath,{force:true});
      let data: string|undefined;
      if (input.runtime.kind==='local') {
        const result=await shell(input.command,cwd,signal,env);
        run.exitCode=result.exitCode; log=result.outputTail;
        if (!result.exitCode && (await lstat(metricsPath)).isFile()) data=await readFile(metricsPath,'utf8');
      } else {
        const {host,remoteDir}=input.runtime;
        if (!host || !/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(host) || !remoteDir || !isAbsolute(remoteDir) || !/^[/A-Za-z0-9_.-]+$/.test(remoteDir) || remoteDir.split('/').includes('..')) throw new ApiError(422,'validation_failed','Invalid SSH runtime');
        const target=remoteDir.replace(/\/$/,'')+'/'+run.runId;
        const ssh=(command:string,signal:AbortSignal)=>exec('ssh',['-o','BatchMode=yes','--',host,command],{signal,maxBuffer:1024*1024});
        const q=quote(target);
        await ssh('mkdir -m 700 -- '+q,signal);
        try {
          await exec('scp',['-o','BatchMode=yes','--',archive,host+':'+target+'/checkpoint.tar'],{signal});
          const assignments=Object.entries(env).map(([key,value])=>{
            if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) throw new ApiError(422,'validation_failed','Invalid experiment environment key');
            return key+'='+quote(value);
          }).join(' ');
          const command='cd '+q+' && tar -xf checkpoint.tar && rm -f -- '+quote(metrics)+' && '+assignments+' sh -c '+quote(input.command)+' > quorum-run.log 2>&1';
          try {
            await ssh('cd '+q+' && setsid sh -c '+quote('echo $$ > .quorum.pid; '+command),signal);
            run.exitCode=0;
            data=(await ssh('cd '+q+' && test -f '+quote('./'+metrics)+' && test ! -L '+quote('./'+metrics)+' && cat -- '+quote('./'+metrics),signal)).stdout;
          } catch (error) {
            run.exitCode=Number((error as {code?:unknown}).code) || 1;
            if (signal.aborted) throw error;
          } finally {
            log=(await ssh('tail -c 4096 '+q+'/quorum-run.log',AbortSignal.timeout(3000)).catch(()=>({stdout:''}))).stdout;
          }
        } finally {
          await ssh('if test -r '+q+'/.quorum.pid; then p=$(cat '+q+'/.quorum.pid); case "$p" in (*[!0-9]*|"") ;; (*) kill -TERM "-$p" 2>/dev/null || true; sleep 1; kill -KILL "-$p" 2>/dev/null || true ;; esac; fi; rm -rf -- '+q,AbortSignal.timeout(6000));
        }
      }
      signal.throwIfAborted();
      const values=data ? JSON.parse(data) as unknown : undefined;
      if (run.exitCode===0 && values && typeof values==='object' && !Array.isArray(values) && Object.values(values).every(value=>typeof value==='number' && Number.isFinite(value))) {
        run.metrics=values as Record<string,number>; run.status='succeeded';
      } else run.status='failed';
    } catch { run.status=signal.aborted ? 'cancelled':'failed'; }
    finally {
      run.durationMs=Date.now()-start;
      await writeFile(run.logsPath,log,{mode:0o600});
      this.#save(run,ws,taskId);
      await Promise.all([rm(cwd,{recursive:true,force:true}),rm(archive,{force:true})]);
    }
  }

  async status(runId: string,workspaceId?: string,tail=4096): Promise<ExperimentRun & {logTail:string}> {
    const row=requireValue(this.#repo.get('SELECT * FROM experiment_runs WHERE id=? AND (? IS NULL OR workspace_id=?)',runId,workspaceId ?? null,workspaceId ?? null),'Experiment run');
    const run=decode<ExperimentRun>(row.body_json);
    const log=await readFile(run.logsPath).catch(()=>Buffer.alloc(0));
    return {...run,logTail:tail ? log.subarray(-tail).toString() : ''};
  }

  async close() { this.#abort.abort(); await Promise.allSettled(this.#jobs); }
}
