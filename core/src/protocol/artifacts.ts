import type { EpochMs, AttachmentRef, Risk, DiffStats, DiffFileSummary, ApprovalDecision } from './models.ts';
import type { ArtifactKind } from './workflow.ts';

export interface Artifact<K extends ArtifactKind = ArtifactKind> {
  id: string; kind: K; schemaVersion: 1;
  taskId: string; nodeId: string; runId: string; iteration: number;
  producedBy: { agentId?: string; model?: string; accountId?: string; engine: boolean };
  supersededBy?: string;          // set when a retry/re-run replaces it
  sha256: string;                 // of canonical JSON (sorted keys) of body
  createdAt: EpochMs;
  body: ArtifactBodies[K];
}
export interface ArtifactBodies {
  task_input: TaskInput; plan: PlanArtifact; plan_set: PlanSet; review_verdict: ReviewVerdict;
  patch_checkpoint: PatchCheckpoint; test_polish_report: TestPolishReport;
  literature_review: LiteratureReview; experiment_spec: ExperimentSpec; experiment_run: ExperimentRun;
  experiment_report: ExperimentReport; gate_decision: GateDecision; command_result: CommandResult; text: { text: string };
}
export interface TaskInput { title: string; prompt: string; attachments: AttachmentRef[] }

// ── PlanArtifact ──
export interface PlanStep { id: string /* "S1" */; title: string; detail: string; files: string[]; dependsOn: string[] }
export interface AcceptanceCriterion { id: string /* "AC1" */; description: string; verification: 'test' | 'manual' | 'visual' | 'metric'; command?: string }
export interface PlanArtifact {
  title: string; summary: string;
  goals: string[]; nonGoals: string[]; assumptions: string[];
  architecture: string;                      // markdown
  steps: PlanStep[];                         // ≥ 1, ids unique, dependsOn ⊆ ids (validated)
  risks: { risk: string; mitigation: string; severity: Risk }[];
  acceptanceCriteria: AcceptanceCriterion[]; // ≥ 1
  filesToTouch: string[]; openQuestions: string[];
  status: 'draft' | 'revised' | 'approved';
  approvedBy?: string;                       // agentId, engine-set when a plan review approves
}
export interface PlanSet {
  plans: { agentId: string; plan: PlanArtifact }[];          // revised plans after debate
  debate: { round: number; agentId: string; critiqueOf: string; points: string[] }[];
  consensus: string[]; disagreements: string[];
}

// ── ReviewVerdict ──
export type IssueSeverity = 'critical' | 'major' | 'minor' | 'nit';
export interface ReviewIssue {
  id: string;                     // agent-local id "I1"
  fingerprint: string;            // ENGINE-computed (§3.6.3)
  severity: IssueSeverity;
  category: 'correctness' | 'security' | 'concurrency' | 'performance' | 'tests' | 'spec_deviation' | 'style' | 'ux' | 'docs';
  file?: string; line?: number; title: string; detail: string; suggestion?: string;
  status: 'open' | 'resolved';    // checker marks previously reported issues resolved
}
export interface ReviewVerdict {
  subject: 'plan' | 'patch' | 'acceptance' | 'experiment';
  decision: 'approve' | 'request_changes' | 'reject';
  summary: string;
  issues: ReviewIssue[];
  criteriaResults: { criterionId: string; met: boolean; evidence: string }[];
  approvedPlan?: PlanArtifact;    // REQUIRED when subject='plan' && decision='approve' (the binding spec)
  confidence: number;             // 0..1
}

// ── PatchCheckpoint ──  (fields marked E are engine-owned; the agent supplies the rest)
export interface VerifyResult { name: string; command: string; required: boolean; exitCode: number; passed: boolean; durationMs: number; outputTail: string /* last 4 KiB */ }
export interface PatchCheckpoint {
  checkpointId: string;           // E
  sha: string;                    // E
  baseCheckpointId: string;       // E
  stats: DiffStats;               // E
  files: DiffFileSummary[];       // E
  verify: VerifyResult[];         // E
  summary: string;
  addressedIssueIds: string[];    // fingerprints the maker claims to have fixed
  notes: string[];
}

// ── TestPolishReport ──
export interface Scores { functional: number; aesthetic: number; interaction: number } // 0..10
export interface TestPolishReport {
  passed: boolean;                // E (recomputed, §3.6.2)
  checks: VerifyResult[];         // E
  checkpointId: string;           // E
  scores: Scores; thresholds: Scores;  // thresholds E (copied from loop.exit.minScores)
  defects: { id: string; area: 'functional' | 'visual' | 'interaction' | 'performance' | 'accessibility'; severity: IssueSeverity; description: string; fixed: boolean }[];
  fixesApplied: string[];
  screenshots: string[];          // workspace-relative paths under .quorum/artifacts/<taskId>/
}

// ── Research (§4.2) ──
export interface Paper { id: string /* "arxiv:2401.01234" | "s2:<paperId>" */; title: string; authors: string[]; year?: number; venue?: string; abstract: string; url: string; pdfUrl?: string; citationCount?: number }
export interface LiteratureReview { query: string; papers: Paper[]; synthesis: string; gaps: string[]; bibtex: string }
export interface RuntimeSpec { kind: 'local' | 'ssh'; host?: string /* ssh config alias */; remoteDir?: string; gpus?: string /* CUDA_VISIBLE_DEVICES */ }
export interface ExperimentSpec {
  hypothesis: string; datasets: string[]; baselines: string[];
  metrics: { name: string; goal: 'max' | 'min'; target?: number }[];
  command: string; configPath?: string; envLockPath: string; seeds: number[]; runtime: RuntimeSpec;
  budget: { maxRuns: number; maxWallClockMin: number };
}
export interface ExperimentRun {
  runId: string; status: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';
  commitSha: string; checkpointId: string; configHash: string; seed: number; runtime: RuntimeSpec;
  command: string; envLock: string; // engine-recorded lockfile path plus SHA-256 at this checkpoint
  metrics: { [name: string]: number }; logsPath: string; durationMs: number; exitCode?: number;
}
export interface ExperimentReport {
  summary: string; runs: ExperimentRun[];
  table: { metric: string; baseline?: number; result: number; delta?: number }[];
  reproducibility: { commitSha: string; configHash: string; seeds: number[]; command: string; envLock: string; runtime: RuntimeSpec };
  conclusions: string[]; limitations: string[];
}
export interface GateDecision { decision: ApprovalDecision; by?: string; note?: string }
export interface CommandResult { command: string; exitCode: number; durationMs: number; outputTail: string }
