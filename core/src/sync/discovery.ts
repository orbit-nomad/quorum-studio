import { execFile, spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { promisify } from 'node:util';
import { networkInterfaces } from 'node:os';
import type { SyncStatus } from '../protocol/index.ts';

export function localAddresses(): string[] {
  return Object.values(networkInterfaces()).flatMap(addresses=>(addresses ?? []).filter(info=>!info.internal && info.family==='IPv4').map(info=>info.address)).sort();
}

export function parseTailscale(raw: unknown): SyncStatus['tailscale'] {
  if (!raw || typeof raw!=='object') return {detected:false,ips:[]};
  const status=raw as {BackendState?:string;Self?:{DNSName?:string;TailscaleIPs?:string[]}};
  const name=status.Self?.DNSName?.replace(/\.$/,'');
  return {detected:status.BackendState==='Running',ips:(status.Self?.TailscaleIPs ?? []).filter(ip=>typeof ip==='string'),
    ...(name ? {magicDnsName:name} : {}),...(status.BackendState ? {backendState:status.BackendState} : {})};
}

export async function tailscale(signal?:AbortSignal): Promise<SyncStatus['tailscale']> {
  for (const binary of ['tailscale','/usr/local/bin/tailscale','/Applications/Tailscale.app/Contents/MacOS/Tailscale']) {
    try { return parseTailscale(JSON.parse((await promisify(execFile)(binary,['status','--json'],{timeout:5000,killSignal:'SIGKILL',maxBuffer:262144,...(signal ? {signal} : {})})).stdout)); }
    catch (error) { if ((error as NodeJS.ErrnoException).code!=='ENOENT') break; }
  }
  return {detected:false,ips:[]};
}

export class Bonjour {
  #process: ChildProcess|undefined;
  #timer: NodeJS.Timeout|undefined;
  #generation=0;
  #advertising=false;
  get advertising() { return this.#advertising; }
  start(name: string,port: number,daemonId: string,fingerprint: string): void {
    this.close();
    const generation=this.#generation;
    let delay=1000;
    const launch=()=>{
      if (generation!==this.#generation) return;
      const child=spawn('dns-sd',['-R',name,'_quorum._tcp','local',String(port),'v=1','pv=1','id='+daemonId,'fp='+fingerprint.slice(0,16)],{stdio:'ignore'});
      this.#process=child;
      child.on('spawn',()=>{ if (generation===this.#generation) this.#advertising=true; });
      child.on('error',()=>{});
      child.once('close',()=>{
        if (generation!==this.#generation) return;
        this.#advertising=false;
        this.#timer=setTimeout(launch,delay);
        this.#timer.unref();
        delay=Math.min(delay*2,30000);
      });
    };
    launch();
  }
  close() { this.#generation++; clearTimeout(this.#timer); this.#process?.kill(); this.#advertising=false; }
}
