import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parse, stringify } from 'yaml';
import type { AgentProfile, SaveWorkflowRequest, WorkflowDefinition, WorkflowDocument, WorkflowPolicy } from '../protocol/index.ts';
import { validate } from './dag.ts';
import { ApiError, decode, encode } from '../store/repo.ts';
import type { Repo, Row } from '../store/repo.ts';

export const defaultPolicy: WorkflowPolicy = {
  pauseOnQuotaExhausted:true,pauseScope:'global',autoResumeOnReset:false,failover:'same_model_pool',quotaPreemptPercent:98,
  checkpointOn:['task_start','lock_transfer','node_succeeded','loop_iteration','quota_pause'],
  maxParallelReaders:4,maxParallelTasks:4,nodeTimeoutSec:3600,maxTotalAgentRuns:40,schemaRepairAttempts:2,
  humanGateOnLoopExhausted:true,requireApprovalFor:['git_push','merge','write_outside_workspace'],
};

export function parseWorkflow(request: SaveWorkflowRequest): WorkflowDefinition {
  let raw: unknown = request.definition;
  if (request.yaml !== undefined) {
    try { raw = parse(request.yaml,{ uniqueKeys:true }); }
    catch { throw new ApiError(400,'bad_request','Invalid workflow YAML'); }
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const input = raw as Record<string, unknown>;
    if (input.policy === undefined || input.policy && typeof input.policy === 'object' && !Array.isArray(input.policy)) {
      return { ...input, policy:{ ...defaultPolicy,...input.policy } } as WorkflowDefinition;
    }
  }
  return raw as WorkflowDefinition;
}

export function workflowDocument(row: Row, profiles: ReadonlyMap<string, AgentProfile>): WorkflowDocument {
  const definition = decode<WorkflowDefinition>(row.definition_json);
  const validation = validate(definition,profiles);
  return {
    summary:{ id:definition.id,name:definition.name,description:definition.description,mode:definition.mode,builtin:Boolean(row.builtin),revision:Number(row.revision),nodeCount:definition.nodes.length,valid:validation.valid,updatedAt:Number(row.updated_at) },
    definition,yaml:stringify(definition,{ sortMapEntries:true,lineWidth:0 }),validation,
  };
}

export function saveWorkflow(repo: Repo, definition: WorkflowDefinition, profiles: ReadonlyMap<string, AgentProfile>, base?: number, builtin = false, sourcePath?: string) {
  const validation = validate(definition,profiles);
  if (!validation.valid) throw new ApiError(422,'validation_failed','Invalid workflow',{ report:JSON.parse(encode(validation)) });
  if (!/^[a-z0-9][a-z0-9-]{1,63}$/.test(definition.id)) throw new ApiError(422,'validation_failed','Invalid workflow id');
  return repo.transaction(() => {
    const existing = repo.get('SELECT * FROM workflows WHERE id=?',definition.id);
    if (existing?.builtin && !builtin) throw new ApiError(403,'forbidden','Built-in workflow is read-only');
    if (existing && builtin && decode<WorkflowDefinition>(existing.definition_json) && existing.definition_json === encode(definition)) return workflowDocument(existing,profiles);
    if (!builtin && (existing ? Number(existing.revision) !== base : base !== undefined)) throw new ApiError(409,'conflict','Workflow revision conflict',{ currentRevision:Number(existing?.revision ?? 0) });
    const revision = Number(existing?.revision ?? 0) + 1;
    const time = Date.now();
    repo.run(`INSERT INTO workflows VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
      name=excluded.name,revision=excluded.revision,mode=excluded.mode,definition_json=excluded.definition_json,updated_at=excluded.updated_at`,
    definition.id,definition.name,Number(builtin),revision,definition.mode,encode(definition),sourcePath ?? null,1,time);
    repo.run('INSERT INTO workflow_revisions VALUES(?,?,?,?)',definition.id,revision,encode(definition),time);
    return workflowDocument(repo.get('SELECT * FROM workflows WHERE id=?',definition.id)!,profiles);
  });
}

export function loadTemplates(repo: Repo, directory: string, profiles: ReadonlyMap<string, AgentProfile>, builtin: boolean): void {
  for (const file of readdirSync(directory).filter(file => /\.ya?ml$/.test(file)).sort()) {
    const path = join(directory,file);
    const definition = parseWorkflow({ yaml:readFileSync(path,'utf8') });
    const existing = repo.get('SELECT revision,builtin FROM workflows WHERE id=?',definition.id);
    if (!builtin && existing?.builtin) continue;
    saveWorkflow(repo,definition,profiles,existing ? Number(existing.revision) : undefined,builtin,path);
  }
}
