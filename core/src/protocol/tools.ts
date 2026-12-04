import { z } from 'zod';
import { RuntimeSpecSchema, ReasoningEffortSchema, RiskSchema } from './schemas.ts';
import type { JsonValue, ToolDescriptor } from './models.ts';
import type { ToolName } from './workflow.ts';

const workspaceId = z.string().optional();
const timeoutSec = z.int().positive().max(86400).optional();
const text = z.string().min(1);

export const toolInputs = {
  quorum_run_codex: z.strictObject({ prompt: text, workspaceId, mode: z.enum(['read','write']), model: text.optional(), reasoningEffort: ReasoningEffortSchema.optional(), wait: z.boolean().optional(), timeoutSec }),
  quorum_inspect_diff: z.strictObject({ workspaceId, base: text.optional(), paths: z.array(text).optional(), format: z.enum(['stat','patch']).optional(), maxBytes: z.int().positive().max(1048576).optional() }),
  quorum_create_checkpoint: z.strictObject({ workspaceId, label: text }),
  quorum_request_approval: z.strictObject({ title: text.max(60), summary: text.max(140), detail: text.optional(), risk: RiskSchema, timeoutSec }),
  quorum_search_papers: z.strictObject({ query: text, sources: z.array(z.enum(['arxiv','semantic_scholar'])).optional(), limit: z.int().min(1).max(50).optional(), yearFrom: z.int().optional(), yearTo: z.int().optional() }),
  quorum_run_experiment: z.strictObject({ workspaceId, taskId: text.optional(), command: text, configPath: text.optional(), envLockPath: text, seed: z.int(), runtime: RuntimeSpecSchema, env: z.record(z.string(),z.string()).optional(), metricsFile: text.optional(), timeoutSec, wait: z.boolean().optional() }),
  quorum_experiment_status: z.strictObject({ workspaceId, runId: text, tailBytes: z.int().nonnegative().max(65536).optional() }),
  quorum_bridge_inbox: z.strictObject({ afterSeq: z.int().nonnegative().optional() }),
  quorum_bridge_reply: z.strictObject({ correlationId: text, content: text }),
} satisfies Record<ToolName, z.ZodType>;

const descriptions: Record<ToolName, string> = {
  quorum_run_codex: 'Run a Codex session in a workspace.',
  quorum_inspect_diff: 'Inspect changes in a workspace.',
  quorum_create_checkpoint: 'Save a Git checkpoint.',
  quorum_request_approval: 'Request a human decision.',
  quorum_search_papers: 'Search research paper metadata.',
  quorum_run_experiment: 'Launch one approved experiment seed.',
  quorum_experiment_status: 'Get the status of an experiment run.',
  quorum_bridge_inbox: 'Read pending Quorum bridge messages.',
  quorum_bridge_reply: 'Send a reply to a Quorum message.',
};

export const toolCatalog: ToolDescriptor[] = (Object.keys(toolInputs) as ToolName[]).map(name => ({
  name, description: descriptions[name],
  inputSchema: z.toJSONSchema(toolInputs[name]) as Record<string, JsonValue>,
  writes: ['quorum_create_checkpoint','quorum_run_codex','quorum_run_experiment'].includes(name),
  defaultPolicy: name === 'quorum_run_experiment' ? 'ask' : 'allow',
}));
