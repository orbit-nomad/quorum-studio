# DeepSeek Code Review — Quorum Studio Backend

- **Reviewer:** DeepSeek Harness (independent reviewer, DeepSeek-V4.1-Flash High)
- **Scope:** `core/src/**`, `mcp/src/**` at commit `4854d20` (working tree clean for reviewed paths)
- **Method:** line-by-line review of auth/scope/secret handling, workspace + Git isolation, quota/orchestrator state machines, DAG editing, adapters, sync/E2EE, and MCP bridge; targeted reproductions against the real daemon fixture; `npm run typecheck`, `npm test`, `swift build`, `swift test`
- **Overall verdict:** **`request_changes`**

Four critical isolation/auth defects and eight major correctness defects were reproduced or are deterministic from the code path below. The existing test suite is green, but it does not cover the bypasses described here.

---

## Findings

### Critical

#### C1. Global quota pause does not stop queued tasks; they start and complete while the project is “paused”

- **Location:** `core/src/orchestrator/engine.ts:703-712` (`#quotaPause` selects only `#running`), `core/src/orchestrator/engine.ts:313-336` (`schedule()` has no global quota gate)
- **Reproduction:** A workflow with `pauseOnQuotaExhausted: true` and `pauseScope: 'global'`; create task A (exhausts its account) then task B with `startImmediately: true` on the same serial workspace. Observed: `A` becomes `paused/quota_exhausted`, then `B` starts after A's abort and completes.
- **Impact:** The headline hard guardrail is violated: after one agent exhausts quota, queued work can still start and consume tokens/cost on this or another account while the UI says the project is paused. `autoResumeOnReset`/`quota_resume` never knows about those tasks. This is exactly the `proposal.md §7.2` / `docs/quota-pause-status.md` guarantee.
- **Fix:**
  1. When `pauseOnQuotaExhausted && pauseScope === 'global'`, snapshot **all** tasks with `start_requested=1` in non-terminal states (`queued`, `running`, `waiting_approval`) and transition queued tasks to `paused(quota_exhausted)` as well, writing `quota_resume_at`/`quota_account_id`.
  2. Add a daemon-level global-quota gate checked by `schedule()` so tasks created *after* the pause cannot start either; clear it only when the quota pause is released (approval or auto-resume).
  3. Include those tasks in `quota.exhausted.affectedTaskIds` and in the resume approval, or explicitly document that only running work is paused (current behavior is not what `pauseScope: 'global'` or the status doc says).

#### C2. `protectedPaths` enforcement is blind to gitignored files, `.git`, and `.quorum`; write agents can modify `.env` and Git hooks without a denial

- **Location:** `core/src/orchestrator/engine.ts:673-680` (`#enforceProtected` only inspects `git.diff`), `core/src/workspace/git.ts:79-89` (`#withIndex` stages with `git add -A` and explicitly excludes `.quorum`), `core/src/orchestrator/engine.ts:43` (default protects `.git/**`, `.quorum/**`, `.env*`)
- **Reproduction:** A repo with `.gitignore` containing `.env`; a write-access agent step appends `AGENT_WROTE_THIS=1` to `.env`, creates `.quorum/evil.txt`, and writes `.git/quorum-escape`. Observed: task `completed`, `.env` modified, `.quorum` and `.git` writes still present, node `succeeded`; no `E_POLICY_DENIED`, no revert.
- **Impact:** The advertised protected-path guardrail is bypassed by the most common secrets file (`.env` is usually gitignored), and by `.git`/`.quorum`, which Git does not report. `.git/hooks` writes can later execute outside the agent sandbox on Git operations; `.quorum/verify.sh` is the script the workflow trusts. This is a security boundary failure, not a cosmetic issue.
- **Fix:** Stop deriving protected-path enforcement from a Git diff. Before each write step, capture a manifest of every protected path from the real filesystem (including ignored files, `.git`, and `.quorum`): `lstat` + mode + content SHA-256, and back up the bytes to a private temp directory. After the step, re-walk, compare, restore/delete changed entries (or copy back from the backup), and throw `E_POLICY_DENIED`. Keep the backup outside the workspace and never add secrets to a Git checkpoint. Add regression tests for ignored `.env`, `.git/hooks/*`, and `.quorum/*`.

#### C3. “Read-only” snapshots share the real repository’s Git directory; a read node can mutate real branches/refs

- **Location:** `core/src/workspace/git.ts:189-221`; specifically `worktree add --detach` at line 196 creates a `.git` file pointing at the live common dir, and `modes()` skips `.git` at line 201. `close()` only checks `git status`, line 213.
- **Reproduction:** A read-access node runs `git -C <snapshot> update-ref refs/heads/pwned HEAD`. Observed: task `completed`, and `git -C <real checkout> branch --list pwned` returns `pwned`. The same primitive can update `refs/heads/main`, rewrite config, worktree admin files, or install hooks.
- **Impact:** Read-only DAG nodes are not read-only with respect to the repository. A planner/reviewer agent can change the real branch state, invalidating the write-lock/checkpoint model and potentially executing hooks. The `.git` file is writable because it is deliberately skipped by the chmod pass, and the common dir is outside the snapshot entirely.
- **Fix:** Do not point snapshots at the live common Git dir. Create a disposable clone for each snapshot (`git clone --no-checkout`/`git worktree add` against a temp clone, or `git archive` into a plain tree) and make all Git metadata writes land in the disposable copy. If snapshot Git history is required, use a read-only object store (`GIT_ALTERNATE_OBJECT_DIRECTORIES`) plus a private `GIT_DIR`/index. At `close()`, verify `git for-each-ref`, config, and worktree admin state of the source repo are unchanged and fail with `E_READ_ONLY_VIOLATION` if not.

#### C4. Pairing-code brute force is not rate-limited; an unauthenticated remote client can pair a `read`/`approve` device during the offer window

- **Location:** `core/src/sync/pairing.ts:60-75`; the HMAC key for `method:'code'` is the 6-digit code (line 65), and `offer.attempts` is only incremented when the guessed code matches an offer (line 70). `POST /sync/pair` has no rate limit: `core/src/api/routes.ts:210`.
- **Reproduction:** Create 64 `read` offers in the pairing fixture, then iterate codes `000000…` with a valid proof computed from each guessed code. Observed: a valid device was registered after **19,242** guesses (`scope: read`), with no `429`; unmatched guesses never consume an offer attempt.
- **Impact:** The intended “5 failures per offer” limit does not protect the 6-digit space: an attacker on the LAN/Tailscale listener can enumerate codes during the 120–600 s offer window and obtain a token. A `read` token exposes tasks, prompts, sessions, workspaces, and diffs; an `approve` token can pause/resume tasks and resolve approvals. If `sync.allowManualFull` is enabled, the same path can mint a full-scope device.
- **Fix:** Rate-limit `POST /sync/pair` by source address and globally (e.g. 5–10 attempts/min with exponential backoff, `Retry-After`), count **every** failed guess in a global pairing budget (not only guesses that hit a live offer), and burn offers after the global budget is exceeded. Prefer 8+ characters/base32 (or a per-offer high-entropy secret) for the code method, and keep the QR secret for full-scope pairing. Add a test that 10 arbitrary wrong codes produce `429` and that an active offer is burned.

---

### Major

#### M1. Bridge callers can launch experiments without an approved spec, gate approval, or run/wall-clock budget

- **Location:** `core/src/main.ts:212-220`; `taskId` comes only from `request.context.taskId`, which the bridge `DaemonClient` never supplies (`mcp/src/daemon-client.ts:40-44`). `core/src/tools/research.ts:80-99` only checks `#spec` when `taskId` is present. Bridge `write` policy is allowed in `core/src/tools/invoke.ts:117-124`.
- **Reproduction:** Workspace with `policy.bridge='write'`; bridge token calls `quorum_run_experiment` with `workspaceId`, arbitrary `command`, `envLockPath`, seed, and `wait:true`. Observed: `200 ok`, experiment ran, `experiment_runs` row created, with no `experiment_spec` artifact and no gate approval.
- **Impact:** The experiment approval/spec guardrail and `ExperimentSpec.budget.maxRuns`/`maxWallClockMin` can be bypassed entirely. A bridge client can run arbitrary commands (via `chatgpt_bridge` provenance) despite the spec gate. This is a guardrail bypass; bridge `write` already allows code execution, but it should not silently skip the experiment approval invariant.
- **Fix:** Require an approved `experiment_spec` + allowed gate for every `quorum_run_experiment` launched with `chatgpt_bridge`/non-run context, or add an explicit `taskId`/`specArtifactId` argument and validate it. If bridge experiment launches are intentionally manual, create a `command` approval bound to the exact command/config/runtime hash and enforce the same budget. Do not let `Research.launch` run with `taskId === undefined` for scoped callers.

#### M2. Bridge cannot use `quorum_experiment_status`: the tool schema has no `workspaceId`, but the handler requires a workspace

- **Location:** `core/src/main.ts:222-225` requires `workspace` for bridge; `core/src/protocol/tools.ts:17` defines `quorum_experiment_status` as only `{runId, tailBytes?}`. Bridge context only adds `workspaceId` when `args.workspaceId` exists (`mcp/src/daemon-client.ts:40-44`).
- **Reproduction:** Bridge token invokes `quorum_experiment_status` with `{runId:'exp_missing'}`. Observed: `200` with `ok:false`, `validation_failed`, `"Workspace is required"` — the tool is unusable from the bridge regardless of a valid run id.
- **Impact:** The bridge can launch an experiment (under M1 conditions) but cannot poll it, fetch its log tail, or close the loop. The default ChatGPT workflow cannot inspect experiment progress.
- **Fix:** Add optional `workspaceId` to `quorum_experiment_status` in `toolInputs`, and for `bridge` require it (or derive a workspace from the run row and authorize that workspace explicitly). Keep `mcp` binding precedence and the cross-workspace check in `Tools.invoke`. Add a bridge test with a real run id.

#### M3. `resume({fromCheckpointId})` rewinds files but leaves later nodes `succeeded` and their artifacts live

- **Location:** `core/src/orchestrator/engine.ts:1066-1082`; `rollback` at line 1077 only restores files. `#latest` (line 157-160) and `#inputs` (line 428-438) keep the old node runs/artifacts.
- **Reproduction:** Workflow `A -> B`; A writes `A.txt` and succeeds; B starts and is paused. Resume B with `fromCheckpointId` = the `task_start` checkpoint. Observed: A is **not** re-run (`aRuns === 1`), `A.txt` is gone, B runs against the rolled-back tree and fails; A still reports `succeeded` and its `text` artifact still exists.
- **Impact:** After a checkpoint rollback, the DAG state and the filesystem disagree. Downstream nodes can consume artifacts whose files no longer exist, and the task can complete with a workspace that does not match the artifact history. This breaks the rollback/resume contract and makes recovery nondeterministic.
- **Fix:** Make `fromCheckpointId` a true execution rewind: for every node run started after the checkpoint (use `node_runs.started_at`/`created_at` and the checkpoint’s `nodeRunId`/`createdAt`), create a new pending attempt and supersede its artifacts (reuse the logic in `retry()`), preserving only runs at or before the checkpoint. Alternatively, reject `fromCheckpointId` unless every later run is paused/failed and document that it is a file-only rewind. Add a regression test for `A -> B`, rollback to task start, and assert both A and B re-run.

#### M4. An adapter exception leaves the session permanently `running` and is reported as non-retryable `E_NODE_FAILED`

- **Location:** `core/src/orchestrator/engine.ts:1010-1035`; `#turn` has `try/finally` but no `catch`, so the session state is only updated on the normal path at line 1022. `core/src/orchestrator/engine.ts:484` maps any non-`RunError` exception to `E_NODE_FAILED`, which is not in `canRetry` (line 32).
- **Reproduction:** A ScriptedAdapter throws `Error('adapter boom')` for a task node. Observed: task `failed`, node `failed/E_NODE_FAILED`, and the created session remains `state='running'` forever.
- **Impact:** Any adapter that throws instead of returning a result (Codex missing/read-failed MCP config, unexpected JSON/RPC error, a sink callback throwing) leaves a stuck session that cannot accept later messages, and loses the retry path even though `E_ADAPTER_CRASH` is the intended retryable code.
- **Fix:** Wrap `adapter.run`/persistence in `#turn` with `catch (error)`: update the session to `failed` (unless `state='closed'`), add an assistant error message/usage if available, and rethrow `new RunError('E_ADAPTER_CRASH', message)`. In `#runNode`, map unknown errors to `E_ADAPTER_CRASH` (or preserve a whitelisted code), not `E_NODE_FAILED`. Add a test asserting the session is not `running` and the node error is retryable.

#### M5. A second `always_allow` approval for the same tool/workspace/agent/provenance crashes with a DB unique-constraint error and rolls back the approval

- **Location:** `core/src/tools/invoke.ts:86` inserts into `policy_rules` without conflict handling; the unique key is defined at `core/src/store/db.ts:55-56`.
- **Reproduction:** Two pending tool approvals with `tool='quorum_create_checkpoint'`, same `workspaceId`, `agentId='codex'`, `provenance='mcp'`. Resolve the first with `always_allow` (OK), resolve the second with `always_allow`. Observed: `ERR_SQLITE_ERROR UNIQUE constraint failed: policy_rules.tool, ...`; the second approval remains `pending` and the API returns a 500.
- **Impact:** Repeating “Always allow” for the same tool/agent (a normal UI action) becomes a permanent 500 loop; the user must choose `allow_once` or `deny`. Approval state is rolled back, which is confusing and can block the waiting tool call.
- **Fix:** Use `INSERT INTO policy_rules ... ON CONFLICT(tool,workspace_id,agent_id,provenance) DO UPDATE SET decision=excluded.decision,created_at=excluded.created_at` (or `INSERT OR REPLACE`). Add a test resolving two identical always-allow approvals; both must succeed and leave one rule.

#### M6. Relay WebSocket backpressure silently drops events and advances the replay cursor without `resync_required`

- **Location:** `core/src/main.ts:119` gives the virtual relay link `bufferedAmount:()=>0`; `core/src/sync/relay-client.ts:142-146` returns `false` when the relay socket is over 4 MiB, and `relay-client.ts:171-174` only handles that failure for `t:'res'` messages. `core/src/api/ws.ts:116-121` trusts `bufferedAmount`.
- **Reproduction/impact:** With a slow/backpressured relay socket, `EventHub.#event` sends a `ws_server` frame, `RelayClient.#send` returns `false`, the frame is discarded, and `#deliver` still advances `client.cursor`. The remote client never receives the event and is never told to resync, so replay is permanently incomplete for that socket.
- **Fix:** Make `Link.send` return `boolean` (or throw) and propagate `RelayClient.#send`’s result through the virtual link. In `EventHub.#event`, if a send fails, send `resync_required` (or close with 4008) and do not advance the cursor past the lost event. Alternatively, expose the relay socket’s real `bufferedAmount` on the virtual link and close at the 16 MiB limit. Add a test with a forced `#send` failure.

#### M7. Gemini and DeepSeek CLI adapters are not wired to the Quorum MCP config, even when the node requests tools

- **Location:** `core/src/agents/cli.ts:26-56`; the `gemini_cli` branch builds args with no `req.mcpConfigPath`, and the `deepseek_cli` branch only passes `--profile headless` + `DSH_HOME`. The engine writes the MCP server/token into `runDir/mcp.json` (`core/src/orchestrator/engine.ts:968`), but that file is only consumed by the Codex, Claude, and agy paths; these two adapters do not wire an equivalent. The default workflow requests `quorum_inspect_diff`/`quorum_search_papers` for `plan_gemini` and `quorum_inspect_diff` for the DeepSeek checker.
- **Reproduction:** Inspect `CliAdapter.run` for `kind === 'gemini_cli'`/`'deepseek_cli'`: neither branch references `req.mcpConfigPath`, `QUORUM_URL`, `QUORUM_TOKEN`, or any MCP settings file. (`DSH_HOME` is a fresh empty profile directory.) No error is raised when `req.tools` is non-empty.
- **Impact:** Unless the user's external CLI profile independently installs the same Quorum MCP server, the two default planning/review agents run without the tool surface the workflow and prompts promise. The DeepSeek checker cannot call `quorum_inspect_diff` (“Use quorum_inspect_diff for the full diff”) and must fall back to ad-hoc Git/file reads, which is both a spec deviation and a weaker review boundary.
- **Fix:** For every CLI adapter that can be given `req.tools`, wire `mcpConfigPath` (or write the equivalent profile/settings file) into that CLI’s supported MCP configuration and pass `QUORUM_URL`/`QUORUM_TOKEN` in its environment, exactly as the Codex path does. If a CLI has no verifiable MCP configuration, fail the node with `E_ADAPTER_CRASH` when `req.tools.length > 0` instead of silently dropping the tools. Add a test that each CLI branch receives the MCP server/token for a non-empty `req.tools`.

#### M8. Transient HTTP 5xx/408 provider errors are classified as `ok`, so the HTTP adapter skips its retry loop

- **Location:** `core/src/gateway/quota.ts:15-19` returns `'ok'` for every non-401/402/403/429/529 status, including 500/502/503/504/408. `core/src/agents/http-llm.ts:79-90` therefore throws `E_ADAPTER_CRASH` immediately instead of retrying.
- **Reproduction:** `classify(500,'')`, `classify(502,'')`, `classify(503,'')`, `classify(408,'')` all return `'ok'`.
- **Impact:** A single provider 5xx/gateway timeout consumes one node attempt and 5 s backoff rather than the adapter’s 3-attempt transient retry; with `maxRetries` default 1, two consecutive 5xx fail the node. This is the opposite of the gateway’s own `transient` retry contract.
- **Fix:** Return `'transient'` for `status === 408 || status === 425 || status === 429 || status >= 500` (429 non-quota stays transient). Keep 4xx schema/model/auth classification separate. Add a table-driven test for 408/429/500/502/503/504.

---

### Minor

#### m1. `secretHint` exposes the entire secret when the secret is ≤ 4 characters

- **Location:** `core/src/gateway/accounts.ts:69` sets `secretHint:'…'+secret.slice(-4)` without a minimum secret length; `Accounts.save` only rejects empty/newline secrets.
- **Impact:** A short API key/password is returned verbatim in `Account.secretHint` (e.g. `secret:'abc'` → `…abc`), defeating the “hint only” design.
- **Fix:** Only emit a hint when `secret.length >= 12`; otherwise omit `secretHint`. Consider rejecting secrets shorter than 8 characters at the route.

#### m2. Deleting a self-refine loop’s `worker` deletes the entire loop instead of editing/rejecting the step

- **Location:** `core/src/orchestrator/dag.ts:134-135`: for `role === 'worker'`, `removed` is set to the **parent loop**, so the subsequent `def.nodes.filter(node => node.id !== removed.id)` removes the whole loop.
- **Repro:** `planDeletion(def,'experiment_loop.worker','suggested')` on `workflows/research-experiment.yaml` returns a plan whose node list no longer contains `experiment_loop`; all downstream inputs become unsatisfied/invalid.
- **Impact:** The DAG editor’s dry-run preview is misleading; applying is rejected only because validation happens to fail. Deleting a loop step should either collapse the loop (like `checker`) or return a targeted “cannot delete the only worker” error.
- **Fix:** Handle `worker` explicitly: remove the `worker` field, convert/reject the loop shape, add a `collapsedLoops` or validation error, and never substitute the parent loop for the addressed subnode.

#### m3. `DeleteNodeRequest.force` is accepted by the schema but never used

- **Location:** `core/src/api/routes.ts:98-108` ignores `body.force`; `core/src/protocol/schemas.ts:91` accepts the optional field.
- **Impact:** Clients that send `force:true` expect an override (the DTO advertises it), but the route still returns 422. Either implement the documented semantics or remove the field.
- **Fix:** Either reject `force` at schema level, or define exactly what it overrides (e.g. incomplete `unsatisfiedInputs`) and apply it before `saveWorkflow`.

#### m4. `checkpointOn` workflow policy is never consulted

- **Location:** `core/src/orchestrator/engine.ts:384,461,550,627,666` create checkpoints unconditionally; `core/src/orchestrator/templates.ts:11` and `core/src/protocol/workflow.ts:30` expose `checkpointOn`.
- **Repro:** A workflow with `policy.checkpointOn: []` still produces `task_start` and `node_succeeded` checkpoints.
- **Impact:** Users cannot reduce checkpoint/storage churn or align checkpointing with their policy. The safety-critical `quota_pause`/`pre_rollback` checkpoints should remain mandatory, but the configurable ones are ignored.
- **Fix:** Gate `task_start`/`lock_transfer`/`node_succeeded`/`loop_iteration`/`manual` creation on `policy.checkpointOn.includes(reason)`; always keep `quota_pause` and `pre_rollback` (document the exceptions). Add a test with an empty list.

---

## Positive verification notes

The following areas were inspected and are materially sound:

- **Auth/scope plumbing:** local token (`full`), bridge token (`bridge`), run-scoped MCP tokens (`mcp` with binding), and paired device tokens (`full`/`read`/`approve`) are separated in `core/src/main.ts:253-263`; route scope sets are consistent (`read`, `approve`, `operations`, `bridge`, `approvalWrite`). MCP run tokens are HMAC-signed, checked against the active-run map and canonical binding, and `Tools.invoke` rejects context/workspace spoofing and non-whitelisted tools (`core/src/tools/invoke.ts:104-118`). WebSocket denies `mcp`/`bridge` scopes and restricts `approve` topics (`core/src/api/ws.ts:77-79,101-104`). Remote-only/loopback-only route transports are enforced.
- **Secrets/Keychain:** account secrets are stored in Keychain (`secret_ref` only), never returned by `Account` (`hasSecret`/`secretHint`), `Accounts.save` refuses empty/newline secrets, and run logs are redacted with the run token plus account secret (`core/src/orchestrator/engine.ts:1007`). Local token/config/tls files use `0600`/`0700`, and bridge endpoint auth uses a hashed timing-safe path with rate limiting and an origin allowlist.
- **Locking/outbox:** FIFO workspace lock (50 concurrent writer test), idempotent release, re-entrant depth, DB mirror cleared on recovery, WAL SQLite, transactional outbox (`appendEvent` refuses non-transactional writes), event prune preserving the sequence high-water mark, and loopback WS replay/resync/cursor handling. The 123-test Node suite covers these.
- **Git mechanics (apart from C2/C3):** checkpoints use a temporary index to preserve the user’s staged/unstaged state; commit refs are deleted if the DB insert fails; merge uses a disposable worktree, CAS `update-ref` and conflict reporting; per-file rollback is literal-path and protected-path checked; `readOnlySnapshot.close` performs a dirty-tree check.
- **Orchestrator happy paths:** strict quota pauses the current task and releases the lock with a `quota_pause` checkpoint; exact-model failover selects only accounts serving the same upstream model (tested); loop stagnation/exit and human grants work; daemon recovery clears stale locks, kills matching orphan process groups, and pauses active tasks.
- **Sync crypto:** pairing proofs use HMAC with timing-safe comparison; device revocation is recursive and disconnects relay/WS clients; relay E2EE uses X25519 HKDF + ChaCha20-Poly1305, separate send/receive keys, AAD binding, and strictly increasing receive counters (replay test passes); relay hello/allow frames are Ed25519-signed with nonce/clock checks.
- **Adapters:** Codex app-server framing/approval bridge/interrupt path, CLI exhaustion regex detection, HTTP SSE parsers for OpenAI/Anthropic/Gemini, tool-call round budget, and MCP bridge stateless Streamable HTTP + scope filtering are correctly structured; the 7 Swift wire tests and MCP tests pass.

## Auxiliary deliverable

- **`.quorum/verify.sh`** created (mode `755`). It runs `npm run typecheck`, `npm test`, `swift build --package-path apple`, and `swift test --package-path apple`.
- `./.quorum/verify.sh` was executed twice and exited **0**; the final run ended with `verify: all checks passed`.
- The script detects two environment quirks instead of masking real failures: it adds `--disable-sandbox` only when `sandbox-exec` is unusable (DSH sandbox), and adds the toolchain’s `libTestingMacros.dylib` plugin only when the selected Swift toolchain ships it but SwiftPM omits it.
- Note: the repository’s `.gitignore` contains `.quorum/`, so the script exists in the working tree but is not tracked by Git. If it must ship in the repository, force-add it (`git add -f .quorum/verify.sh`) or narrow that ignore rule; neither was done here to respect the two-file edit constraint.

## Verification run

- `npm run typecheck` — **pass**
- `npm test` — **123/123 pass**
- `swift build --package-path apple` — **pass** with `--disable-sandbox` under this harness (plain SwiftPM sandbox is blocked by the DSH file sandbox; see `.quorum/verify.sh`)
- `swift test --package-path apple` — **7/7 pass** with `--disable-sandbox` and the toolchain’s Testing macro plugin
- Targeted reproductions (in-memory daemon fixtures): global quota/queued task, protected paths, read-only Git ref write, pairing brute force, bridge experiment/status, checkpoint-resume stale state, adapter exception, duplicate always-allow, `checkpointOn`, HTTP `classify`.
