import { setTimeout as sleep } from 'node:timers/promises';
import type { BridgeMessage, BridgeReplyRequest } from '../protocol/index.ts';
import { ApiError } from '../store/repo.ts';
import type { Repo, Row } from '../store/repo.ts';
import type { AgentAdapter,AgentEventSink,AgentRunRequest,AgentRunResult } from './adapter.ts';

function tag(source: 'quorum'|'chatgpt',content: string): string {
  return '|from_'+source+'|: '+content.replace(/\|from_([a-z_]+)\|:/g,'|quoted_from_$1|:');
}

function message(row: Row): BridgeMessage {
  return {seq:Number(row.seq),correlationId:String(row.correlation_id),direction:row.direction as BridgeMessage['direction'],content:String(row.content),
    ...(row.task_id ? {taskId:String(row.task_id)} : {}),...(row.node_id ? {nodeId:String(row.node_id)} : {}),expiresAt:Number(row.expires_at),createdAt:Number(row.created_at)};
}

export class BridgeAdapter implements AgentAdapter {
  readonly kind='chatgpt_bridge';
  #repo: Repo;
  #enabled: boolean;
  constructor(repo: Repo,enabled: boolean) { this.#repo=repo; this.#enabled=enabled; }
  async available() { return this.#enabled ? {ok:true} : {ok:false,reason:'bridge_disabled'}; }
  inbox(afterSeq: number): BridgeMessage[] {
    return this.#repo.all("SELECT * FROM bridge_messages WHERE direction='to_chatgpt' AND seq>? AND expires_at>? ORDER BY seq LIMIT 200",afterSeq,Date.now()).map(message);
  }
  reply(request: BridgeReplyRequest): BridgeMessage {
    return this.#repo.transaction(() => {
      const content=tag('chatgpt',request.content);
      const existing=this.#repo.get("SELECT * FROM bridge_messages WHERE correlation_id=? AND direction='from_chatgpt'",request.correlationId);
      if (existing) {
        if (existing.content!==content) throw new ApiError(409,'conflict','Bridge correlation already has a reply');
        return message(existing);
      }
      const item=this.#repo.get("SELECT * FROM bridge_messages WHERE correlation_id=? AND direction='to_chatgpt' AND expires_at>?",request.correlationId,Date.now());
      if(!item)throw new ApiError(404,'not_found','Bridge correlation expired or unknown');
      const seq=this.#repo.run("INSERT INTO bridge_messages(correlation_id,direction,task_id,node_id,content,expires_at,created_at) VALUES(?,'from_chatgpt',?,?,?,?,?)",
        request.correlationId,item.task_id ?? null,item.node_id ?? null,content,item.expires_at ?? 0,Date.now()).lastInsertRowid;
      return message(this.#repo.get('SELECT * FROM bridge_messages WHERE seq=?',seq)!);
    });
  }
  async run(req: AgentRunRequest,sink: AgentEventSink,signal: AbortSignal): Promise<AgentRunResult> {
    if(signal.aborted)return {status:'interrupted',finalText:''};
    if (!this.#enabled) return {status:'failed',finalText:'',errorCode:'E_ADAPTER_CRASH',errorMessage:'ChatGPT bridge is disabled'};
    const now=Date.now(), expires=now+Math.min(req.timeoutMs,1800000);
    const session=this.#repo.get('SELECT task_id,node_id FROM sessions WHERE id=?',req.sessionId);
    const correlation=req.runId+'-'+crypto.randomUUID();
    this.#repo.run("INSERT INTO bridge_messages(correlation_id,direction,task_id,node_id,content,expires_at,created_at) VALUES(?,'to_chatgpt',?,?,?,?,?)",
      correlation,session?.task_id ?? null,session?.node_id ?? null,tag('quorum',req.systemPrompt+'\n\n'+req.userPrompt),expires,now);
    try {
      while (Date.now()<expires) {
        signal.throwIfAborted();
        const reply=this.#repo.get("SELECT content FROM bridge_messages WHERE correlation_id=? AND direction='from_chatgpt'",correlation);
        if (reply) { const text=String(reply.content); sink.delta('text',text); return {status:'completed',finalText:text}; }
        await sleep(150,undefined,{signal});
      }
      return {status:'failed',finalText:'',errorCode:'E_TIMEOUT',errorMessage:'ChatGPT did not reply before the bridge request expired'};
    } catch {
      return signal.aborted ? {status:'interrupted',finalText:''} : {status:'failed',finalText:'',errorCode:'E_ADAPTER_CRASH',errorMessage:'Could not process the ChatGPT bridge reply'};
    }
    finally { this.#repo.run("UPDATE bridge_messages SET expires_at=? WHERE correlation_id=? AND direction='to_chatgpt'",Date.now(),correlation); }
  }
}
