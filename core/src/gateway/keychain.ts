import { execFile,spawn } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
export interface SecretStore {
  get(service: string, account: string): Promise<string | undefined>;
  set(service: string, account: string, value: string): Promise<void>;
  delete(service: string, account: string): Promise<void>;
}

const quoted=(argument:string)=>'"'+argument.replaceAll('\\','\\\\').replaceAll('"','\\"')+'"';

export class Keychain implements SecretStore {
  #path:string|undefined;
  constructor(path?:string){this.#path=path;}
  async #run(args: string[]): Promise<string | undefined> {
    try { return (await run('/usr/bin/security',[...args,...(this.#path ? [this.#path] : [])],{timeout:3000,maxBuffer:65536})).stdout.trim(); }
    catch (error) {
      if ((error as {code?:unknown}).code === 44) return undefined;
      throw new Error('Keychain operation failed');
    }
  }
  get(service: string, account: string) { return this.#run(['find-generic-password','-s',service,'-a',account,'-w']); }

  async set(service: string, account: string, value: string): Promise<void> {
    if ([service,account].some(text=>/[\r\n\0]/.test(text))) throw new Error('Invalid Keychain item identifier');
    const child=spawn('/usr/bin/security',['-i'],{stdio:['pipe','ignore','pipe'],timeout:3000});
    let diagnostics='';
    child.stderr.on('data',(chunk:Buffer)=>{diagnostics=(diagnostics+chunk.toString()).slice(-4096);});
    child.stdin.on('error',()=>{});
    const completion=new Promise<void>((resolve,reject)=>{
      child.once('error',()=>reject(new Error('Keychain operation failed')));
      child.once('close',code=>{
        if(code===0 && !/SecKeychain|User interaction is not allowed|Usage:/i.test(diagnostics)) resolve();
        else reject(new Error('Keychain operation failed'));
      });
    });
    child.stdin.end('add-generic-password -U -s '+quoted(service)+' -a '+quoted(account)+' -X '+Buffer.from(value).toString('hex')+(this.#path ? ' '+quoted(this.#path):'')+'\n');
    await completion;
    if (await this.get(service,account)!==value.trim()) throw new Error('Keychain write could not be verified');
  }

  async delete(service: string, account: string) { await this.#run(['delete-generic-password','-s',service,'-a',account]); }
}

export class MemorySecrets implements SecretStore {
  #items = new Map<string,string>();
  async get(service: string, account: string) { return this.#items.get(service+'\0'+account); }
  async set(service: string, account: string, value: string) { this.#items.set(service+'\0'+account,value); }
  async delete(service: string, account: string) { this.#items.delete(service+'\0'+account); }
}
