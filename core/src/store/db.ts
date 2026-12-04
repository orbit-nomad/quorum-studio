import { DatabaseSync } from 'node:sqlite';

const migrations = [
  `-- migration 1
CREATE TABLE workflows (id TEXT PRIMARY KEY, name TEXT NOT NULL, builtin INTEGER NOT NULL, revision INTEGER NOT NULL,
  mode TEXT NOT NULL, definition_json TEXT NOT NULL, source_path TEXT, valid INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE workflow_revisions (workflow_id TEXT NOT NULL, revision INTEGER NOT NULL, definition_json TEXT NOT NULL,
  created_at INTEGER NOT NULL, PRIMARY KEY (workflow_id, revision));                       -- tasks pin a revision
CREATE TABLE agent_profiles (id TEXT PRIMARY KEY, profile_json TEXT NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE workspaces (id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, path TEXT NOT NULL UNIQUE,
  repo_root TEXT, parent_workspace_id TEXT REFERENCES workspaces(id), branch TEXT, policy_json TEXT NOT NULL,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE locks (workspace_id TEXT PRIMARY KEY REFERENCES workspaces(id), holder_kind TEXT NOT NULL, holder_id TEXT NOT NULL,
  task_id TEXT, node_id TEXT, agent_id TEXT, acquired_at INTEGER NOT NULL);
CREATE TABLE tasks (id TEXT PRIMARY KEY, title TEXT NOT NULL, prompt TEXT NOT NULL, mode TEXT NOT NULL,
  workflow_id TEXT NOT NULL, workflow_revision INTEGER NOT NULL, workspace_id TEXT NOT NULL REFERENCES workspaces(id),
  parent_workspace_id TEXT, state TEXT NOT NULL, pause_reason TEXT, policy_json TEXT NOT NULL, overrides_json TEXT NOT NULL,
  branch TEXT, base_ref TEXT, start_requested INTEGER NOT NULL DEFAULT 1, total_agent_runs INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, started_at INTEGER, ended_at INTEGER);
CREATE INDEX tasks_state ON tasks(state, updated_at DESC);
CREATE TABLE node_runs (id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  node_id TEXT NOT NULL, kind TEXT NOT NULL, loop_id TEXT, role TEXT, iteration INTEGER NOT NULL, attempt INTEGER NOT NULL,
  state TEXT NOT NULL, agent_id TEXT, account_id TEXT, model TEXT, session_id TEXT, output_artifact_id TEXT,
  checkpoint_id TEXT, pid INTEGER, process_started_at INTEGER, error_code TEXT, error_message TEXT, usage_json TEXT NOT NULL,
  started_at INTEGER, ended_at INTEGER, created_at INTEGER NOT NULL);
CREATE INDEX node_runs_task ON node_runs(task_id, node_id, iteration, attempt);
CREATE TABLE artifacts (id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  node_id TEXT NOT NULL, run_id TEXT NOT NULL, kind TEXT NOT NULL, iteration INTEGER NOT NULL, produced_by_json TEXT NOT NULL,
  body_json TEXT NOT NULL, sha256 TEXT NOT NULL, superseded_by TEXT, created_at INTEGER NOT NULL);
CREATE TABLE checkpoints (id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), task_id TEXT,
  node_run_id TEXT, sha TEXT NOT NULL, ref TEXT NOT NULL, label TEXT NOT NULL, reason TEXT NOT NULL,
  parent_checkpoint_id TEXT, stats_json TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE sessions (id TEXT PRIMARY KEY, title TEXT NOT NULL, agent_id TEXT NOT NULL, adapter TEXT NOT NULL, model TEXT NOT NULL,
  account_id TEXT, task_id TEXT, node_id TEXT, workspace_id TEXT, mount TEXT NOT NULL, state TEXT NOT NULL,
  native_ref TEXT,                     -- codex threadId / claude session id / agy conversation id
  usage_json TEXT NOT NULL, created_at INTEGER NOT NULL, last_message_at INTEGER);
CREATE TABLE messages (id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL, role TEXT NOT NULL, provenance TEXT NOT NULL, parts_json TEXT NOT NULL, usage_json TEXT,
  created_at INTEGER NOT NULL, UNIQUE(session_id, seq));
CREATE TABLE accounts (id TEXT PRIMARY KEY, label TEXT NOT NULL, provider TEXT NOT NULL, kind TEXT NOT NULL,
  dialect TEXT, base_url TEXT, cli_tool TEXT, models_json TEXT NOT NULL, aliases_json TEXT NOT NULL, priority INTEGER NOT NULL,
  enabled INTEGER NOT NULL, secret_ref TEXT, secret_hint TEXT,  -- "keychain:studio.quorum.secret/<id>" ; NEVER the secret
  balance_probe_json TEXT NOT NULL, window_limits_json TEXT NOT NULL, health TEXT NOT NULL, cooldown_until INTEGER,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE quota_samples (account_id TEXT NOT NULL, source TEXT NOT NULL, window TEXT NOT NULL, used_percent REAL,
  remaining REAL, total REAL, unit TEXT, reset_at INTEGER, raw_json TEXT, sampled_at INTEGER NOT NULL);
CREATE INDEX quota_samples_acct ON quota_samples(account_id, sampled_at DESC);   -- pruned to 30 days
CREATE TABLE usage_ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, account_id TEXT, agent_id TEXT, model TEXT,
  session_id TEXT, node_run_id TEXT, input_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL,
  cached_input_tokens INTEGER NOT NULL, reasoning_tokens INTEGER NOT NULL, cost_usd REAL, ts INTEGER NOT NULL);
CREATE INDEX usage_ledger_acct_ts ON usage_ledger(account_id, ts);
CREATE TABLE approvals (id TEXT PRIMARY KEY, kind TEXT NOT NULL, state TEXT NOT NULL, risk TEXT NOT NULL, body_json TEXT NOT NULL,
  task_id TEXT, node_run_id TEXT, idempotency_key TEXT, requested_at INTEGER NOT NULL, expires_at INTEGER, resolved_at INTEGER);
CREATE INDEX approvals_state ON approvals(state, requested_at DESC);
CREATE TABLE policy_rules (id INTEGER PRIMARY KEY AUTOINCREMENT, tool TEXT NOT NULL, workspace_id TEXT, agent_id TEXT,
  provenance TEXT, decision TEXT NOT NULL, created_at INTEGER NOT NULL, UNIQUE(tool, workspace_id, agent_id, provenance));
CREATE TABLE tool_calls (caller_id TEXT NOT NULL, call_id TEXT NOT NULL, request_hash TEXT NOT NULL, tool TEXT NOT NULL,
  node_run_id TEXT, provenance TEXT NOT NULL, args_json TEXT NOT NULL, ok INTEGER, error_code TEXT,
  response_json TEXT, duration_ms INTEGER, created_at INTEGER NOT NULL, PRIMARY KEY (caller_id, call_id));
CREATE TABLE devices (id TEXT PRIMARY KEY, name TEXT NOT NULL, platform TEXT NOT NULL, scope TEXT NOT NULL,
  token_sha256 TEXT NOT NULL UNIQUE, ed25519_pub TEXT NOT NULL, x25519_pub TEXT NOT NULL, parent_device_id TEXT,
  revoked INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, last_seen_at INTEGER);
CREATE TABLE bridge_messages (seq INTEGER PRIMARY KEY AUTOINCREMENT, correlation_id TEXT NOT NULL, direction TEXT NOT NULL,
  task_id TEXT, node_id TEXT, content TEXT NOT NULL, expires_at INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE experiment_runs (id TEXT PRIMARY KEY, task_id TEXT, workspace_id TEXT NOT NULL, body_json TEXT NOT NULL,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE idempotency (caller_id TEXT NOT NULL, method TEXT NOT NULL, path TEXT NOT NULL, key TEXT NOT NULL,
  request_hash TEXT NOT NULL, status INTEGER NOT NULL, response_json TEXT NOT NULL, created_at INTEGER NOT NULL,
  PRIMARY KEY (caller_id, method, path, key));
CREATE TABLE events (seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL, type TEXT NOT NULL, topic TEXT NOT NULL,
  payload_json TEXT NOT NULL, ts INTEGER NOT NULL);                                 -- durable events only (outbox + replay)
CREATE INDEX events_topic ON events(topic, seq);`,
  `CREATE TABLE task_lanes (task_id TEXT NOT NULL REFERENCES tasks(id), lane TEXT NOT NULL, workspace_id TEXT NOT NULL REFERENCES workspaces(id), PRIMARY KEY (task_id,lane));
ALTER TABLE tasks ADD COLUMN target_branch TEXT;
ALTER TABLE tasks ADD COLUMN quota_resume_at INTEGER;
ALTER TABLE tasks ADD COLUMN quota_account_id TEXT;
ALTER TABLE sessions ADD COLUMN reasoning_effort TEXT;
CREATE TABLE verification_trust (id TEXT PRIMARY KEY);`,
  `ALTER TABLE node_runs ADD COLUMN max_iterations INTEGER;
ALTER TABLE sessions ADD COLUMN pid INTEGER;
ALTER TABLE sessions ADD COLUMN process_started_at INTEGER;`,
  `ALTER TABLE tasks ADD COLUMN quota_global INTEGER NOT NULL DEFAULT 0;
ALTER TABLE node_runs ADD COLUMN superseded_by TEXT;
CREATE TABLE global_quota_gate (id INTEGER PRIMARY KEY CHECK(id=1),body_json TEXT NOT NULL);
DELETE FROM policy_rules AS old WHERE id<>(SELECT MAX(id) FROM policy_rules AS newest
  WHERE newest.tool=old.tool AND newest.workspace_id IS old.workspace_id AND newest.agent_id IS old.agent_id AND newest.provenance=old.provenance);
CREATE UNIQUE INDEX policy_rules_scope ON policy_rules(tool,COALESCE(workspace_id,''),COALESCE(agent_id,''),provenance);`,
  `-- Historical hints may contain complete credentials; only later rotations can establish a safe hint.
UPDATE accounts SET secret_hint=NULL WHERE secret_hint IS NOT NULL;
CREATE INDEX events_age ON events(ts);
CREATE INDEX messages_first_user ON messages(session_id,seq) WHERE role='user';
CREATE INDEX node_runs_current ON node_runs(task_id,node_id,role) WHERE superseded_by IS NULL;
CREATE INDEX checkpoints_task_workspace ON checkpoints(task_id,workspace_id);
CREATE INDEX usage_ledger_age ON usage_ledger(ts);
CREATE INDEX quota_samples_age ON quota_samples(sampled_at);
CREATE INDEX approvals_recent ON approvals(requested_at DESC,id);
CREATE INDEX bridge_correlation ON bridge_messages(correlation_id,direction);
CREATE INDEX bridge_inbox ON bridge_messages(direction,seq);`,
];

export function openDatabase(path: string): DatabaseSync {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=100;');
  const version = Number(db.prepare('PRAGMA user_version').get()?.user_version);
  if (version > migrations.length) { db.close(); throw new Error('Database version is newer than this daemon'); }
  for (let index = version; index < migrations.length; index++) {
    transaction(db, () => {
      db.exec(migrations[index]!);
      db.exec('PRAGMA user_version=' + (index + 1));
    });
  }
  return db;
}

export function transaction<T>(db: DatabaseSync, work: () => T): T {
  const checked=()=>{
    const result=work();
    if(result instanceof Promise)throw new TypeError('SQLite transactions must be synchronous');
    return result;
  };
  if (db.isTransaction) return checked();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = checked();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
