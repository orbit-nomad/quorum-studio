import Foundation
import Observation

public enum ConnectionState: Sendable, Equatable {
    case connecting
    case connected(route: Endpoint.Kind, daemonName: String)
    case previewOffline(reason: String)
    case disconnected(reason: String)

    public var isLive: Bool {
        if case .connected = self { return true }
        return false
    }

    public var label: String {
        switch self {
        case .connecting: "Connecting…"
        case .connected(let route, let name): "\(name) · \(route.rawValue.capitalized)"
        case .previewOffline: "Offline Preview (Demo Data)"
        case .disconnected: "Reconnecting…"
        }
    }
}

@MainActor
@Observable
public final class QuorumAppStore {
    // Connection & daemon health
    public var connectionState: ConnectionState = .connecting
    public var health: Health?
    public var syncStatus: SyncStatus?
    public var lastSyncedAt: Date?
    public var lastErrorMessage: String?

    // Domain state
    public var agents: [AgentProfile] = []
    public var workflows: [WorkflowSummary] = []
    public var activeWorkflowDoc: WorkflowDocument?
    public var tasks: [TaskSummary] = []
    public var selectedTaskDetail: TaskDetail?
    public var sessions: [SessionSummary] = []
    public var messagesBySession: [String: [Message]] = [:]
    public var streamingBuffers: [String: String] = [:]
    public var workspaces: [Workspace] = []
    public var activeDiff: WorkspaceDiff?
    public var terminalScrollback: [String: String] = [:]
    public var accounts: [Account] = []
    public var quotaOverview: QuotaOverview = .init(items: [], overall: .init(severity: .gray))
    public var quotaHistoryByAccount: [String: QuotaHistory] = [:]
    public var approvals: [Approval] = []
    public var devices: [Device] = []
    public var activeDeletionPlan: NodeDeletionPlan?
    public var strictPauseOnQuotaExhausted: Bool = true
    public var activeQuotaPauseAlert: QuotaExhaustedPayload?
    public var quotaDisplayRemaining: Bool = true
    public var selectedQuotaAccountId: String?
    public var isRefreshingQuotas: Bool = false

    // Selection state
    public var selectedMode: WorkflowMode = .serialShared
    public var selectedTaskId: String?
    public var selectedSessionId: String?
    public var selectedWorkspaceId: String?

    public let apiClient: QuorumAPIClient
    private let eventStream: QuorumEventStream
    private var lastLoadedEndpoints: [Endpoint] = []

    public init(
        baseURL: URL = URL(string: "http://127.0.0.1:47200")!,
        bearerToken: String? = nil,
        loadPreviewIfOffline: Bool = true
    ) {
        let token = bearerToken ?? QuorumKeychain.readLocalLoopbackToken()
        let client = QuorumAPIClient(baseURL: baseURL, bearerToken: token)
        self.apiClient = client
        self.eventStream = QuorumEventStream(apiClient: client)
        if loadPreviewIfOffline {
            self.loadSamplePreviewState()
        }
    }

    public var pendingApprovals: [Approval] {
        approvals.filter { $0.state == .pending }
    }

    public var overallSeverity: Severity {
        quotaOverview.overall.severity
    }

    public var activeTask: TaskSummary? {
        if let selectedTaskId, let match = tasks.first(where: { $0.id == selectedTaskId }) {
            return match
        }
        return tasks.first
    }

    public var activeSession: SessionSummary? {
        if let selectedSessionId, let match = sessions.first(where: { $0.id == selectedSessionId }) {
            return match
        }
        return sessions.first
    }

    public var selectedQuotaSnapshot: QuotaSnapshot? {
        if let selectedQuotaAccountId, let match = quotaOverview.items.first(where: { $0.accountId == selectedQuotaAccountId }) {
            return match
        }
        return quotaOverview.items.first
    }

    // MARK: - Connection & Sync

    public func connect(baseURL: URL? = nil, token: String? = nil, pinnedFingerprint: String? = nil) async {
        connectionState = .connecting
        if let baseURL {
            await apiClient.configure(baseURL: baseURL, bearerToken: token ?? QuorumKeychain.readLocalLoopbackToken(), pinnedFingerprint: pinnedFingerprint)
        } else if let localToken = token ?? QuorumKeychain.readLocalLoopbackToken() {
            let current = await apiClient.baseURL
            await apiClient.configure(baseURL: current, bearerToken: localToken, pinnedFingerprint: pinnedFingerprint)
        }

        do {
            let health = try await apiClient.health()
            self.health = health
            let routeKind: Endpoint.Kind = (await apiClient.baseURL.host == "127.0.0.1") ? .loopback : .tailscale
            self.connectionState = .connected(route: routeKind, daemonName: health.daemonName)
            await refreshAll()
            await eventStream.start(
                onFrame: { [weak self] frame in
                    await self?.handle(frame: frame)
                },
                onStateChange: { [weak self] connected in
                    await MainActor.run {
                        guard let self else { return }
                        if !connected, case .connected = self.connectionState {
                            self.connectionState = .disconnected(reason: "Stream interrupted — auto-reconnecting")
                        }
                    }
                }
            )
        } catch {
            self.connectionState = .previewOffline(reason: error.localizedDescription)
            if self.tasks.isEmpty {
                loadSamplePreviewState()
            }
        }
    }

    public func switchRoute(_ endpoint: Endpoint) async {
        guard let url = URL(string: endpoint.url) else { return }
        let token = await apiClient.bearerToken
        let fp = await apiClient.pinnedFingerprint
        await connect(baseURL: url, token: token, pinnedFingerprint: fp)
    }

    public func refreshAll() async {
        do {
            async let agentsReq = apiClient.listAgents()
            async let workflowsReq = apiClient.listWorkflows()
            async let tasksReq = apiClient.listTasks()
            async let sessionsReq = apiClient.listSessions()
            async let workspacesReq = apiClient.listWorkspaces()
            async let accountsReq = apiClient.listAccounts()
            async let quotasReq: QuotaOverview = {
                if let providers = try? await apiClient.getProviderQuotas(), !providers.items.isEmpty {
                    return providers
                }
                return try await apiClient.getQuotas(includeDiscovered: true)
            }()
            async let approvalsReq = apiClient.listApprovals()
            async let syncReq = apiClient.getSyncStatus()

            self.agents = try await agentsReq
            self.workflows = try await workflowsReq
            self.tasks = try await tasksReq
            self.sessions = try await sessionsReq
            self.workspaces = try await workspacesReq
            self.accounts = try await accountsReq
            self.quotaOverview = try await quotasReq
            self.approvals = try await approvalsReq
            let sync = try await syncReq
            self.syncStatus = sync
            self.lastLoadedEndpoints = QuorumDiscovery.prioritizedRoutes(from: sync.endpoints)
            self.lastSyncedAt = Date()
            self.lastErrorMessage = nil

            if selectedTaskId == nil { selectedTaskId = tasks.first?.id }
            if selectedSessionId == nil { selectedSessionId = sessions.first?.id }
            if selectedWorkspaceId == nil { selectedWorkspaceId = workspaces.first?.id }
            if selectedQuotaAccountId == nil { selectedQuotaAccountId = quotaOverview.items.first?.accountId }

            if let wfId = workflows.first(where: { $0.id == "default-six-agent" })?.id ?? workflows.first?.id {
                self.activeWorkflowDoc = try? await apiClient.getWorkflow(id: wfId)
            }
            if let tid = selectedTaskId {
                self.selectedTaskDetail = try? await apiClient.getTask(id: tid)
            }
            if let sid = selectedSessionId {
                self.messagesBySession[sid] = (try? await apiClient.listMessages(sessionId: sid)) ?? []
            }
            if let wid = selectedWorkspaceId {
                self.activeDiff = try? await apiClient.workspaceDiff(workspaceId: wid)
            }
        } catch {
            self.lastErrorMessage = error.localizedDescription
        }
    }

    public func refreshMultiAIQuotas() async {
        isRefreshingQuotas = true
        defer { isRefreshingQuotas = false }
        guard connectionState.isLive else {
            lastSyncedAt = Date()
            return
        }
        do {
            try? await apiClient.refreshQuotas(includeDiscovered: true)
            if let providers = try? await apiClient.getProviderQuotas(refresh: true) {
                self.quotaOverview = providers
            } else {
                self.quotaOverview = try await apiClient.getQuotas(includeDiscovered: true)
            }
            if selectedQuotaAccountId == nil || !quotaOverview.items.contains(where: { $0.accountId == selectedQuotaAccountId }) {
                selectedQuotaAccountId = quotaOverview.items.first?.accountId
            }
            self.lastSyncedAt = Date()
        } catch {
            self.lastErrorMessage = error.localizedDescription
        }
    }

    // MARK: - Actions

    public func resolveApproval(_ approval: Approval, decision: ApprovalDecision, grantIterations: Int64? = nil, note: String? = nil) async {
        let resolvedState: ApprovalState = (decision == .deny) ? .denied : .allowed
        if let idx = approvals.firstIndex(where: { $0.id == approval.id }) {
            approvals[idx] = Approval(
                id: approval.id, kind: approval.kind, state: resolvedState, risk: approval.risk,
                title: approval.title, summary: approval.summary, detail: approval.detail,
                taskId: approval.taskId, nodeId: approval.nodeId, sessionId: approval.sessionId,
                workspaceId: approval.workspaceId, agentId: approval.agentId, tool: approval.tool,
                command: approval.command, files: approval.files, provenance: approval.provenance,
                allowAlways: approval.allowAlways, allowGrantIterations: approval.allowGrantIterations,
                requestedAt: approval.requestedAt, expiresAt: approval.expiresAt, decision: decision,
                resolvedAt: Int64(Date().timeIntervalSince1970 * 1000), resolvedBy: approval.resolvedBy, note: note
            )
        }
        guard connectionState.isLive else { return }
        do {
            let updated = try await apiClient.resolveApproval(
                id: approval.id,
                request: ResolveApprovalRequest(decision: decision, note: note, grantIterations: grantIterations)
            )
            upsertApproval(updated)
        } catch {
            lastErrorMessage = error.localizedDescription
        }
    }

    public func sendChatMessage(text: String) async {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        guard let session = activeSession else { return }

        let now = Int64(Date().timeIntervalSince1970 * 1000)
        let localSeq = Int64((messagesBySession[session.id]?.count ?? 0) + 1)
        let optimistic = Message(
            id: "msg_local_\(UUID().uuidString.prefix(8))",
            sessionId: session.id,
            seq: localSeq,
            role: .user,
            provenance: .user,
            parts: [.text(trimmed)],
            createdAt: now
        )
        messagesBySession[session.id, default: []].append(optimistic)

        guard connectionState.isLive else { return }
        do {
            let saved = try await apiClient.sendMessage(sessionId: session.id, request: SendMessageRequest(text: trimmed))
            if var list = messagesBySession[session.id], let idx = list.firstIndex(where: { $0.id == optimistic.id }) {
                list[idx] = saved
                messagesBySession[session.id] = list
            }
        } catch {
            lastErrorMessage = error.localizedDescription
        }
    }

    public func togglePauseActiveTask() async {
        guard let task = activeTask else { return }
        let shouldPause = (task.state == .running || task.state == .waitingApproval)
        if !connectionState.isLive {
            if let idx = tasks.firstIndex(where: { $0.id == task.id }) {
                let nextState: TaskState = shouldPause ? .paused : .running
                let nextHud: HudStatus = shouldPause ? .paused : .working
                tasks[idx] = TaskSummary(
                    id: task.id, title: task.title, mode: task.mode, workflowId: task.workflowId,
                    workflowRevision: task.workflowRevision, workspaceId: task.workspaceId,
                    parentWorkspaceId: task.parentWorkspaceId, state: nextState,
                    pauseReason: shouldPause ? .user : nil, hudStatus: nextHud,
                    currentNodeIds: task.currentNodeIds, progress: task.progress, usage: task.usage,
                    createdAt: task.createdAt, updatedAt: Int64(Date().timeIntervalSince1970 * 1000),
                    startedAt: task.startedAt, endedAt: task.endedAt
                )
            }
            return
        }
        do {
            let updated = shouldPause
                ? try await apiClient.pauseTask(id: task.id, reason: "Paused by user")
                : try await apiClient.resumeTask(id: task.id)
            upsertTask(updated)
        } catch {
            lastErrorMessage = error.localizedDescription
        }
    }

    public func previewDeleteWorkflowNode(nodeId: String) async {
        guard let doc = activeWorkflowDoc else { return }
        if !connectionState.isLive {
            // Compute immediate local dry-run preview mirroring DAG deletion logic
            let nodes = doc.definition.nodes
            let removedEdges: [EdgeRef] = nodes.flatMap { node -> [EdgeRef] in
                var list: [EdgeRef] = []
                if node.id == nodeId {
                    list.append(contentsOf: node.needs.map { EdgeRef(from: $0, to: nodeId) })
                } else if node.needs.contains(nodeId) {
                    list.append(EdgeRef(from: nodeId, to: node.id))
                }
                return list
            }
            let targetNeeds = nodes.first(where: { $0.id == nodeId })?.needs ?? []
            let dependents = nodes.filter { $0.needs.contains(nodeId) }
            let suggested = dependents.flatMap { dep in
                targetNeeds.map { EdgeRef(from: $0, to: dep.id) }
            }
            self.activeDeletionPlan = NodeDeletionPlan(
                workflowId: doc.summary.id,
                nodeId: nodeId,
                dryRun: true,
                applied: false,
                removedEdges: removedEdges,
                suggestedEdges: suggested,
                inputRebinds: dependents.compactMap { dep in
                    targetNeeds.first.map { InputRebind(nodeId: dep.id, input: "upstream", fromBefore: nodeId, fromAfter: $0) }
                },
                unsatisfiedInputs: [],
                collapsedLoops: [],
                validation: ValidationReport(valid: true, issues: [], topoOrder: nodes.map(\.id).filter { $0 != nodeId }),
                revision: doc.summary.revision
            )
            return
        }
        do {
            self.activeDeletionPlan = try await apiClient.deleteWorkflowNode(
                workflowId: doc.summary.id,
                nodeId: nodeId,
                request: DeleteNodeRequest(dryRun: true, rewire: .suggested, baseRevision: doc.summary.revision)
            )
        } catch {
            lastErrorMessage = error.localizedDescription
        }
    }

    public func confirmDeleteWorkflowNode(nodeId: String) async {
        guard let doc = activeWorkflowDoc else { return }
        if !connectionState.isLive {
            var def = doc.definition
            let targetNeeds = def.nodes.first(where: { $0.id == nodeId })?.needs ?? []
            def.nodes.removeAll { $0.id == nodeId }
            def.nodes = def.nodes.map { node in
                var updated = node
                switch updated {
                case .agent(var a):
                    if a.needs.contains(nodeId) {
                        a.needs = Array(Set(a.needs.filter { $0 != nodeId } + targetNeeds))
                    }
                    updated = .agent(a)
                case .debate(var d):
                    if d.needs.contains(nodeId) {
                        d.needs = Array(Set(d.needs.filter { $0 != nodeId } + targetNeeds))
                    }
                    updated = .debate(d)
                case .loop(var l):
                    if l.needs.contains(nodeId) {
                        l.needs = Array(Set(l.needs.filter { $0 != nodeId } + targetNeeds))
                    }
                    updated = .loop(l)
                case .gate(var g):
                    if g.needs.contains(nodeId) {
                        g.needs = Array(Set(g.needs.filter { $0 != nodeId } + targetNeeds))
                    }
                    updated = .gate(g)
                case .command(var c):
                    if c.needs.contains(nodeId) {
                        c.needs = Array(Set(c.needs.filter { $0 != nodeId } + targetNeeds))
                    }
                    updated = .command(c)
                case .unknown: break
                }
                return updated
            }
            let nextSummary = WorkflowSummary(
                id: doc.summary.id, name: doc.summary.name, description: doc.summary.description,
                mode: doc.summary.mode, builtin: false, revision: doc.summary.revision + 1,
                nodeCount: Int64(def.nodes.count), valid: true,
                updatedAt: Int64(Date().timeIntervalSince1970 * 1000)
            )
            self.activeWorkflowDoc = WorkflowDocument(summary: nextSummary, definition: def, yaml: doc.yaml, validation: ValidationReport(valid: true, issues: [], topoOrder: def.nodes.map(\.id)))
            self.activeDeletionPlan = nil
            return
        }
        do {
            _ = try await apiClient.deleteWorkflowNode(
                workflowId: doc.summary.id,
                nodeId: nodeId,
                request: DeleteNodeRequest(dryRun: false, rewire: .suggested, baseRevision: doc.summary.revision)
            )
            self.activeWorkflowDoc = try await apiClient.getWorkflow(id: doc.summary.id)
            self.activeDeletionPlan = nil
        } catch {
            lastErrorMessage = error.localizedDescription
        }
    }

    // MARK: - Event Stream Reducer

    public func handle(frame: ServerFrame) async {
        switch frame {
        case .hello(_, let daemonId, _, _, _, _):
            if let health {
                self.health = Health(
                    status: health.status, protocolVersion: 1, version: health.version,
                    daemonId: daemonId, daemonName: health.daemonName, startedAt: health.startedAt,
                    uptimeMs: health.uptimeMs, capabilities: health.capabilities, degradedReasons: health.degradedReasons
                )
            }
        case .resyncRequired:
            await refreshAll()
        case .event(let event):
            reduce(event: event)
        case .replayDone, .pong, .error, .unknown:
            break
        }
    }

    public func reduce(event: EventFrame) {
        self.lastSyncedAt = event.ts.epochDate
        switch event.payload {
        case .taskState(let payload):
            upsertTask(payload.task)
        case .nodeTransition(let payload):
            if let detail = selectedTaskDetail, detail.task.id == payload.taskId {
                var nodes = detail.nodes
                let updated = NodeRunSummary(
                    taskId: payload.taskId, nodeId: payload.nodeId, runId: payload.runId,
                    kind: payload.kind, state: payload.to, agentId: payload.agentId,
                    accountId: payload.accountId, model: payload.model, attempt: payload.attempt,
                    iteration: payload.iteration, maxIterations: payload.maxIterations,
                    loopId: payload.loopId, role: payload.role, outputArtifactId: payload.artifactId,
                    checkpointId: payload.checkpointId, error: payload.error
                )
                if let idx = nodes.firstIndex(where: { $0.nodeId == payload.nodeId && $0.role == payload.role }) {
                    nodes[idx] = updated
                } else {
                    nodes.append(updated)
                }
                self.selectedTaskDetail = TaskDetail(
                    task: detail.task, prompt: detail.prompt, nodes: nodes,
                    branch: detail.branch, baseRef: detail.baseRef,
                    latestCheckpointId: payload.checkpointId ?? detail.latestCheckpointId,
                    policy: detail.policy
                )
            }
        case .sessionDelta(let delta):
            if let chunk = delta.text {
                streamingBuffers[delta.sessionId, default: ""] += chunk
            }
            if delta.done {
                let fullText = streamingBuffers.removeValue(forKey: delta.sessionId) ?? ""
                if !fullText.isEmpty {
                    let seq = Int64((messagesBySession[delta.sessionId]?.count ?? 0) + 1)
                    let msg = Message(
                        id: delta.messageId, sessionId: delta.sessionId, seq: seq,
                        role: .assistant, provenance: .agent,
                        parts: [.text(fullText)], usage: delta.usage, createdAt: event.ts
                    )
                    messagesBySession[delta.sessionId, default: []].append(msg)
                }
            }
        case .quotaUpdated(let snapshot):
            var items = quotaOverview.items
            if let idx = items.firstIndex(where: { $0.accountId == snapshot.accountId }) {
                items[idx] = snapshot
            } else {
                items.append(snapshot)
            }
            let worst = items.max(by: { ($0.usedPercent ?? -1) < ($1.usedPercent ?? -1) })
            self.quotaOverview = QuotaOverview(
                items: items,
                overall: .init(severity: worst?.severity ?? .gray, maxUsedPercent: worst?.usedPercent, accountId: worst?.accountId)
            )
        case .quotaExhausted(let payload):
            if payload.action == .paused {
                self.activeQuotaPauseAlert = payload
            }
        case .approvalRequested(let approval), .approvalResolved(let approval):
            upsertApproval(approval)
        case .workspaceDiff(let payload):
            if selectedWorkspaceId == payload.workspaceId {
                self.activeDiff = WorkspaceDiff(
                    workspaceId: payload.workspaceId, base: payload.base, head: "worktree",
                    stats: payload.stats, files: payload.files, patch: activeDiff?.patch, truncated: payload.truncated
                )
            }
        case .terminalOutput(let payload):
            if let raw = Data(base64Encoded: payload.dataB64), let chunk = String(data: raw, encoding: .utf8) {
                terminalScrollback[payload.terminalId, default: ""] += chunk
            }
        case .unknown:
            break
        }
    }

    private func upsertTask(_ task: TaskSummary) {
        if let idx = tasks.firstIndex(where: { $0.id == task.id }) {
            tasks[idx] = task
        } else {
            tasks.insert(task, at: 0)
        }
    }

    private func upsertApproval(_ approval: Approval) {
        if let idx = approvals.firstIndex(where: { $0.id == approval.id }) {
            approvals[idx] = approval
        } else {
            approvals.insert(approval, at: 0)
        }
    }

    // MARK: - Honest Offline Preview Data (clearly labeled in UI when daemon is not running)

    public func loadSamplePreviewState() {
        let now = Int64(Date().timeIntervalSince1970 * 1000)
        let wsMain = Workspace(
            id: "ws_main", name: "quorum-studio", kind: .repo,
            path: "/Users/xiaohu/orca/projects/quorum-studio",
            repoRoot: "/Users/xiaohu/orca/projects/quorum-studio",
            branch: "main", headSha: "b52aef0", dirty: true,
            lock: LockState(
                held: true,
                holder: LockHolder(kind: .nodeRun, id: "nrun_codex_1", taskId: "task_demo_serial", nodeId: "code_review_loop", agentId: "codex"),
                acquiredAt: now - 140_000, waiters: 1
            ),
            createdAt: now - 86_400_000, updatedAt: now - 5_000
        )
        let wsFront = Workspace(
            id: "ws_wt_front", name: "quorum-studio · frontend", kind: .worktree,
            path: "~/Library/Application Support/QuorumStudio/worktrees/quorum/frontend",
            repoRoot: wsMain.path, parentWorkspaceId: wsMain.id, branch: "quorum/hud-morph--frontend",
            headSha: "8c3e12a", dirty: true, lock: LockState(held: true, waiters: 0),
            createdAt: now - 3_600_000, updatedAt: now - 20_000
        )
        let wsResearch = Workspace(
            id: "ws_wt_algo", name: "quorum-studio · experiment", kind: .worktree,
            path: "~/Library/Application Support/QuorumStudio/worktrees/quorum/experiment",
            repoRoot: wsMain.path, parentWorkspaceId: wsMain.id, branch: "quorum/eval-bench--algo",
            headSha: "9f11a04", dirty: false, lock: LockState(held: false, waiters: 0),
            createdAt: now - 2_400_000, updatedAt: now - 60_000
        )
        self.workspaces = [wsMain, wsFront, wsResearch]
        self.selectedWorkspaceId = wsMain.id

        self.agents = [
            AgentProfile(id: "gemini", displayName: "Gemini", adapter: .geminiApi, model: "gemini-3.1-pro", reasoningEffort: .high),
            AgentProfile(id: "claude", displayName: "Claude Code", adapter: .claudeCli, model: "claude-opus-5-5", reasoningEffort: .medium),
            AgentProfile(id: "chatgpt", displayName: "ChatGPT", adapter: .openaiApi, model: "gpt-6.2-chat", reasoningEffort: .high),
            AgentProfile(id: "codex", displayName: "Codex", adapter: .codexAppServer, model: "gpt-6.2-sol", reasoningEffort: .high),
            AgentProfile(id: "deepseek", displayName: "DeepSeek Harness", adapter: .deepseekCli, model: "deepseek-v4.1-flash", reasoningEffort: .high),
            AgentProfile(id: "agy", displayName: "Antigravity", adapter: .agyCli, model: "gemini-4-neon", reasoningEffort: .high)
        ]

        let defaultDef = WorkflowDefinition(
            id: "default-six-agent",
            name: "Default Six-Agent Delivery",
            description: "Gemini + Claude Code planning → GPT Chat review → Codex ⇄ DeepSeek loop → Antigravity test & aesthetic loop → ChatGPT acceptance.",
            mode: .serialShared,
            agents: [
                "gemini": .init(profile: "gemini", reasoningEffort: .high),
                "claude": .init(profile: "claude", reasoningEffort: .medium),
                "chatgpt": .init(profile: "chatgpt", reasoningEffort: .high),
                "codex": .init(profile: "codex", reasoningEffort: .high),
                "deepseek": .init(profile: "deepseek", reasoningEffort: .high),
                "agy": .init(profile: "agy", reasoningEffort: .high)
            ],
            nodes: [
                .agent(AgentNode(id: "plan_gemini", title: "Gemini · Plan A", agent: "gemini", role: "planner", access: .read, needs: [], output: .plan)),
                .agent(AgentNode(id: "plan_claude", title: "Claude Code · Plan B", agent: "claude", role: "planner", access: .read, needs: [], output: .plan)),
                .debate(DebateNode(id: "debate", title: "Cross-Debate", needs: ["plan_gemini", "plan_claude"], participants: [.init(agent: "gemini", planInput: "plan_a"), .init(agent: "claude", planInput: "plan_b")])),
                .agent(AgentNode(id: "plan_review", title: "GPT Chat · Plan Review", agent: "chatgpt", role: "plan_reviewer", access: .none, needs: ["debate"], output: .reviewVerdict)),
                .loop(LoopNode(
                    id: "code_review_loop", title: "Codex ⇄ DeepSeek", loopType: .makerChecker, needs: ["plan_review"],
                    maxIterations: 3,
                    maker: LoopStep(agent: "codex", access: .write, output: .patchCheckpoint),
                    checker: LoopStep(agent: "deepseek", access: .read, output: .reviewVerdict)
                )),
                .loop(LoopNode(
                    id: "test_polish_loop", title: "Antigravity · Test & Aesthetic", loopType: .selfRefine, needs: ["code_review_loop"],
                    maxIterations: 3,
                    worker: LoopStep(agent: "agy", access: .write, output: .testPolishReport)
                )),
                .agent(AgentNode(id: "final_acceptance", title: "ChatGPT · Final Accept", agent: "chatgpt", role: "acceptor", access: .none, needs: ["test_polish_loop"], output: .reviewVerdict))
            ]
        )
        let wfSummary = WorkflowSummary(
            id: defaultDef.id, name: defaultDef.name, description: defaultDef.description,
            mode: .serialShared, builtin: true, revision: 1, nodeCount: 7, valid: true, updatedAt: now
        )
        self.workflows = [
            wfSummary,
            WorkflowSummary(
                id: "research-experiment", name: "Research · Literature to Experiment",
                description: "arXiv retrieval → experiment design → GPU budget gate → Codex/DeepSeek code & runs → reproducible report.",
                mode: .serialShared, builtin: true, revision: 1, nodeCount: 7, valid: true, updatedAt: now - 3600_000
            )
        ]
        self.activeWorkflowDoc = WorkflowDocument(
            summary: wfSummary, definition: defaultDef, yaml: "# default-six-agent.yaml",
            validation: ValidationReport(valid: true, issues: [], topoOrder: defaultDef.nodes.map(\.id))
        )

        let taskSerial = TaskSummary(
            id: "task_demo_serial", title: "Build Multi-Agent MCP Orchestrator & Quota HUD",
            mode: .serialShared, workflowId: "default-six-agent", workflowRevision: 1,
            workspaceId: wsMain.id, state: .waitingApproval, hudStatus: .waitingApproval,
            currentNodeIds: ["code_review_loop"], progress: .init(done: 4, total: 7),
            usage: UsageTotals(inputTokens: 148_200, outputTokens: 32_450, cachedInputTokens: 64_000, reasoningTokens: 19_200, costUsd: 1.84),
            createdAt: now - 900_000, updatedAt: now - 4_000, startedAt: now - 880_000
        )
        let taskParallel1 = TaskSummary(
            id: "task_demo_parallel_ui", title: "Notch HUD Physics & Spring Transitions",
            mode: .parallelWorktree, workflowId: "default-six-agent", workflowRevision: 1,
            workspaceId: wsFront.id, parentWorkspaceId: wsMain.id, state: .running, hudStatus: .working,
            currentNodeIds: ["test_polish_loop"], progress: .init(done: 5, total: 7),
            usage: UsageTotals(inputTokens: 82_100, outputTokens: 18_900, cachedInputTokens: 30_000, reasoningTokens: 8_400, costUsd: 0.92),
            createdAt: now - 600_000, updatedAt: now - 10_000, startedAt: now - 590_000
        )
        let taskResearch = TaskSummary(
            id: "task_demo_research", title: "Sparse Attention Ablation on 4x H100",
            mode: .parallelWorktree, workflowId: "research-experiment", workflowRevision: 1,
            workspaceId: wsResearch.id, parentWorkspaceId: wsMain.id, state: .running, hudStatus: .working,
            currentNodeIds: ["experiment_loop"], progress: .init(done: 4, total: 7),
            usage: UsageTotals(inputTokens: 61_400, outputTokens: 14_200, cachedInputTokens: 12_000, reasoningTokens: 5_100, costUsd: 0.65),
            createdAt: now - 1_200_000, updatedAt: now - 15_000, startedAt: now - 1_150_000
        )
        self.tasks = [taskSerial, taskParallel1, taskResearch]
        self.selectedTaskId = taskSerial.id
        self.selectedTaskDetail = TaskDetail(
            task: taskSerial,
            prompt: "Implement deterministic DAG state machine, shared workspace write lock, and 3-layer quota engine.",
            nodes: [
                NodeRunSummary(taskId: taskSerial.id, nodeId: "plan_gemini", runId: "nrun_1", kind: .agent, state: .succeeded, agentId: "gemini", model: "gemini-3.1-pro"),
                NodeRunSummary(taskId: taskSerial.id, nodeId: "plan_claude", runId: "nrun_2", kind: .agent, state: .succeeded, agentId: "claude", model: "claude-opus-5-5"),
                NodeRunSummary(taskId: taskSerial.id, nodeId: "debate", runId: "nrun_3", kind: .debate, state: .succeeded, agentId: "gemini"),
                NodeRunSummary(taskId: taskSerial.id, nodeId: "plan_review", runId: "nrun_4", kind: .agent, state: .succeeded, agentId: "chatgpt", model: "gpt-6.2-chat"),
                NodeRunSummary(taskId: taskSerial.id, nodeId: "code_review_loop", runId: "nrun_5", kind: .loop, state: .waitingApproval, agentId: "codex", model: "gpt-6.2-sol", attempt: 1, iteration: 2, maxIterations: 3, role: .maker, checkpointId: "ckpt_01J_pre_codex"),
                NodeRunSummary(taskId: taskSerial.id, nodeId: "test_polish_loop", runId: "nrun_6", kind: .loop, state: .pending, agentId: "agy", model: "gemini-4-neon", maxIterations: 3, role: .worker),
                NodeRunSummary(taskId: taskSerial.id, nodeId: "final_acceptance", runId: "nrun_7", kind: .agent, state: .pending, agentId: "chatgpt", model: "gpt-6.2-chat")
            ],
            branch: "main", baseRef: "b52aef0", latestCheckpointId: "ckpt_01J_pre_codex", policy: WorkflowPolicy()
        )

        let sesMain = SessionSummary(
            id: "ses_demo_1", title: "Orchestrator Implementation · Codex",
            agentId: "codex", adapter: .codexAppServer, model: "gpt-6.2-sol",
            taskId: taskSerial.id, nodeId: "code_review_loop", workspaceId: wsMain.id,
            mount: .write, state: .waitingApproval, canSteer: true,
            usage: taskSerial.usage, createdAt: now - 800_000, lastMessageAt: now - 4_000
        )
        let sesChat = SessionSummary(
            id: "ses_demo_2", title: "Paper Review · Attention Sinks",
            agentId: "claude", adapter: .claudeCli, model: "claude-opus-5-5",
            workspaceId: wsResearch.id, mount: .read, state: .idle, canSteer: false,
            usage: UsageTotals(inputTokens: 18_400, outputTokens: 4_200), createdAt: now - 3_200_000, lastMessageAt: now - 500_000
        )
        self.sessions = [sesMain, sesChat]
        self.selectedSessionId = sesMain.id
        self.messagesBySession[sesMain.id] = [
            Message(id: "msg_1", sessionId: sesMain.id, seq: 1, role: .user, provenance: .user, parts: [.text("Run the default six-agent pipeline to build the workspace write-lock and quota engine.")], createdAt: now - 800_000),
            Message(id: "msg_2", sessionId: sesMain.id, seq: 2, role: .assistant, provenance: .quorum, parts: [.text("Gemini & Claude Code completed cross-debate. ChatGPT approved unified spec v1 with 6 acceptance criteria and issued Git checkpoint `b52aef0`.")], createdAt: now - 500_000),
            Message(id: "msg_3", sessionId: sesMain.id, seq: 3, role: .assistant, provenance: .agent, parts: [.text("DeepSeek Harness flagged a lock-release edge case on abort in iteration 1. Codex patched `core/src/workspace/lock.ts` and requests permission to run the integration test suite.")], createdAt: now - 10_000)
        ]

        self.approvals = [
            Approval(
                id: "apr_demo_1", kind: .command, state: .pending, risk: .medium,
                title: "Run backend integration suite",
                summary: "Codex wants to execute `npm test` in quorum-studio (iteration 2/3).",
                detail: "Runs `node --test` against temporary Git repositories and in-memory Keychain fixtures.",
                taskId: taskSerial.id, nodeId: "code_review_loop", sessionId: sesMain.id,
                workspaceId: wsMain.id, agentId: "codex", tool: "quorum_run_codex",
                command: "npm run typecheck && npm test",
                files: ["core/src/workspace/lock.ts", "core/src/gateway/quota.ts"],
                provenance: .mcp, allowAlways: true, allowGrantIterations: false,
                requestedAt: now - 15_000
            )
        ]

        self.accounts = [
            Account(id: "acct_codex_1", label: "Codex Plus (Primary)", provider: .openai, kind: .officialCli, cliTool: .codex, models: ["gpt-6.2-sol"], priority: 10, hasSecret: true, secretHint: "…9f2a", balanceProbe: .init(kind: .codexOauth), health: .healthy, createdAt: now - 86_400_000, updatedAt: now),
            Account(id: "acct_gemini_1", label: "Gemini CLI (Google One AI Pro)", provider: .gemini, kind: .officialCli, cliTool: .gemini, models: ["gemini-3.1-pro", "gemini-3.1-flash", "gemini-2.5-flash-lite"], priority: 10, hasSecret: true, secretHint: "…gpro", balanceProbe: .init(kind: .geminiOauth), health: .healthy, createdAt: now - 86_400_000, updatedAt: now),
            Account(id: "acct_claude_relay", label: "Claude Code (Max + Relay)", provider: .anthropic, kind: .officialCli, cliTool: .claude, models: ["claude-opus-5-5", "claude-sonnet-5"], priority: 10, hasSecret: true, secretHint: "…wrPo", balanceProbe: .init(kind: .claudeOauth), health: .healthy, createdAt: now - 86_400_000, updatedAt: now),
            Account(id: "acct_agy_1", label: "Antigravity (Primary)", provider: .antigravity, kind: .officialCli, cliTool: .agy, models: ["gemini-4-neon"], priority: 10, hasSecret: true, secretHint: "…jason", balanceProbe: .init(kind: .antigravityLocal), health: .healthy, createdAt: now - 86_400_000, updatedAt: now),
            Account(id: "acct_ds_1", label: "DeepSeek Official", provider: .deepseek, kind: .officialApi, dialect: .openai, models: ["deepseek-v4.1-flash"], priority: 10, hasSecret: true, secretHint: "…4c1e", balanceProbe: .init(kind: .deepseekBalance, unit: .cny), health: .healthy, createdAt: now - 86_400_000, updatedAt: now),
            Account(id: "acct_copilot_1", label: "GitHub Copilot Pro", provider: .copilot, kind: .officialApi, dialect: .openai, models: ["gpt-6.2-sol"], priority: 20, hasSecret: true, secretHint: "…ghp9", balanceProbe: .init(kind: .copilotApi), health: .healthy, createdAt: now - 86_400_000, updatedAt: now),
            Account(id: "acct_openrouter_1", label: "OpenRouter Credits", provider: .openrouter, kind: .relay, dialect: .openai, baseUrl: "https://openrouter.ai/api/v1", models: ["anthropic/claude-opus-5-5", "google/gemini-3.1-pro"], priority: 30, hasSecret: true, secretHint: "…or88", balanceProbe: .init(kind: .openrouterKey, unit: .usd), health: .healthy, createdAt: now - 86_400_000, updatedAt: now)
        ]

        let qCodex = QuotaSnapshot(
            accountId: "acct_codex_1", provider: .openai, label: "Codex",
            usedPercent: 36, severity: .green, exhausted: false,
            windows: [
                QuotaWindow(window: .h5, label: "Session (5h)", usedPercent: 36, resetAt: now + 9_600_000, source: .oauthApi, windowMinutes: 300, resetDescription: "Resets in 2h 40m", modelId: "gpt-6.2-sol", pacePercent: 46, paceStatus: .behind),
                QuotaWindow(window: .d7, label: "Weekly", usedPercent: 28, resetAt: now + 432_000_000, source: .oauthApi, windowMinutes: 10080, resetDescription: "Resets in 5d 0h", pacePercent: 30, paceStatus: .onTrack)
            ],
            burnRate: BurnRate(tokensPerMin: 2_840, costUsdPerHour: 1.42),
            primarySource: .oauthApi, confidence: .exact, sampledAt: now, staleAt: now + 300_000,
            identity: QuotaIdentity(accountEmail: "dev@orbit-nomad.io", plan: "Plus", loginMethod: "OAuth"),
            credits: QuotaCredits(remaining: 42.5, limit: 100, unit: "credits", unlimited: false),
            providerStatus: ProviderHealthStatus(indicator: .operational, description: "All systems operational"),
            sourceLabel: "oauth-api"
        )
        let qGemini = QuotaSnapshot(
            accountId: "acct_gemini_1", provider: .gemini, label: "Gemini",
            usedPercent: 24, severity: .green, exhausted: false,
            windows: [
                QuotaWindow(window: .h24, label: "Pro", usedPercent: 24, resetAt: now + 52_800_000, source: .oauthApi, windowMinutes: 1440, resetDescription: "Resets in 14h 40m", modelId: "gemini-3.1-pro", pacePercent: 39, paceStatus: .behind),
                QuotaWindow(window: .h24, label: "Flash", usedPercent: 11, resetAt: now + 52_800_000, source: .oauthApi, windowMinutes: 1440, resetDescription: "Resets in 14h 40m", modelId: "gemini-3.1-flash", pacePercent: 39, paceStatus: .behind),
                QuotaWindow(window: .h24, label: "Flash Lite", usedPercent: 4, resetAt: now + 52_800_000, source: .oauthApi, windowMinutes: 1440, resetDescription: "Resets in 14h 40m", modelId: "gemini-2.5-flash-lite", pacePercent: 39, paceStatus: .behind)
            ],
            burnRate: BurnRate(tokensPerMin: 1_650),
            primarySource: .oauthApi, confidence: .exact, sampledAt: now, staleAt: now + 300_000,
            identity: QuotaIdentity(accountEmail: "dev@orbit-nomad.io", plan: "Google One AI Pro", loginMethod: "Google OAuth"),
            providerStatus: ProviderHealthStatus(indicator: .operational, description: "Gemini Code Assist healthy"),
            sourceLabel: "oauth-api"
        )
        let qClaude = QuotaSnapshot(
            accountId: "acct_claude_relay", provider: .anthropic, label: "Claude",
            usedPercent: 78, severity: .yellow, exhausted: false,
            windows: [
                QuotaWindow(window: .h5, label: "Session (5h)", usedPercent: 78, resetAt: now + 6_300_000, source: .oauthApi, windowMinutes: 300, resetDescription: "Resets in 1h 45m", modelId: "claude-opus-5-5", pacePercent: 65, paceStatus: .ahead),
                QuotaWindow(window: .d7, label: "Weekly", usedPercent: 48, resetAt: now + 288_000_000, source: .oauthApi, windowMinutes: 10080, resetDescription: "Resets in 3d 8h", pacePercent: 52, paceStatus: .onTrack),
                QuotaWindow(window: .d7, label: "Opus", usedPercent: 62, resetAt: now + 288_000_000, source: .oauthApi, windowMinutes: 10080, resetDescription: "Resets in 3d 8h", modelId: "claude-opus-5-5", pacePercent: 52, paceStatus: .ahead)
            ],
            balance: Money(amount: 14.82, currency: .usd),
            burnRate: BurnRate(tokensPerMin: 1_920, costUsdPerHour: 2.15),
            primarySource: .oauthApi, confidence: .exact, sampledAt: now, staleAt: now + 300_000,
            identity: QuotaIdentity(accountEmail: "dev@orbit-nomad.io", plan: "Max 5x", loginMethod: "OAuth"),
            providerStatus: ProviderHealthStatus(indicator: .operational),
            sourceLabel: "oauth-api"
        )
        let qAgy = QuotaSnapshot(
            accountId: "acct_agy_1", provider: .antigravity, label: "Antigravity",
            usedPercent: 42, severity: .green, exhausted: false,
            windows: [
                QuotaWindow(window: .h5, label: "Gemini 4 Neon", usedPercent: 42, resetAt: now + 12_000_000, source: .localProbe, windowMinutes: 300, resetDescription: "Resets in 3h 20m", modelId: "gemini-4-neon", pacePercent: 34, paceStatus: .onTrack),
                QuotaWindow(window: .h5, label: "Claude Pool", usedPercent: 19, resetAt: now + 12_000_000, source: .localProbe, windowMinutes: 300, resetDescription: "Resets in 3h 20m", pacePercent: 34, paceStatus: .behind)
            ],
            burnRate: BurnRate(tokensPerMin: 2_150),
            primarySource: .localProbe, confidence: .exact, sampledAt: now, staleAt: now + 300_000,
            identity: QuotaIdentity(accountEmail: "dev@orbit-nomad.io", plan: "Pro", loginMethod: "Local Probe"),
            providerStatus: ProviderHealthStatus(indicator: .operational),
            sourceLabel: "local-probe"
        )
        let qDeepSeek = QuotaSnapshot(
            accountId: "acct_ds_1", provider: .deepseek, label: "DeepSeek",
            usedPercent: 18, severity: .green, exhausted: false,
            windows: [
                QuotaWindow(window: .d30, label: "Monthly Balance", usedPercent: 18, source: .balanceApi, resetDescription: "Pay-as-you-go")
            ],
            balance: Money(amount: 128.40, currency: .cny),
            burnRate: BurnRate(tokensPerMin: 3_410, costUsdPerHour: 0.14),
            primarySource: .balanceApi, confidence: .exact, sampledAt: now, staleAt: now + 300_000,
            identity: QuotaIdentity(plan: "API Balance"),
            providerStatus: ProviderHealthStatus(indicator: .operational),
            sourceLabel: "balance-api"
        )
        let qCopilot = QuotaSnapshot(
            accountId: "acct_copilot_1", provider: .copilot, label: "Copilot",
            usedPercent: 31, severity: .green, exhausted: false,
            windows: [
                QuotaWindow(window: .d30, label: "Premium Requests", usedPercent: 31, resetAt: now + 1_036_800_000, source: .balanceApi, windowMinutes: 43200, resetDescription: "Resets in 12d", pacePercent: 60, paceStatus: .behind),
                QuotaWindow(window: .d30, label: "Chat", usedPercent: 12, resetAt: now + 1_036_800_000, source: .balanceApi, windowMinutes: 43200, resetDescription: "Resets in 12d", pacePercent: 60, paceStatus: .behind)
            ],
            primarySource: .balanceApi, confidence: .exact, sampledAt: now, staleAt: now + 300_000,
            identity: QuotaIdentity(accountEmail: "orbit-nomad", plan: "Copilot Pro"),
            providerStatus: ProviderHealthStatus(indicator: .operational),
            sourceLabel: "copilot-api"
        )
        let qOpenRouter = QuotaSnapshot(
            accountId: "acct_openrouter_1", provider: .openrouter, label: "OpenRouter",
            usedPercent: 45, severity: .green, exhausted: false,
            windows: [
                QuotaWindow(window: .billingPeriod, label: "Credit Limit", usedPercent: 45, source: .balanceApi, resetDescription: "$27.50 remaining")
            ],
            balance: Money(amount: 27.50, currency: .usd),
            burnRate: BurnRate(tokensPerMin: 980, costUsdPerHour: 0.48),
            primarySource: .balanceApi, confidence: .exact, sampledAt: now, staleAt: now + 300_000,
            identity: QuotaIdentity(plan: "Credits"),
            providerStatus: ProviderHealthStatus(indicator: .operational),
            sourceLabel: "openrouter-key"
        )
        self.quotaOverview = QuotaOverview(
            items: [qCodex, qGemini, qClaude, qAgy, qDeepSeek, qCopilot, qOpenRouter],
            overall: .init(severity: .yellow, maxUsedPercent: 78, accountId: qClaude.accountId)
        )
        self.selectedQuotaAccountId = qGemini.accountId

        self.activeDiff = WorkspaceDiff(
            workspaceId: wsMain.id, base: "b52aef0", head: "worktree",
            stats: DiffStats(files: 3, insertions: 142, deletions: 18),
            files: [
                DiffFileSummary(path: "core/src/workspace/lock.ts", status: .modified, insertions: 48, deletions: 12),
                DiffFileSummary(path: "core/src/gateway/quota.ts", status: .modified, insertions: 74, deletions: 6),
                DiffFileSummary(path: "core/test/quota.test.ts", status: .added, insertions: 20, deletions: 0)
            ],
            patch: """
            @@ -42,8 +42,14 @@ export class WorkspaceLockManager {
            -  release(workspaceId: string) {
            -    this.holders.delete(workspaceId);
            +  release(workspaceId: string, holderId: string) {
            +    const current = this.holders.get(workspaceId);
            +    if (!current || current.id !== holderId) return false;
            +    this.holders.delete(workspaceId);
            +    this.wakeNextWaiter(workspaceId);
            +    return true;
               }
            """,
            truncated: false
        )

        self.syncStatus = SyncStatus(
            daemonId: "qrm_8f2a91c0d4e71b32", daemonName: "MacBook Pro · Quorum",
            certFingerprint: "9b41c8e2a0f14e3d9081b76f342a9e0c11d42e77ab5c2019f4e21a09c8712b34",
            identityPublicKey: "ed25519-preview-pub", agreementPublicKey: "x25519-preview-pub",
            settings: SyncSettings(lanEnabled: true, tailscaleEnabled: true, relayEnabled: true, relayUrl: "wss://relay.orbit-nomad.internal/v1/link", daemonName: "MacBook Pro · Quorum"),
            lan: .init(advertising: true, port: 47201, addresses: ["192.168.1.42"]),
            tailscale: .init(detected: true, magicDnsName: "macbook-pro.tail94a2.ts.net", ips: ["100.84.12.9"], backendState: "Running"),
            relay: .init(connected: true, roomId: "room_quorum_9f2a", lastConnectedAt: now - 3_000),
            endpoints: [
                Endpoint(kind: .loopback, url: "http://127.0.0.1:47200", priority: 1),
                Endpoint(kind: .lan, url: "https://192.168.1.42:47201", priority: 2),
                Endpoint(kind: .tailscale, url: "https://macbook-pro.tail94a2.ts.net:47201", priority: 3),
                Endpoint(kind: .relay, url: "wss://relay.orbit-nomad.internal/v1/link", priority: 4)
            ],
            pairedDevices: 2, connectedClients: 2
        )
    }
}
