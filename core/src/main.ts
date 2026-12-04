#!/usr/bin/env node
import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath,pathToFileURL } from 'node:url';
import { resolve,join,delimiter } from 'node:path';
import { promisify } from 'node:util';
import type { Server } from 'node:http';
import { loadConfig,defaultHome,syncSettings,writeConfig } from './config.ts';
import type { Config } from './config.ts';
import { openDatabase } from './store/db.ts';
import { ApiError,Repo,encode } from './store/repo.ts';
import { Accounts,cliAdapters } from './gateway/accounts.ts';
import { Keychain } from './gateway/keychain.ts';
import type { SecretStore } from './gateway/keychain.ts';
import { computeWindowPace, Quotas } from './gateway/quota.ts';
import { discoverProviders, discoveryCacheMs, probeTimeout } from './gateway/providers/index.ts';
import type { QuotaProbeOptions } from './gateway/providers/index.ts';
import { abortable } from './gateway/providers/http.ts';
import { Adapters } from './agents/adapter.ts';
import { CodexAdapter } from './agents/codex.ts';
import { CliAdapter } from './agents/cli.ts';
import { HttpAdapter } from './agents/http-llm.ts';
import { BridgeAdapter } from './agents/bridge.ts';
import { GitManager } from './workspace/git.ts';
import { WorkspaceLocks } from './workspace/lock.ts';
import { Terminals } from './workspace/terminal.ts';
import { Engine } from './orchestrator/engine.ts';
import { loadTemplates } from './orchestrator/templates.ts';
import { Approvals,Tools,RunTokens,decision,equalSecret } from './tools/invoke.ts';
import type { Caller,ToolExecutor } from './tools/invoke.ts';
import { Research } from './tools/research.ts';
import { toolInputs } from './protocol/index.ts';
import type { Account,AdapterKind,Capability,Endpoint,Health,JsonValue,SyncSettings,SyncSettingsPatch,SyncStatus,Workspace } from './protocol/index.ts';
import { Pairing,loadIdentity } from './sync/pairing.ts';
import { Bonjour,localAddresses,tailscale } from './sync/discovery.ts';
import { tlsIdentity } from './sync/tls.ts';
import { RelayClient } from './sync/relay-client.ts';
import { relayServer } from './sync/relay-server.ts';
import { Router,listener,listen,stopListener } from './api/http.ts';
import { routes } from './api/routes.ts';
import { EventHub } from './api/ws.ts';

const manifest=JSON.parse(await fs.readFile(new URL('../package.json',import.meta.url),'utf8')) as {version:string};
const exec=promisify(execFile);
const builtins=fileURLToPath(new URL('../../workflows/',import.meta.url));

async function localToken(home:string) {
  const file=join(home,'local-token'),value=randomBytes(32).toString('base64url');
  try {await fs.writeFile(file,value+'\n',{mode:0o600,flag:'wx'});return value;}
  catch(error){if((error as NodeJS.ErrnoException).code!=='EEXIST')throw error;}
  await fs.chmod(file,0o600);
  const saved=(await fs.readFile(file,'utf8')).trim();
  if(!/^[A-Za-z0-9_-]{43}$/.test(saved))throw new Error('Invalid daemon local-token file');
  return saved;
}

function adapterSet(repo:Repo,config:Config,overrides?:Adapters) {
  const adapters=overrides ?? new Adapters();
  const codex=new CodexAdapter(config.adapters.codex_app_server?.command,config.adapters.codex_app_server?.args);
  const bridge=new BridgeAdapter(repo,config.bridge.enabled);
  if(!overrides) {
    adapters.register(codex);adapters.register(bridge);
    for(const kind of ['claude_cli','agy_cli','gemini_cli','deepseek_cli'] as const){
      const override=config.adapters[kind];
      adapters.register(new CliAdapter(kind,override?.command,override?.args,override?.exhaustionPatterns));
    }
    for(const kind of ['openai_api','anthropic_api','gemini_api'] as const)adapters.register(new HttpAdapter(kind,config.preferResponsesApi));
  }
  return {adapters,codex,bridge};
}

export async function startDaemon(options:{home?:string;config?:Config;secrets?:SecretStore;adapters?:Adapters;loopbackPort?:number;quotaProbes?:QuotaProbeOptions}={}) {
  const home=resolve(options.home ?? defaultHome());
  const config=options.config ?? await loadConfig(home);
  const secrets=options.secrets ?? new Keychain();
  const startedAt=Date.now();
  await fs.mkdir(home,{recursive:true,mode:0o700});
  const token=await localToken(home);
  const identity=await loadIdentity(secrets);
  let bridgeToken=await secrets.get('studio.quorum.bridge','token');
  if(config.bridge.enabled && !bridgeToken) {
    bridgeToken=randomBytes(32).toString('base64url');
    await secrets.set('studio.quorum.bridge','token',bridgeToken);
  }
  if(config.bridge.enabled && !await secrets.get('studio.quorum.bridge','path'))await secrets.set('studio.quorum.bridge','path',randomBytes(32).toString('base64url'));
  const repo=new Repo(openDatabase(join(home,'quorum.db')));
  const git=new GitManager(repo,home),locks=new WorkspaceLocks(repo),terminals=new Terminals(repo),approvals=new Approvals(repo);
  const quotaOptions=options.quotaProbes ?? {};
  const accounts=new Accounts(repo,secrets,home),quotas=new Quotas(repo,Date.now,quotaOptions),tokens=new RunTokens(),research=new Research(repo,git,secrets,home);
  const {adapters,codex,bridge}=adapterSet(repo,config,options.adapters);
  const loopbackPort=options.loopbackPort ?? config.server.loopbackPort;
  let port=loopbackPort;
  let settings=syncSettings(config);
  let remote:Server|undefined;
  let tls:Awaited<ReturnType<typeof tlsIdentity>>|undefined;
  let tail:SyncStatus['tailscale']={detected:false,ips:[]};
  let syncMutation:Promise<unknown>=Promise.resolve();
  const bonjour=new Bonjour();
  const hub=new EventHub(repo,identity.daemonId);
  const unavailable=new Set<string>();
  let ready=false;
  const capabilities=new Set<Capability>(['worktree','relay']);
  const lifecycle=new AbortController();
  const background=new Set<Promise<unknown>>();
  const track=(work:Promise<unknown>)=>{
    background.add(work);
    void work.then(()=>background.delete(work),()=>background.delete(work));
  };
  const engine=new Engine({repo,git,locks,accounts,quotas,adapters,approvals,tokens,home,url:()=>'http://127.0.0.1:'+port,probeQuota:key=>probe(key),contextBudgetTokens:config.contextBudgetTokens,pricing:config.pricing});
  const virtual=new Map<string,ReturnType<EventHub['open']>>();
  const disconnect=(deviceId:string)=>{virtual.get(deviceId)?.disconnect();virtual.delete(deviceId);};
  const relay:RelayClient=new RelayClient(identity,()=>pairing.relayDevices(),{
    onClose:disconnect,
    onMessage:(deviceId,message,reply,signal,bufferedAmount,disconnectRelay)=>{
      if(message.t==='req') {
        if(typeof message.auth!=='string'||typeof message.path!=='string'||typeof message.id!=='string'){
          return;
        }
        const caller=pairing.authenticate(message.auth);
        if(!caller||caller.id!==deviceId){reply({t:'res',id:message.id,status:401,body:{error:{code:'unauthorized',message:'Device token mismatch'}}});return;}
        void router.dispatch(message.method,message.path,{authorization:'Bearer '+message.auth},message.body,'relay',signal).then(result=>reply({t:'res',id:message.id,status:result.status,...(result.body===undefined ? {} : {body:result.body})}));
      } else if(message.t==='ws_open'){
        if(typeof message.auth!=='string')return;
        const caller=pairing.authenticate(message.auth);
        if(!caller||caller.id!==deviceId){reply({t:'ws_close',code:4001});return;}
        disconnect(deviceId);
        let closed=false;
        const link=hub.open(caller,{send:frame=>reply({t:'ws_server',frame}),close:code=>{
          closed=true;
          if(!reply({t:'ws_close',code})&&code===4008)disconnectRelay();
          disconnect(deviceId);
        },bufferedAmount});
        if(!closed)virtual.set(deviceId,link);
      } else if(message.t==='ws_client')virtual.get(deviceId)?.receive(message.frame);
      else if(message.t==='ws_close')disconnect(deviceId);
    },
  });
  const endpoints=():Endpoint[]=>{
    const result:Endpoint[]=[{kind:'loopback',url:'http://127.0.0.1:'+port,priority:0}];
    if(settings.lanEnabled) for(const address of localAddresses())result.push({kind:'lan',url:'https://'+address+':'+config.server.remotePort,priority:10});
    if(settings.tailscaleEnabled&&tail.detected){
      if(tail.magicDnsName)result.push({kind:'tailscale',url:'https://'+tail.magicDnsName+':'+config.server.remotePort,priority:20});
      for(const ip of tail.ips)result.push({kind:'tailscale',url:'https://'+(ip.includes(':') ? '['+ip+']':ip)+':'+config.server.remotePort,priority:21});
    }
    if(settings.relayEnabled&&settings.relayUrl)result.push({kind:'relay',url:settings.relayUrl,priority:30});
    return result;
  };
  const pairing:Pairing=new Pairing(repo,identity,()=>({daemonName:settings.daemonName,certFingerprint:tls?.certFingerprint ?? '',endpoints:endpoints(),
    ...(settings.relayEnabled ? {relayRoomId:relay.roomId} : {})}),config.sync.allowManualFull ?? false,ids=>{
    hub.revoke(ids);for(const key of ids)disconnect(key);relay.refresh();
  });
  const health=():Health=>({status:!ready ? 'starting':unavailable.size ? 'degraded':'ok',protocolVersion:1,version:manifest.version,daemonId:identity.daemonId,daemonName:settings.daemonName,
    startedAt,uptimeMs:Date.now()-startedAt,capabilities:[...capabilities,...(terminals.supportsPty ? ['pty' as const] : [])].sort(),degradedReasons:[...unavailable].sort()});
  const status=():SyncStatus=>({daemonId:identity.daemonId,daemonName:settings.daemonName,certFingerprint:tls?.certFingerprint ?? '',
    identityPublicKey:identity.publicKey,agreementPublicKey:identity.agreementKey,settings,lan:{advertising:bonjour.advertising,port:config.server.remotePort,addresses:settings.lanEnabled ? localAddresses():[]},
    tailscale:tail,relay:relay.status(),endpoints:endpoints(),pairedDevices:pairing.devices().filter(device=>!device.revoked).length,connectedClients:hub.size});

  const applySync=async(next:SyncSettings,persist:boolean):Promise<SyncStatus>=>{
    if(next.relayEnabled){
      let url:URL;
      try{url=new URL(next.relayUrl ?? '');}catch{throw new ApiError(422,'validation_failed','Relay URL required');}
      if(!['ws:','wss:'].includes(url.protocol)||url.username||url.password)throw new ApiError(422,'validation_failed','Invalid relay URL');
    }
    const enabled=next.lanEnabled || next.tailscaleEnabled;
    if(enabled && !remote){
      tls=await tlsIdentity(home,identity.daemonId);
      const candidate=listener(router,'remote',tls);
      hub.attach(candidate,router,'remote');
      await listen(candidate,config.server.remotePort,'0.0.0.0');
      remote=candidate;
    }
    if(!enabled && remote){const previous=remote;remote=undefined;hub.closeTransport('remote');await stopListener(previous);}
    if(next.lanEnabled && (!settings.lanEnabled || settings.daemonName!==next.daemonName || !bonjour.advertising))bonjour.start(next.daemonName,config.server.remotePort,identity.daemonId,tls!.certFingerprint);
    if(!next.lanEnabled)bonjour.close();
    tail=next.tailscaleEnabled ? await tailscale(lifecycle.signal):{detected:false,ips:[]};
    settings=next;
    if(next.relayEnabled)relay.start(next.relayUrl!);else relay.close();
    config.sync={...config.sync,...next};
    if(persist)await writeConfig(home,config);
    return status();
  };
  const updateSync=(patch:SyncSettingsPatch)=>{
    const pending=syncMutation.catch(()=>{}).then(()=>{
      lifecycle.signal.throwIfAborted();
      return applySync({...settings,...patch},true);
    });
    syncMutation=pending;
    return pending;
  };
  const requireWorkspace=(ws?:Workspace):Workspace=>{
    if(!ws)throw new ApiError(422,'validation_failed','Workspace is required');
    return ws;
  };
  const asJson=(value:unknown):JsonValue=>JSON.parse(encode(value));
  const execute:ToolExecutor=async({request,caller,workspace,signal})=>{
    const args=request.args, taskId=request.context.taskId;
    switch(request.tool){
      case 'quorum_inspect_diff':{
        const diff=toolInputs.quorum_inspect_diff.parse(args),ws=requireWorkspace(workspace);
        const base=diff.base ?? (taskId ? engine.checkpoints(taskId).filter(cp=>cp.workspaceId===ws.id).at(-1)?.id : undefined);
        return asJson(await git.diff(ws,base,diff.format,diff.paths,diff.maxBytes));
      }
      case 'quorum_create_checkpoint':{
        const ws=requireWorkspace(workspace),holder=caller.binding?.nodeRunId;
        const release=await locks.acquire(ws.id,{kind:holder ? 'node_run':'system',id:holder ?? 'mcp-'+request.callId},{signal});
        try{return asJson(await git.checkpoint(ws,'manual',toolInputs.quorum_create_checkpoint.parse(args).label,{...(taskId ? {taskId} : {}),...(holder ? {nodeRunId:holder} : {})}));}
        finally{release();}
      }
      case 'quorum_request_approval':{
        const {title,summary,detail,risk,timeoutSec}=toolInputs.quorum_request_approval.parse(args);
        if(caller.binding)engine.toolApproval(caller.binding,true);
        const {approval}=await approvals.ask({kind:'tool_call',title,summary,...(detail===undefined ? {} : {detail}),risk,files:[],provenance:request.provenance,tool:request.tool,allowAlways:false,allowGrantIterations:false,
          ...(taskId ? {taskId} : {}),...(workspace ? {workspaceId:workspace.id} : {})},signal,timeoutSec).finally(()=>{if(caller.binding)engine.toolApproval(caller.binding,false);});
        return asJson({approvalId:approval.id,decision:approval.state==='expired' ? 'expired' : decision(approval),...(approval.note ? {note:approval.note} : {})});
      }
      case 'quorum_run_codex':{
        const parsed=toolInputs.quorum_run_codex.parse(args);
        const session=await engine.createSession({agentId:'codex',mount:workspace ? parsed.mode:'none',...(workspace ? {workspaceId:workspace.id} : {}),
          ...(parsed.model ? {model:parsed.model} : {}),...(parsed.reasoningEffort ? {reasoningEffort:parsed.reasoningEffort} : {})},caller.binding?.nodeRunId);
        const synchronous=parsed.wait!==false;
        await engine.message(session.session.id,{text:parsed.prompt,attachments:[]},caller.binding?.nodeRunId,synchronous ? signal : caller.binding ? tokens.signal(caller.binding.nodeRunId) : undefined,synchronous);
        if(synchronous)await engine.waitSession(session.session.id);
        const current=engine.session(session.session.id).session;
        const recent=repo.messages(current.id,Math.max(0,engine.session(current.id).lastSeq-1),1).at(-1);
        const summary=recent?.role==='assistant' ? recent.parts.filter(part=>part.type==='text').map(part=>part.text).join('').slice(0,4000):undefined;
        return asJson({sessionId:current.id,status:current.state==='idle' ? 'completed':current.state==='running' ? 'running':current.state==='paused' ? 'interrupted':'failed',...(summary ? {summary} : {})});
      }
      case 'quorum_search_papers':return asJson(await research.search(toolInputs.quorum_search_papers.parse(args),signal));
      case 'quorum_run_experiment':{
        const input=toolInputs.quorum_run_experiment.parse(args),ws=requireWorkspace(workspace);
        const experimentTask=caller.scope==='mcp' ? caller.binding?.taskId : input.taskId ?? (caller.scope==='full' ? taskId:undefined);
        if (!experimentTask || input.taskId && input.taskId!==experimentTask) throw new ApiError(403,'forbidden','Experiment launch requires its approved task');
        research.authorize(experimentTask,ws,input);
        if(!engine.taskPolicy(experimentTask).checkpointOn.includes('lock_transfer')) throw new ApiError(422,'validation_failed','Experiment task must enable lock_transfer checkpoints');
        const holder=caller.binding?.nodeRunId;
        if(caller.scope==='mcp' && (!holder || ws.lock.holder?.id!==holder))throw new ApiError(403,'forbidden','Experiment launch requires the workspace writer');
        const release=await locks.acquire(ws.id,{kind:holder ? 'node_run':'system',id:holder ?? 'experiment-'+request.callId},{signal});
        try {
          const checkpoint=await git.checkpoint(ws,'lock_transfer','Experiment input',{taskId:experimentTask});
          return asJson(await research.launch(input,ws,checkpoint,signal,experimentTask,holder ? tokens.signal(holder) : undefined));
        } finally {release();}
      }
      case 'quorum_experiment_status':{
        const {runId,tailBytes}=toolInputs.quorum_experiment_status.parse(args);
        if(caller.scope==='mcp' || caller.scope==='bridge')requireWorkspace(workspace);
        return asJson(await research.status(runId,workspace?.id,tailBytes));
      }
      case 'quorum_bridge_inbox':return asJson({messages:bridge.inbox(toolInputs.quorum_bridge_inbox.parse(args).afterSeq ?? 0)});
      case 'quorum_bridge_reply':bridge.reply(toolInputs.quorum_bridge_reply.parse(args));return {accepted:true};
    }
  };
  const tools=new Tools(repo,approvals,key=>engine.workspace(key),execute,(binding,active)=>engine.toolApproval(binding,active));
  const pendingProbes=new Map<string,Promise<boolean>>();
  const recentProbes=new Map<string,{at:number;accountUpdatedAt:number}>();
  const runProbe=async(account:Account,signal:AbortSignal)=>{
    if(lifecycle.signal.aborted)return false;
    const resolved=await abortable(accounts.resolve(account,account.models[0] ?? ''),signal);
    if(signal.aborted)return false;
    if(account.balanceProbe.kind==='codex_app_server') {
      const windows=await abortable(codex.limits(resolved.env,signal),signal);
      if(signal.aborted)return false;
      const now=Date.now();
      const enriched=windows.map(window=>{
        const windowMinutes=window.window==='5h' ? 300 : window.window==='7d' ? 10080 : undefined;
        const pace=windowMinutes && window.resetAt!==undefined ?
          computeWindowPace(window.usedPercent,windowMinutes,window.resetAt,now) : undefined;
        return {...window,windowMinutes,...pace};
      });
      if(enriched.length)quotas.saveProbe(account,{windows:enriched,source:'cli_status',sourceLabel:'codex-app-server'});
      return windows.length>0;
    }
    if(account.kind==='official_cli' && account.balanceProbe.kind==='none'){
      const adapter=(Object.entries(cliAdapters).find(([,tool])=>tool===account.cliTool)?.[0]) as AdapterKind|undefined;
      return adapter ? (await abortable(adapters.available(adapter,signal),signal)).ok : false;
    }
    if(account.balanceProbe.kind==='none')return Boolean(resolved.secret);
    return quotas.probe(resolved,lifecycle.signal);
  };
  const probe=(accountId:string):Promise<boolean>=>{
    const existing=pendingProbes.get(accountId);
    if(existing)return existing;
    const account=accounts.get(accountId);
    const signal=probeTimeout(quotaOptions,lifecycle.signal);
    const task=runProbe(account,signal).finally(()=>{
      pendingProbes.delete(accountId);
      if(!lifecycle.signal.aborted)recentProbes.set(accountId,{at:Date.now(),accountUpdatedAt:account.updatedAt});
    });
    pendingProbes.set(accountId,task);
    return task;
  };
  const polls=new Map<string,number>();
  const refresh=(ids?:string[])=>{
    const now=Date.now();
    for(const account of accounts.all())if(account.enabled && (ids ? ids.includes(account.id):(polls.get(account.id) ?? 0)<=now)){
      polls.set(account.id,now+account.balanceProbe.intervalSec*1000);
      void probe(account.id).catch(()=>{});
    }
  };
  let discovery:{items:Account[];expires:number}|undefined;
  let pendingDiscovery:{work:Promise<Account[]>;ids?:string[]}|undefined;
  const overviewDeadline=()=>AbortSignal.any([lifecycle.signal,AbortSignal.timeout((quotaOptions.timeoutMs ?? 5000)+1000)]);
  const discovered=(force:boolean,ids?:string[]):Promise<Account[]>=>{
    if(pendingDiscovery) {
      const pending=pendingDiscovery;
      // A targeted refresh only covers the explicitly selected providers.
      return pending.ids && (!ids || ids.some(id=>!pending.ids!.includes(id))) ?
        pending.work.then(()=>discovered(force,ids)) : pending.work;
    }
    if(!force && discovery && discovery.expires>Date.now())return Promise.resolve(discovery.items);
    if(lifecycle.signal.aborted)return Promise.resolve(discovery?.items ?? []);
    const now=Date.now(),signal=overviewDeadline();
    const work=async()=>{
      const found=await discoverProviders(quotaOptions,signal,now);
      await Promise.all(found.filter(item=>!ids || ids.includes(item.account.id)).map(item=>quotas.probe(item,signal)));
      const items=found.map(item=>item.account);
      if(!signal.aborted && !ids)discovery={items,expires:Date.now()+discoveryCacheMs};
      return items;
    };
    const pending=abortable(work(),signal).catch(()=>discovery?.items ?? []).finally(()=>{pendingDiscovery=undefined;});
    pendingDiscovery={work:pending,...(ids ? {ids} : {})};
    track(pending);
    return pending;
  };
  const quotaProviders=async(configured:Account[],force:boolean)=>{
    const signal=overviewDeadline();
    const now=Date.now();
    const queue=configured.filter(account=>{
      const recent=recentProbes.get(account.id);
      return account.enabled && account.balanceProbe.kind!=='none' &&
        (force || recent?.accountUpdatedAt!==account.updatedAt || now-recent.at>=discoveryCacheMs);
    });
    const worker=async()=>{
      while(!signal.aborted && queue.length) {
        const account=queue.shift()!;
        try {await abortable(probe(account.id),signal);}catch{}
      }
    };
    const localQuota=abortable(discovered(force),signal).catch(()=>discovery?.items ?? []);
    const [local]=await Promise.all([localQuota,...Array.from({length:Math.min(6,queue.length)},worker)]);
    return quotas.overview([...configured,...local]);
  };
  const router=new Router(routes({repo,engine,
    accounts,quotas,git,terminals,approvals,tools,bridge,pairing,health,syncStatus:status,updateSync,quotaProviders,
    refresh:(ids,includeDiscovered)=>{
      refresh(ids ?? accounts.all().map(account=>account.id));
      if(includeDiscovered)void discovered(true,ids);
    },
    testAccount:key=>accounts.test(key,()=>probe(key))}),repo,(candidate,transport):Caller|undefined=>{
    if(transport==='loopback'){
      if(equalSecret(token,candidate))return {id:'local',name:'This Mac',scope:'full',local:true};
      if(bridgeToken&&config.bridge.enabled&&equalSecret(bridgeToken,candidate))return {id:'bridge',name:'ChatGPT Bridge',scope:'bridge'};
      const binding=tokens.verify(candidate);
      if(binding)return {id:'mcp:'+binding.nodeRunId,name:'Run tool client',scope:'mcp',binding};
    }
    return pairing.authenticate(candidate);
  },()=>ready);
  const server=listener(router,'loopback');
  hub.attach(server,router,'loopback');
  let timer:NodeJS.Timeout|undefined;
  let closing:Promise<void>|undefined;
  const close=()=>closing ??= (async()=>{
    lifecycle.abort();ready=false;clearInterval(timer);
    const requests=router.drain();
    await syncMutation.catch(()=>{});
    const sockets=Promise.allSettled([stopListener(server),...(remote ? [stopListener(remote)] : [])]);
    bonjour.close();
    const websockets=hub.close();
    relay.close();
    await Promise.allSettled([requests,sockets,websockets,engine.close(),research.close(),terminals.close(),...pendingProbes.values(),...background]);
    repo.db.close();
  })();
  try{
    await listen(server,loopbackPort,'127.0.0.1');
    port=(server.address() as {port:number}).port;
    const url='http://127.0.0.1:'+port;
    await fs.rm(join(home,'run'),{recursive:true,force:true});
    accounts.seed();
    loadTemplates(repo,builtins,accounts.profiles(),true);
    const workflowDir=join(home,'workflows');
    await fs.mkdir(workflowDir,{recursive:true,mode:0o700});
    loadTemplates(repo,workflowDir,accounts.profiles(),false);
    await applySync(settings,false);
    engine.recover();
    ready=true;
    if(config.bridge.enabled)capabilities.add('bridge');
    if(process.platform==='darwin')capabilities.add('bonjour');
    for(const [name,flag] of [['git','--version'],['gh','--version'],['ssh','-V'],['tailscale','version']] as const) {
      track(exec(name,[flag],{timeout:3000,signal:lifecycle.signal,killSignal:'SIGKILL',maxBuffer:65536}).then(()=>{if(name!=='git')capabilities.add(name);},()=>{if(name==='git'&&!lifecycle.signal.aborted)unavailable.add('git_missing');}));
    }
    for(const kind of adapters.kinds())track(adapters.available(kind,lifecycle.signal).then(result=>{
      if(!result.ok && kind!=='chatgpt_bridge')unavailable.add(kind+'_'+(result.reason ?? 'unavailable'));
    },()=>unavailable.add(kind+'_probe_failed')));
    let tick=0;
    timer=setInterval(()=>{
      refresh();
      if(++tick%10===0)repo.prune();
      if(settings.tailscaleEnabled)track(tailscale(lifecycle.signal).then(value=>{tail=value;}));
    },60000);
    timer.unref();
    return {url,server,token,repo,engine,tools,tokens,locks,git,approvals,pairing,health,status,router,close};
  } catch(error){await close();throw error;}
}

async function doctor(home:string){
  const config=await loadConfig(home);
  const repo=new Repo(openDatabase(':memory:'));
  const {adapters}=adapterSet(repo,config);
  const paths=(process.env.PATH ?? '').split(delimiter);
  const check=async(binary:string)=>({
    kind:binary,ok:(await Promise.all(paths.map(path=>fs.access(join(path,binary),1).then(()=>true,()=>false)))).some(Boolean),
  });
  const result=await Promise.all([...adapters.kinds().map(async kind=>({kind,...await adapters.available(kind)})),...['git','gh','ssh','security','dns-sd','tailscale'].map(check)]);
  const pty=new Terminals(repo).supportsPty;
  repo.db.close();
  console.log('Quorum home: '+home);
  console.table([{kind:'node',ok:true,version:process.version},...result,{kind:'node-pty',ok:pty}]);
}

async function main(){
  if(!/^24\./.test(process.versions.node))throw new Error('quorumd requires Node 24');
  const [command='serve',...args]=process.argv.slice(2);
  if(command==='doctor'){await doctor(defaultHome());return;}
  if(command==='serve'){
    const daemon=await startDaemon();
    console.log('quorumd listening on '+daemon.url);
    let stopping=false;
    const stop=()=>{
      if(stopping)process.exit(1);
      stopping=true;
      void daemon.close().catch(error=>{console.error(error.message);process.exitCode=1;});
    };
    process.on('SIGINT',stop);process.on('SIGTERM',stop);return;
  }
  const flag=(name:string)=>{const index=args.indexOf(name);return index<0 ? undefined:args[index+1];};
  if(command==='relay'){
    const address=flag('--listen') ?? '0.0.0.0:8443';
    const index=address.lastIndexOf(':'),host=address.slice(0,index).replace(/^\[|\]$/g,''),port=Number(address.slice(index+1));
    if(!host||!Number.isInteger(port)||port<1||port>65535)throw new Error('Invalid relay --listen address');
    const cert=flag('--tls-cert'),key=flag('--tls-key');
    if(Boolean(cert)!==Boolean(key))throw new Error('Relay TLS requires both certificate and key');
    const relay=await relayServer({host,port,data:resolve(flag('--data') ?? 'relay-data'),...(cert&&key ? {cert:await fs.readFile(cert),key:await fs.readFile(key)} : {})});
    console.log('quorum relay listening on '+address);
    const stop=()=>{void relay.close().catch(error=>{console.error(error.message);process.exitCode=1;});};
    process.once('SIGTERM',stop);process.once('SIGINT',stop);return;
  }
  if(command==='bridge'&&args[0]==='rotate'){
    const keychain=new Keychain();
    await keychain.set('studio.quorum.bridge','path',randomBytes(32).toString('base64url'));
    console.log('Bridge path rotated. Restart quorum-mcp --bridge to load it.');return;
  }
  throw new Error('Usage: quorumd serve | relay | doctor | bridge rotate');
}

if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href)void main().catch(error=>{
  console.error(String((error as NodeJS.ErrnoException).code ?? (error as Error).message));
  process.exitCode=(error as NodeJS.ErrnoException).code==='EADDRINUSE' ? 78:1;
});
