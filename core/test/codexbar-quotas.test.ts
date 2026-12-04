import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import type { TestContext } from 'node:test';
import { Adapters } from '../src/agents/adapter.ts';
import { loadConfig } from '../src/config.ts';
import type { ResolvedAccount } from '../src/gateway/accounts.ts';
import { MemorySecrets } from '../src/gateway/keychain.ts';
import { computeWindowPace, Quotas } from '../src/gateway/quota.ts';
import { probeProvider } from '../src/gateway/providers/index.ts';
import type { QuotaProbeOptions } from '../src/gateway/providers/index.ts';
import { startDaemon } from '../src/main.ts';
import { QuotaOverviewSchema, QuotaSnapshotSchema } from '../src/protocol/index.ts';
import type { Account, BalanceProbeKind } from '../src/protocol/index.ts';
import { openDatabase } from '../src/store/db.ts';
import { Repo } from '../src/store/repo.ts';
import { until } from './fixture.ts';

const now = Date.parse('2026-01-01T00:00:00Z');
const hour = 3_600_000;
const future = (hours: number, at = now) => new Date(at + hours * hour).toISOString();
const jwt = (claims: object) => 'eyJhbGciOiJub25lIn0.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.signature';
const token = 'test-access-token';

function account(kind: BalanceProbeKind, provider: Account['provider'] = 'custom', url?: string): Account {
  return {
    id:'acc-quota-fixture', label:'Fixture', provider, kind:'official_api', dialect:'openai',
    models:[], modelAliases:{}, priority:1, enabled:true, hasSecret:true, health:'unknown',
    balanceProbe:{kind, intervalSec:60, ...(url ? {url} : {})}, windowLimits:[], createdAt:now, updatedAt:now,
  };
}

function resolved(kind:BalanceProbeKind, secret:string|undefined = token, url?:string): ResolvedAccount {
  return {account:account(kind,'custom',url), upstreamModel:'', env:{}, ...(secret ? {secret} : {})};
}

function stub(handler:(url:URL, init:RequestInit, headers:Headers)=> Response|Promise<Response>): typeof fetch {
  return async (input, init) => {
    assert.equal(init?.redirect,'error');
    assert.ok(init?.signal instanceof AbortSignal);
    return handler(new URL(String(input)),init,new Headers(init.headers));
  };
}

const options = (fetch:typeof globalThis.fetch, env:NodeJS.ProcessEnv = {}):QuotaProbeOptions => ({
  fetch,env,userHome:'/nonexistent-quorum-test',antigravityProcesses:async()=>[],
});

async function directory(t:TestContext) {
  const path=await mkdtemp(join(tmpdir(),'quorum-quota-'));
  t.after(()=>rm(path,{recursive:true,force:true}));
  return path;
}

const buckets = (at = now) => [
  {modelId:'gemini-2.5-pro', remainingFraction:0.75, resetTime:future(12,at)},
  {modelId:'gemini-2.5-pro', remainingFraction:0.25, resetTime:future(6,at)},
  {modelId:'gemini-3-pro', remainingFraction:0.5, resetTime:future(6,at)},
  {modelId:'gemini-2.5-flash', remainingFraction:0.5, resetTime:future(13,at)},
  {modelId:'gemini-2.5-flash-lite', remainingFraction:0, resetTime:future(20,at)},
  {modelId:'other', remainingFraction:0, resetTime:future(20,at)},
  {modelId:'gemini-invalid-pro', remainingFraction:1.2, resetTime:future(20,at)},
];

test('Gemini loads CLI credentials, resolves the Code Assist project and selects each tightest model family', async t => {
  const geminiHome=await directory(t);
  await mkdir(join(geminiHome,'.gemini'));
  await writeFile(join(geminiHome,'.gemini','oauth_creds.json'),JSON.stringify({
    access_token:token, id_token:jwt({email:'workspace@example.com',hd:'example.com'}), expiry_date:now+hour,
  }));
  const paths:string[]=[];
  const fetch=stub((url,init,headers)=>{
    assert.equal(url.hostname,'cloudcode-pa.googleapis.com');
    assert.equal(headers.get('authorization'),'Bearer '+token);
    assert.equal(init.method,'POST');
    paths.push(url.pathname);
    if (url.pathname.endsWith(':loadCodeAssist')) {
      assert.deepEqual(JSON.parse(String(init.body)),{metadata:{ideType:'GEMINI_CLI',pluginType:'GEMINI'}});
      return Response.json({cloudaicompanionProject:{id:'managed-project'},currentTier:{id:'free-tier'}});
    }
    assert.deepEqual(JSON.parse(String(init.body)),{project:'managed-project'});
    return Response.json({buckets:buckets()});
  });
  const result=await probeProvider({account:account('gemini_oauth','gemini'),env:{},upstreamModel:''},
    options(fetch,{GEMINI_CLI_HOME:geminiHome}),now);
  assert.deepEqual(paths,['/v1internal:loadCodeAssist','/v1internal:retrieveUserQuota']);
  assert.deepEqual(result?.identity,{accountEmail:'workspace@example.com',organization:'example.com',plan:'Workspace',loginMethod:'Gemini CLI OAuth'});
  assert.deepEqual(result?.windows.map(window=>[window.label,window.modelId,window.usedPercent,window.window,window.windowMinutes]),[
    ['Pro','gemini-2.5-pro',75,'24h',1440], ['Flash','gemini-2.5-flash',50,'24h',1440], ['Flash Lite','gemini-2.5-flash-lite',100,'24h',1440],
  ]);
  assert.equal(result?.windows[0]?.resetDescription,'Resets in 6h');
  assert.equal(result?.windows[0]?.pacePercent,75);
  assert.equal(result?.windows[1]?.paceStatus,'deficit');
});

test('Gemini refreshes expired OAuth, uses settings for a missing project, and prefers a named paid tier', async t => {
  const home=await directory(t);
  await writeFile(join(home,'settings.json'),JSON.stringify({projectId:'configured-project'}));
  const raw=JSON.stringify({access_token:'expired-access-token',refresh_token:'private-refresh-token',expiry_date:now-1});
  const fetch=stub((url,init,headers)=>{
    if (url.hostname==='oauth2.googleapis.com') {
      const form=new URLSearchParams(String(init.body));
      assert.equal(form.get('grant_type'),'refresh_token');
      assert.equal(form.get('refresh_token'),'private-refresh-token');
      assert.equal(form.get('client_id'),'client-id');
      assert.equal(form.get('client_secret'),'client-secret');
      return Response.json({access_token:'refreshed-access-token',id_token:jwt({email:'paid@example.com'})});
    }
    assert.equal(headers.get('authorization'),'Bearer refreshed-access-token');
    if (url.pathname.endsWith(':loadCodeAssist')) return Response.json({
      currentTier:{id:'free-tier'}, paidTier:{name:'Google One AI Pro'},
      ineligibleTiers:[{reasonCode:'UNSUPPORTED_CLIENT'}],
    });
    assert.deepEqual(JSON.parse(String(init.body)),{project:'configured-project'});
    return Response.json({buckets:buckets()});
  });
  const result=await probeProvider(resolved('gemini_oauth',raw),options(fetch,{
    GEMINI_CLI_HOME:home,GEMINI_OAUTH_CLIENT_ID:'client-id',GEMINI_OAUTH_CLIENT_SECRET:'client-secret',
  }),now);
  assert.equal(result?.identity?.plan,'Google One AI Pro');
  assert.equal(result?.identity?.accountEmail,'paid@example.com');
  assert.doesNotMatch(JSON.stringify(result),/access-token|refresh-token|client-secret/);
});

test('Gemini classifies consumer deprecation, suppressed ineligibility for Workspace, and missing or expired credentials', async () => {
  const cases = [
    {body:{ineligibleTiers:[{reasonCode:'UNSUPPORTED_CLIENT'}]},status:200},
    {body:{error:'IneligibleTierError contained a private-access-token'},status:403},
  ];
  for (const {body,status} of cases) {
    const result=await probeProvider(resolved('gemini_oauth'),options(stub(()=>Response.json(body,{status}))),now);
    assert.match(result?.error ?? '',/Antigravity/);
    assert.doesNotMatch(JSON.stringify(result),/private-access-token/);
  }
  for (const [tier,plan] of [['free-tier','Free'],['standard-tier','Paid'],['legacy-tier','Legacy']]) {
    const result=await probeProvider(resolved('gemini_oauth'),options(stub(url=>Response.json(url.pathname.endsWith(':loadCodeAssist') ?
      {currentTier:{id:tier},cloudaicompanionProject:'project'} : {buckets:buckets()}))),now);
    assert.equal(result?.identity?.plan,plan);
  }
  const never=options(stub(()=>assert.fail('auth must fail before HTTP')));
  const missing=await probeProvider({account:account('gemini_oauth'),env:{},upstreamModel:''},never,now);
  const expired=await probeProvider(resolved('gemini_oauth',JSON.stringify({access_token:token,expiry_date:now-1})),never,now);
  assert.match(missing?.error ?? '',/Not logged in/);
  assert.match(expired?.error ?? '',/expired/);
  const workspace=await probeProvider(resolved('gemini_oauth',JSON.stringify({
    access_token:token,id_token:jwt({email:'work@example.com',hd:'example.com'}),
  })),options(stub(url=>Response.json(url.pathname.endsWith(':loadCodeAssist') ?
    {currentTier:{id:'free-tier'},ineligibleTiers:[{reasonCode:'UNSUPPORTED_CLIENT'}]} : {buckets:buckets()}))),now);
  assert.equal(workspace?.identity?.plan,'Workspace');
});

test('Gemini can extract OAuth client configuration from an installed CLI module', async t => {
  const home=await directory(t);
  const clientFile=join(home,'oauth2.js');
  await writeFile(clientFile,"const OAUTH_CLIENT_ID = 'test-client-id'; const OAUTH_CLIENT_SECRET = 'test-client-key';");
  const fetch=stub((url,init)=>{
    if (url.hostname==='oauth2.googleapis.com') {
      const form=new URLSearchParams(String(init.body));
      assert.equal(form.get('client_id'),'test-client-id');
      assert.equal(form.get('client_secret'),'test-client-key');
      return Response.json({access_token:'test-renewed-access-token'});
    }
    if (url.pathname.endsWith(':loadCodeAssist')) return Response.json({cloudaicompanionProject:'project'});
    return Response.json({buckets:buckets()});
  });
  const result=await probeProvider(resolved('gemini_oauth',JSON.stringify({refresh_token:'test-refresh-only-token'})),
    options(fetch,{GEMINI_OAUTH2_JS_PATH:clientFile}),now);
  assert.equal(result?.windows.length,3);
});

test('Codex reads auth.json, applies the account header and maps session, weekly and credits', async t => {
  const home=await directory(t);
  await writeFile(join(home,'auth.json'),JSON.stringify({tokens:{access_token:token,account_id:'workspace-id',
    id_token:jwt({email:'codex@example.com'})}}));
  const fetch=stub((url,init,headers)=>{
    assert.equal(url.href,'https://usage.example.test/codex');
    assert.equal(headers.get('authorization'),'Bearer '+token);
    assert.equal(headers.get('ChatGPT-Account-Id'),'workspace-id');
    return Response.json({plan_type:'plus', rate_limit:{
      primary_window:{used_percent:65,reset_at:(now+2*hour)/1000},
      secondary_window:{used_percent:15,reset_after_seconds:24*3600},
    },credits:{has_credits:true,unlimited:false,balance:'12.50'}});
  });
  const result=await probeProvider({
    account:account('codex_oauth','openai','https://usage.example.test/codex'),env:{},upstreamModel:'',
  },options(fetch,{CODEX_HOME:home}),now);
  assert.equal(result?.identity?.plan,'plus');
  assert.equal(result?.identity?.accountEmail,'codex@example.com');
  assert.equal(result?.credits?.remaining,12.5);
  assert.equal(result?.credits?.unlimited,false);
  assert.deepEqual(result?.windows.map(window=>[window.label,window.windowMinutes,window.paceStatus,window.resetDescription]),[
    ['Session (5h)',300,'deficit','Resets in 2h'],['Weekly',10080,'behind','Resets in 1d'],
  ]);
});

test('Claude loads its OAuth file, maps scoped weekly usage and converts extra spend from cents', async t => {
  const home=await directory(t);
  await writeFile(join(home,'.credentials.json'),JSON.stringify({claudeAiOauth:{accessToken:token,subscriptionType:'max'}}));
  const fetch=stub((url,init,headers)=>{
    assert.equal(url.href,'https://api.anthropic.com/api/oauth/usage');
    assert.equal(headers.get('authorization'),'Bearer '+token);
    assert.equal(headers.get('anthropic-beta'),'oauth-2025-04-20');
    return Response.json({
      five_hour:{utilization:20,resets_at:future(4)},seven_day:{utilization:80,resets_at:future(48)},
      seven_day_opus:{utilization:90,resets_at:future(36)},seven_day_sonnet:{utilization:60,resets_at:future(36)},
      extra_usage:{is_enabled:true,used_credits:425,monthly_limit:2000,utilization:21.25},
    });
  });
  const result=await probeProvider({account:account('claude_oauth','anthropic'),env:{},upstreamModel:''},options(fetch,{CLAUDE_CONFIG_DIR:home}),now);
  assert.equal(result?.identity?.plan,'max');
  assert.deepEqual(result?.credits,{remaining:15.75,limit:20,unit:'USD'});
  assert.deepEqual(result?.windows.slice(0,4).map(window=>[window.label,window.usedPercent,window.windowMinutes,window.paceStatus]),[
    ['Session (5h)',20,300,'on_track'],['Weekly',80,10080,'deficit'],['Opus',90,10080,'deficit'],['Sonnet',60,10080,'behind'],
  ]);
});

test('Copilot maps premium, chat and completions and exposes entitlement and reset', async () => {
  const fetch=stub((url,init,headers)=>{
    assert.equal(url.href,'https://api.github.com/copilot_internal/user');
    assert.equal(headers.get('authorization'),'Bearer github-fixture-token');
    return Response.json({copilot_plan:'individual',quota_reset_date:'2026-02-01',quota_snapshots:{
      premium_interactions:{entitlement:300,remaining:150,percent_remaining:50,unlimited:false},
      chat:{entitlement:100,remaining:75},completions:{entitlement:1000,remaining:500},
    }});
  });
  const result=await probeProvider({account:account('copilot_api','copilot'),env:{},upstreamModel:''},options(fetch,{GH_TOKEN:'github-fixture-token'}),now);
  assert.equal(result?.identity?.plan,'individual');
  assert.deepEqual(result?.credits,{limit:300,remaining:150,unit:'requests',unlimited:false});
  assert.deepEqual(result?.windows.map(window=>[window.label,window.usedPercent,window.resetDescription]),[
    ['Premium interactions',50,'Resets in 31d'],['Chat',25,'Resets in 31d'],['Completions',50,'Resets in 31d'],
  ]);
});

test('OpenRouter honors reported remaining balance and surfaces daily and weekly spend against the cap', async () => {
  const fetch=stub(url=>{
    assert.equal(url.href,'https://openrouter.ai/api/v1/key');
    return Response.json({data:{usage:35,limit:100,limit_remaining:63,usage_daily:5,usage_weekly:25}});
  });
  const result=await probeProvider(resolved('openrouter_key'),options(fetch),now);
  assert.deepEqual(result?.balance,{amount:63,currency:'USD'});
  assert.equal(result?.credits?.remaining,63);
  assert.deepEqual(result?.windows.map(window=>[window.window,window.usedPercent,window.windowMinutes]),[
    ['billing_period',35,undefined],['24h',5,1440],['7d',25,10080],
  ]);
});

test('DeepSeek returns balance and honors an unavailable account', async () => {
  const fetch=stub(url=>{
    assert.equal(url.href,'https://api.deepseek.com/user/balance');
    return Response.json({is_available:false,balance_infos:[{currency:'CNY',total_balance:'3.50'},{currency:'USD',total_balance:'0.00'}]});
  });
  const result=await probeProvider(resolved('deepseek_balance'),options(fetch),now);
  assert.deepEqual(result?.balance,{amount:0,currency:'USD'});
  assert.equal(result?.windows[0]?.usedPercent,100);
});

test('Kimi maps Coding Plan session and weekly windows from limits and usage', async () => {
  const fetch=stub(url=>{
    assert.equal(url.href,'https://api.kimi.com/coding/v1/usages');
    return Response.json({
      user:{membershipLevel:'Moderato'},usage:{limit:'100',remaining:'40',resetTime:future(72)},
      limits:[{window:{duration:5,timeUnit:'TIME_UNIT_HOUR'},detail:{limit:'100',used:'70',reset_time:future(3)}}],
    });
  });
  const result=await probeProvider(resolved('kimi_api'),options(fetch),now);
  assert.equal(result?.identity?.plan,'Moderato');
  assert.equal(result?.credits?.remaining,40);
  assert.deepEqual(result?.windows.map(window=>[window.windowMinutes,Math.round(window.usedPercent),window.paceStatus]),[
    [300,70,'deficit'],[10080,60,'deficit'],
  ]);
});

test('Kimi prefers the current ratio pools over legacy limits', async () => {
  const fetch=stub(()=>Response.json({
    user:{membership:{level:'LEVEL_BASIC'}},version:'GOODS_VERSION_V1',usage:{limit:'100',remaining:'40',resetTime:future(72)},
    usages:{limit_5h:{used_ratio:0.22,reset_time:future(2)},limit_7d:{used_ratio:0.75,reset_time:future(72)},
      limit_month_total:{used_ratio:0.81,reset_time:future(100)}},
  }));
  const result=await probeProvider(resolved('kimi_api'),options(fetch),now);
  assert.equal(result?.identity?.plan,'Moderato');
  assert.deepEqual(result?.windows.map(window=>[window.windowMinutes,window.usedPercent]),[[300,22],[10080,75],[43200,81]]);
});

test('MiniMax treats usage counts as remaining quota and reports model and weekly metadata', async () => {
  const fetch=stub(url=>{
    assert.equal(url.href,'https://api.minimax.io/v1/token_plan/remains');
    return Response.json({data:{plan_name:'Plus',model_remains:[{
      model_name:'MiniMax-M2',current_interval_total_count:100,current_interval_usage_count:25,
      end_time:now+2*hour,current_weekly_total_count:800,current_weekly_usage_count:600,weekly_end_time:now+72*hour,
    }]}});
  });
  const result=await probeProvider(resolved('minimax_api'),options(fetch),now);
  assert.equal(result?.identity?.plan,'Plus');
  assert.deepEqual(result?.windows.map(window=>[window.label,window.modelId,window.usedPercent,window.windowMinutes]),[
    ['Session (5h)','MiniMax-M2',75,300],['Weekly','MiniMax-M2',25,10080],
  ]);
});

test('Z.ai resolves token and MCP limits with provider timestamps', async () => {
  const fetch=stub(url=>{
    assert.equal(url.href,'https://api.z.ai/api/monitor/usage/quota/limit');
    return Response.json({success:true,code:200,data:{limits:[
      {type:'TOKENS_LIMIT',unit:3,number:5,usage:100,currentValue:20,remaining:70,percentage:20,nextResetTime:now+2*hour},
      {type:'TIME_LIMIT',unit:5,number:1,percentage:61,nextResetTime:now+72*hour},
    ]}});
  });
  const result=await probeProvider(resolved('zai_api'),options(fetch),now);
  assert.deepEqual(result?.windows.map(window=>[window.label,window.windowMinutes,window.usedPercent,window.resetAt]),[
    ['Session (5h)',300,30,now+2*hour],['MCP',43200,61,now+72*hour],
  ]);
});

test('Cursor maps included and on-demand percentages, credits and actual billing duration', async () => {
  const fetch=stub((url,init,headers)=>{
    assert.equal(url.pathname,'/api/usage-summary');
    assert.equal(headers.get('cookie'),'WorkosCursorSessionToken='+token);
    return Response.json({
      membershipType:'pro',billingCycleStart:'2025-12-15',billingCycleEnd:'2026-01-15',
      individualUsage:{plan:{limit:2000,used:400,remaining:1600,totalPercentUsed:20},onDemand:{limit:1000,used:500}},
    });
  });
  const result=await probeProvider(resolved('cursor_api',token,'https://cursor.com/api/usage-summary'),options(fetch),now);
  assert.equal(result?.identity?.plan,'pro');
  assert.equal(result?.credits?.remaining,16);
  assert.deepEqual(result?.windows.map(window=>[window.label,window.usedPercent,window.windowMinutes]),[
    ['Included',20,44640],['On-demand',50,44640],
  ]);
});

test('Antigravity maps local JSON quota models and rejects remote or credentialed endpoints before HTTP', async () => {
  const fetch=stub((url,init,headers)=>{
    assert.equal(url.hostname,'127.0.0.1');
    assert.match(url.pathname,/GetUserStatus$/);
    assert.equal(headers.get('X-Codeium-Csrf-Token'),token);
    return Response.json({userStatus:{email:'local@example.com',userTier:{name:'Pro'},
      cascadeModelConfigData:{clientModelConfigs:[{label:'Gemini Pro',modelOrAlias:{model:'gemini-pro'},
        quotaInfo:{remainingFraction:0.25,resetTime:future(3),windowMinutes:300}}]}}});
  });
  const good=await probeProvider(resolved('antigravity_local',token,'http://localhost:5500'),options(fetch),now);
  assert.equal(good?.source,'local_probe');
  assert.equal(good?.windows[0]?.usedPercent,75);
  assert.equal(good?.windows[0]?.paceStatus,'deficit');
  for (const url of ['http://192.168.1.1/path','http://user:pass@127.0.0.1/path','file:///tmp/quota']) {
    const bad=await probeProvider(resolved('antigravity_local',token,url),options(stub(()=>assert.fail('unsafe URL'))),now);
    assert.ok(bad?.error);
    assert.doesNotMatch(bad.error,/user:pass/);
  }
});

test('pace is deterministic and describes reset boundaries, full windows and forecast deficits', () => {
  assert.deepEqual(computeWindowPace(70,300,now+2*hour,now),{pacePercent:60,paceStatus:'deficit',resetDescription:'Resets in 2h'});
  assert.deepEqual(computeWindowPace(15,300,now+5*hour,now),{pacePercent:0,paceStatus:'ahead',resetDescription:'Resets in 5h'});
  assert.deepEqual(computeWindowPace(15,300,now+60*hour,now),{pacePercent:0,paceStatus:'ahead',resetDescription:'Resets in 2d 12h'});
  assert.equal(computeWindowPace(70,10080,now+76*hour,now)?.resetDescription,'Resets in 3d 4h');
  assert.equal(computeWindowPace(1,300,now+135*60_000,now)?.resetDescription,'Resets in 2h 15m');
  assert.equal(computeWindowPace(99,300,now+1,now)?.resetDescription,'Resets in 1m');
  assert.deepEqual(computeWindowPace(100,300,now,now),{pacePercent:100,paceStatus:'on_track',resetDescription:'Resets now'});
  assert.equal(computeWindowPace(54,300,now+2*hour,now)?.paceStatus,'behind');
  assert.equal(computeWindowPace(55,300,now+2*hour,now)?.paceStatus,'on_track');
  assert.equal(computeWindowPace(0,0,now,now),undefined);
});

test('transport bounds provider bytes, masks errors and aborts a stalled mocked fetch', async () => {
  const oversized=await probeProvider(resolved('codex_oauth'),options(stub(()=>Response.json({data:'x'.repeat(70000)}))),now);
  assert.ok(oversized?.error);
  const secretError=await probeProvider(resolved('codex_oauth'),options(stub(()=>Response.json({error:token},{status:401}))),now);
  assert.match(secretError?.error ?? '',/codex login/);
  assert.doesNotMatch(JSON.stringify(secretError),/test-access-token/);
  const owner=new AbortController();
  const pending=probeProvider(resolved('codex_oauth'),options(stub(()=>new Promise(()=>{}))),now,owner.signal);
  owner.abort();
  assert.equal(await pending,undefined);
});

test('enriched provider snapshots persist across reopen, emit quota.updated and keep valid quota through a failed refresh', async t => {
  const home=await directory(t);
  const db=join(home,'quota.db');
  let repo=new Repo(openDatabase(db));
  t.after(()=>repo.db.close());
  let clock=now;
  let offline=false;
  const fetch=stub(url=>{
    if (offline) return Response.json({error:token},{status:503});
    return Response.json(url.pathname.endsWith(':loadCodeAssist') ?
      {currentTier:{id:'standard-tier'}} : {buckets:buckets().slice(0,4)});
  });
  const fixture=resolved('gemini_oauth');
  const config=options(fetch);
  let quotas=new Quotas(repo,()=>clock,config);
  assert.equal(await quotas.probe(fixture),true);
  const original=quotas.snapshot(fixture.account);
  assert.equal(original.sourceLabel,'oauth-api');
  assert.equal(original.primarySource,'oauth_api');
  assert.equal(original.confidence,'exact');
  assert.equal(original.projectedExhaustAt,now+11*hour);
  assert.deepEqual(original.windows.map(window=>window.label),['Pro','Flash']);
  assert.deepEqual(repo.events(0,repo.eventBounds().lastSeq).at(-1)?.payload,original);
  assert.doesNotMatch(JSON.stringify(repo.all('SELECT raw_json FROM quota_samples')),/test-access-token/);
  repo.db.close();
  repo=new Repo(openDatabase(db));
  quotas=new Quotas(repo,()=>clock,config);
  assert.deepEqual(quotas.snapshot(fixture.account),original);
  clock+=1000;
  offline=true;
  assert.equal(await quotas.probe(fixture),false);
  const updated=QuotaSnapshotSchema.parse(quotas.snapshot(fixture.account));
  assert.equal(updated.error,'Quota provider returned HTTP 503');
  assert.deepEqual(updated.windows,original.windows);
  assert.deepEqual(repo.events(0,repo.eventBounds().lastSeq).at(-1)?.payload,updated);
});

test('a streamed Codex update supersedes an older poll of the same window', () => {
  const repo=new Repo(openDatabase(':memory:'));
  try {
    const quotas=new Quotas(repo,()=>now);
    const configured=account('codex_app_server','openai');
    quotas.saveProbe(configured,{windows:[{window:'5h',source:'cli_status',usedPercent:35}],source:'cli_status',sourceLabel:'codex-app-server'});
    quotas.samples(configured,[{window:'5h',source:'cli_status',usedPercent:91}]);
    const snapshot=quotas.snapshot(configured);
    assert.equal(snapshot.usedPercent,91);
    assert.equal(snapshot.windows.length,1);
    assert.equal(snapshot.sourceLabel,'codex-app-server');
  } finally {
    repo.db.close();
  }
});

test('live daemon unions configured accounts with discovery, caches polling, and refreshes requested provider IDs', async t => {
  const home=await directory(t);
  const geminiHome=join(home,'gemini');
  await mkdir(geminiHome);
  await writeFile(join(geminiHome,'oauth_creds.json'),JSON.stringify({access_token:'gemini-discovered-token'}));
  let codexCalls=0,geminiCalls=0,copilotCalls=0;
  const fetch=stub((url,init,headers)=>{
    if (url.hostname==='chatgpt.com') {
      codexCalls++;
      assert.equal(headers.get('authorization'),'Bearer configured-account-token');
      return Response.json({plan_type:'plus',rate_limit:{primary_window:{used_percent:30,reset_after_seconds:3600}}});
    }
    if (url.hostname==='api.github.com') {
      copilotCalls++;
      return Response.json({copilot_plan:'individual',quota_snapshots:{chat:{percent_remaining:95}}});
    }
    assert.equal(headers.get('authorization'),'Bearer gemini-discovered-token');
    if (url.pathname.endsWith(':loadCodeAssist')) return Response.json({currentTier:{id:'free-tier'},cloudaicompanionProject:'project'});
    geminiCalls++;
    return Response.json({buckets:buckets(Date.now())});
  });
  const config=await loadConfig(home);
  const daemon=await startDaemon({home,config,secrets:new MemorySecrets(),adapters:new Adapters(),loopbackPort:0,quotaProbes:{
    ...options(fetch,{GEMINI_CLI_HOME:geminiHome,GH_TOKEN:'github-fixture-token'}),userHome:home,
  }});
  t.after(daemon.close);
  const call=(method:string, path:string, body?:object, auth=true)=>globalThis.fetch(daemon.url+'/api/v1'+path,{
    method,headers:{...(auth ? {authorization:'Bearer '+daemon.token} : {}),...(body ? {'content-type':'application/json'} : {})},
    ...(body ? {body:JSON.stringify(body)} : {}),
  });
  const get=async(path:string)=>{
    const response=await call('GET',path);
    assert.equal(response.status,200);
    return QuotaOverviewSchema.parse(await response.json());
  };
  const create=await call('POST','/accounts',{
    label:'Configured Codex',provider:'openai',kind:'official_api',dialect:'openai',models:['gpt-fixture'],
    secret:'configured-account-token',balanceProbe:{kind:'codex_oauth',intervalSec:60},
  });
  assert.equal(create.status,201);
  const saved=await create.json() as Account;
  assert.deepEqual((await get('/quotas')).items.map(item=>item.accountId),[saved.id]);
  assert.equal((await call('GET','/quotas/providers',undefined,false)).status,401);
  const first=await get('/quotas/providers');
  assert.deepEqual(first.items.map(item=>item.accountId),[saved.id,'discovered-gemini','discovered-copilot']);
  assert.equal(first.items[1]?.windows[0]?.label,'Pro');
  assert.equal(first.items[2]?.identity?.plan,'individual');
  assert.deepEqual([codexCalls,geminiCalls,copilotCalls],[1,1,1]);
  assert.deepEqual((await get('/quotas?includeDiscovered=true')).items.map(item=>item.accountId),first.items.map(item=>item.accountId));
  assert.deepEqual([codexCalls,geminiCalls,copilotCalls],[1,1,1]);

  assert.equal((await call('POST','/quotas/refresh',{accountIds:[saved.id,'discovered-gemini'],includeDiscovered:true})).status,202);
  await until(()=>[codexCalls,geminiCalls,copilotCalls],counts=>counts[0]===2&&counts[1]===2);
  assert.equal(copilotCalls,1);
  await get('/quotas/providers?refresh=true');
  assert.deepEqual([codexCalls,geminiCalls,copilotCalls],[3,3,2]);
  assert.ok(daemon.repo.all("SELECT * FROM events WHERE type='quota.updated'").length>=3);
});

test('daemon shutdown aborts discovery while its mocked provider is still pending', async t => {
  const home=await directory(t);
  const config=await loadConfig(home);
  const started=Promise.withResolvers<void>();
  let aborted=false;
  const daemon=await startDaemon({home,config,secrets:new MemorySecrets(),adapters:new Adapters(),loopbackPort:0,quotaProbes:options(
    stub((url,init)=>{
      init.signal?.addEventListener('abort',()=>{aborted=true;},{once:true});
      started.resolve();
      return new Promise(()=>{});
    }),{GITHUB_TOKEN:'github-fixture-token'},
  )});
  t.after(daemon.close);
  const request=fetch(daemon.url+'/api/v1/quotas/providers',{headers:{authorization:'Bearer '+daemon.token}}).catch(()=>undefined);
  await started.promise;
  await daemon.close();
  await request;
  assert.equal(aborted,true);
});
