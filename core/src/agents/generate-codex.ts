import { execFileSync } from 'node:child_process';
import { existsSync,mkdtempSync,readdirSync,readFileSync,renameSync,rmSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const parent=fileURLToPath(new URL('./',import.meta.url));
const output=join(parent,'codex-protocol');
const staged=mkdtempSync(join(parent,'.codex-protocol-'));
try {
  execFileSync('codex',['app-server','generate-ts','--out',staged],{stdio:'inherit'});
  for(const entry of readdirSync(staged,{recursive:true,withFileTypes:true})){
    if(!entry.isFile()||!entry.name.endsWith('.ts'))continue;
    const file=join(entry.parentPath,entry.name);
    const contents=readFileSync(file,'utf8');
    const normalized=contents.replace(/(from\s+["'])(\.{1,2}\/[^"']+)(["'])/g,(_match,prefix:string,path:string,suffix:string)=>
      prefix+path+(path.endsWith('.ts') ? '':existsSync(join(entry.parentPath,path+'.ts')) ? '.ts':'/index.ts')+suffix);
    if(normalized!==contents)writeFileSync(file,normalized);
  }
  rmSync(output,{recursive:true,force:true});
  renameSync(staged,output);
}finally{rmSync(staged,{recursive:true,force:true});}
