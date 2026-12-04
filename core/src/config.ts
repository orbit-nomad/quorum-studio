import { homedir,hostname } from 'node:os';
import { join,resolve } from 'node:path';
import { readFile,writeFile,rename } from 'node:fs/promises';
import { z } from 'zod';
import { AdapterKindSchema,SyncSettingsSchema } from './protocol/index.ts';
import type { SyncSettings } from './protocol/index.ts';

export const defaultHome=()=>resolve(process.env.QUORUM_HOME ?? (process.platform==='darwin' ? join(homedir(),'Library','Application Support','QuorumStudio') : join(homedir(),'.local','share','quorum')));
const port=z.int().min(1).max(65535);
const configSchema=z.strictObject({
  server:z.strictObject({loopbackPort:port.default(47200),remotePort:port.default(47201)}).default({loopbackPort:47200,remotePort:47201}),
  sync:SyncSettingsSchema.extend({allowManualFull:z.boolean().default(false)}).partial().default({}),
  bridge:z.strictObject({enabled:z.boolean().default(false),port:port.default(47210),allowedOrigins:z.array(z.string()).default(['https://chatgpt.com','https://chat.openai.com'])}).default({enabled:false,port:47210,allowedOrigins:['https://chatgpt.com','https://chat.openai.com']}),
  checkpointRetentionDays:z.int().positive().default(30),
  contextBudgetTokens:z.record(z.string(),z.int().min(1000).max(2000000)).default({}),
  pricing:z.record(z.string(),z.strictObject({input:z.number().nonnegative(),output:z.number().nonnegative(),cachedInput:z.number().nonnegative().optional(),reasoning:z.number().nonnegative().optional()})).default({}),
  adapters:z.partialRecord(AdapterKindSchema,z.strictObject({command:z.string().min(1).optional(),args:z.array(z.string()).optional(),exhaustionPatterns:z.array(z.string().max(500)).max(20).optional()})).default({}),
  preferResponsesApi:z.boolean().default(false),
});
export type Config=z.output<typeof configSchema>;
export async function loadConfig(home:string):Promise<Config>{
  const raw=await readFile(join(home,'config.json'),'utf8').catch(error=>{if(error.code==='ENOENT')return '{}';throw error;});
  return configSchema.parse(JSON.parse(raw));
}
export function syncSettings(config:Config):SyncSettings {
  const sync=config.sync;
  return {lanEnabled:sync.lanEnabled ?? false,tailscaleEnabled:sync.tailscaleEnabled ?? false,relayEnabled:sync.relayEnabled ?? false,
    daemonName:sync.daemonName ?? 'Quorum on '+hostname().split('.')[0],...(sync.relayUrl ? {relayUrl:sync.relayUrl} : {}) };
}
export async function writeConfig(home:string,config:Config):Promise<void>{
  const file=join(home,'config.json'),tmp=file+'.tmp';
  await writeFile(tmp,JSON.stringify(config,null,2)+'\n',{mode:0o600});
  await rename(tmp,file);
}
