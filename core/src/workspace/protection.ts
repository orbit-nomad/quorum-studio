import { createHash,randomUUID } from 'node:crypto';
import { constants,createWriteStream } from 'node:fs';
import { chmod,copyFile,lstat,mkdir,mkdtemp,open,readlink,readdir,rename,rm,symlink } from 'node:fs/promises';
import { dirname,join,matchesGlob } from 'node:path';
import { pipeline } from 'node:stream/promises';

type Entry = {type:'directory';mode:number;covered:boolean}|{type:'symlink';target:string}|{type:'file';mode:number;sha:string;backup?:string}|{type:'special'};
type Manifest = Map<string,Entry>;
const depth=(path:string)=>path ? path.split('/').length:0;
const missing=(error:unknown)=>['ENOENT','ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '');
const same=(a:Entry|undefined,b:Entry|undefined)=>a?.type===b?.type &&
  (a?.type==='file' && b?.type==='file' ? a.mode===b.mode && a.sha===b.sha :
    a?.type==='directory' && b?.type==='directory' ? a.mode===b.mode :
    a?.type==='symlink' && b?.type==='symlink' ? a.target===b.target : !a && !b);

export class ProtectedPathError extends Error {
  constructor() { super('A protected workspace path changed'); }
}

async function scan(root:string,globs:string[],backup?:string,ignored:string[]=[],known?:Manifest):Promise<Manifest> {
  const entries:Manifest=new Map();
  const prefixes=globs.map(glob=>{
    const segments=glob.split('/');
    const wildcard=segments.findIndex(part=>/[*?\[\]{}()!]/.test(part));
    return (wildcard<0 ? segments : segments.slice(0,wildcard)).join('/');
  });
  const visit=async(path:string,include:boolean):Promise<boolean>=>{
    if (ignored.includes(path)) return false;
    const wanted=include || globs.some(glob=>glob==='**' || matchesGlob(path,glob) || glob.endsWith('/**') && path===glob.slice(0,-3));
    if (path && !wanted && !prefixes.some(prefix=>!prefix||prefix===path||prefix.startsWith(path+'/')||path.startsWith(prefix+'/'))) return false;
    const absolute=join(root,path);
    const info=await lstat(absolute).catch(error=>{if(missing(error))return undefined;throw error;});
    if (!info) return false;
    const mode=info.mode & 0o7777;
    if (info.isDirectory()) {
      const paths=await readdir(absolute).catch(error=>{
        if(!backup && (error as NodeJS.ErrnoException).code==='EACCES')return [];
        throw error;
      });
      let child=false;
      for (const name of paths.sort()) if (await visit(path ? path+'/'+name:name,wanted)) child=true;
      if (wanted || child && path) entries.set(path,{type:'directory',mode,covered:wanted});
      return wanted || child;
    }
    if (!wanted && !known?.has(path)) return false;
    if (info.isSymbolicLink()) entries.set(path,{type:'symlink',target:await readlink(absolute)});
    else if (info.isFile()) {
      const handle=await open(absolute,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
      try {
        if (!(await handle.stat()).isFile()) throw new ProtectedPathError();
        const sha=createHash('sha256');
        const stream=handle.createReadStream({autoClose:false});
        const file=backup ? join(backup,String(entries.size)):undefined;
        if(file) {
          await pipeline(stream,async function* (chunks) {for await(const chunk of chunks){sha.update(chunk);yield chunk;}},createWriteStream(file,{flags:'wx',mode:0o600}));
        } else for await(const chunk of stream)sha.update(chunk);
        entries.set(path,{type:'file',mode,sha:sha.digest('hex'),...(file ? {backup:file} : {})});
      } finally { await handle.close(); }
    } else if (backup) throw new ProtectedPathError();
    else entries.set(path,{type:'special'});
    return true;
  };
  await visit('',false);
  return entries;
}

export async function treeUnchanged(root:string,before:Manifest):Promise<boolean> {
  const after=await scan(root,['**']);
  return after.size===before.size && [...before].every(([path,entry])=>same(entry,after.get(path)));
}

export async function treeManifest(root:string):Promise<Manifest> { return scan(root,['**']); }

export class PathBackup {
  #root:string;
  #patterns:string[];
  #data:string;
  #manifest:Manifest;
  #ignored:string[];
  private constructor(root:string,patterns:string[],data:string,manifest:Manifest,ignored:string[]) {
    this.#root=root;this.#patterns=patterns;this.#data=data;this.#manifest=manifest;this.#ignored=ignored;
  }

  static async capture(root:string,patterns:string[],backupRoot:string,ignored:string[]=[]):Promise<PathBackup> {
    const data=await mkdtemp(join(backupRoot,'protected-'));
    try { return new PathBackup(root,patterns,data,await scan(root,patterns,data,ignored),ignored); }
    catch(error) {await rm(data,{recursive:true,force:true});throw error;}
  }

  #changes(after:Manifest):string[] {
    return [...new Set([...after.keys(),...this.#manifest.keys()])].filter(path=>!same(after.get(path),this.#manifest.get(path)));
  }

  async restoreChanges():Promise<boolean> {
    const after=await scan(this.#root,this.#patterns,undefined,this.#ignored,this.#manifest);
    const changed=this.#changes(after);
    await this.#restore(after,changed);
    return changed.length>0;
  }

  async acceptChanges(backupRoot:string,allow:(path:string,existed:boolean)=>boolean):Promise<boolean> {
    const next=await PathBackup.capture(this.#root,this.#patterns,backupRoot,this.#ignored);
    try {
      const rejected=this.#changes(next.#manifest).filter(path=>!allow(path,this.#manifest.has(path)));
      await this.#restore(next.#manifest,rejected);
      for(const path of rejected){
        const previous=this.#manifest.get(path);
        if(!previous)next.#manifest.delete(path);
        else if(previous.type==='file'){
          const backup=join(next.#data,randomUUID());
          await copyFile(previous.backup!,backup);
          next.#manifest.set(path,{...previous,backup});
        }else next.#manifest.set(path,previous);
      }
      const prior=this.#data;
      this.#data=next.#data;
      this.#manifest=next.#manifest;
      next.#data=prior;
      return rejected.length>0;
    }finally{await next.close();}
  }

  async #restore(after:Manifest,changed:string[]):Promise<void> {
    for(const path of changed.sort((a,b)=>depth(b)-depth(a))){
      const next=after.get(path),prev=this.#manifest.get(path);
      if (next && (next.type!=='directory' || prev?.type!=='directory' && next.covered)) await rm(join(this.#root,path),{recursive:true,force:true});
    }
    const restore=changed.filter(path=>this.#manifest.has(path)).sort((a,b)=>depth(a)-depth(b));
    for(const path of restore) {
      const entry=this.#manifest.get(path)!;
      const absolute=join(this.#root,path);
      if(entry.type==='directory'){
        await mkdir(absolute,{recursive:true,mode:0o700});
        await chmod(absolute,entry.mode|0o700);
      }else if(entry.type==='symlink')await symlink(entry.target,absolute);
      else if(entry.type==='file'){
        const temp=await mkdtemp(join(dirname(absolute),'.quorum-restore-'));
        try {
          const staged=join(temp,'file');
          await copyFile(entry.backup!,staged);
          await chmod(staged,entry.mode);
          await rename(staged,absolute);
        } finally {await rm(temp,{recursive:true,force:true});}
      }
    }
    for(const path of restore.reverse()){
      const entry=this.#manifest.get(path)!;
      if(entry.type==='directory')await chmod(join(this.#root,path),entry.mode);
    }
  }

  async close():Promise<void> { await rm(this.#data,{recursive:true,force:true}); }
}
