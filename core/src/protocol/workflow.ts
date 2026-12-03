import type { WorkflowMode, ReasoningEffort, CheckpointReason, Risk } from './models.ts';

export type ArtifactKind =
  | 'task_input' | 'plan' | 'plan_set' | 'review_verdict' | 'patch_checkpoint' | 'test_polish_report'
  | 'literature_review' | 'experiment_spec' | 'experiment_run' | 'experiment_report'
  | 'gate_decision' | 'command_result' | 'text';
export type Access = 'none' | 'read' | 'write';
export type ToolName =
  | 'quorum_run_codex' | 'quorum_inspect_diff' | 'quorum_create_checkpoint' | 'quorum_request_approval'
  | 'quorum_search_papers' | 'quorum_run_experiment' | 'quorum_experiment_status'
  | 'quorum_bridge_inbox' | 'quorum_bridge_reply';

export interface WorkflowDefinition {
  schemaVersion: 1;
  id: string; name: string; description: string;
  mode: WorkflowMode;
  policy: WorkflowPolicy;                        // every field has a default; YAML may give a subset
  agents: { [alias: string]: AgentBinding };     // node.agent refers to an alias
  nodes: WorkflowNode[];                         // declaration order = tie-break order
  ui?: { positions: { [nodeId: string]: { x: number; y: number } } }; // canvas only; ignored by engine
}
export interface AgentBinding { profile: string; model?: string; reasoningEffort?: ReasoningEffort; accountPool?: string[] }

export interface WorkflowPolicy {
  pauseOnQuotaExhausted: boolean;   // default true  (strict guardrail, §3.10)
  pauseScope: 'task' | 'global';    // default 'global': pause every running task on exhaustion
  autoResumeOnReset: boolean;       // default false
  failover: 'none' | 'same_model_pool'; // default 'same_model_pool'; only used if pauseOnQuotaExhausted=false
  quotaPreemptPercent: number;      // default 98: usedPercent ≥ this counts as exhausted before a node starts
  checkpointOn: CheckpointReason[]; // default ['task_start','lock_transfer','node_succeeded','loop_iteration','quota_pause']
  maxParallelReaders: number;       // default 4
  maxParallelTasks: number;         // default 4 (parallel_worktree, per repo)
  nodeTimeoutSec: number;           // default 3600
  maxTotalAgentRuns: number;        // default 40
  schemaRepairAttempts: number;     // default 2
  humanGateOnLoopExhausted: boolean;// default true
  requireApprovalFor: ('shell' | 'network' | 'git_push' | 'merge' | 'write_outside_workspace')[]; // default ['git_push','merge','write_outside_workspace']
}

export interface InputBinding {
  from: string;            // "$task" | "<nodeId>" | "<loopId>.<maker|checker|worker>"
  kinds: ArtifactKind[];   // accepted kinds (contract)
  optional?: boolean;      // default false
  select?: 'latest' | 'all'; // default 'latest' (all = every iteration's artifact, oldest first)
}
export interface VerifyStep { name: string; run: string; required: boolean; timeoutSec?: number } // run via /bin/zsh -lc in node cwd

interface NodeBase {
  id: string; title?: string;
  needs: string[];                              // ordering + data dependencies (DAG edges: need → this)
  inputs: { [name: string]: InputBinding };     // every inputs.*.from (except $task) MUST be an ancestor
  timeoutSec?: number; maxRetries?: number;     // default 1 retry
  lane?: string;                                // parallel_worktree only; default "main"
}
export interface AgentNode extends NodeBase {
  kind: 'agent'; agent: string; role: string; access: Access; prompt: string;
  tools: ToolName[]; output: ArtifactKind; verify: VerifyStep[];
  onVerdict?: {                                 // only when output == 'review_verdict'
    request_changes: 'continue' | 'pause' | 'fail'; // default 'pause' ⇒ gate approval "Review requested changes"
    reject: 'pause' | 'fail';                       // default 'fail'
  };
}
export interface DebateNode extends NodeBase {
  kind: 'debate'; participants: { agent: string; planInput: string }[]; // planInput names an entry in inputs
  rounds: number;                               // 1..3
  prompt: string; output: 'plan_set';           // access is always 'read'
}
export interface LoopStep { agent: string; access: Access; prompt: string; tools: ToolName[]; output: ArtifactKind; verify: VerifyStep[] }
export interface LoopNode extends NodeBase {
  kind: 'loop'; loopType: 'maker_checker' | 'self_refine';
  maxIterations: number;                        // 1..10
  onExhausted: 'pause' | 'fail' | 'accept';     // 'pause' ⇒ loop_exhausted approval
  stagnationWindow: number;                     // default 2 (0 disables)
  maker?: LoopStep; checker?: LoopStep;         // maker_checker: both required
  worker?: LoopStep;                            // self_refine: required
  exit: {
    approveDecision?: 'approve';                // maker_checker: checker verdict.decision must equal this
    blockingSeverities?: ('critical' | 'major' | 'minor' | 'nit')[]; // default ['critical','major']; approve with open blocking issues is downgraded to request_changes
    minScores?: { functional?: number; aesthetic?: number; interaction?: number }; // self_refine (0..10)
    requireVerifyPass?: boolean;                // default true
  };
}
export interface GateNode extends NodeBase {
  kind: 'gate'; approval: { title: string; summary: string; risk: Risk }; output: 'gate_decision';
}
export interface CommandNode extends NodeBase {
  kind: 'command'; run: string; access: 'read' | 'write'; env?: { [k: string]: string }; output: 'command_result';
}
export type WorkflowNode = AgentNode | DebateNode | LoopNode | GateNode | CommandNode;
