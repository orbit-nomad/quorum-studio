import { z } from 'zod';
import type { JsonValue } from './models.ts';

export const JsonValueSchema: z.ZodType<JsonValue> = z.json();

export const pageSchema = <T extends z.ZodType>(item: T) => z.strictObject({ items: z.array(item), nextCursor: z.string().optional() });

export const EpochMsSchema = z.int().nonnegative();

export const ErrorCodeSchema = z.enum(['bad_request', 'unauthorized', 'forbidden', 'not_found', 'conflict', 'precondition_failed', 'payload_too_large', 'validation_failed', 'lock_held', 'quota_exhausted', 'rate_limited', 'internal', 'unavailable']);

export const ApiErrorBodySchema = z.strictObject({ "error": z.strictObject({ "code": ErrorCodeSchema, "message": z.string(), "details": z.record(z.string(), JsonValueSchema).optional() }) });

export const CapabilitySchema = z.enum(['pty', 'worktree', 'bonjour', 'tailscale', 'relay', 'bridge', 'gh', 'ssh']);

export const HealthSchema = z.strictObject({ "status": z.enum(['ok', 'degraded', 'starting']), "protocolVersion": z.literal(1), "version": z.string(), "daemonId": z.string(), "daemonName": z.string(), "startedAt": EpochMsSchema, "uptimeMs": z.int(), "capabilities": z.array(CapabilitySchema), "degradedReasons": z.array(z.string()) });

export const AdapterKindSchema = z.enum(['codex_app_server', 'claude_cli', 'agy_cli', 'gemini_cli', 'deepseek_cli', 'openai_api', 'anthropic_api', 'gemini_api', 'chatgpt_bridge']);

export const ReasoningEffortSchema = z.enum(['minimal', 'low', 'medium', 'high', 'xhigh', 'max']);

export const AgentProfileSchema = z.strictObject({ "id": z.string(), "displayName": z.string(), "adapter": AdapterKindSchema, "model": z.string(), "reasoningEffort": ReasoningEffortSchema.optional(), "accountPool": z.array(z.string()), "fallbackAdapters": z.array(AdapterKindSchema), "enabled": z.boolean() });

export const WorkflowModeSchema = z.enum(['single', 'serial_shared', 'parallel_worktree']);

export const WorkflowSummarySchema = z.strictObject({ "id": z.string(), "name": z.string(), "description": z.string(), "mode": WorkflowModeSchema, "builtin": z.boolean(), "revision": z.int(), "nodeCount": z.int(), "valid": z.boolean(), "updatedAt": EpochMsSchema });

export const CheckpointReasonSchema = z.enum(['task_start', 'lock_transfer', 'node_succeeded', 'loop_iteration', 'quota_pause', 'manual', 'pre_rollback', 'daemon_restart']);

export const WorkflowPolicySchema = z.strictObject({ "pauseOnQuotaExhausted": z.boolean(), "pauseScope": z.enum(['task', 'global']), "autoResumeOnReset": z.boolean(), "failover": z.enum(['none', 'same_model_pool']), "quotaPreemptPercent": z.number().min(0).max(100), "checkpointOn": z.array(CheckpointReasonSchema), "maxParallelReaders": z.int().positive(), "maxParallelTasks": z.int().positive(), "nodeTimeoutSec": z.int().positive(), "maxTotalAgentRuns": z.int().positive(), "schemaRepairAttempts": z.int().min(0).max(10), "humanGateOnLoopExhausted": z.boolean(), "requireApprovalFor": z.array(z.enum(['shell', 'network', 'git_push', 'merge', 'write_outside_workspace'])) });

export const AgentBindingSchema = z.strictObject({ "profile": z.string(), "model": z.string().optional(), "reasoningEffort": ReasoningEffortSchema.optional(), "accountPool": z.array(z.string()).optional() });

export const ArtifactKindSchema = z.enum(['task_input', 'plan', 'plan_set', 'review_verdict', 'patch_checkpoint', 'test_polish_report', 'literature_review', 'experiment_spec', 'experiment_run', 'experiment_report', 'gate_decision', 'command_result', 'text']);

export const InputBindingSchema = z.strictObject({ "from": z.string(), "kinds": z.array(ArtifactKindSchema).min(1), "optional": z.boolean().optional(), "select": z.enum(['latest', 'all']).optional() });

const NodeBaseSchema = z.strictObject({ "id": z.string(), "title": z.string().optional(), "needs": z.array(z.string()), "inputs": z.record(z.string(), InputBindingSchema), "timeoutSec": z.int().positive().optional(), "maxRetries": z.int().min(0).max(10).optional(), "lane": z.string().optional() });

export const AccessSchema = z.enum(['none', 'read', 'write']);

export const ToolNameSchema = z.enum(['quorum_run_codex', 'quorum_inspect_diff', 'quorum_create_checkpoint', 'quorum_request_approval', 'quorum_search_papers', 'quorum_run_experiment', 'quorum_experiment_status', 'quorum_bridge_inbox', 'quorum_bridge_reply']);

export const VerifyStepSchema = z.strictObject({ "name": z.string(), "run": z.string(), "required": z.boolean(), "timeoutSec": z.int().positive().optional() });

export const AgentNodeSchema = z.strictObject({ ...NodeBaseSchema.shape, "kind": z.literal('agent'), "agent": z.string(), "role": z.string(), "access": AccessSchema, "prompt": z.string(), "tools": z.array(ToolNameSchema), "output": ArtifactKindSchema, "verify": z.array(VerifyStepSchema), "onVerdict": z.strictObject({ "request_changes": z.enum(['continue', 'pause', 'fail']), "reject": z.enum(['pause', 'fail']) }).optional() });

export const DebateNodeSchema = z.strictObject({ ...NodeBaseSchema.shape, "kind": z.literal('debate'), "participants": z.array(z.strictObject({ "agent": z.string(), "planInput": z.string() })), "rounds": z.int().min(1).max(3), "prompt": z.string(), "output": z.literal('plan_set') });

export const LoopStepSchema = z.strictObject({ "agent": z.string(), "access": AccessSchema, "prompt": z.string(), "tools": z.array(ToolNameSchema), "output": ArtifactKindSchema, "verify": z.array(VerifyStepSchema) });

export const LoopNodeSchema = z.strictObject({ ...NodeBaseSchema.shape, "kind": z.literal('loop'), "loopType": z.enum(['maker_checker', 'self_refine']), "maxIterations": z.int(), "onExhausted": z.enum(['pause', 'fail', 'accept']), "stagnationWindow": z.int().min(0).max(20), "maker": LoopStepSchema.optional(), "checker": LoopStepSchema.optional(), "worker": LoopStepSchema.optional(), "exit": z.strictObject({ "approveDecision": z.literal('approve').optional(), "blockingSeverities": z.array(z.enum(['critical', 'major', 'minor', 'nit'])).optional(), "minScores": z.strictObject({ "functional": z.number().min(0).max(10).optional(), "aesthetic": z.number().min(0).max(10).optional(), "interaction": z.number().min(0).max(10).optional() }).optional(), "requireVerifyPass": z.boolean().optional() }) });

export const RiskSchema = z.enum(['low', 'medium', 'high']);

export const GateNodeSchema = z.strictObject({ ...NodeBaseSchema.shape, "kind": z.literal('gate'), "approval": z.strictObject({ "title": z.string(), "summary": z.string(), "risk": RiskSchema }), "output": z.literal('gate_decision') });

export const CommandNodeSchema = z.strictObject({ ...NodeBaseSchema.shape, "kind": z.literal('command'), "run": z.string(), "access": z.enum(['read', 'write']), "env": z.record(z.string(), z.string()).optional(), "output": z.literal('command_result') });

export const WorkflowNodeSchema = z.union([AgentNodeSchema, DebateNodeSchema, LoopNodeSchema, GateNodeSchema, CommandNodeSchema]);

export const WorkflowDefinitionSchema = z.strictObject({ "schemaVersion": z.literal(1), "id": z.string(), "name": z.string(), "description": z.string(), "mode": WorkflowModeSchema, "policy": WorkflowPolicySchema, "agents": z.record(z.string(), AgentBindingSchema), "nodes": z.array(WorkflowNodeSchema), "ui": z.strictObject({ "positions": z.record(z.string(), z.strictObject({ "x": z.number(), "y": z.number() })) }).optional() });

export const ValidationCodeSchema = z.enum(['E_PARSE', 'E_SCHEMA', 'E_DUP_NODE_ID', 'E_UNKNOWN_DEP', 'E_SELF_DEP', 'E_CYCLE', 'E_NO_ENTRY', 'E_UNREACHABLE', 'E_UNKNOWN_AGENT', 'E_INPUT_NOT_ANCESTOR', 'E_CONTRACT_MISMATCH', 'E_WRITE_CONCURRENCY', 'E_MODE_SHAPE', 'E_LOOP_CONFIG', 'E_GATE_CONFIG', 'W_MULTIPLE_SINKS', 'W_UNUSED_OUTPUT', 'W_REDUNDANT_EDGE', 'W_AGENT_DISABLED']);

export const ValidationIssueSchema = z.strictObject({ "code": ValidationCodeSchema, "severity": z.enum(['error', 'warning']), "message": z.string(), "nodeId": z.string().optional(), "field": z.string().optional(), "cyclePath": z.array(z.string()) });

export const ValidationReportSchema = z.strictObject({ "valid": z.boolean(), "issues": z.array(ValidationIssueSchema), "topoOrder": z.array(z.string()) });

export const WorkflowDocumentSchema = z.strictObject({ "summary": WorkflowSummarySchema, "definition": WorkflowDefinitionSchema, "yaml": z.string(), "validation": ValidationReportSchema });

export const SaveWorkflowRequestSchema = z.strictObject({ "yaml": z.string().optional(), "definition": WorkflowDefinitionSchema.optional(), "baseRevision": z.int().optional() }).refine(value => (value.yaml !== undefined) !== (value.definition !== undefined), 'Provide exactly one of yaml or definition');

export const EdgeRefSchema = z.strictObject({ "from": z.string(), "to": z.string() });

export const InputRebindSchema = z.strictObject({ "nodeId": z.string(), "input": z.string(), "fromBefore": z.string(), "fromAfter": z.string() });

export const UnsatisfiedInputSchema = z.strictObject({ "nodeId": z.string(), "input": z.string(), "acceptedKinds": z.array(ArtifactKindSchema) });

export const DeleteNodeRequestSchema = z.strictObject({ "dryRun": z.boolean(), "rewire": z.enum(['suggested', 'none']), "force": z.boolean().optional(), "baseRevision": z.int() });

export const NodeDeletionPlanSchema = z.strictObject({ "workflowId": z.string(), "nodeId": z.string(), "dryRun": z.boolean(), "applied": z.boolean(), "removedEdges": z.array(EdgeRefSchema), "suggestedEdges": z.array(EdgeRefSchema), "inputRebinds": z.array(InputRebindSchema), "unsatisfiedInputs": z.array(UnsatisfiedInputSchema), "collapsedLoops": z.array(z.string()), "validation": ValidationReportSchema, "revision": z.int() });

export const TaskStateSchema = z.enum(['queued', 'running', 'waiting_approval', 'paused', 'completed', 'failed', 'cancelled']);

export const PauseReasonSchema = z.enum(['user', 'quota_exhausted', 'loop_exhausted', 'loop_stagnation', 'gate', 'daemon_restart', 'error']);

export const NodeStateSchema = z.enum(['pending', 'ready', 'running', 'waiting_approval', 'paused', 'succeeded', 'failed', 'skipped', 'cancelled']);

export const NodeKindSchema = z.enum(['agent', 'debate', 'loop', 'gate', 'command']);

export const HudStatusSchema = z.enum(['working', 'waiting_approval', 'paused', 'quota_alert', 'completed', 'failed', 'idle']);

export const UsageTotalsSchema = z.strictObject({ "inputTokens": z.int(), "outputTokens": z.int(), "cachedInputTokens": z.int(), "reasoningTokens": z.int(), "costUsd": z.number().optional() });

export const TaskSummarySchema = z.strictObject({ "id": z.string(), "title": z.string(), "mode": WorkflowModeSchema, "workflowId": z.string(), "workflowRevision": z.int(), "workspaceId": z.string(), "parentWorkspaceId": z.string().optional(), "state": TaskStateSchema, "pauseReason": PauseReasonSchema.optional(), "hudStatus": HudStatusSchema, "currentNodeIds": z.array(z.string()), "progress": z.strictObject({ "done": z.int(), "total": z.int() }), "usage": UsageTotalsSchema, "createdAt": EpochMsSchema, "updatedAt": EpochMsSchema, "startedAt": EpochMsSchema.optional(), "endedAt": EpochMsSchema.optional() });

export const NodeErrorSchema = z.strictObject({ "code": z.string(), "message": z.string() });

export const NodeRunSummarySchema = z.strictObject({ "taskId": z.string(), "nodeId": z.string(), "runId": z.string(), "kind": NodeKindSchema, "state": NodeStateSchema, "agentId": z.string().optional(), "accountId": z.string().optional(), "model": z.string().optional(), "attempt": z.int(), "iteration": z.int(), "maxIterations": z.int().optional(), "loopId": z.string().optional(), "role": z.enum(['maker', 'checker', 'worker']).optional(), "sessionId": z.string().optional(), "outputArtifactId": z.string().optional(), "checkpointId": z.string().optional(), "error": NodeErrorSchema.optional(), "usage": UsageTotalsSchema, "startedAt": EpochMsSchema.optional(), "endedAt": EpochMsSchema.optional() });

export const TaskDetailSchema = z.strictObject({ "task": TaskSummarySchema, "prompt": z.string(), "nodes": z.array(NodeRunSummarySchema), "branch": z.string().optional(), "baseRef": z.string().optional(), "latestCheckpointId": z.string().optional(), "policy": WorkflowPolicySchema });

export const NodeOverrideSchema = z.strictObject({ "agent": z.string().optional(), "model": z.string().optional(), "reasoningEffort": ReasoningEffortSchema.optional(), "maxIterations": z.int().optional(), "disabled": z.boolean().optional() });

export const AttachmentRefSchema = z.strictObject({ "kind": z.enum(['file', 'url', 'artifact']), "ref": z.string(), "label": z.string().optional() });

export const CreateTaskRequestSchema = z.strictObject({ "title": z.string(), "prompt": z.string(), "workflowId": z.string(), "workspaceId": z.string(), "overrides": z.strictObject({ "nodes": z.record(z.string(), NodeOverrideSchema).optional(), "policy": WorkflowPolicySchema.partial().optional() }).optional(), "parallel": z.strictObject({ "baseRef": z.string().optional(), "branchName": z.string().optional() }).optional(), "queueIfBusy": z.boolean().optional(), "startImmediately": z.boolean().optional(), "attachments": z.array(AttachmentRefSchema) });

export const ResumeTaskRequestSchema = z.strictObject({ "grantIterations": z.int().min(1).max(5).optional(), "fromCheckpointId": z.string().optional(), "skipNodeIds": z.array(z.string()).optional() });

export const MergeRequestSchema = z.strictObject({ "strategy": z.enum(['merge', 'squash', 'rebase']), "targetBranch": z.string().optional(), "deleteWorktree": z.boolean().optional() });

export const MergeResultSchema = z.strictObject({ "ok": z.boolean(), "strategy": z.enum(['merge', 'squash', 'rebase']), "targetBranch": z.string(), "mergedSha": z.string().optional(), "conflicts": z.array(z.string()) });

export const SessionStateSchema = z.enum(['idle', 'running', 'waiting_approval', 'paused', 'closed', 'failed']);

export const MountModeSchema = z.enum(['none', 'read', 'write']);

export const ProvenanceSchema = z.enum(['user', 'quorum', 'agent', 'chatgpt_bridge', 'mcp']);

export const SessionSummarySchema = z.strictObject({ "id": z.string(), "title": z.string(), "agentId": z.string(), "adapter": AdapterKindSchema, "model": z.string(), "accountId": z.string().optional(), "taskId": z.string().optional(), "nodeId": z.string().optional(), "workspaceId": z.string().optional(), "mount": MountModeSchema, "state": SessionStateSchema, "canSteer": z.boolean().optional(), "usage": UsageTotalsSchema, "createdAt": EpochMsSchema, "lastMessageAt": EpochMsSchema.optional() });

export const SessionDetailSchema = z.strictObject({ "session": SessionSummarySchema, "messageCount": z.int(), "lastSeq": z.int() });

export const CreateSessionRequestSchema = z.strictObject({ "agentId": z.string(), "title": z.string().optional(), "workspaceId": z.string().optional(), "mount": MountModeSchema, "model": z.string().optional(), "reasoningEffort": ReasoningEffortSchema.optional(), "accountId": z.string().optional(), "initialMessage": z.string().optional() });

export const SendMessageRequestSchema = z.strictObject({ "text": z.string(), "attachments": z.array(AttachmentRefSchema) });

export const MessageRoleSchema = z.enum(['user', 'assistant', 'system', 'tool']);

export const MessagePartSchema = z.union([z.strictObject({ "type": z.literal('text'), "text": z.string() }), z.strictObject({ "type": z.literal('reasoning'), "text": z.string() }), z.strictObject({ "type": z.literal('tool_call'), "callId": z.string(), "name": z.string(), "argumentsJson": z.string() }), z.strictObject({ "type": z.literal('tool_result'), "callId": z.string(), "ok": z.boolean(), "contentText": z.string() }), z.strictObject({ "type": z.literal('artifact'), "artifactId": z.string(), "kind": ArtifactKindSchema })]);

export const MessageSchema = z.strictObject({ "id": z.string(), "sessionId": z.string(), "seq": z.int(), "role": MessageRoleSchema, "provenance": ProvenanceSchema, "parts": z.array(MessagePartSchema), "usage": UsageTotalsSchema.optional(), "createdAt": EpochMsSchema });

export const WorkspaceKindSchema = z.enum(['repo', 'worktree', 'directory', 'scratch']);

export const BridgeWritePolicySchema = z.enum(['deny', 'read', 'write_with_approval', 'write']);

export const ToolPolicySchema = z.enum(['allow', 'ask', 'deny']);

export const WorkspacePolicySchema = z.strictObject({ "bridge": BridgeWritePolicySchema, "tools": z.record(z.string(), ToolPolicySchema), "allowNetwork": z.boolean(), "protectedPaths": z.array(z.string()) });

export const LockHolderSchema = z.strictObject({ "kind": z.enum(['node_run', 'session', 'user', 'system']), "id": z.string(), "taskId": z.string().optional(), "nodeId": z.string().optional(), "agentId": z.string().optional() });

export const LockStateSchema = z.strictObject({ "held": z.boolean(), "holder": LockHolderSchema.optional(), "acquiredAt": EpochMsSchema.optional(), "waiters": z.int() });

export const WorkspaceSchema = z.strictObject({ "id": z.string(), "name": z.string(), "kind": WorkspaceKindSchema, "path": z.string(), "repoRoot": z.string().optional(), "parentWorkspaceId": z.string().optional(), "branch": z.string().optional(), "headSha": z.string().optional(), "dirty": z.boolean(), "lock": LockStateSchema, "policy": WorkspacePolicySchema, "createdAt": EpochMsSchema, "updatedAt": EpochMsSchema });

export const CreateWorkspaceRequestSchema = z.strictObject({ "name": z.string(), "path": z.string(), "kind": z.enum(['repo', 'directory', 'scratch']), "policy": WorkspacePolicySchema.partial().optional() });

export const UpdateWorkspaceRequestSchema = z.strictObject({ "name": z.string().optional(), "policy": WorkspacePolicySchema.partial().optional() });

export const DiffFileStatusSchema = z.enum(['added', 'modified', 'deleted', 'renamed', 'binary']);

export const DiffFileSummarySchema = z.strictObject({ "path": z.string(), "oldPath": z.string().optional(), "status": DiffFileStatusSchema, "insertions": z.int(), "deletions": z.int() });

export const DiffStatsSchema = z.strictObject({ "files": z.number(), "insertions": z.int(), "deletions": z.int() });

export const WorkspaceDiffSchema = z.strictObject({ "workspaceId": z.string(), "base": z.string(), "head": z.string(), "stats": DiffStatsSchema, "files": z.array(DiffFileSummarySchema), "patch": z.string().optional(), "truncated": z.boolean() });

export const CheckpointSchema = z.strictObject({ "id": z.string(), "workspaceId": z.string(), "taskId": z.string().optional(), "nodeRunId": z.string().optional(), "sha": z.string(), "ref": z.string(), "label": z.string(), "reason": CheckpointReasonSchema, "parentCheckpointId": z.string().optional(), "stats": DiffStatsSchema, "createdAt": EpochMsSchema });

export const CreateTerminalRequestSchema = z.strictObject({ "command": z.array(z.string()).optional(), "cwd": z.string().optional(), "cols": z.int(), "rows": z.int(), "env": z.record(z.string(), z.string()).optional() });

export const TerminalInfoSchema = z.strictObject({ "id": z.string(), "workspaceId": z.string(), "taskId": z.string().optional(), "command": z.array(z.string()), "cols": z.int(), "rows": z.int(), "pty": z.boolean(), "state": z.enum(['running', 'exited']), "exitCode": z.int().optional(), "createdAt": EpochMsSchema });

export const ProviderSchema = z.enum(['openai', 'anthropic', 'google', 'deepseek', 'openrouter', 'custom',
  'gemini', 'copilot', 'cursor', 'antigravity', 'kimi', 'minimax', 'zai', 'vertexai', 'ollama']);

export const AccountKindSchema = z.enum(['official_cli', 'official_api', 'relay']);

export const ApiDialectSchema = z.enum(['openai', 'anthropic', 'gemini']);

export const CliToolSchema = z.enum(['codex', 'claude', 'gemini', 'agy', 'deepseek']);

export const BalanceProbeKindSchema = z.enum(['none', 'openai_billing', 'newapi_user', 'litellm_key', 'openrouter_key', 'deepseek_balance', 'codex_app_server', 'custom_json',
  'gemini_oauth', 'claude_oauth', 'codex_oauth', 'antigravity_local', 'copilot_api', 'cursor_api', 'kimi_api', 'minimax_api', 'zai_api']);

export const BalanceProbeSchema = z.strictObject({ "kind": BalanceProbeKindSchema, "url": z.string().optional(), "remainingPath": z.string().optional(), "totalPath": z.string().optional(), "usedPath": z.string().optional(), "unit": z.enum(['usd', 'cny', 'credits', 'tokens', 'percent']).optional(), "intervalSec": z.int() });

export const QuotaWindowKindSchema = z.enum(['5h', '24h', '7d', '30d', 'rpm', 'tpm', 'billing_period', 'custom']);

export const WindowLimitSchema = z.strictObject({ "window": z.enum(['5h', '24h', '7d', '30d']), "tokens": z.int().optional(), "requests": z.int().optional(), "costUsd": z.number().optional() });

export const AccountHealthSchema = z.enum(['healthy', 'rate_limited', 'exhausted', 'auth_error', 'unknown']);

export const AccountSchema = z.strictObject({ "id": z.string(), "label": z.string(), "provider": ProviderSchema, "kind": AccountKindSchema, "dialect": ApiDialectSchema.optional(), "baseUrl": z.string().optional(), "cliTool": CliToolSchema.optional(), "models": z.array(z.string()), "modelAliases": z.record(z.string(), z.string()), "priority": z.int(), "enabled": z.boolean(), "hasSecret": z.boolean(), "secretHint": z.string().optional(), "balanceProbe": BalanceProbeSchema, "windowLimits": z.array(WindowLimitSchema), "health": AccountHealthSchema, "cooldownUntil": EpochMsSchema.optional(), "createdAt": EpochMsSchema, "updatedAt": EpochMsSchema });

export const CreateAccountRequestSchema = z.strictObject({ "label": z.string(), "provider": ProviderSchema, "kind": AccountKindSchema, "dialect": ApiDialectSchema.optional(), "baseUrl": z.string().optional(), "cliTool": CliToolSchema.optional(), "models": z.array(z.string()), "modelAliases": z.record(z.string(), z.string()).optional(), "priority": z.int().optional(), "secret": z.string().optional(), "balanceProbe": BalanceProbeSchema.optional(), "windowLimits": z.array(WindowLimitSchema).optional() });

export const UpdateAccountRequestSchema = z.strictObject({ "label": z.string().optional(), "dialect": ApiDialectSchema.optional(), "baseUrl": z.string().optional(), "models": z.array(z.string()).optional(), "modelAliases": z.record(z.string(), z.string()).optional(), "priority": z.int().optional(), "enabled": z.boolean().optional(), "secret": z.string().optional(), "balanceProbe": BalanceProbeSchema.optional(), "windowLimits": z.array(WindowLimitSchema).optional() });

export const SeveritySchema = z.enum(['green', 'yellow', 'red', 'gray']);

export const QuotaSourceSchema = z.enum(['balance_api', 'rate_limit_headers', 'cli_status', 'ledger_estimate', 'oauth_api', 'local_probe']);

export const QuotaPaceStatusSchema = z.enum(['behind', 'on_track', 'ahead', 'deficit']);
export const QuotaWindowSchema = z.strictObject({ "window": QuotaWindowKindSchema, "label": z.string().optional(), "usedPercent": z.number().min(0).max(100), "resetAt": EpochMsSchema.optional(), "source": QuotaSourceSchema,
  windowMinutes: z.number().positive().optional(), resetDescription: z.string().optional(), modelId: z.string().optional(), pacePercent: z.number().min(0).max(100).optional(), paceStatus: QuotaPaceStatusSchema.optional() });

export const MoneySchema = z.strictObject({ "amount": z.number(), "currency": z.enum(['USD', 'CNY', 'credits']) });

export const QuotaSnapshotSchema = z.strictObject({ "accountId": z.string(), "provider": ProviderSchema, "label": z.string(), "usedPercent": z.number().min(0).max(100).optional(), "severity": SeveritySchema, "exhausted": z.boolean(), "windows": z.array(QuotaWindowSchema), "balance": MoneySchema.optional(), "burnRate": z.strictObject({ "tokensPerMin": z.number(), "costUsdPerHour": z.number().optional() }).optional(), "projectedExhaustAt": EpochMsSchema.optional(), "primarySource": QuotaSourceSchema, "confidence": z.enum(['exact', 'high', 'estimate']), "sampledAt": EpochMsSchema, "staleAt": EpochMsSchema,
  identity: z.strictObject({ accountEmail: z.string().optional(), organization: z.string().optional(), plan: z.string().optional(), loginMethod: z.string().optional() }).optional(),
  credits: z.strictObject({ remaining: z.number().optional(), limit: z.number().optional(), unit: z.string().optional(), unlimited: z.boolean().optional() }).optional(),
  providerStatus: z.strictObject({ indicator: z.enum(['operational', 'degraded', 'outage', 'unknown']), description: z.string().optional(), updatedAt: EpochMsSchema.optional() }).optional(),
  sourceLabel: z.string().optional(), error: z.string().optional() });

export const AccountTestResultSchema = z.strictObject({ "ok": z.boolean(), "latencyMs": z.int(), "model": z.string().optional(), "errorCode": z.string().optional(), "message": z.string().optional(), "quota": QuotaSnapshotSchema.optional() });

export const QuotaOverviewSchema = z.strictObject({ "items": z.array(QuotaSnapshotSchema), "overall": z.strictObject({ "severity": SeveritySchema, "maxUsedPercent": z.number().min(0).max(100).optional(), "accountId": z.string().optional() }) });

export const QuotaHistoryPointSchema = z.strictObject({ "t": EpochMsSchema, "inputTokens": z.int(), "outputTokens": z.int(), "costUsd": z.number().optional(), "usedPercent": z.number().min(0).max(100).optional() });

export const QuotaHistorySchema = z.strictObject({ "accountId": z.string(), "window": z.enum(['24h', '7d', '30d']), "bucketMs": z.int(), "points": z.array(QuotaHistoryPointSchema) });

export const ApprovalKindSchema = z.enum(['tool_call', 'command', 'file_change', 'gate', 'loop_exhausted', 'quota_resume', 'merge', 'bridge_write']);

export const ApprovalDecisionSchema = z.enum(['allow_once', 'always_allow', 'deny']);

export const ApprovalStateSchema = z.enum(['pending', 'allowed', 'denied', 'expired', 'cancelled']);

export const ApprovalSchema = z.strictObject({ "id": z.string(), "kind": ApprovalKindSchema, "state": ApprovalStateSchema, "risk": RiskSchema, "title": z.string(), "summary": z.string(), "detail": z.string().optional(), "taskId": z.string().optional(), "nodeId": z.string().optional(), "sessionId": z.string().optional(), "workspaceId": z.string().optional(), "agentId": z.string().optional(), "tool": z.string().optional(), "command": z.string().optional(), "files": z.array(z.string()), "provenance": ProvenanceSchema, "allowAlways": z.boolean(), "allowGrantIterations": z.boolean(), "requestedAt": EpochMsSchema, "expiresAt": EpochMsSchema.optional(), "decision": ApprovalDecisionSchema.optional(), "resolvedAt": EpochMsSchema.optional(), "resolvedBy": z.strictObject({ "deviceId": z.string(), "deviceName": z.string() }).optional(), "note": z.string().optional() });

export const ResolveApprovalRequestSchema = z.strictObject({ "decision": ApprovalDecisionSchema, "note": z.string().optional(), "grantIterations": z.int().min(1).max(5).optional(), "idempotencyKey": z.string() });

export const DeviceScopeSchema = z.enum(['full', 'read', 'approve']);

export const DevicePlatformSchema = z.enum(['macos', 'ios', 'watchos']);

export const EndpointSchema = z.strictObject({ "kind": z.enum(['loopback', 'lan', 'tailscale', 'relay']), "url": z.string(), "priority": z.int() });

export const SyncSettingsSchema = z.strictObject({ "lanEnabled": z.boolean(), "tailscaleEnabled": z.boolean(), "relayEnabled": z.boolean(), "relayUrl": z.string().optional(), "daemonName": z.string() });

export const SyncSettingsPatchSchema = SyncSettingsSchema.partial();

export const SyncStatusSchema = z.strictObject({ "daemonId": z.string(), "daemonName": z.string(), "certFingerprint": z.string(), "identityPublicKey": z.string(), "agreementPublicKey": z.string(), "settings": SyncSettingsSchema, "lan": z.strictObject({ "advertising": z.boolean(), "port": z.number(), "addresses": z.array(z.string()) }), "tailscale": z.strictObject({ "detected": z.boolean(), "magicDnsName": z.string().optional(), "ips": z.array(z.string()), "backendState": z.string().optional() }), "relay": z.strictObject({ "connected": z.boolean(), "roomId": z.string().optional(), "lastConnectedAt": EpochMsSchema.optional(), "lastError": z.string().optional() }), "endpoints": z.array(EndpointSchema), "pairedDevices": z.number(), "connectedClients": z.number() });

export const PairingOfferSchema = z.strictObject({ "code": z.string(), "scope": DeviceScopeSchema, "expiresAt": EpochMsSchema, "qrPayload": z.string() });

export const PairRequestSchema = z.strictObject({ "code": z.string(), "method": z.enum(['qr', 'code']), "deviceName": z.string(), "platform": DevicePlatformSchema, "devicePublicKey": z.string(), "deviceAgreementKey": z.string(), "proof": z.string() });

export const DelegateDeviceRequestSchema = z.strictObject({ "deviceName": z.string(), "platform": z.literal('watchos'), "scope": z.enum(['approve', 'read']), "devicePublicKey": z.string(), "deviceAgreementKey": z.string() });

export const PairResponseSchema = z.strictObject({ "deviceId": z.string(), "deviceToken": z.string(), "scope": DeviceScopeSchema, "daemonId": z.string(), "daemonName": z.string(), "certFingerprint": z.string(), "identityPublicKey": z.string(), "agreementPublicKey": z.string(), "endpoints": z.array(EndpointSchema), "relayRoomId": z.string().optional() });

export const DeviceSchema = z.strictObject({ "id": z.string(), "name": z.string(), "platform": DevicePlatformSchema, "scope": DeviceScopeSchema, "createdAt": EpochMsSchema, "lastSeenAt": EpochMsSchema.optional(), "revoked": z.boolean() });

export const ToolDescriptorSchema = z.strictObject({ "name": ToolNameSchema, "description": z.string(), "inputSchema": z.record(z.string(), JsonValueSchema), "writes": z.boolean(), "defaultPolicy": ToolPolicySchema });

export const ToolInvokeRequestSchema = z.strictObject({ "tool": ToolNameSchema, "callId": z.string(), "args": z.record(z.string(), JsonValueSchema), "provenance": ProvenanceSchema, "context": z.strictObject({ "taskId": z.string().optional(), "nodeRunId": z.string().optional(), "sessionId": z.string().optional(), "workspaceId": z.string().optional() }), "timeoutSec": z.int().positive().optional() });

export const ToolInvokeResponseSchema = z.strictObject({ "callId": z.string(), "ok": z.boolean(), "result": JsonValueSchema.optional(), "error": NodeErrorSchema.optional(), "approvalId": z.string().optional() });

export const BridgeMessageSchema = z.strictObject({ "seq": z.int(), "correlationId": z.string(), "direction": z.enum(['to_chatgpt', 'from_chatgpt']), "taskId": z.string().optional(), "nodeId": z.string().optional(), "content": z.string(), "expiresAt": EpochMsSchema, "createdAt": EpochMsSchema });

export const BridgeReplyRequestSchema = z.strictObject({ "correlationId": z.string(), "content": z.string() });

export const ClientFrameSchema = z.union([z.strictObject({ "op": z.literal('subscribe'), "topics": z.array(z.string()), "sinceSeq": z.int().nonnegative().optional() }), z.strictObject({ "op": z.literal('unsubscribe'), "topics": z.array(z.string()) }), z.strictObject({ "op": z.literal('ping'), "nonce": z.string() })]);

export const EventTypeSchema = z.enum(['session.delta', 'task.state', 'workflow.node_transition', 'workspace.diff', 'quota.updated', 'quota.exhausted', 'approval.requested', 'approval.resolved', 'terminal.output']);

export const SessionDeltaPayloadSchema = z.strictObject({ "sessionId": z.string(), "messageId": z.string(), "taskId": z.string().optional(), "nodeId": z.string().optional(), "index": z.int(), "part": z.enum(['text', 'reasoning', 'tool_call', 'tool_result']), "text": z.string().optional(), "toolCall": z.strictObject({ "callId": z.string(), "name": z.string(), "argumentsJsonDelta": z.string().optional() }).optional(), "done": z.boolean(), "usage": UsageTotalsSchema.optional() });

export const TaskStatePayloadSchema = z.strictObject({ "taskId": z.string(), "from": TaskStateSchema, "to": TaskStateSchema, "pauseReason": PauseReasonSchema.optional(), "reason": z.string().optional(), "task": TaskSummarySchema });

export const NodeTransitionPayloadSchema = z.strictObject({ "taskId": z.string(), "workflowId": z.string(), "nodeId": z.string(), "runId": z.string(), "kind": NodeKindSchema, "loopId": z.string().optional(), "role": z.enum(['maker', 'checker', 'worker']).optional(), "iteration": z.int(), "attempt": z.int(), "maxIterations": z.int().optional(), "from": NodeStateSchema, "to": NodeStateSchema, "reason": z.string().optional(), "agentId": z.string().optional(), "accountId": z.string().optional(), "model": z.string().optional(), "artifactId": z.string().optional(), "artifactKind": ArtifactKindSchema.optional(), "checkpointId": z.string().optional(), "error": NodeErrorSchema.optional() });

export const WorkspaceDiffPayloadSchema = z.strictObject({ "workspaceId": z.string(), "taskId": z.string().optional(), "nodeRunId": z.string().optional(), "checkpointId": z.string().optional(), "base": z.string(), "stats": DiffStatsSchema, "files": z.array(DiffFileSummarySchema), "truncated": z.boolean() });

export const ExhaustionSignalSchema = z.enum(['http_402', 'http_429_quota', 'resource_exhausted', 'balance_zero', 'threshold', 'cli_limit_message', 'app_server_rate_limit']);

export const QuotaExhaustedPayloadSchema = z.strictObject({ "accountId": z.string(), "provider": ProviderSchema, "model": z.string().optional(), "signal": ExhaustionSignalSchema, "httpStatus": z.number().optional(), "resetAt": EpochMsSchema.optional(), "action": z.enum(['paused', 'failover', 'none']), "failoverToAccountId": z.string().optional(), "affectedTaskIds": z.array(z.string()), "checkpointIds": z.array(z.string()), "message": z.string() });

export const TerminalOutputPayloadSchema = z.strictObject({ "terminalId": z.string(), "workspaceId": z.string(), "taskId": z.string().optional(), "offset": z.int(), "dataB64": z.string(), "stream": z.enum(['pty', 'stdout', 'stderr']), "gap": z.boolean(), "exitCode": z.int().optional() });

export const EventPayloadsSchema = z.strictObject({ "session.delta": SessionDeltaPayloadSchema, "task.state": TaskStatePayloadSchema, "workflow.node_transition": NodeTransitionPayloadSchema, "workspace.diff": WorkspaceDiffPayloadSchema, "quota.updated": QuotaSnapshotSchema, "quota.exhausted": QuotaExhaustedPayloadSchema, "approval.requested": ApprovalSchema, "approval.resolved": ApprovalSchema, "terminal.output": TerminalOutputPayloadSchema });

export const TaskInputSchema = z.strictObject({ "title": z.string(), "prompt": z.string(), "attachments": z.array(AttachmentRefSchema) });

export const PlanStepSchema = z.strictObject({ "id": z.string(), "title": z.string(), "detail": z.string(), "files": z.array(z.string()), "dependsOn": z.array(z.string()) });

export const AcceptanceCriterionSchema = z.strictObject({ "id": z.string(), "description": z.string(), "verification": z.enum(['test', 'manual', 'visual', 'metric']), "command": z.string().optional() });

export const PlanArtifactSchema = z.strictObject({ "title": z.string(), "summary": z.string(), "goals": z.array(z.string()), "nonGoals": z.array(z.string()), "assumptions": z.array(z.string()), "architecture": z.string(), "steps": z.array(PlanStepSchema).min(1), "risks": z.array(z.strictObject({ "risk": z.string(), "mitigation": z.string(), "severity": RiskSchema })), "acceptanceCriteria": z.array(AcceptanceCriterionSchema).min(1), "filesToTouch": z.array(z.string()), "openQuestions": z.array(z.string()), "status": z.enum(['draft', 'revised', 'approved']), "approvedBy": z.string().optional() }).refine(value => { const ids = new Set(value.steps.map(step => step.id)); return ids.size === value.steps.length && value.steps.every(step => step.dependsOn.every(id => ids.has(id))); }, 'Plan steps must have unique ids and known dependencies');

export const PlanSetSchema = z.strictObject({ "plans": z.array(z.strictObject({ "agentId": z.string(), "plan": PlanArtifactSchema })), "debate": z.array(z.strictObject({ "round": z.int().min(1).max(3), "agentId": z.string(), "critiqueOf": z.string(), "points": z.array(z.string()) })), "consensus": z.array(z.string()), "disagreements": z.array(z.string()) });

export const IssueSeveritySchema = z.enum(['critical', 'major', 'minor', 'nit']);

export const ReviewIssueSchema = z.strictObject({ "id": z.string(), "fingerprint": z.string(), "severity": IssueSeveritySchema, "category": z.enum(['correctness', 'security', 'concurrency', 'performance', 'tests', 'spec_deviation', 'style', 'ux', 'docs']), "file": z.string().optional(), "line": z.int().optional(), "title": z.string(), "detail": z.string(), "suggestion": z.string().optional(), "status": z.enum(['open', 'resolved']) });

export const ReviewVerdictSchema = z.strictObject({ "subject": z.enum(['plan', 'patch', 'acceptance', 'experiment']), "decision": z.enum(['approve', 'request_changes', 'reject']), "summary": z.string(), "issues": z.array(ReviewIssueSchema), "criteriaResults": z.array(z.strictObject({ "criterionId": z.string(), "met": z.boolean(), "evidence": z.string() })), "approvedPlan": PlanArtifactSchema.optional(), "confidence": z.number().min(0).max(1) }).refine(value => value.subject !== 'plan' || value.decision !== 'approve' || value.approvedPlan !== undefined, 'An approved plan is required');

export const VerifyResultSchema = z.strictObject({ "name": z.string(), "command": z.string(), "required": z.boolean(), "exitCode": z.int(), "passed": z.boolean(), "durationMs": z.int(), "outputTail": z.string() });

export const PatchCheckpointSchema = z.strictObject({ "checkpointId": z.string(), "sha": z.string(), "baseCheckpointId": z.string(), "stats": DiffStatsSchema, "files": z.array(DiffFileSummarySchema), "verify": z.array(VerifyResultSchema), "summary": z.string(), "addressedIssueIds": z.array(z.string()), "notes": z.array(z.string()) });

export const ScoresSchema = z.strictObject({ "functional": z.number().min(0).max(10), "aesthetic": z.number().min(0).max(10), "interaction": z.number().min(0).max(10) });

export const TestPolishReportSchema = z.strictObject({ "passed": z.boolean(), "checks": z.array(VerifyResultSchema), "checkpointId": z.string(), "scores": ScoresSchema, "thresholds": ScoresSchema, "defects": z.array(z.strictObject({ "id": z.string(), "area": z.enum(['functional', 'visual', 'interaction', 'performance', 'accessibility']), "severity": IssueSeveritySchema, "description": z.string(), "fixed": z.boolean() })), "fixesApplied": z.array(z.string()), "screenshots": z.array(z.string()) });

export const PaperSchema = z.strictObject({ "id": z.string(), "title": z.string(), "authors": z.array(z.string()), "year": z.int().optional(), "venue": z.string().optional(), "abstract": z.string(), "url": z.string(), "pdfUrl": z.string().optional(), "citationCount": z.int().optional() });

export const LiteratureReviewSchema = z.strictObject({ "query": z.string(), "papers": z.array(PaperSchema), "synthesis": z.string(), "gaps": z.array(z.string()), "bibtex": z.string() });

export const RuntimeSpecSchema = z.strictObject({ "kind": z.enum(['local', 'ssh']), "host": z.string().optional(), "remoteDir": z.string().optional(), "gpus": z.string().optional() });

export const ExperimentSpecSchema = z.strictObject({ "hypothesis": z.string(), "datasets": z.array(z.string()), "baselines": z.array(z.string()), "metrics": z.array(z.strictObject({ "name": z.string(), "goal": z.enum(['max', 'min']), "target": z.number().optional() })), "command": z.string(), "configPath": z.string().optional(), "envLockPath": z.string(), "seeds": z.array(z.int()), "runtime": RuntimeSpecSchema, "budget": z.strictObject({ "maxRuns": z.int(), "maxWallClockMin": z.number() }) });

export const ExperimentRunSchema = z.strictObject({ "runId": z.string(), "status": z.enum(['queued', 'running', 'succeeded', 'failed', 'cancelled']), "commitSha": z.string(), "checkpointId": z.string(), "configHash": z.string(), "seed": z.int(), "runtime": RuntimeSpecSchema, "command": z.string(), "envLock": z.string(), "metrics": z.record(z.string(), z.number()), "logsPath": z.string(), "durationMs": z.int(), "exitCode": z.int().optional() });

export const ExperimentReportSchema = z.strictObject({ "summary": z.string(), "runs": z.array(ExperimentRunSchema), "table": z.array(z.strictObject({ "metric": z.string(), "baseline": z.number().optional(), "result": z.number(), "delta": z.number().optional() })), "reproducibility": z.strictObject({ "commitSha": z.string(), "configHash": z.string(), "seeds": z.array(z.int()), "command": z.string(), "envLock": z.string(), "runtime": RuntimeSpecSchema }), "conclusions": z.array(z.string()), "limitations": z.array(z.string()) });

export const GateDecisionSchema = z.strictObject({ "decision": ApprovalDecisionSchema, "by": z.string().optional(), "note": z.string().optional() });

export const CommandResultSchema = z.strictObject({ "command": z.string(), "exitCode": z.int(), "durationMs": z.int(), "outputTail": z.string() });

export const ArtifactBodiesSchema = z.strictObject({ "task_input": TaskInputSchema, "plan": PlanArtifactSchema, "plan_set": PlanSetSchema, "review_verdict": ReviewVerdictSchema, "patch_checkpoint": PatchCheckpointSchema, "test_polish_report": TestPolishReportSchema, "literature_review": LiteratureReviewSchema, "experiment_spec": ExperimentSpecSchema, "experiment_run": ExperimentRunSchema, "experiment_report": ExperimentReportSchema, "gate_decision": GateDecisionSchema, "command_result": CommandResultSchema, "text": z.strictObject({ "text": z.string() }) });

export const EventFrameSchema = z.strictObject({ op: z.literal('event'), v: z.literal(1), id: z.string(), seq: z.int().positive().optional(), type: EventTypeSchema, topic: z.string(), ts: EpochMsSchema, volatile: z.boolean(), payload: z.json() }).superRefine((event, ctx) => { const volatile = event.type === 'session.delta' || event.type === 'terminal.output'; if (event.volatile !== volatile || event.volatile === (event.seq !== undefined)) ctx.addIssue({ code: 'custom', message: 'Event durability does not match its type or sequence' }); const checked = EventPayloadsSchema.shape[event.type].safeParse(event.payload); if (!checked.success) for (const issue of checked.error.issues) ctx.addIssue({ code: 'custom', message: issue.message, path: ['payload', ...issue.path] }); });

export const ServerFrameSchema = z.union([z.strictObject({ op: z.literal('hello'), protocolVersion: z.literal(1), daemonId: z.string(), serverTime: EpochMsSchema, lastSeq: z.int().nonnegative(), oldestSeq: z.int().nonnegative(), scope: z.union([DeviceScopeSchema, z.enum(['mcp', 'bridge'])]) }), z.strictObject({ op: z.literal('replay_done'), lastSeq: z.int().nonnegative() }), z.strictObject({ op: z.literal('pong'), nonce: z.string(), serverTime: EpochMsSchema }), z.strictObject({ op: z.literal('resync_required'), reason: z.enum(['since_too_old', 'buffer_overflow']), lastSeq: z.int().nonnegative() }), z.strictObject({ op: z.literal('error'), code: ErrorCodeSchema, message: z.string() }), EventFrameSchema]);

export const ArtifactSchema = z.strictObject({ id: z.string(), kind: ArtifactKindSchema, schemaVersion: z.literal(1), taskId: z.string(), nodeId: z.string(), runId: z.string(), iteration: z.int().positive(), producedBy: z.strictObject({ agentId: z.string().optional(), model: z.string().optional(), accountId: z.string().optional(), engine: z.boolean() }), supersededBy: z.string().optional(), sha256: z.string(), createdAt: EpochMsSchema, body: z.json() }).superRefine((artifact, ctx) => { const result = ArtifactBodiesSchema.shape[artifact.kind].safeParse(artifact.body); if (!result.success) for (const issue of result.error.issues) ctx.addIssue({ code: 'custom', path: ['body', ...issue.path], message: issue.message }); });
