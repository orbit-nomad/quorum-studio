import { createHash, randomBytes } from 'node:crypto';
import { EventFrameSchema } from '../protocol/schemas.ts';
import type { DatabaseSync, SQLInputValue, SQLOutputValue } from 'node:sqlite';
import type { Approval, ErrorCode, EventFrame, EventPayloads, EventType, JsonValue, Message, UsageTotals } from '../protocol/index.ts';
import { transaction } from './db.ts';

export type Row = Record<string, SQLOutputValue>;
export const encode = (value: unknown): string => JSON.stringify(value);
export const decode = <T>(value: SQLOutputValue | undefined): T => JSON.parse(String(value)) as T;
const crockford='0123456789ABCDEFGHJKMNPQRSTVWXYZ';
let previousTime=-1;
let randomness=0n;
export function id(prefix:string):string {
  const now=Math.max(previousTime,Date.now());
  if(now===previousTime)randomness++;
  else randomness=BigInt('0x'+randomBytes(10).toString('hex'));
  previousTime=now;
  let value=(BigInt(now)<<80n)|randomness;
  let suffix='';
  for(let digit=0;digit<26;digit++) {
    suffix=crockford[Number(value&31n)]+suffix;
    value>>=5n;
  }
  return prefix+'_'+suffix;
}
export const emptyUsage = (): UsageTotals => ({ inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, reasoningTokens: 0 });

export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly details: Record<string, JsonValue> | undefined;

  constructor(status: number, code: ErrorCode, message: string, details?: Record<string, JsonValue>) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function requireValue<T>(value: T | undefined, label: string): T {
  if (value === undefined) throw new ApiError(404, 'not_found', label + ' not found');
  return value;
}

export function canonical(value: unknown): string {
  return JSON.stringify(value, (_, child: unknown) => {
    if (!child || typeof child !== 'object' || Array.isArray(child)) return child;
    return Object.fromEntries(Object.entries(child).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
  });
}

export function digest(value: string | Uint8Array): string {
  return createHash('sha256').update(value).digest('hex');
}

export class Repo {
  readonly db: DatabaseSync;
  #volatile = new Set<(event: EventFrame) => void>();

  constructor(db: DatabaseSync) { this.db = db; }

  transaction<T>(work: () => T): T { return transaction(this.db, work); }
  get(sql: string, ...args: SQLInputValue[]): Row | undefined { return this.db.prepare(sql).get(...args); }
  all(sql: string, ...args: SQLInputValue[]): Row[] { return this.db.prepare(sql).all(...args); }
  run(sql: string, ...args: SQLInputValue[]) { return this.db.prepare(sql).run(...args); }

  appendEvent<T extends EventType>(type: T, topic: string, payload: EventPayloads[T]): number {
    if (!this.db.isTransaction) throw new Error('Outbox writes require a transaction');
    const event = { op: 'event', v: 1, id: id('evt'), seq: 1, type, topic, ts: Date.now(), volatile: false, payload };
    EventFrameSchema.parse(event);
    return Number(this.run('INSERT INTO events(id,type,topic,payload_json,ts) VALUES(?,?,?,?,?)', event.id, type, topic, encode(payload), event.ts).lastInsertRowid);
  }

  emitVolatile<T extends 'session.delta' | 'terminal.output'>(type: T, topic: string, payload: EventPayloads[T]): void {
    const event = EventFrameSchema.parse({ op: 'event', v: 1, id: id('evt'), type, topic, ts: Date.now(), volatile: true, payload }) as unknown as EventFrame;
    for (const listener of this.#volatile) listener(event);
  }

  onVolatile(listener: (event: EventFrame) => void): () => void {
    this.#volatile.add(listener);
    return () => { this.#volatile.delete(listener); };
  }

  eventBounds(): { lastSeq: number; oldestSeq: number } {
    const lastSeq = Number(this.get("SELECT seq FROM sqlite_sequence WHERE name='events'")?.seq ?? 0);
    const oldestSeq = Number(this.get('SELECT MIN(seq) AS seq FROM events')?.seq ?? (lastSeq ? lastSeq + 1 : 0));
    return { lastSeq, oldestSeq };
  }

  events(after: number, through: number, limit = 500): EventFrame[] {
    return this.all('SELECT * FROM events WHERE seq>? AND seq<=? ORDER BY seq LIMIT ?', after, through, limit).map(row =>
      EventFrameSchema.parse({ op: 'event', v: 1, id: row.id, seq: row.seq, type: row.type, topic: row.topic, ts: row.ts, volatile: false, payload: decode(row.payload_json) }) as unknown as EventFrame);
  }

  addMessage(message: Omit<Message, 'seq'>): Message {
    return this.transaction(() => {
      const seq = Number(this.get('SELECT COALESCE(MAX(seq),0)+1 AS next FROM messages WHERE session_id=?', message.sessionId)?.next);
      this.run('INSERT INTO messages VALUES(?,?,?,?,?,?,?,?)', message.id, message.sessionId, seq, message.role, message.provenance, encode(message.parts), message.usage ? encode(message.usage) : null, message.createdAt);
      this.run('UPDATE sessions SET last_message_at=? WHERE id=?', message.createdAt, message.sessionId);
      return { ...message, seq };
    });
  }

  #message(row:Row,session:string):Message {
    return {
      id:String(row.id),sessionId:session,seq:Number(row.seq),role:row.role as Message['role'],provenance:row.provenance as Message['provenance'],
      parts:decode(row.parts_json),...(row.usage_json ? {usage:decode<UsageTotals>(row.usage_json)} : {}),createdAt:Number(row.created_at),
    };
  }

  messages(session:string,after:number,limit:number):Message[] {
    return this.all('SELECT * FROM messages WHERE session_id=? AND seq>? ORDER BY seq LIMIT ?',session,after,limit).map(row=>this.#message(row,session));
  }

  messageHistory(session:string,before:number):Message[] {
    const recent=this.all('SELECT * FROM messages WHERE session_id=? AND seq<? ORDER BY seq DESC LIMIT 120',session,before).reverse();
    const first=this.get("SELECT * FROM messages WHERE session_id=? AND seq<? AND role='user' ORDER BY seq LIMIT 1",session,before);
    if(first && !recent.some(row=>row.id===first.id))recent.unshift(first);
    return recent.map(row=>this.#message(row,session));
  }

  writeApproval(approval: Approval, key?: string): void {
    this.transaction(() => {
      this.run(`INSERT INTO approvals(id,kind,state,risk,body_json,task_id,idempotency_key,requested_at,expires_at,resolved_at) VALUES(?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET state=excluded.state,body_json=excluded.body_json,idempotency_key=excluded.idempotency_key,resolved_at=excluded.resolved_at`,
        approval.id,approval.kind,approval.state,approval.risk,encode(approval),approval.taskId ?? null,key ?? null,approval.requestedAt,approval.expiresAt ?? null,approval.resolvedAt ?? null);
      this.appendEvent(approval.state === 'pending' ? 'approval.requested' : 'approval.resolved','approvals',approval);
    });
  }

  prune(now = Date.now()): void {
    const day = 86400000;
    this.transaction(() => {
      this.run('DELETE FROM events WHERE seq <= (SELECT MAX(seq)-50000 FROM events)');
      this.run('DELETE FROM events WHERE ts<?', now - 7 * day);
      this.run('DELETE FROM idempotency WHERE created_at<?', now - day);
      this.run('DELETE FROM quota_samples WHERE sampled_at<?', now - 30 * day);
      this.run('DELETE FROM bridge_messages WHERE expires_at<?', now - day);
      this.run('DELETE FROM usage_ledger WHERE ts<?', now - 400 * day);
    });
  }
}
