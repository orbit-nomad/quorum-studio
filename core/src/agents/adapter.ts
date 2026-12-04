import type { Access, AdapterKind, AgentProfile, Approval, ApprovalDecision, ExhaustionSignal, JsonValue, ToolName, QuotaWindow, ReasoningEffort, SessionDeltaPayload, UsageTotals } from '../protocol/index.ts';
import type { ResolvedAccount } from '../gateway/accounts.ts';
import { ApiError } from '../store/repo.ts';

export interface AgentRunRequest {
  runId: string; sessionId: string; profile: AgentProfile; model: string; reasoningEffort?: ReasoningEffort;
  account?: ResolvedAccount; cwd: string; access: Access; systemPrompt: string; userPrompt: string;
  onProcess?: (pid:number)=>void;
  tools?: ToolName[];
  invokeTool?: (tool:ToolName,args:Record<string,JsonValue>,callId:string)=>Promise<JsonValue>;
  outputSchema?: object; mcpConfigPath?: string; resumeRef?: string; timeoutMs: number; env: Record<string,string>;
}
export interface AgentEventSink {
  delta(part: SessionDeltaPayload['part'], text: string, toolCall?: SessionDeltaPayload['toolCall']): void;
  usage(usage: UsageTotals): void;
  rateLimit(windows: QuotaWindow[],raw?: unknown): void;
  exhaustion(signal: ExhaustionSignal,resetAt?: number,httpStatus?: number): void;
  requestApproval(approval: Omit<Approval,'id'|'state'|'requestedAt'>): Promise<ApprovalDecision>;
  nativeRef(ref: string): void;
  log?(message:string):void;
}
export interface AgentRunResult { status: 'completed'|'interrupted'|'failed'; finalText: string; structured?: unknown; errorCode?: string; errorMessage?: string }
export interface AgentAdapter {
  readonly kind: AdapterKind;
  available(signal?:AbortSignal): Promise<{ ok: boolean; version?: string; reason?: string }>;
  run(request: AgentRunRequest,sink: AgentEventSink,signal: AbortSignal): Promise<AgentRunResult>;
  steer?(sessionId: string,text: string): Promise<void>;
}

export class Adapters {
  #adapters = new Map<AdapterKind,AgentAdapter>();
  #status = new Map<AdapterKind,{ expires: number; result: ReturnType<AgentAdapter['available']> }>();
  register(adapter: AgentAdapter): void { this.#adapters.set(adapter.kind,adapter); this.#status.delete(adapter.kind); }
  get(kind: AdapterKind): AgentAdapter {
    const adapter = this.#adapters.get(kind);
    if (!adapter) throw new ApiError(412,'precondition_failed','Adapter '+kind+' is not configured');
    return adapter;
  }
  available(kind: AdapterKind,signal?:AbortSignal): ReturnType<AgentAdapter['available']> {
    const cached = this.#status.get(kind);
    if (cached && cached.expires > Date.now()) return cached.result;
    const result = this.get(kind).available(signal);
    this.#status.set(kind,{ expires:Date.now()+300000,result });
    return result;
  }
  kinds() { return [...this.#adapters.keys()]; }
}

export class ScriptedAdapter implements AgentAdapter {
  readonly kind: AdapterKind;
  #script: AgentAdapter['run'];
  constructor(kind: AdapterKind,script: AgentAdapter['run']) { this.kind=kind; this.#script=script; }
  async available() { return { ok:true }; }
  run(request: AgentRunRequest,sink: AgentEventSink,signal: AbortSignal) { return this.#script(request,sink,signal); }
}

export function usageFrom(record: Record<string,unknown>): UsageTotals {
  const details = (record.input_tokens_details ?? record.prompt_tokens_details ?? {}) as Record<string,unknown>;
  const completion = (record.output_tokens_details ?? record.completion_tokens_details ?? {}) as Record<string,unknown>;
  const tokens = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
  return {
    inputTokens:tokens(record.input_tokens ?? record.prompt_tokens ?? record.promptTokenCount ?? record.inputTokens),
    outputTokens:tokens(record.output_tokens ?? record.completion_tokens ?? record.candidatesTokenCount ?? record.outputTokens),
    cachedInputTokens:tokens(record.cache_read_input_tokens ?? details.cached_tokens ?? record.cachedContentTokenCount ?? record.cachedInputTokens),
    reasoningTokens:tokens(completion.reasoning_tokens ?? record.thoughtsTokenCount ?? record.reasoningOutputTokens),
  };
}
