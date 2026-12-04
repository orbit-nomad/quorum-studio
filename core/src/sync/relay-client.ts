import { createCipheriv, createDecipheriv, diffieHellman, generateKeyPairSync, hkdfSync, randomBytes, sign, verify } from 'node:crypto';
import type { KeyObject } from 'node:crypto';
import WebSocket from 'ws';
import type { ClientFrame, JsonValue, ServerFrame, SyncStatus } from '../protocol/index.ts';
import { publicKey } from './pairing.ts';
import type { Identity } from './pairing.ts';
import { allowText, helloText, roomFor } from './relay-server.ts';
import type { RelayFrame } from './relay-server.ts';

export type TunnelMsg =
  | {t:'req';id:string;method:'GET'|'POST'|'PUT'|'PATCH'|'DELETE';path:string;auth:string;body?:JsonValue}
  | {t:'res';id:string;status:number;body?:JsonValue}
  | {t:'ws_open';auth:string} | {t:'ws_client';frame:ClientFrame} | {t:'ws_server';frame:ServerFrame} | {t:'ws_close';code:number};

export function relayKeys(ephemeral: KeyObject,peerEphemeral: string,agreement:KeyObject,peerAgreement:string,roomId:string,deviceId:string):Buffer {
  const ikm=Buffer.concat([diffieHellman({privateKey:ephemeral,publicKey:publicKey('x25519',peerEphemeral)}),
    diffieHellman({privateKey:agreement,publicKey:publicKey('x25519',peerAgreement)})]);
  return Buffer.from(hkdfSync('sha256',ikm,roomId,'quorum-relay-v1|'+deviceId,64));
}

export class RelayCipher {
  #sendKey: Buffer;
  #receiveKey: Buffer;
  #sendCounter=0n;
  #receiveCounter=-1n;
  #self: string;
  #peer: string;
  constructor(keys:Buffer,self:string,peer:string) {
    const daemon=self==='daemon';
    this.#self=self; this.#peer=peer;
    this.#sendKey=daemon ? keys.subarray(32):keys.subarray(0,32);
    this.#receiveKey=daemon ? keys.subarray(0,32):keys.subarray(32);
  }

  seal(data:TunnelMsg): Extract<RelayFrame,{op:'frame'}> {
    const nonce=Buffer.alloc(12);
    nonce.writeBigUInt64BE(this.#sendCounter++,4);
    const cipher=createCipheriv('chacha20-poly1305',this.#sendKey,nonce,{authTagLength:16});
    const clear=Buffer.from(JSON.stringify(data));
    cipher.setAAD(Buffer.from(this.#self+'|'+this.#peer),{plaintextLength:clear.length});
    const ct=Buffer.concat([cipher.update(clear),cipher.final(),cipher.getAuthTag()]).toString('base64url');
    return {op:'frame',from:this.#self,to:this.#peer,n:nonce.toString('base64url'),ct};
  }

  open(frame:Extract<RelayFrame,{op:'frame'}>):TunnelMsg {
    if(frame.to!==this.#self||frame.from!==this.#peer) throw new Error('Relay frame peer mismatch');
    const nonce=Buffer.from(frame.n,'base64url'),bytes=Buffer.from(frame.ct,'base64url');
    if(nonce.length!==12||nonce.readUInt32BE(0)!==0||bytes.length<16) throw new Error('Invalid relay frame');
    const counter=nonce.readBigUInt64BE(4);
    if(counter<=this.#receiveCounter) throw new Error('Repeated relay frame');
    const cipher=createDecipheriv('chacha20-poly1305',this.#receiveKey,nonce,{authTagLength:16});
    cipher.setAAD(Buffer.from(this.#peer+'|'+this.#self),{plaintextLength:bytes.length-16});cipher.setAuthTag(bytes.subarray(-16));
    const text=Buffer.concat([cipher.update(bytes.subarray(0,-16)),cipher.final()]).toString();
    this.#receiveCounter=counter;
    return JSON.parse(text) as TunnelMsg;
  }
}

interface LinkHandler {
  onMessage(deviceId:string,data:TunnelMsg,respond:(message:TunnelMsg)=>boolean,signal:AbortSignal,bufferedAmount:()=>number,disconnect:()=>void):void;
  onClose(deviceId:string):void;
}
interface Device {deviceId:string;pub:string;agreement:string}
interface Peer {cipher:RelayCipher;controller:AbortController}
type H1={t:'h1';eph:string;ts:number;sig:string};
export const h1Text=(eph:string,room:string,device:string,ts:number)=>[eph,room,device,ts].join('|');
export const h2Text=(eph:string,previous:string,room:string,device:string,ts:number)=>[eph,previous,room,device,ts].join('|');

export class RelayClient {
  readonly roomId: string;
  #identity: Identity;
  #devices: ()=>Device[];
  #handler: LinkHandler;
  #socket: WebSocket|undefined;
  #peers=new Map<string,Peer>();
  #hello=new Map<string,number>();
  #timer: NodeJS.Timeout|undefined;
  #heartbeat: NodeJS.Timeout|undefined;
  #url: string|undefined;
  #lastConnectedAt: number|undefined;
  #lastError: string|undefined;
  #connected=false;
  #delay=500;

  constructor(identity:Identity,devices:()=>Device[],handler:LinkHandler) {
    this.#identity=identity;this.#devices=devices;this.#handler=handler;this.roomId=roomFor(identity.publicKey);
  }

  status(): SyncStatus['relay'] {
    return { connected:this.#connected,...(this.#url ? {roomId:this.roomId} : {}),...(this.#lastConnectedAt ? {lastConnectedAt:this.#lastConnectedAt} : {}),
      ...(this.#lastError ? {lastError:this.#lastError} : {}) };
  }

  start(value: string): void {
    const url=new URL(value);
    if (!['wss:','ws:'].includes(url.protocol) || url.username || url.password) throw new Error('Invalid relay URL');
    url.pathname='/v1/link';
    url.search='';url.hash='';
    if (this.#url===url.href) return;
    this.close();
    this.#url=url.href;
    this.#delay=500;
    this.#connect();
  }

  #connect(): void {
    if (!this.#url) return;
    const socket=new WebSocket(this.#url,{maxPayload:1048576,handshakeTimeout:5000});
    this.#socket=socket;
    let alive=true;
    socket.on('pong',()=>{alive=true;});
    socket.on('open',()=>{
      const hello={role:'daemon' as const,roomId:this.roomId,ts:Date.now(),nonce:randomBytes(18).toString('base64url')};
      this.#send({op:'hello',...hello,pub:this.#identity.publicKey,sig:sign(null,Buffer.from(helloText(hello)),this.#identity.signing).toString('base64url')});
      this.#heartbeat=setInterval(()=>{if(!alive) socket.terminate(); else {alive=false;socket.ping();}},20000);
      this.#heartbeat.unref();
    });
    socket.on('message',(bytes,binary)=>{
      if (binary || this.#socket!==socket) return;
      try {
        const frame=JSON.parse(bytes.toString()) as RelayFrame;
        if (frame.op==='welcome') {
          this.#connected=true;this.#lastConnectedAt=Date.now();this.#lastError=undefined;this.#delay=500;this.refresh();
        } else if(frame.op==='peer'&&!frame.online) this.#drop(frame.deviceId);
        else if(frame.op==='frame') this.#receive(frame);
        else if(frame.op==='error') this.#lastError=frame.message.slice(0,200);
      } catch { this.#lastError='Invalid relay frame'; }
    });
    socket.on('error',()=>{if(this.#socket===socket)this.#lastError='Relay connection failed';});
    socket.once('close',()=>{
      if(this.#socket!==socket)return;
      clearInterval(this.#heartbeat);
      this.#connected=false;this.#socket=undefined;
      for(const device of this.#peers.keys()) this.#drop(device);
      if(this.#url) {
        this.#timer=setTimeout(()=>this.#connect(),this.#delay);
        this.#timer.unref();this.#delay=Math.min(this.#delay*2,30000);
      }
    });
  }

  #send(frame:RelayFrame,bufferLimit=4*1048576): boolean {
    if(this.#socket?.readyState!==WebSocket.OPEN)return false;
    const message=JSON.stringify(frame);
    if(Buffer.byteLength(message)>1048576 || this.#socket.bufferedAmount>bufferLimit)return false;
    this.#socket.send(message);return true;
  }

  #receive(frame:Extract<RelayFrame,{op:'frame'}>):void {
    const device=this.#devices().find(item=>item.deviceId===frame.from);
    if(!device||frame.to!=='daemon')return;
    const key=device.deviceId;
    if(frame.n==='') {
      const hello=JSON.parse(frame.ct) as H1,now=Date.now();
      if(hello.t!=='h1'||!Number.isSafeInteger(hello.ts)||Math.abs(now-hello.ts)>60000 ||
        !verify(null,Buffer.from(h1Text(hello.eph,this.roomId,key,hello.ts)),publicKey('ed25519',device.pub),Buffer.from(hello.sig,'base64url'))) return;
      for(const [message,until] of this.#hello) if(until<=now)this.#hello.delete(message);
      if(this.#hello.has(hello.sig))return;
      this.#hello.set(hello.sig,now+120000);
      const ephemeral=generateKeyPairSync('x25519').privateKey;
      const eph=ephemeral.export({format:'jwk'}).x!;
      const keys=relayKeys(ephemeral,hello.eph,this.#identity.agreement,device.agreement,this.roomId,key);
      this.#drop(key);
      this.#peers.set(key,{cipher:new RelayCipher(keys,'daemon',key),controller:new AbortController()});
      const response={t:'h2',eph,ts:now,sig:sign(null,Buffer.from(h2Text(eph,hello.eph,this.roomId,key,now)),this.#identity.signing).toString('base64url')};
      this.#send({op:'frame',from:'daemon',to:key,n:'',ct:JSON.stringify(response)});
    } else {
      const peer=this.#peers.get(key);
      if(!peer)return;
      const data=peer.cipher.open(frame);
      const socket=this.#socket;
      const respond=(message:TunnelMsg):boolean=>{
        if(this.#peers.get(key)!==peer)return false;
        const control=message.t==='ws_close'||message.t==='ws_server'&&message.frame.op==='resync_required';
        if(this.#send(peer.cipher.seal(message),control ? 16*1048576 : 4*1048576))return true;
        return message.t==='res' && this.#send(peer.cipher.seal({t:'res',id:message.id,status:413,body:{error:{code:'payload_too_large',message:'Response exceeds relay frame limit'}}}));
      };
      this.#handler.onMessage(key,data,respond,peer.controller.signal,()=>socket?.bufferedAmount ?? 0,()=>socket?.terminate());
    }
  }

  #drop(device:string):void {
    const peer=this.#peers.get(device);
    if(!peer)return;
    this.#peers.delete(device);peer.controller.abort();this.#handler.onClose(device);
  }
  refresh():void {
    const devices=this.#devices().map(({deviceId,pub})=>({deviceId,pub})).sort((a,b)=>a.deviceId.localeCompare(b.deviceId));
    for(const device of this.#peers.keys())if(!devices.some(item=>item.deviceId===device))this.#drop(device);
    if(this.#connected) {
      const allow={devices,ts:Date.now()};
      this.#send({op:'allow',...allow,sig:sign(null,Buffer.from(allowText(this.roomId,allow)),this.#identity.signing).toString('base64url')});
    }
  }

  close():void {
    this.#url=undefined;this.#connected=false;
    clearTimeout(this.#timer);clearInterval(this.#heartbeat);
    const socket=this.#socket;this.#socket=undefined;
    socket?.terminate();
    for(const device of this.#peers.keys())this.#drop(device);
  }
}
