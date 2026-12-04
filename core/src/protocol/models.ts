import type { WorkflowDefinition, WorkflowPolicy, ArtifactKind, ToolName } from './workflow.ts';

// ───────────── 2.5.1 Common ─────────────
export const PROTOCOL_VERSION = 1 as const;
export type EpochMs = number;           // Int64 in Swift
export type JsonValue = null | boolean | number | string | JsonValue[] | { [k: string]: JsonValue };

export type ErrorCode =
  | 'bad_request' | 'unauthorized' | 'forbidden' | 'not_found' | 'conflict'
  | 'precondition_failed' | 'payload_too_large' | 'validation_failed' | 'lock_held'
  | 'quota_exhausted' | 'rate_limited' | 'internal' | 'unavailable';
export interface ApiErrorBody { error: { code: ErrorCode; message: string; details?: { [k: string]: JsonValue } } }
export interface Page<T> { items: T[]; nextCursor?: string }

export type Capability = 'pty' | 'worktree' | 'bonjour' | 'tailscale' | 'relay' | 'bridge' | 'gh' | 'ssh';
export interface Health {
  status: 'ok' | 'degraded' | 'starting';
  protocolVersion: 1;
  version: string;            // core/package.json version
  daemonId: string;           // stable: sha256(identityPublicKey) hex, first 16 chars
  daemonName: string;         // e.g. "Quorum on MacBook-Pro"
  startedAt: EpochMs;
  uptimeMs: number;
  capabilities: Capability[];
  degradedReasons: string[];  // e.g. ["keychain_locked", "git_missing"]
}

// ───────────── 2.5.2 Agents ─────────────
export type AdapterKind =
  | 'codex_app_server' | 'claude_cli' | 'agy_cli' | 'gemini_cli' | 'deepseek_cli'
  | 'openai_api' | 'anthropic_api' | 'gemini_api' | 'chatgpt_bridge';
export type ReasoningEffort = 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max';
export interface AgentProfile {
  id: string;                   // "gemini" | "claude" | "chatgpt" | "codex" | "deepseek" | "agy" | user-defined
  displayName: string;
  adapter: AdapterKind;
  model: string;                // exact model id; NEVER silently substituted (D7)
  reasoningEffort?: ReasoningEffort;
  accountPool: string[];        // ordered accountIds; [] = adapter's ambient login
  fallbackAdapters: AdapterKind[]; // used ONLY when the primary adapter binary is missing; same model required
  enabled: boolean;
}

// ───────────── 2.5.3 Workflows (definition types in §3.2) ─────────────
export type WorkflowMode = 'single' | 'serial_shared' | 'parallel_worktree';
export interface WorkflowSummary {
  id: string; name: string; description: string; mode: WorkflowMode;
  builtin: boolean; revision: number; nodeCount: number; valid: boolean; updatedAt: EpochMs;
}
export interface WorkflowDocument {
  summary: WorkflowSummary;
  definition: WorkflowDefinition;   // §3.2
  yaml: string;                      // canonical re-serialization (stable key order)
  validation: ValidationReport;
}
export interface SaveWorkflowRequest { yaml?: string; definition?: WorkflowDefinition; baseRevision?: number } // exactly one of yaml|definition

export type ValidationCode =
  | 'E_PARSE' | 'E_SCHEMA' | 'E_DUP_NODE_ID' | 'E_UNKNOWN_DEP' | 'E_SELF_DEP' | 'E_CYCLE'
  | 'E_NO_ENTRY' | 'E_UNREACHABLE' | 'E_UNKNOWN_AGENT' | 'E_INPUT_NOT_ANCESTOR'
  | 'E_CONTRACT_MISMATCH' | 'E_WRITE_CONCURRENCY' | 'E_MODE_SHAPE' | 'E_LOOP_CONFIG'
  | 'E_GATE_CONFIG' | 'W_MULTIPLE_SINKS' | 'W_UNUSED_OUTPUT' | 'W_REDUNDANT_EDGE' | 'W_AGENT_DISABLED';
export interface ValidationIssue {
  code: ValidationCode; severity: 'error' | 'warning'; message: string;
  nodeId?: string; field?: string;  // e.g. "inputs.plan.from"
  cyclePath: string[];             // non-empty only for E_CYCLE: ["a","b","c","a"]
}
export interface ValidationReport { valid: boolean; issues: ValidationIssue[]; topoOrder: string[] } // topoOrder [] if invalid

export interface EdgeRef { from: string; to: string }
export interface InputRebind { nodeId: string; input: string; fromBefore: string; fromAfter: string }
export interface UnsatisfiedInput { nodeId: string; input: string; acceptedKinds: ArtifactKind[] }
export interface DeleteNodeRequest { dryRun: boolean; rewire: 'suggested' | 'none'; force?: boolean; baseRevision: number }
export interface NodeDeletionPlan {
  workflowId: string; nodeId: string; dryRun: boolean; applied: boolean;
  removedEdges: EdgeRef[]; suggestedEdges: EdgeRef[]; inputRebinds: InputRebind[];
  unsatisfiedInputs: UnsatisfiedInput[]; collapsedLoops: string[]; // loop node ids converted to plain agent nodes
  validation: ValidationReport;     // validation of the workflow AFTER the plan
  revision: number;                 // new revision if applied, else current
}

// ───────────── 2.5.4 Tasks & node runs ─────────────
export type TaskState = 'queued' | 'running' | 'waiting_approval' | 'paused' | 'completed' | 'failed' | 'cancelled';
export type PauseReason = 'user' | 'quota_exhausted' | 'loop_exhausted' | 'loop_stagnation' | 'gate' | 'daemon_restart' | 'error';
export type NodeState = 'pending' | 'ready' | 'running' | 'waiting_approval' | 'paused' | 'succeeded' | 'failed' | 'skipped' | 'cancelled';
export type NodeKind = 'agent' | 'debate' | 'loop' | 'gate' | 'command';
export type HudStatus = 'working' | 'waiting_approval' | 'paused' | 'quota_alert' | 'completed' | 'failed' | 'idle';
export interface UsageTotals { inputTokens: number; outputTokens: number; cachedInputTokens: number; reasoningTokens: number; costUsd?: number }
export interface TaskSummary {
  id: string; title: string; mode: WorkflowMode; workflowId: string; workflowRevision: number;
  workspaceId: string; parentWorkspaceId?: string;   // parallel_worktree: repo workspace the worktree came from
  state: TaskState; pauseReason?: PauseReason; hudStatus: HudStatus;
  currentNodeIds: string[]; progress: { done: number; total: number };
  usage: UsageTotals; createdAt: EpochMs; updatedAt: EpochMs; startedAt?: EpochMs; endedAt?: EpochMs;
}
export interface NodeError { code: string; message: string }
export interface NodeRunSummary {
  taskId: string; nodeId: string; runId: string; kind: NodeKind; state: NodeState;
  agentId?: string; accountId?: string; model?: string;
  attempt: number;            // 1-based retry counter within the same iteration
  iteration: number;          // 1-based loop iteration (1 for non-loop nodes)
  maxIterations?: number; loopId?: string; role?: 'maker' | 'checker' | 'worker';
  sessionId?: string; outputArtifactId?: string; checkpointId?: string;
  error?: NodeError; usage: UsageTotals; startedAt?: EpochMs; endedAt?: EpochMs;
}
export interface TaskDetail {
  task: TaskSummary; prompt: string;
  nodes: NodeRunSummary[];    // latest run per (nodeId, role) in topo order; history via artifacts
  branch?: string; baseRef?: string; latestCheckpointId?: string;
  policy: WorkflowPolicy;     // effective policy (§3.2)
}
export interface NodeOverride { agent?: string; model?: string; reasoningEffort?: ReasoningEffort; maxIterations?: number; disabled?: boolean }
export interface CreateTaskRequest {
  title: string; prompt: string; workflowId: string; workspaceId: string;
  overrides?: { nodes?: { [nodeId: string]: NodeOverride }; policy?: Partial<WorkflowPolicy> };
  parallel?: { baseRef?: string; branchName?: string }; // parallel_worktree only
  queueIfBusy?: boolean;     // default true
  startImmediately?: boolean; // default true; false ⇒ state 'queued' until /resume
  attachments: AttachmentRef[];
}
export interface AttachmentRef { kind: 'file' | 'url' | 'artifact'; ref: string; label?: string }
export interface ResumeTaskRequest { grantIterations?: number; fromCheckpointId?: string; skipNodeIds?: string[] }
export interface MergeRequest { strategy: 'merge' | 'squash' | 'rebase'; targetBranch?: string; deleteWorktree?: boolean }
export interface MergeResult { ok: boolean; strategy: 'merge' | 'squash' | 'rebase'; targetBranch: string; mergedSha?: string; conflicts: string[] }

// ───────────── 2.5.5 Sessions & messages ─────────────
export type SessionState = 'idle' | 'running' | 'waiting_approval' | 'paused' | 'closed' | 'failed';
export type MountMode = 'none' | 'read' | 'write';
export type Provenance = 'user' | 'quorum' | 'agent' | 'chatgpt_bridge' | 'mcp';
export interface SessionSummary {
  id: string; title: string; agentId: string; adapter: AdapterKind; model: string;
  accountId?: string; taskId?: string; nodeId?: string; workspaceId?: string; mount: MountMode;
  state: SessionState; canSteer?: boolean; usage: UsageTotals; createdAt: EpochMs; lastMessageAt?: EpochMs;
}
export interface SessionDetail { session: SessionSummary; messageCount: number; lastSeq: number }
export interface CreateSessionRequest {
  agentId: string; title?: string; workspaceId?: string; mount: MountMode;
  model?: string; reasoningEffort?: ReasoningEffort; accountId?: string; initialMessage?: string;
}
export interface SendMessageRequest { text: string; attachments: AttachmentRef[] }
export type MessageRole = 'user' | 'assistant' | 'system' | 'tool';
export type MessagePart =
  | { type: 'text'; text: string }
  | { type: 'reasoning'; text: string }
  | { type: 'tool_call'; callId: string; name: string; argumentsJson: string }
  | { type: 'tool_result'; callId: string; ok: boolean; contentText: string }
  | { type: 'artifact'; artifactId: string; kind: ArtifactKind };
export interface Message {
  id: string; sessionId: string; seq: number; // per-session, 1-based, gapless
  role: MessageRole; provenance: Provenance; parts: MessagePart[]; usage?: UsageTotals; createdAt: EpochMs;
}

// ───────────── 2.5.6 Workspaces, diffs, checkpoints, terminals ─────────────
export type WorkspaceKind = 'repo' | 'worktree' | 'directory' | 'scratch';
export type BridgeWritePolicy = 'deny' | 'read' | 'write_with_approval' | 'write';
export type ToolPolicy = 'allow' | 'ask' | 'deny';
export interface WorkspacePolicy {
  bridge: BridgeWritePolicy;                         // default 'read'
  tools: { [tool: string]: ToolPolicy };             // overrides of §4.3 defaults
  allowNetwork: boolean;                             // default true
  protectedPaths: string[];                          // globs never writable by agents, default [".git/**", ".quorum/**", ".env*"]
}
export interface LockHolder { kind: 'node_run' | 'session' | 'user' | 'system'; id: string; taskId?: string; nodeId?: string; agentId?: string }
export interface LockState { held: boolean; holder?: LockHolder; acquiredAt?: EpochMs; waiters: number }
export interface Workspace {
  id: string; name: string; kind: WorkspaceKind; path: string;
  repoRoot?: string; parentWorkspaceId?: string; branch?: string; headSha?: string;
  dirty: boolean; lock: LockState; policy: WorkspacePolicy; createdAt: EpochMs; updatedAt: EpochMs;
}
export interface CreateWorkspaceRequest { name: string; path: string; kind: 'repo' | 'directory' | 'scratch'; policy?: Partial<WorkspacePolicy> }
export interface UpdateWorkspaceRequest { name?: string; policy?: Partial<WorkspacePolicy> }
export type DiffFileStatus = 'added' | 'modified' | 'deleted' | 'renamed' | 'binary';
export interface DiffFileSummary { path: string; oldPath?: string; status: DiffFileStatus; insertions: number; deletions: number }
export interface DiffStats { files: number; insertions: number; deletions: number }
export interface WorkspaceDiff {
  workspaceId: string; base: string /* resolved sha */; head: string /* sha or "worktree" */;
  stats: DiffStats; files: DiffFileSummary[]; patch?: string /* unified, only format=patch */; truncated: boolean;
}
export type CheckpointReason = 'task_start' | 'lock_transfer' | 'node_succeeded' | 'loop_iteration' | 'quota_pause' | 'manual' | 'pre_rollback' | 'daemon_restart';
export interface Checkpoint {
  id: string; workspaceId: string; taskId?: string; nodeRunId?: string;
  sha: string; ref: string /* refs/quorum/checkpoints/<taskId|_>/<ckptId> */; label: string;
  reason: CheckpointReason; parentCheckpointId?: string; stats: DiffStats /* vs parent */; createdAt: EpochMs;
}
export interface CreateTerminalRequest { command?: string[] /* default [$SHELL, "-l"] */; cwd?: string /* relative to workspace */; cols: number; rows: number; env?: { [k: string]: string } }
export interface TerminalInfo {
  id: string; workspaceId: string; taskId?: string; command: string[]; cols: number; rows: number;
  pty: boolean; state: 'running' | 'exited'; exitCode?: number; createdAt: EpochMs;
}

// ───────────── 2.5.7 Accounts ─────────────
export type Provider = 'openai' | 'anthropic' | 'google' | 'deepseek' | 'openrouter' | 'custom'
  | 'gemini' | 'copilot' | 'cursor' | 'antigravity' | 'kimi' | 'minimax' | 'zai' | 'vertexai' | 'ollama';
export type AccountKind = 'official_cli' | 'official_api' | 'relay';
export type ApiDialect = 'openai' | 'anthropic' | 'gemini';
export type CliTool = 'codex' | 'claude' | 'gemini' | 'agy' | 'deepseek';
export type BalanceProbeKind = 'none' | 'openai_billing' | 'newapi_user' | 'litellm_key' | 'openrouter_key' | 'deepseek_balance' | 'codex_app_server' | 'custom_json'
  | 'gemini_oauth' | 'claude_oauth' | 'codex_oauth' | 'antigravity_local' | 'copilot_api' | 'cursor_api' | 'kimi_api' | 'minimax_api' | 'zai_api';
export interface BalanceProbe {
  kind: BalanceProbeKind;
  url?: string;                         // custom_json, or override of default path
  remainingPath?: string; totalPath?: string; usedPath?: string; // dot-paths into JSON, custom_json only
  unit?: 'usd' | 'cny' | 'credits' | 'tokens' | 'percent';
  intervalSec: number;                  // default 300, min 60
}
export type QuotaWindowKind = '5h' | '24h' | '7d' | '30d' | 'rpm' | 'tpm' | 'billing_period' | 'custom';
export interface WindowLimit { window: '5h' | '24h' | '7d' | '30d'; tokens?: number; requests?: number; costUsd?: number }
export type AccountHealth = 'healthy' | 'rate_limited' | 'exhausted' | 'auth_error' | 'unknown';
export interface Account {
  id: string; label: string; provider: Provider; kind: AccountKind;
  dialect?: ApiDialect; baseUrl?: string; cliTool?: CliTool;
  models: string[]; modelAliases: { [alias: string]: string }; // alias → upstream model id (relay)
  priority: number; enabled: boolean;
  hasSecret: boolean; secretHint?: string;   // "…a1b2" (last 4), never the secret
  balanceProbe: BalanceProbe; windowLimits: WindowLimit[];
  health: AccountHealth; cooldownUntil?: EpochMs; createdAt: EpochMs; updatedAt: EpochMs;
}
export interface CreateAccountRequest {
  label: string; provider: Provider; kind: AccountKind; dialect?: ApiDialect; baseUrl?: string; cliTool?: CliTool;
  models: string[]; modelAliases?: { [alias: string]: string }; priority?: number;
  secret?: string;            // WRITE-ONLY. Moved to Keychain before the 201 is sent; never logged, never echoed.
  balanceProbe?: BalanceProbe; windowLimits?: WindowLimit[];
}
export interface UpdateAccountRequest {
  label?: string; dialect?: ApiDialect; baseUrl?: string; models?: string[]; modelAliases?: { [alias: string]: string };
  priority?: number; enabled?: boolean; secret?: string; balanceProbe?: BalanceProbe; windowLimits?: WindowLimit[];
}
export interface AccountTestResult { ok: boolean; latencyMs: number; model?: string; errorCode?: string; message?: string; quota?: QuotaSnapshot }

// ───────────── 2.5.8 Quotas ─────────────
export type Severity = 'green' | 'yellow' | 'red' | 'gray';
export type QuotaSource = 'balance_api' | 'rate_limit_headers' | 'cli_status' | 'ledger_estimate' | 'oauth_api' | 'local_probe';
export type QuotaPaceStatus = 'behind' | 'on_track' | 'ahead' | 'deficit';
export interface QuotaWindow {
  window: QuotaWindowKind; label?: string; usedPercent: number; resetAt?: EpochMs; source: QuotaSource;
  windowMinutes?: number | undefined; resetDescription?: string; modelId?: string | undefined; pacePercent?: number; paceStatus?: QuotaPaceStatus;
}
export interface Money { amount: number; currency: 'USD' | 'CNY' | 'credits' }
export interface QuotaSnapshot {
  accountId: string; provider: Provider; label: string;
  usedPercent?: number;          // max over windows; omitted if unknown
  severity: Severity; exhausted: boolean;
  windows: QuotaWindow[]; balance?: Money;
  burnRate?: { tokensPerMin: number; costUsdPerHour?: number };
  projectedExhaustAt?: EpochMs;
  primarySource: QuotaSource; confidence: 'exact' | 'high' | 'estimate';
  sampledAt: EpochMs; staleAt: EpochMs;
  identity?: { accountEmail?: string | undefined; organization?: string | undefined; plan?: string | undefined; loginMethod?: string | undefined } | undefined;
  credits?: { remaining?: number | undefined; limit?: number | undefined; unit?: string | undefined; unlimited?: boolean | undefined } | undefined;
  providerStatus?: { indicator: 'operational' | 'degraded' | 'outage' | 'unknown'; description?: string; updatedAt?: EpochMs };
  sourceLabel?: string;
  error?: string;
}
export interface QuotaOverview { items: QuotaSnapshot[]; overall: { severity: Severity; maxUsedPercent?: number; accountId?: string } }
export interface QuotaHistoryPoint { t: EpochMs; inputTokens: number; outputTokens: number; costUsd?: number; usedPercent?: number }
export interface QuotaHistory { accountId: string; window: '24h' | '7d' | '30d'; bucketMs: number; points: QuotaHistoryPoint[] }

// ───────────── 2.5.9 Approvals ─────────────
export type ApprovalKind = 'tool_call' | 'command' | 'file_change' | 'gate' | 'loop_exhausted' | 'quota_resume' | 'merge' | 'bridge_write';
export type ApprovalDecision = 'allow_once' | 'always_allow' | 'deny';
export type ApprovalState = 'pending' | 'allowed' | 'denied' | 'expired' | 'cancelled';
export type Risk = 'low' | 'medium' | 'high';
export interface Approval {
  id: string; kind: ApprovalKind; state: ApprovalState; risk: Risk;
  title: string;               // ≤ 60 chars (Watch headline)
  summary: string;             // ≤ 140 chars (Watch body)
  detail?: string;             // markdown, phone/mac only
  taskId?: string; nodeId?: string; sessionId?: string; workspaceId?: string; agentId?: string;
  tool?: string; command?: string; files: string[];
  provenance: Provenance;
  allowAlways: boolean;        // whether 'always_allow' is offered
  allowGrantIterations: boolean; // loop_exhausted only
  requestedAt: EpochMs; expiresAt?: EpochMs;
  decision?: ApprovalDecision; resolvedAt?: EpochMs; resolvedBy?: { deviceId: string; deviceName: string }; note?: string;
}
export interface ResolveApprovalRequest { decision: ApprovalDecision; note?: string; grantIterations?: number /* 1..5 */; idempotencyKey: string }

// ───────────── 2.5.10 Sync & devices ─────────────
export type DeviceScope = 'full' | 'read' | 'approve';
export type DevicePlatform = 'macos' | 'ios' | 'watchos';
export interface Endpoint { kind: 'loopback' | 'lan' | 'tailscale' | 'relay'; url: string; priority: number }
export interface SyncSettings { lanEnabled: boolean; tailscaleEnabled: boolean; relayEnabled: boolean; relayUrl?: string; daemonName: string }
export type SyncSettingsPatch = Partial<SyncSettings>;
export interface SyncStatus {
  daemonId: string; daemonName: string;
  certFingerprint: string;       // lowercase hex SHA-256 of leaf cert DER, no colons
  identityPublicKey: string;     // base64url Ed25519 (raw 32 bytes)
  agreementPublicKey: string;    // base64url X25519 (raw 32 bytes)
  settings: SyncSettings;
  lan: { advertising: boolean; port: number; addresses: string[] };
  tailscale: { detected: boolean; magicDnsName?: string; ips: string[]; backendState?: string };
  relay: { connected: boolean; roomId?: string; lastConnectedAt?: EpochMs; lastError?: string };
  endpoints: Endpoint[]; pairedDevices: number; connectedClients: number;
}
export interface PairingOffer { code: string /* 6 digits */; scope: DeviceScope; expiresAt: EpochMs; qrPayload: string }
export interface PairRequest {
  code: string; method: 'qr' | 'code'; deviceName: string; platform: DevicePlatform;
  devicePublicKey: string;      // base64url Ed25519
  deviceAgreementKey: string;   // base64url X25519
  proof: string;                // base64url HMAC-SHA256 bound to the TLS cert fingerprint seen (§6.2)
}
export interface DelegateDeviceRequest { deviceName: string; platform: 'watchos'; scope: 'approve' | 'read'; devicePublicKey: string; deviceAgreementKey: string }
export interface PairResponse {
  deviceId: string; deviceToken: string; scope: DeviceScope;
  daemonId: string; daemonName: string; certFingerprint: string;
  identityPublicKey: string; agreementPublicKey: string; endpoints: Endpoint[]; relayRoomId?: string;
}
export interface Device { id: string; name: string; platform: DevicePlatform; scope: DeviceScope; createdAt: EpochMs; lastSeenAt?: EpochMs; revoked: boolean }

// ───────────── 2.5.11 Tools & bridge (§4) ─────────────
export interface ToolDescriptor { name: ToolName; description: string; inputSchema: { [k: string]: JsonValue } /* JSON Schema */; writes: boolean; defaultPolicy: ToolPolicy }
export interface ToolInvokeRequest {
  tool: ToolName; callId: string; args: { [k: string]: JsonValue }; provenance: Provenance;
  context: { taskId?: string; nodeRunId?: string; sessionId?: string; workspaceId?: string };
  timeoutSec?: number;          // default 600, max 3600
}
export interface ToolInvokeResponse { callId: string; ok: boolean; result?: JsonValue; error?: NodeError; approvalId?: string }
export interface BridgeMessage {
  seq: number; correlationId: string; direction: 'to_chatgpt' | 'from_chatgpt';
  taskId?: string; nodeId?: string; content: string /* provenance-tagged, §4.4 */; expiresAt: EpochMs; createdAt: EpochMs;
}
export interface BridgeReplyRequest { correlationId: string; content: string }
