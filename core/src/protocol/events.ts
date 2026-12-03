import type { EpochMs, DeviceScope, ErrorCode, Approval, QuotaSnapshot, UsageTotals, TaskState, PauseReason, TaskSummary, NodeKind, NodeState, NodeError, DiffStats, DiffFileSummary, Provider } from './models.ts';
import type { ArtifactKind } from './workflow.ts';

// core/src/protocol/events.ts
export type ClientFrame =
  | { op: 'subscribe'; topics: string[]; sinceSeq?: number }
  | { op: 'unsubscribe'; topics: string[] }
  | { op: 'ping'; nonce: string };

export type ServerFrame =
  | { op: 'hello'; protocolVersion: 1; daemonId: string; serverTime: EpochMs; lastSeq: number; oldestSeq: number; scope: DeviceScope | 'mcp' | 'bridge' }
  | { op: 'replay_done'; lastSeq: number }
  | { op: 'pong'; nonce: string; serverTime: EpochMs }
  | { op: 'resync_required'; reason: 'since_too_old' | 'buffer_overflow'; lastSeq: number }
  | { op: 'error'; code: ErrorCode; message: string }
  | EventFrame;

export type EventType =
  | 'session.delta' | 'task.state' | 'workflow.node_transition' | 'workspace.diff'
  | 'quota.updated' | 'quota.exhausted' | 'approval.requested' | 'approval.resolved' | 'terminal.output';

export interface EventPayloads {
  'session.delta': SessionDeltaPayload;
  'task.state': TaskStatePayload;
  'workflow.node_transition': NodeTransitionPayload;
  'workspace.diff': WorkspaceDiffPayload;
  'quota.updated': QuotaSnapshot;
  'quota.exhausted': QuotaExhaustedPayload;
  'approval.requested': Approval;
  'approval.resolved': Approval;
  'terminal.output': TerminalOutputPayload;
}

/** THE event envelope. `seq` is present iff the event is durable (volatile === false). */
export type EventFrame<T extends EventType = EventType> = T extends EventType ? {
  op: 'event';
  v: 1;
  id: string;            // "evt_<ULID>" — unique, also for volatile events
  seq?: number;          // global, strictly increasing across durable events; omitted for volatile
  type: T;
  topic: string;         // see topic table
  ts: EpochMs;
  volatile: boolean;
  payload: EventPayloads[T];
} : never;

export interface SessionDeltaPayload {
  sessionId: string; messageId: string; taskId?: string; nodeId?: string;
  index: number;               // 0-based chunk counter per messageId, gapless
  part: 'text' | 'reasoning' | 'tool_call' | 'tool_result';
  text?: string;               // appended text for text/reasoning; contentText chunk for tool_result
  toolCall?: { callId: string; name: string; argumentsJsonDelta?: string };
  done: boolean;               // true on the final chunk; the full Message is then fetchable via REST
  usage?: UsageTotals;         // only when done
}
export interface TaskStatePayload { taskId: string; from: TaskState; to: TaskState; pauseReason?: PauseReason; reason?: string; task: TaskSummary }
export interface NodeTransitionPayload {
  taskId: string; workflowId: string; nodeId: string; runId: string; kind: NodeKind;
  loopId?: string; role?: 'maker' | 'checker' | 'worker'; iteration: number; attempt: number; maxIterations?: number;
  from: NodeState; to: NodeState; reason?: string;
  agentId?: string; accountId?: string; model?: string;
  artifactId?: string; artifactKind?: ArtifactKind; checkpointId?: string; error?: NodeError;
}
export interface WorkspaceDiffPayload {
  workspaceId: string; taskId?: string; nodeRunId?: string; checkpointId?: string;
  base: string; stats: DiffStats; files: DiffFileSummary[] /* ≤ 200 */; truncated: boolean;
}
export type ExhaustionSignal = 'http_402' | 'http_429_quota' | 'resource_exhausted' | 'balance_zero' | 'threshold' | 'cli_limit_message' | 'app_server_rate_limit';
export interface QuotaExhaustedPayload {
  accountId: string; provider: Provider; model?: string; signal: ExhaustionSignal; httpStatus?: number;
  resetAt?: EpochMs; action: 'paused' | 'failover' | 'none';
  failoverToAccountId?: string; affectedTaskIds: string[]; checkpointIds: string[]; message: string;
}
export interface TerminalOutputPayload {
  terminalId: string; workspaceId: string; taskId?: string;
  offset: number;              // byte offset of the first byte of dataB64 within the terminal stream
  dataB64: string; stream: 'pty' | 'stdout' | 'stderr';
  gap: boolean;                // true if bytes before `offset` were dropped for this socket (refetch scrollback)
  exitCode?: number;           // present on the final frame
}
