import { createServer } from 'node:http';
import { createServer as createTlsServer } from 'node:https';
import { createHash, verify } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import WebSocket,{ WebSocketServer } from 'ws';
import { publicKey } from './pairing.ts';

export type RelayFrame =
  | {op:'hello';role:'daemon'|'device';roomId:string;deviceId?:string;pub:string;ts:number;nonce:string;sig:string}
  | {op:'allow';devices:{deviceId:string;pub:string}[];ts:number;sig:string}
  | {op:'welcome';peers:string[]}
  | {op:'frame';from:string;to:string;n:string;ct:string}
  | {op:'peer';deviceId:string;online:boolean}
  | {op:'error';code:'unauthorized'|'room_unknown'|'too_large'|'rate_limited';message:string};
type Hello=Extract<RelayFrame,{op:'hello'}>;
type Allow=Extract<RelayFrame,{op:'allow'}>;
type Room={pub:string;devices:Allow['devices']};
export const roomFor=(pub:string)=>createHash('sha256').update(Buffer.from(pub,'base64url')).digest('base64url').slice(0,22);
export const helloText=(hello:Omit<Hello,'op'|'sig'|'pub'>)=>['quorum-relay-hello-v1',hello.role,hello.roomId,hello.deviceId ?? '',hello.ts,hello.nonce].join('|');
export const allowText=(room:string,allow:Omit<Allow,'op'|'sig'>)=>['quorum-relay-allow-v1',room,allow.ts,JSON.stringify(allow.devices)].join('|');

function validSig(pub:string,data:string,sig:string): boolean {
  try { return verify(null,Buffer.from(data),publicKey('ed25519',pub),Buffer.from(sig,'base64url')); }
  catch { return false; }
}

export async function relayServer(options: {host:string;port:number;data:string;cert?:Buffer;key?:Buffer}) {
  await mkdir(options.data,{recursive:true,mode:0o700});
  const file=join(options.data,'rooms.json');
  const rooms=new Map<string,Room>(Object.entries(await readFile(file,'utf8').then(value=>JSON.parse(value) as Record<string,Room>,error=>{
    if (error.code==='ENOENT') return {};
    throw error;
  })));
  let writes: Promise<void>=Promise.resolve();
  const persist=()=>{
    const state=JSON.stringify(Object.fromEntries(rooms));
    writes=writes.catch(()=>{}).then(async()=>{
      const tmp=file+'.tmp'; await writeFile(tmp,state,{mode:0o600}); await rename(tmp,file);
    });
    void writes.catch(error=>console.error('Relay room persistence failed',error.message));
  };
  const links=new Map<string,Map<string,WebSocket>>();
  const nonces=new Map<string,number>();
  const server=options.cert && options.key ? createTlsServer({cert:options.cert,key:options.key}) : createServer();
  server.on('request',(_request,response)=>{response.writeHead(404).end();});
  const websocket=new WebSocketServer({noServer:true,maxPayload:1048576,perMessageDeflate:false});
  const send=(socket:WebSocket,frame:RelayFrame)=>{
    if (socket.readyState!==WebSocket.OPEN) return;
    if (socket.bufferedAmount>4*1048576) {
      socket.close(4008,'Backpressure limit');
      return;
    }
    socket.send(JSON.stringify(frame));
  };
  server.on('upgrade',(request,socket,head)=>{
    if (request.url!=='/v1/link') {socket.end('HTTP/1.1 404 Not Found\r\n\r\n'); return;}
    websocket.handleUpgrade(request,socket,head,ws=>websocket.emit('connection',ws,request));
  });
  websocket.on('connection',socket=>{
    let roomId: string|undefined, identity: string|undefined, rate=0, second=0;
    const timeout=setTimeout(()=>socket.close(4001,'Identity required'),5000);
    const deny=(code:Extract<RelayFrame,{op:'error'}>['code'],message:string)=>{
      send(socket,{op:'error',code,message}); socket.close(4001,message);
    };
    socket.on('error',()=>{});
    socket.on('message',(buffer,binary)=>{
      if (binary) {deny('unauthorized','Expected JSON text');return;}
      const now=Date.now(), tick=Math.floor(now/1000);
      if (tick!==second) {second=tick;rate=0;}
      if (++rate>200) {deny('rate_limited','Frame rate exceeded');return;}
      let frame: RelayFrame;
      try { frame=JSON.parse(buffer.toString()) as RelayFrame; } catch {deny('unauthorized','Invalid JSON');return;}
      if (!frame || typeof frame!=='object') {deny('unauthorized','Invalid frame');return;}
      if (!identity || !roomId) {
        if (frame.op!=='hello' || !['daemon','device'].includes(frame.role) || typeof frame.roomId!=='string' ||
          !Number.isSafeInteger(frame.ts) || Math.abs(now-frame.ts)>60000 || typeof frame.nonce!=='string' || !/^[A-Za-z0-9_-]{16,128}$/.test(frame.nonce) ||
          !validSig(frame.pub,helloText(frame),frame.sig)) {deny('unauthorized','Invalid identity proof');return;}
        for (const [nonce,expiration] of nonces) if (expiration<now) nonces.delete(nonce);
        const nonceKey=frame.pub+'|'+frame.nonce;
        if (nonces.has(nonceKey)) {deny('unauthorized','Repeated identity proof');return;}
        const room=rooms.get(frame.roomId);
        if (frame.role==='daemon') {
          if (roomFor(frame.pub)!==frame.roomId || room && room.pub!==frame.pub) {deny('unauthorized','Invalid room identity');return;}
          if (!room) {rooms.set(frame.roomId,{pub:frame.pub,devices:[]});persist();}
          identity='daemon';
        } else {
          if (!room) {deny('room_unknown','Room unknown');return;}
          if (!frame.deviceId || !room.devices.some(device=>device.deviceId===frame.deviceId && device.pub===frame.pub)) {deny('unauthorized','Device is not paired');return;}
          identity=frame.deviceId;
        }
        nonces.set(nonceKey,now+120000);
        roomId=frame.roomId;
        clearTimeout(timeout);
        const connected=links.get(roomId) ?? new Map<string,WebSocket>();
        links.set(roomId,connected);
        const old=connected.get(identity);
        connected.set(identity,socket);
        old?.close(4001,'Replaced link');
        send(socket,{op:'welcome',peers:[...connected.keys()].filter(peer=>peer!==identity)});
        const daemon=connected.get('daemon');
        if (identity!=='daemon'&&daemon) send(daemon,{op:'peer',deviceId:identity,online:true});
        return;
      }
      const connected=links.get(roomId)!;
      if (connected.get(identity)!==socket) return;
      if (frame.op==='allow' && identity==='daemon') {
        const room=rooms.get(roomId)!;
        if (!Number.isSafeInteger(frame.ts)||Math.abs(now-frame.ts)>60000||!Array.isArray(frame.devices)||frame.devices.length>1000||
          !frame.devices.every(device=>device && typeof device.deviceId==='string' && /^dev_[a-z0-9-]+$/i.test(device.deviceId) && typeof device.pub==='string') ||
          !validSig(room.pub,allowText(roomId,frame),frame.sig)) {deny('unauthorized','Invalid device list');return;}
        room.devices=frame.devices;
        persist();
        for (const [name,peer] of connected) if (name!=='daemon'&&!room.devices.some(device=>device.deviceId===name)) {
          connected.delete(name);peer.close(4001,'Device revoked');
        }
      } else if (frame.op==='frame' && frame.from===identity && typeof frame.to==='string' && typeof frame.n==='string' && typeof frame.ct==='string' &&
          (identity==='daemon' ? frame.to!=='daemon' : frame.to==='daemon')) {
        const peer=connected.get(frame.to);
        if (peer) send(peer,{op:'frame',from:identity,to:frame.to,n:frame.n,ct:frame.ct});
        else send(socket,{op:'peer',deviceId:frame.to,online:false});
      } else deny('unauthorized','Frame not allowed');
    });
    socket.once('close',()=>{
      clearTimeout(timeout);
      if (!roomId||!identity) return;
      const connected=links.get(roomId);
      if (connected?.get(identity)!==socket) return;
      connected.delete(identity);
      if (!connected.size) links.delete(roomId);
      if (identity==='daemon') for(const peer of connected.values()) send(peer,{op:'peer',deviceId:'daemon',online:false});
      else { const daemon=connected.get('daemon'); if (daemon) send(daemon,{op:'peer',deviceId:identity,online:false}); }
    });
  });
  await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(options.port,options.host,()=>{server.off('error',reject);resolve();});});
  return {server,close:async()=>{
    for(const socket of websocket.clients) socket.terminate();
    await new Promise<void>(resolve=>server.close(()=>resolve()));
    await writes;
  }};
}
