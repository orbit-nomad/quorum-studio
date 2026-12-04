import WebSocket,{WebSocketServer} from 'ws';
import type { Server } from 'node:http';
import type { Caller } from '../tools/invoke.ts';
import type { EventFrame,ServerFrame } from '../protocol/index.ts';
import { ClientFrameSchema } from '../protocol/index.ts';
import type { Repo } from '../store/repo.ts';
import type { Router,Transport } from './http.ts';

interface Link {
  send(frame:ServerFrame):boolean;
  close(code:number,reason:string):void;
  bufferedAmount():number;
  ping?():void;
}
interface Client {
  link:Link;caller:Caller;transport:Transport;topics:Set<string>;cursor:number;lastSeen:number;subscribed:boolean;gap:boolean;defaultTimer:NodeJS.Timeout;
}
const defaultTopics=['task:*','quota','approvals'];
const allowedPattern=/^(?:task|session|workspace|terminal):(?:[A-Za-z0-9_-]+|\*)$|^(?:quota|approvals)$/;
const matches=(topics:Set<string>,topic:string)=>topics.has(topic)||topic.includes(':')&&topics.has(topic.split(':')[0]+':*');

export class EventHub {
  #repo:Repo;
  #daemonId:string;
  #clients=new Set<Client>();
  #server=new WebSocketServer({noServer:true,maxPayload:65536,perMessageDeflate:false,handleProtocols:protocols=>protocols.has('quorum.v1') ? 'quorum.v1':protocols.values().next().value ?? false});
  #poll:NodeJS.Timeout;
  #heartbeat:NodeJS.Timeout;
  #volatile:()=>void;
  #closing:Promise<void>|undefined;

  constructor(repo:Repo,daemonId:string) {
    this.#repo=repo;this.#daemonId=daemonId;
    this.#poll=setInterval(()=>this.drain(),35);this.#poll.unref();
    this.#heartbeat=setInterval(()=>{
      for(const client of this.#clients) {
        if(Date.now()-client.lastSeen>=60000) this.#close(client,1001,'Heartbeat timeout');
        else client.link.ping?.();
      }
    },20000);this.#heartbeat.unref();
    this.#volatile=repo.onVolatile(event=>{
      for(const client of this.#clients) if(matches(client.topics,event.topic))this.#event(client,event);
    });
  }

  get size(){return this.#clients.size;}

  attach(server:Server,router:Router,transport:Transport):void {
    server.on('upgrade',(request,socket,head)=>{
      if(this.#closing){socket.end('HTTP/1.1 503 Service Unavailable\r\n\r\n');return;}
      let url:URL;
      try {url=new URL(request.url ?? '/','http://localhost');}
      catch{socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');return;}
      if(url.pathname!=='/ws') {socket.end('HTTP/1.1 404 Not Found\r\n\r\n');return;}
      const auth=/^Bearer (\S+)$/i.exec(request.headers.authorization ?? '')?.[1] ?? url.searchParams.get('access_token') ?? undefined;
      const caller=router.authenticate(auth,transport);
      if(!caller){socket.end('HTTP/1.1 401 Unauthorized\r\n\r\n');return;}
      this.#server.handleUpgrade(request,socket,head,ws=>{
        ws.on('error',()=>{});
        if(ws.protocol!=='quorum.v1'){ws.close(4009,'Protocol mismatch');return;}
        const client=this.open(caller,{
          send:frame=>{if(ws.readyState!==WebSocket.OPEN)return false;ws.send(JSON.stringify(frame));return true;},close:(code,reason)=>ws.close(code,reason),
          bufferedAmount:()=>ws.bufferedAmount,ping:()=>{if(ws.readyState===WebSocket.OPEN)ws.ping();},
        },transport);
        ws.on('pong',client.alive);
        ws.on('message',(value,binary)=>{
          if(binary){ws.close(4009,'Expected JSON frame');return;}
          try{client.receive(JSON.parse(value.toString()));}
          catch{ if(ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify({op:'error',code:'bad_request',message:'Invalid JSON frame'})); }
        });
        ws.once('close',client.disconnect);
      });
    });
  }

  open(caller:Caller,link:Link,transport:Transport='relay'):{receive:(frame:unknown)=>void;alive:()=>void;disconnect:()=>void} {
    if(this.#closing){link.close(1001,'Daemon shutdown');return {receive:()=>{},alive:()=>{},disconnect:()=>{}};}
    if(caller.scope==='mcp'||caller.scope==='bridge') {link.close(4003,'WebSocket scope denied');return {receive:()=>{},alive:()=>{},disconnect:()=>{}};}
    const bounds=this.#repo.eventBounds();
    const client:Client={link,caller,transport,topics:new Set(),cursor:bounds.lastSeq,lastSeen:Date.now(),subscribed:false,gap:false,
      defaultTimer:setTimeout(()=>{if(!client.subscribed)this.#subscribe(client,defaultTopics);},2000)};
    client.defaultTimer.unref();
    this.#clients.add(client);
    this.#send(client,{op:'hello',protocolVersion:1,daemonId:this.#daemonId,serverTime:Date.now(),scope:caller.scope,...bounds});
    return {
      receive:frame=>this.#receive(client,frame),alive:()=>{client.lastSeen=Date.now();},
      disconnect:()=>{clearTimeout(client.defaultTimer);this.#clients.delete(client);},
    };
  }

  #receive(client:Client,value:unknown):void {
    if(!this.#clients.has(client))return;
    client.lastSeen=Date.now();
    const frame=ClientFrameSchema.safeParse(value);
    if(!frame.success){this.#send(client,{op:'error',code:'validation_failed',message:'Invalid client frame'});return;}
    const message=frame.data;
    if(message.op==='ping')this.#send(client,{op:'pong',nonce:message.nonce,serverTime:Date.now()});
    else if(message.op==='unsubscribe')for(const topic of message.topics)client.topics.delete(topic);
    else this.#subscribe(client,message.topics,message.sinceSeq);
  }

  #subscribe(client:Client,topics:string[],sinceSeq?:number):void {
    client.subscribed=true;clearTimeout(client.defaultTimer);
    client.topics=new Set(topics.filter(topic=>allowedPattern.test(topic) &&
      (client.caller.scope!=='approve'||topic.startsWith('task:')||topic==='quota'||topic==='approvals') &&
      (client.caller.scope==='full'||!topic.startsWith('terminal:'))));
    if(topics.some(topic=>!client.topics.has(topic)) && !this.#send(client,{op:'error',code:'forbidden',message:'Some topics are unavailable'}))return;
    const {lastSeq,oldestSeq}=this.#repo.eventBounds();
    if(sinceSeq!==undefined && (sinceSeq<oldestSeq-1||sinceSeq>lastSeq)){
      client.topics.clear();
      client.cursor=lastSeq;
      this.#send(client,{op:'resync_required',reason:'since_too_old',lastSeq});
      return;
    }
    client.cursor=sinceSeq ?? lastSeq;
    this.#deliver(client,lastSeq);
    if(this.#clients.has(client))this.#send(client,{op:'replay_done',lastSeq});
  }

  #overflow(client:Client):false {
    client.link.send({op:'resync_required',reason:'buffer_overflow',lastSeq:this.#repo.eventBounds().lastSeq});
    this.#close(client,4008,'Backpressure limit');
    return false;
  }

  #send(client:Client,frame:ServerFrame):boolean {
    return client.link.send(frame) || this.#overflow(client);
  }

  #event(client:Client,event:EventFrame):boolean {
    const buffered=client.link.bufferedAmount();
    if(buffered>16*1048576)return this.#overflow(client);
    if(event.volatile){
      const frame=event.type==='terminal.output'&&client.gap ? {...event,payload:{...event.payload,gap:true}}:event;
      const sent=buffered<=4*1048576 && client.link.send(frame);
      if(event.type==='terminal.output')client.gap=!sent;
      return true;
    }
    return this.#send(client,event);
  }

  #deliver(client:Client,mark:number):void {
    while(client.cursor<mark&&this.#clients.has(client)){
      const batch=this.#repo.events(client.cursor,mark);
      for(const event of batch){
        if(!this.#clients.has(client))return;
        if(matches(client.topics,event.topic) && !this.#event(client,event))return;
        client.cursor=event.seq!;
      }
      if(batch.length<500)break;
    }
    client.cursor=mark;
  }

  drain():void {
    if(!this.#clients.size)return;
    const {lastSeq,oldestSeq}=this.#repo.eventBounds();
    for(const client of this.#clients)if(client.subscribed){
      if(client.cursor<oldestSeq-1){
        client.topics.clear();client.cursor=lastSeq;
        this.#send(client,{op:'resync_required',reason:'since_too_old',lastSeq});
      }else this.#deliver(client,lastSeq);
    }
  }

  #close(client:Client,code:number,reason:string):void {
    clearTimeout(client.defaultTimer);this.#clients.delete(client);client.link.close(code,reason);
  }
  revoke(ids:string[]):void {
    for(const client of this.#clients)if(ids.includes(client.caller.id))this.#close(client,4001,'Device revoked');
  }
  closeTransport(transport:Transport):void {
    for(const client of this.#clients)if(client.transport===transport)this.#close(client,1001,'Listener disabled');
  }
  close():Promise<void> {
    if(this.#closing)return this.#closing;
    const {promise,resolve}=Promise.withResolvers<void>();
    this.#closing=promise;
    clearInterval(this.#poll);clearInterval(this.#heartbeat);this.#volatile();
    for(const client of this.#clients)this.#close(client,1001,'Daemon shutdown');
    for(const ws of this.#server.clients)if(ws.readyState===WebSocket.OPEN)ws.close(1001,'Daemon shutdown');
    const deadline=setTimeout(()=>{for(const ws of this.#server.clients)ws.terminate();},1000);
    deadline.unref();
    this.#server.close(()=>{clearTimeout(deadline);resolve();});
    return promise;
  }
}
