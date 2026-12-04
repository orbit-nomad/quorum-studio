import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { chmod, lstat, mkdir, mkdtemp, readlink, readdir, realpath, rm, stat } from 'node:fs/promises';
import { join, resolve, relative, isAbsolute, dirname } from 'node:path';
import { matchesGlob } from 'node:path';
import { tmpdir } from 'node:os';
import { PathBackup,ProtectedPathError,treeManifest,treeUnchanged } from './protection.ts';
import type { Checkpoint, CheckpointReason, DiffFileSummary, MergeRequest, MergeResult, Workspace, WorkspaceDiff } from '../protocol/index.ts';
import { ApiError, decode, digest, encode, id } from '../store/repo.ts';
import type { Repo, Row } from '../store/repo.ts';

const exec = promisify(execFile);
const forced = new Set(['quota_pause','manual','task_start','pre_rollback']);
type Guard = { workspaceId:string; files:PathBackup; violated:boolean };
type GuardGroup = { backupRoot:string; metadata:PathBackup; guards:Set<Guard> };
export interface ProtectedWorkspace { verify():Promise<void>; close():Promise<void> }
const newObject=(path:string,exists:boolean)=>!exists && /^objects\/[0-9a-f]{2}(?:\/[0-9a-f]{38}|\/[0-9a-f]{62})?$/.test(path);
const refChange=(path:string,ref:string)=>[ref,'logs/'+ref].some(target=>path===target || target.startsWith(path+'/'));
const worktreeChange=(path:string)=>path==='worktrees'||path.startsWith('worktrees/');
const identity = ['-c','user.name=Quorum','-c','user.email=quorum@localhost'];

export function checkpointFrom(row: Row): Checkpoint {
  return { id:String(row.id),workspaceId:String(row.workspace_id),sha:String(row.sha),ref:String(row.ref),label:String(row.label),reason:row.reason as CheckpointReason,
    ...(row.task_id ? { taskId:String(row.task_id) } : {}),...(row.node_run_id ? { nodeRunId:String(row.node_run_id) } : {}),
    ...(row.parent_checkpoint_id ? { parentCheckpointId:String(row.parent_checkpoint_id) } : {}),stats:decode(row.stats_json),createdAt:Number(row.created_at) };
}

export async function workspacePath(root: string, path: string, protectedPaths: string[] = []): Promise<string> {
  const segments = path.split(/[\\/]/);
  if (!path || isAbsolute(path) || path.includes('\\') || segments.some(part => part === '..' || part === '.git' || part === '.quorum') || protectedPaths.some(glob => matchesGlob(path,glob))) {
    throw new ApiError(422,'validation_failed','Invalid or protected workspace path');
  }
  const base = await realpath(root);
  const candidate = resolve(base,path);
  for (let check = candidate; check !== base; check = dirname(check)) {
    try {
      const resolved = relative(base,await realpath(check));
      if (resolved === '..' || resolved.startsWith('../') || isAbsolute(resolved)) throw new ApiError(422,'validation_failed','Path escapes workspace');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
  return candidate;
}

export class GitManager {
  #repo: Repo;
  #home: string;
  #metadata = new Map<string, Promise<unknown>>();
  #guards=new Map<string,GuardGroup>();

  constructor(repo: Repo, home: string) { this.#repo = repo; this.#home = home; }

  async command(cwd: string, args: string[], extra: NodeJS.ProcessEnv = {}): Promise<string> {
    const env = { ...process.env, GIT_CONFIG_NOSYSTEM:'1',GIT_TERMINAL_PROMPT:'0',GIT_OPTIONAL_LOCKS:'0' };
    delete (env as NodeJS.ProcessEnv).GIT_DIR;
    delete (env as NodeJS.ProcessEnv).GIT_WORK_TREE;
    delete (env as NodeJS.ProcessEnv).GIT_INDEX_FILE;
    delete (env as NodeJS.ProcessEnv).GIT_COMMON_DIR;
    delete (env as NodeJS.ProcessEnv).GIT_OBJECT_DIRECTORY;
    delete (env as NodeJS.ProcessEnv).GIT_ALTERNATE_OBJECT_DIRECTORIES;
    return (await exec('git',['-C',cwd,...args],{ env:{...env,...extra},maxBuffer:16*1024*1024,timeout:120000 })).stdout;
  }

  async #env(ws: Workspace): Promise<NodeJS.ProcessEnv> {
    if (ws.kind === 'repo' || ws.kind === 'worktree') return {};
    const gitDir = join(this.#home,'shadow',ws.id + '.git');
    await mkdir(dirname(gitDir),{ recursive:true });
    await this.serialize(gitDir,async () => {
      if (!await stat(join(gitDir,'HEAD')).catch(() => undefined)) await this.command(ws.path,['init','--bare',gitDir]);
    });
    return { GIT_DIR:gitDir,GIT_WORK_TREE:ws.path };
  }

  async serialize<T>(key: string, work: () => Promise<T>): Promise<T> {
    const previous = this.#metadata.get(key) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(work);
    this.#metadata.set(key,next);
    try { return await next; }
    finally { if (this.#metadata.get(key) === next) this.#metadata.delete(key); }
  }

  async #checkMetadata(group:GuardGroup):Promise<void> {
    if(await group.metadata.restoreChanges()){
      for(const guard of group.guards)guard.violated=true;
      throw new ProtectedPathError();
    }
  }

  async #checkFiles(guard:Guard):Promise<void> {
    if(await guard.files.restoreChanges())guard.violated=true;
    if(guard.violated)throw new ProtectedPathError();
  }

  // Daemon-owned changes to the shared Git store (including objects written to
  // a temporary index) are bracketed under the same lock as guard checks.
  async #mutateMetadata<T>(key:string,work:()=>Promise<T>,allow:(path:string,existed:boolean)=>boolean,workspaceId?:string):Promise<T> {
    return this.serialize(key,async()=>{
      const group=this.#guards.get(key);
      if(!group)return work();
      await this.#checkMetadata(group);
      for(const guard of group.guards)if(guard.workspaceId===workspaceId)await this.#checkFiles(guard);
      try{return await work();}
      finally {
        if(await group.metadata.acceptChanges(group.backupRoot,allow)){
          for(const guard of group.guards)guard.violated=true;
          throw new ProtectedPathError();
        }
      }
    });
  }

  async #metadataKey(ws:Workspace,env?:NodeJS.ProcessEnv):Promise<string>{
    for(const [key,group] of this.#guards)if([...group.guards].some(guard=>guard.workspaceId===ws.id))return key;
    return this.commonDir(ws,env);
  }

  async protect(ws:Workspace):Promise<ProtectedWorkspace>{
    const env=await this.#env(ws);
    const key=await this.#metadataKey(ws,env);
    return this.serialize(key,async()=>{
      let group=this.#guards.get(key);
      if(group)await this.#checkMetadata(group);
      const backupRoot=group?.backupRoot ?? await mkdtemp(join(tmpdir(),'quorum-guard-'));
      const patterns=[...ws.policy.protectedPaths,'.git/**'];
      let files:PathBackup|undefined;
      try{
        files=await PathBackup.capture(ws.path,patterns,backupRoot,key===join(ws.path,'.git') ? ['.git']:[]);
        if(!group){
          group={metadata:await PathBackup.capture(key,['**'],backupRoot),guards:new Set(),backupRoot};
          this.#guards.set(key,group);
        }
      }catch(error){
        await files?.close();
        if(!group)await rm(backupRoot,{recursive:true,force:true});
        throw error;
      }
      const activeGroup=group;
      const guard={workspaceId:ws.id,files,violated:false};
      activeGroup.guards.add(guard);
      const verify=async()=>{
        try {await this.#checkMetadata(activeGroup);}
        finally {await this.#checkFiles(guard);}
      };
      return {
        verify:()=>this.serialize(key,verify),
        close:()=>this.serialize(key,async()=>{
          if(!activeGroup.guards.has(guard))return;
          try {await verify();}
          finally{
            activeGroup.guards.delete(guard);
            await files.close();
            if(!activeGroup.guards.size){this.#guards.delete(key);await rm(activeGroup.backupRoot,{recursive:true,force:true});}
          }
        }),
      };
    });
  }

  async archive(ws:Workspace,sha:string,file:string):Promise<void> {
    const env=await this.#env(ws);
    const key=await this.#metadataKey(ws,env);
    await this.serialize(key,async()=>{
      const group=this.#guards.get(key);
      if(group) {
        await this.#checkMetadata(group);
        for(const guard of group.guards)if(guard.workspaceId===ws.id)await this.#checkFiles(guard);
      }
      await this.command(ws.path,['archive','--format=tar','--output='+file,sha],env);
    });
  }

  async commonDir(ws: Workspace, env: NodeJS.ProcessEnv = {}): Promise<string> {
    return realpath((await this.command(ws.path,['rev-parse','--path-format=absolute','--git-common-dir'],env)).trim());
  }

  async #withIndex<T>(ws: Workspace, env: NodeJS.ProcessEnv, callback: (env: NodeJS.ProcessEnv) => Promise<T>): Promise<T> {
    const root = join(this.#home,'run');
    await mkdir(root,{recursive:true,mode:0o700});
    const tmp = await mkdtemp(join(root,'index-'));
    const index = { ...env,GIT_INDEX_FILE:join(tmp,'index') };
    try {
      const head = await this.command(ws.path,['rev-parse','--verify','HEAD'],env).catch(() => '');
      await this.command(ws.path,['read-tree',head.trim() || '--empty'],index);
      await this.command(ws.path,['add','-A','--','.',':(exclude).quorum'],index);
      return await callback(index);
    } finally { await rm(tmp,{ recursive:true,force:true }); }
  }

  async checkpoint(ws: Workspace, reason: CheckpointReason, label: string, meta: { taskId?: string; nodeRunId?: string } = {}): Promise<Checkpoint> {
    const env = await this.#env(ws);
    const checkpointId=id('ckpt');
    const ref='refs/quorum/checkpoints/'+(meta.taskId ?? '_')+'/'+checkpointId;
    return this.#mutateMetadata(await this.#metadataKey(ws,env),async () => {
      const row = this.#repo.get('SELECT * FROM checkpoints WHERE workspace_id=? AND task_id IS ? ORDER BY created_at DESC,rowid DESC LIMIT 1',ws.id,meta.taskId ?? null);
      const parent = row && checkpointFrom(row);
      const tree = await this.#withIndex(ws,env,async index => (await this.command(ws.path,['write-tree'],index)).trim());
      const head = parent?.sha ?? (await this.command(ws.path,['rev-parse','--verify','HEAD'],env).catch(() => '')).trim();
      if (parent && !forced.has(reason) && tree === (await this.command(ws.path,['rev-parse',parent.sha+'^{tree}'],env)).trim()) return parent;
      const sha = (await this.command(ws.path,[...identity,'commit-tree',tree,...(head ? ['-p',head] : []),'-m','quorum('+reason+'): '+label],env)).trim();
      const diff = await this.#diff(ws,head || await this.#emptyTree(ws,env),sha,env);
      await this.command(ws.path,['update-ref',ref,sha],env);
      const checkpoint: Checkpoint = { id:checkpointId,workspaceId:ws.id,...meta,sha,ref,label,reason,...(parent ? { parentCheckpointId:parent.id } : {}),stats:diff.stats,createdAt:Date.now() };
      try {
        this.#repo.transaction(() => {
          this.#repo.run('INSERT INTO checkpoints VALUES(?,?,?,?,?,?,?,?,?,?,?)',checkpoint.id,ws.id,meta.taskId ?? null,meta.nodeRunId ?? null,sha,ref,label,reason,parent?.id ?? null,encode(diff.stats),checkpoint.createdAt);
          this.#repo.appendEvent('workspace.diff','workspace:'+ws.id,{ workspaceId:ws.id,...meta,checkpointId,base:diff.base,stats:diff.stats,files:diff.files.slice(0,200),truncated:diff.files.length>200 });
        });
      } catch (error) {
        await this.command(ws.path,['update-ref','-d',ref,sha],env);
        throw error;
      }
      return checkpoint;
    },(path,exists)=>newObject(path,exists)||refChange(path,ref),ws.id);
  }

  async #diff(ws: Workspace, base: string, head: string, env: NodeJS.ProcessEnv, format: 'stat' | 'patch' = 'stat', paths: string[] = [], maxBytes = 131072): Promise<WorkspaceDiff> {
    const refs = head === 'worktree' ? [base,'--cached'] : [base,head];
    const tail = [...refs,'--',...paths.map(path => ':(literal)'+path)];
    const [raw,status] = await Promise.all([
      this.command(ws.path,['diff','--no-ext-diff','--numstat','--find-renames','-z',...tail],env),
      this.command(ws.path,['diff','--no-ext-diff','--name-status','--find-renames','-z',...tail],env),
    ]);
    const fields=status.split('\0');
    const statuses=new Map<string,DiffFileSummary['status']>();
    for(let index=0;index<fields.length-1;){
      const flag=fields[index++]!;
      const path=fields[index++]!;
      if(flag.startsWith('R')) statuses.set(fields[index++]!,'renamed');
      else statuses.set(path,flag==='A' ? 'added':flag==='D' ? 'deleted':'modified');
    }
    const records=raw.split('\0');
    const files:DiffFileSummary[]=[];
    for(let index=0;index<records.length-1;){
      const match=/^(\d+|-)\t(\d+|-)\t([\s\S]*)$/.exec(records[index++]!)!;
      const oldPath=match[3] ? undefined:records[index++]!;
      const path=match[3] || records[index++]!;
      const fileStatus=statuses.get(path) ?? 'modified';
      files.push({path,...(oldPath ? {oldPath} : {}),status:fileStatus==='renamed' ? fileStatus:match[1]==='-' ? 'binary':fileStatus,
        insertions:Number(match[1])||0,deletions:Number(match[2])||0});
    }
    const patch = format === 'patch' ? Buffer.from(await this.command(ws.path,['diff','--no-ext-diff','--find-renames',...tail],env)) : undefined;
    return { workspaceId:ws.id,base,head,files,stats:{ files:files.length,insertions:files.reduce((sum,file)=>sum+file.insertions,0),deletions:files.reduce((sum,file)=>sum+file.deletions,0) },
      ...(patch ? { patch:patch.subarray(0,maxBytes).toString() } : {}),truncated:!!patch && patch.length>maxBytes };
  }

  async #emptyTree(ws:Workspace,env:NodeJS.ProcessEnv):Promise<string> {
    return (await this.command(ws.path,['hash-object','-t','tree','-w','/dev/null'],env)).trim();
  }

  async diff(ws: Workspace, requestedBase = 'HEAD', format: 'stat' | 'patch' = 'stat', paths: string[] = [], maxBytes?: number): Promise<WorkspaceDiff> {
    for (const path of paths) await workspacePath(ws.path,path);
    const env = await this.#env(ws);
    return this.#mutateMetadata(await this.#metadataKey(ws,env),async()=>{
      const checkpoint = this.#repo.get('SELECT sha FROM checkpoints WHERE id=? AND workspace_id=?',requestedBase,ws.id);
      const base = (await this.command(ws.path,['rev-parse','--verify','--end-of-options',String(checkpoint?.sha ?? requestedBase)+'^{commit}'],env).catch(() => '')).trim();
      if (!base && requestedBase !== 'HEAD') throw new ApiError(404,'not_found','Git base not found');
      const resolved=base || await this.#emptyTree(ws,env);
      return this.#withIndex(ws,env,index => this.#diff(ws,resolved,'worktree',index,format,paths,maxBytes));
    },newObject,ws.id);
  }

  async rollback(ws: Workspace, target: Checkpoint, path?: string, recordResult=true): Promise<Checkpoint> {
    if (target.workspaceId !== ws.id) throw new ApiError(422,'validation_failed','Checkpoint belongs to another workspace');
    if (path !== undefined) await workspacePath(ws.path,path,ws.policy.protectedPaths);
    const env = await this.#env(ws);
    const pre = await this.checkpoint(ws,'pre_rollback',path ? 'Revert '+path : 'Before rollback',target.taskId ? { taskId:target.taskId } : {});
    const diff = await this.#diff(ws,target.sha,pre.sha,env,'stat',path ? [path] : []);
    const paths=[...new Set(diff.files.flatMap(file=>file.oldPath ? [file.oldPath,file.path]:[file.path]))];
    for(const changed of paths)await workspacePath(ws.path,changed,ws.policy.protectedPaths);
    await this.restorePaths(ws,target,paths);
    if(recordResult)await this.checkpoint(ws,'manual','After rollback',target.taskId ? { taskId:target.taskId } : {});
    return pre;
  }

  async restorePaths(ws:Workspace,target:Checkpoint,paths:string[]):Promise<void> {
    if(target.workspaceId!==ws.id)throw new ApiError(422,'validation_failed','Checkpoint belongs to another workspace');
    if(!paths.length)return;
    const env=await this.#env(ws);
    await this.#mutateMetadata(await this.#metadataKey(ws,env),()=>this.#withIndex(ws,env,async index=>{
      for(const path of paths){
        const absolute=await workspacePath(ws.path,path);
        const tracked=await this.command(ws.path,['ls-tree',target.sha,'--',':(literal)'+path],env);
        if(tracked)await this.command(ws.path,['restore','--source='+target.sha,'--worktree','--',':(literal)'+path],index);
        else await rm(absolute,{force:true});
      }
    }),newObject,ws.id);
  }

  async readOnlySnapshot(ws: Workspace, checkpoint?: Checkpoint): Promise<{ path: string; close: () => Promise<void> }> {
    const directory=await mkdtemp(join(tmpdir(),'quorum-read-'));
    const archive=join(directory,'tree.tar'),path=join(directory,'tree');
    let closed=false;
    async function modes(dir:string,writable:boolean):Promise<void>{
      if(!(await lstat(dir)).isDirectory())return;
      if(writable)await chmod(dir,0o755);
      for(const entry of await readdir(dir,{withFileTypes:true})){
        const child=join(dir,entry.name);
        if(entry.isSymbolicLink()){
          if(!writable) {
            const link=await readlink(child);
            const target=relative(path,resolve(dirname(child),link));
            if(isAbsolute(link)||target==='..'||target.startsWith('../'))await rm(child);
          }
          continue;
        }
        if(entry.isDirectory())await modes(child,writable);
        else if(entry.isFile()&&!writable)await chmod(child,(await lstat(child)).mode & ~0o222);
      }
      if(!writable)await chmod(dir,0o555);
    }
    const cleanup=async()=>{
      await modes(path,true).catch(()=>{});
      await rm(directory,{recursive:true,force:true});
    };
    try {
      await mkdir(path);
      if(checkpoint)await this.archive(ws,checkpoint.sha,archive);
      else {
        const env=await this.#env(ws),key=await this.#metadataKey(ws,env);
        const objects=join(directory,'objects');
        await mkdir(objects);
        const scratch={...env,GIT_OBJECT_DIRECTORY:objects,GIT_ALTERNATE_OBJECT_DIRECTORIES:JSON.stringify(join(key,'objects'))};
        await this.#mutateMetadata(key,()=>this.#withIndex(ws,scratch,async index=>{
          const tree=(await this.command(ws.path,['write-tree'],index)).trim();
          await this.command(ws.path,['archive','--format=tar','--output='+archive,tree],index);
        }),()=>false,ws.id);
      }
      await exec('tar',['-xf',archive,'-C',path],{timeout:120000});
      await rm(archive);
      await modes(path,false);
      const before=await treeManifest(path);
      return {path,close:async()=>{
        if(closed)return;
        closed=true;
        try {
          if(!await treeUnchanged(path,before).catch(()=>false))throw new Error('E_READ_ONLY_VIOLATION');
        }finally{await cleanup();}
      }};
    }catch(error){await cleanup();throw error;}
  }

  async addWorktree(ws: Workspace, taskId: string, lane: string, branch: string, base: string): Promise<string> {
    if (!/^[A-Za-z0-9_-]+$/.test(lane) || branch.startsWith('-')) throw new ApiError(422,'validation_failed','Invalid worktree lane or branch');
    const key = await this.#metadataKey(ws);
    const path = join(this.#home,'worktrees',digest(key).slice(0,8),taskId,lane);
    await mkdir(dirname(path),{ recursive:true });
    await this.#mutateMetadata(key,async () => { await this.command(ws.path,['worktree','add','-b',branch,path,base]); },path=>worktreeChange(path)||refChange(path,'refs/heads/'+branch));
    return path;
  }

  async removeWorktree(parent: Workspace, path: string, branch?: string): Promise<void> {
    await this.#mutateMetadata(await this.#metadataKey(parent),async () => {
      await this.command(parent.path,['worktree','remove','--force',path]);
      if (branch) await this.command(parent.path,['branch','-D','--',branch]);
    },path=>worktreeChange(path)||!!branch&&refChange(path,'refs/heads/'+branch));
  }

  async merge(ws: Workspace, lanes: { branch: string; sha: string }[], targetBranch: string, strategy: MergeRequest['strategy']): Promise<MergeResult> {
    const ref = 'refs/heads/'+targetBranch;
    return this.#mutateMetadata(await this.#metadataKey(ws),async () => {
      const checked = async () => (await this.command(ws.path,['worktree','list','--porcelain'])).split('\n').includes('branch '+ref);
      if (await checked()) throw new ApiError(409,'conflict','Target branch is checked out');
      const tip = (await this.command(ws.path,['rev-parse','--verify','--end-of-options',ref])).trim();
      const dir = await mkdtemp(join(this.#home,'merge-'));
      const path = join(dir,'tree');
      await this.command(ws.path,['worktree','add','--detach',path,tip]);
      try {
        for (const lane of lanes) {
          if (strategy === 'rebase') {
            const head = (await this.command(path,['rev-parse','HEAD'])).trim();
            const base = (await this.command(path,['merge-base',head,lane.sha])).trim();
            const commits = (await this.command(path,['rev-list','--reverse',base+'..'+lane.sha])).trim().split('\n').filter(Boolean);
            if (commits.length) await this.command(path,[...identity,'cherry-pick',...commits]);
          } else {
            await this.command(path,[...identity,'merge',strategy === 'squash' ? '--squash' : '--no-edit',lane.sha]);
            if (strategy === 'squash' && await this.command(path,['status','--porcelain'])) await this.command(path,[...identity,'commit','-m','Quorum squash '+lane.branch]);
          }
        }
        const mergedSha = (await this.command(path,['rev-parse','HEAD'])).trim();
        if (await checked()) throw new ApiError(409,'conflict','Target branch became checked out');
        await this.command(ws.path,['update-ref',ref,mergedSha,tip]).catch(() => { throw new ApiError(409,'conflict','Target branch advanced'); });
        return { ok:true,strategy,targetBranch,mergedSha,conflicts:[] };
      } catch (error) {
        if (error instanceof ApiError) throw error;
        const conflicts = (await this.command(path,['diff','--name-only','--diff-filter=U'])).trim().split('\n').filter(Boolean);
        throw new ApiError(409,'conflict','Git integration failed',{ ok:false,strategy,targetBranch,conflicts });
      } finally {
        await this.command(ws.path,['worktree','remove','--force',path]);
        await rm(dir,{ recursive:true,force:true });
      }
    },(path,exists)=>newObject(path,exists)||worktreeChange(path)||refChange(path,ref));
  }

  async pullRequest(ws: Workspace, branch: string, title: string, body: string, draft: boolean, sha?:string): Promise<{ url: string }> {
    try { await exec('gh',['auth','status'],{cwd:ws.path,timeout:5000}); }
    catch { throw new ApiError(412,'precondition_failed','gh is missing or unauthenticated'); }
    await this.command(ws.path,['push','-u','origin',sha ? sha+':refs/heads/'+branch:branch]);
    const { stdout } = await exec('gh',['pr','create','--head',branch,'--title',title,'--body',body,...(draft ? ['--draft'] : [])],{cwd:ws.path,timeout:120000});
    return { url:stdout.trim() };
  }
}
