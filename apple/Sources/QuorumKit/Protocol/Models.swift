import Foundation

// MARK: - Common

public enum ErrorCode: String, WireEnum {
    case badRequest = "bad_request"
    case unauthorized
    case forbidden
    case notFound = "not_found"
    case conflict
    case preconditionFailed = "precondition_failed"
    case payloadTooLarge = "payload_too_large"
    case validationFailed = "validation_failed"
    case lockHeld = "lock_held"
    case quotaExhausted = "quota_exhausted"
    case rateLimited = "rate_limited"
    case `internal`
    case unavailable
    case unknown = "__unknown__"
}

public struct ApiErrorBody: Codable, Sendable, Hashable, Error {
    public struct Inner: Codable, Sendable, Hashable {
        public let code: ErrorCode
        public let message: String
        public let details: [String: JSONValue]?

        public init(code: ErrorCode, message: String, details: [String: JSONValue]? = nil) {
            self.code = code
            self.message = message
            self.details = details
        }
    }

    public let error: Inner

    public init(error: Inner) {
        self.error = error
    }
}

public struct Page<T: Codable & Sendable & Hashable>: Codable, Sendable, Hashable {
    public let items: [T]
    public let nextCursor: String?

    public init(items: [T], nextCursor: String? = nil) {
        self.items = items
        self.nextCursor = nextCursor
    }
}

public enum Capability: String, WireEnum {
    case pty, worktree, bonjour, tailscale, relay, bridge, gh, ssh
    case unknown = "__unknown__"
}

public struct Health: Codable, Sendable, Hashable {
    public enum Status: String, WireEnum {
        case ok, degraded, starting
        case unknown = "__unknown__"
    }

    public let status: Status
    public let protocolVersion: Int64
    public let version: String
    public let daemonId: String
    public let daemonName: String
    public let startedAt: Int64
    public let uptimeMs: Int64
    public let capabilities: [Capability]
    public let degradedReasons: [String]

    public init(
        status: Status, protocolVersion: Int64 = 1, version: String, daemonId: String,
        daemonName: String, startedAt: Int64, uptimeMs: Int64, capabilities: [Capability],
        degradedReasons: [String]
    ) {
        self.status = status
        self.protocolVersion = protocolVersion
        self.version = version
        self.daemonId = daemonId
        self.daemonName = daemonName
        self.startedAt = startedAt
        self.uptimeMs = uptimeMs
        self.capabilities = capabilities
        self.degradedReasons = degradedReasons
    }
}

// MARK: - Agents

public enum AdapterKind: String, WireEnum {
    case codexAppServer = "codex_app_server"
    case claudeCli = "claude_cli"
    case agyCli = "agy_cli"
    case geminiCli = "gemini_cli"
    case deepseekCli = "deepseek_cli"
    case openaiApi = "openai_api"
    case anthropicApi = "anthropic_api"
    case geminiApi = "gemini_api"
    case chatgptBridge = "chatgpt_bridge"
    case unknown = "__unknown__"
}

public enum ReasoningEffort: String, WireEnum {
    case minimal, low, medium, high, xhigh, max
    case unknown = "__unknown__"
}

public struct AgentProfile: Codable, Sendable, Hashable, Identifiable {
    public let id: String
    public let displayName: String
    public let adapter: AdapterKind
    public let model: String
    public let reasoningEffort: ReasoningEffort?
    public let accountPool: [String]
    public let fallbackAdapters: [AdapterKind]
    public let enabled: Bool

    public init(
        id: String, displayName: String, adapter: AdapterKind, model: String,
        reasoningEffort: ReasoningEffort? = nil, accountPool: [String] = [],
        fallbackAdapters: [AdapterKind] = [], enabled: Bool = true
    ) {
        self.id = id
        self.displayName = displayName
        self.adapter = adapter
        self.model = model
        self.reasoningEffort = reasoningEffort
        self.accountPool = accountPool
        self.fallbackAdapters = fallbackAdapters
        self.enabled = enabled
    }
}

// MARK: - Workflows

public enum WorkflowMode: String, WireEnum {
    case single
    case serialShared = "serial_shared"
    case parallelWorktree = "parallel_worktree"
    case unknown = "__unknown__"
}

public struct WorkflowSummary: Codable, Sendable, Hashable, Identifiable {
    public let id: String
    public let name: String
    public let description: String
    public let mode: WorkflowMode
    public let builtin: Bool
    public let revision: Int64
    public let nodeCount: Int64
    public let valid: Bool
    public let updatedAt: Int64

    public init(
        id: String, name: String, description: String, mode: WorkflowMode, builtin: Bool,
        revision: Int64, nodeCount: Int64, valid: Bool, updatedAt: Int64
    ) {
        self.id = id
        self.name = name
        self.description = description
        self.mode = mode
        self.builtin = builtin
        self.revision = revision
        self.nodeCount = nodeCount
        self.valid = valid
        self.updatedAt = updatedAt
    }
}

public struct WorkflowDocument: Codable, Sendable, Hashable {
    public let summary: WorkflowSummary
    public let definition: WorkflowDefinition
    public let yaml: String
    public let validation: ValidationReport

    public init(summary: WorkflowSummary, definition: WorkflowDefinition, yaml: String, validation: ValidationReport) {
        self.summary = summary
        self.definition = definition
        self.yaml = yaml
        self.validation = validation
    }
}

public struct SaveWorkflowRequest: Codable, Sendable, Hashable {
    public var yaml: String?
    public var definition: WorkflowDefinition?
    public var baseRevision: Int64?

    public init(yaml: String? = nil, definition: WorkflowDefinition? = nil, baseRevision: Int64? = nil) {
        self.yaml = yaml
        self.definition = definition
        self.baseRevision = baseRevision
    }
}

public enum ValidationCode: String, WireEnum {
    case eParse = "E_PARSE"
    case eSchema = "E_SCHEMA"
    case eDupNodeId = "E_DUP_NODE_ID"
    case eUnknownDep = "E_UNKNOWN_DEP"
    case eSelfDep = "E_SELF_DEP"
    case eCycle = "E_CYCLE"
    case eNoEntry = "E_NO_ENTRY"
    case eUnreachable = "E_UNREACHABLE"
    case eUnknownAgent = "E_UNKNOWN_AGENT"
    case eInputNotAncestor = "E_INPUT_NOT_ANCESTOR"
    case eContractMismatch = "E_CONTRACT_MISMATCH"
    case eWriteConcurrency = "E_WRITE_CONCURRENCY"
    case eModeShape = "E_MODE_SHAPE"
    case eLoopConfig = "E_LOOP_CONFIG"
    case eGateConfig = "E_GATE_CONFIG"
    case wMultipleSinks = "W_MULTIPLE_SINKS"
    case wUnusedOutput = "W_UNUSED_OUTPUT"
    case wRedundantEdge = "W_REDUNDANT_EDGE"
    case wAgentDisabled = "W_AGENT_DISABLED"
    case unknown = "__unknown__"
}

public enum ValidationSeverity: String, WireEnum {
    case error, warning
    case unknown = "__unknown__"
}

public struct ValidationIssue: Codable, Sendable, Hashable {
    public let code: ValidationCode
    public let severity: ValidationSeverity
    public let message: String
    public let nodeId: String?
    public let field: String?
    public let cyclePath: [String]

    public init(
        code: ValidationCode, severity: ValidationSeverity, message: String,
        nodeId: String? = nil, field: String? = nil, cyclePath: [String] = []
    ) {
        self.code = code
        self.severity = severity
        self.message = message
        self.nodeId = nodeId
        self.field = field
        self.cyclePath = cyclePath
    }
}

public struct ValidationReport: Codable, Sendable, Hashable {
    public let valid: Bool
    public let issues: [ValidationIssue]
    public let topoOrder: [String]

    public init(valid: Bool, issues: [ValidationIssue] = [], topoOrder: [String] = []) {
        self.valid = valid
        self.issues = issues
        self.topoOrder = topoOrder
    }
}

public struct EdgeRef: Codable, Sendable, Hashable {
    public let from: String
    public let to: String

    public init(from: String, to: String) {
        self.from = from
        self.to = to
    }
}

public struct InputRebind: Codable, Sendable, Hashable {
    public let nodeId: String
    public let input: String
    public let fromBefore: String
    public let fromAfter: String

    public init(nodeId: String, input: String, fromBefore: String, fromAfter: String) {
        self.nodeId = nodeId
        self.input = input
        self.fromBefore = fromBefore
        self.fromAfter = fromAfter
    }
}

public struct UnsatisfiedInput: Codable, Sendable, Hashable {
    public let nodeId: String
    public let input: String
    public let acceptedKinds: [ArtifactKind]

    public init(nodeId: String, input: String, acceptedKinds: [ArtifactKind]) {
        self.nodeId = nodeId
        self.input = input
        self.acceptedKinds = acceptedKinds
    }
}

public struct DeleteNodeRequest: Codable, Sendable, Hashable {
    public enum Rewire: String, WireEnum {
        case suggested, none
        case unknown = "__unknown__"
    }

    public var dryRun: Bool
    public var rewire: Rewire
    public var force: Bool?
    public var baseRevision: Int64

    public init(dryRun: Bool, rewire: Rewire = .suggested, force: Bool? = nil, baseRevision: Int64) {
        self.dryRun = dryRun
        self.rewire = rewire
        self.force = force
        self.baseRevision = baseRevision
    }
}

public struct NodeDeletionPlan: Codable, Sendable, Hashable {
    public let workflowId: String
    public let nodeId: String
    public let dryRun: Bool
    public let applied: Bool
    public let removedEdges: [EdgeRef]
    public let suggestedEdges: [EdgeRef]
    public let inputRebinds: [InputRebind]
    public let unsatisfiedInputs: [UnsatisfiedInput]
    public let collapsedLoops: [String]
    public let validation: ValidationReport
    public let revision: Int64

    public init(
        workflowId: String, nodeId: String, dryRun: Bool, applied: Bool,
        removedEdges: [EdgeRef], suggestedEdges: [EdgeRef], inputRebinds: [InputRebind],
        unsatisfiedInputs: [UnsatisfiedInput], collapsedLoops: [String],
        validation: ValidationReport, revision: Int64
    ) {
        self.workflowId = workflowId
        self.nodeId = nodeId
        self.dryRun = dryRun
        self.applied = applied
        self.removedEdges = removedEdges
        self.suggestedEdges = suggestedEdges
        self.inputRebinds = inputRebinds
        self.unsatisfiedInputs = unsatisfiedInputs
        self.collapsedLoops = collapsedLoops
        self.validation = validation
        self.revision = revision
    }
}

// MARK: - Tasks

public enum TaskState: String, WireEnum {
    case queued, running
    case waitingApproval = "waiting_approval"
    case paused, completed, failed, cancelled
    case unknown = "__unknown__"
}

public enum PauseReason: String, WireEnum {
    case user
    case quotaExhausted = "quota_exhausted"
    case loopExhausted = "loop_exhausted"
    case loopStagnation = "loop_stagnation"
    case gate
    case daemonRestart = "daemon_restart"
    case error
    case unknown = "__unknown__"
}

public enum NodeState: String, WireEnum {
    case pending, ready, running
    case waitingApproval = "waiting_approval"
    case paused, succeeded, failed, skipped, cancelled
    case unknown = "__unknown__"
}

public enum NodeKind: String, WireEnum {
    case agent, debate, loop, gate, command
    case unknown = "__unknown__"
}

public enum NodeRole: String, WireEnum {
    case maker, checker, worker
    case unknown = "__unknown__"
}

public enum HudStatus: String, WireEnum {
    case working
    case waitingApproval = "waiting_approval"
    case paused
    case quotaAlert = "quota_alert"
    case completed, failed, idle
    case unknown = "__unknown__"
}

public struct UsageTotals: Codable, Sendable, Hashable {
    public let inputTokens: Int64
    public let outputTokens: Int64
    public let cachedInputTokens: Int64
    public let reasoningTokens: Int64
    public let costUsd: Double?

    public init(
        inputTokens: Int64 = 0, outputTokens: Int64 = 0,
        cachedInputTokens: Int64 = 0, reasoningTokens: Int64 = 0, costUsd: Double? = nil
    ) {
        self.inputTokens = inputTokens
        self.outputTokens = outputTokens
        self.cachedInputTokens = cachedInputTokens
        self.reasoningTokens = reasoningTokens
        self.costUsd = costUsd
    }
}

public struct Progress: Codable, Sendable, Hashable {
    public let done: Int64
    public let total: Int64

    public init(done: Int64, total: Int64) {
        self.done = done
        self.total = total
    }
}

public struct TaskSummary: Codable, Sendable, Hashable, Identifiable {
    public let id: String
    public let title: String
    public let mode: WorkflowMode
    public let workflowId: String
    public let workflowRevision: Int64
    public let workspaceId: String
    public let parentWorkspaceId: String?
    public let state: TaskState
    public let pauseReason: PauseReason?
    public let hudStatus: HudStatus
    public let currentNodeIds: [String]
    public let progress: Progress
    public let usage: UsageTotals
    public let createdAt: Int64
    public let updatedAt: Int64
    public let startedAt: Int64?
    public let endedAt: Int64?

    public init(
        id: String, title: String, mode: WorkflowMode, workflowId: String, workflowRevision: Int64,
        workspaceId: String, parentWorkspaceId: String? = nil, state: TaskState,
        pauseReason: PauseReason? = nil, hudStatus: HudStatus, currentNodeIds: [String],
        progress: Progress, usage: UsageTotals, createdAt: Int64, updatedAt: Int64,
        startedAt: Int64? = nil, endedAt: Int64? = nil
    ) {
        self.id = id
        self.title = title
        self.mode = mode
        self.workflowId = workflowId
        self.workflowRevision = workflowRevision
        self.workspaceId = workspaceId
        self.parentWorkspaceId = parentWorkspaceId
        self.state = state
        self.pauseReason = pauseReason
        self.hudStatus = hudStatus
        self.currentNodeIds = currentNodeIds
        self.progress = progress
        self.usage = usage
        self.createdAt = createdAt
        self.updatedAt = updatedAt
        self.startedAt = startedAt
        self.endedAt = endedAt
    }
}

public struct NodeError: Codable, Sendable, Hashable {
    public let code: String
    public let message: String

    public init(code: String, message: String) {
        self.code = code
        self.message = message
    }
}

public struct NodeRunSummary: Codable, Sendable, Hashable, Identifiable {
    public var id: String { runId }
    public let taskId: String
    public let nodeId: String
    public let runId: String
    public let kind: NodeKind
    public let state: NodeState
    public let agentId: String?
    public let accountId: String?
    public let model: String?
    public let attempt: Int64
    public let iteration: Int64
    public let maxIterations: Int64?
    public let loopId: String?
    public let role: NodeRole?
    public let sessionId: String?
    public let outputArtifactId: String?
    public let checkpointId: String?
    public let error: NodeError?
    public let usage: UsageTotals
    public let startedAt: Int64?
    public let endedAt: Int64?

    private enum CodingKeys: String, CodingKey {
        case taskId, nodeId, runId, kind, state, agentId, accountId, model, attempt, iteration
        case maxIterations, loopId, role, sessionId, outputArtifactId, checkpointId, error, usage, startedAt, endedAt
    }

    public init(
        taskId: String, nodeId: String, runId: String, kind: NodeKind, state: NodeState,
        agentId: String? = nil, accountId: String? = nil, model: String? = nil,
        attempt: Int64 = 1, iteration: Int64 = 1, maxIterations: Int64? = nil,
        loopId: String? = nil, role: NodeRole? = nil, sessionId: String? = nil,
        outputArtifactId: String? = nil, checkpointId: String? = nil, error: NodeError? = nil,
        usage: UsageTotals = .init(), startedAt: Int64? = nil, endedAt: Int64? = nil
    ) {
        self.taskId = taskId
        self.nodeId = nodeId
        self.runId = runId
        self.kind = kind
        self.state = state
        self.agentId = agentId
        self.accountId = accountId
        self.model = model
        self.attempt = attempt
        self.iteration = iteration
        self.maxIterations = maxIterations
        self.loopId = loopId
        self.role = role
        self.sessionId = sessionId
        self.outputArtifactId = outputArtifactId
        self.checkpointId = checkpointId
        self.error = error
        self.usage = usage
        self.startedAt = startedAt
        self.endedAt = endedAt
    }
}

public struct TaskDetail: Codable, Sendable, Hashable {
    public let task: TaskSummary
    public let prompt: String
    public let nodes: [NodeRunSummary]
    public let branch: String?
    public let baseRef: String?
    public let latestCheckpointId: String?
    public let policy: WorkflowPolicy

    public init(
        task: TaskSummary, prompt: String, nodes: [NodeRunSummary],
        branch: String? = nil, baseRef: String? = nil, latestCheckpointId: String? = nil,
        policy: WorkflowPolicy
    ) {
        self.task = task
        self.prompt = prompt
        self.nodes = nodes
        self.branch = branch
        self.baseRef = baseRef
        self.latestCheckpointId = latestCheckpointId
        self.policy = policy
    }
}

public struct NodeOverride: Codable, Sendable, Hashable {
    public var agent: String?
    public var model: String?
    public var reasoningEffort: ReasoningEffort?
    public var maxIterations: Int64?
    public var disabled: Bool?

    public init(
        agent: String? = nil, model: String? = nil, reasoningEffort: ReasoningEffort? = nil,
        maxIterations: Int64? = nil, disabled: Bool? = nil
    ) {
        self.agent = agent
        self.model = model
        self.reasoningEffort = reasoningEffort
        self.maxIterations = maxIterations
        self.disabled = disabled
    }
}

public struct AttachmentRef: Codable, Sendable, Hashable {
    public enum Kind: String, WireEnum {
        case file, url, artifact
        case unknown = "__unknown__"
    }

    public var kind: Kind
    public var ref: String
    public var label: String?

    public init(kind: Kind, ref: String, label: String? = nil) {
        self.kind = kind
        self.ref = ref
        self.label = label
    }
}

public struct CreateTaskRequest: Codable, Sendable, Hashable {
    public struct Overrides: Codable, Sendable, Hashable {
        public var nodes: [String: NodeOverride]?
        public var policy: WorkflowPolicyPatch?

        public init(nodes: [String: NodeOverride]? = nil, policy: WorkflowPolicyPatch? = nil) {
            self.nodes = nodes
            self.policy = policy
        }
    }

    public struct Parallel: Codable, Sendable, Hashable {
        public var baseRef: String?
        public var branchName: String?

        public init(baseRef: String? = nil, branchName: String? = nil) {
            self.baseRef = baseRef
            self.branchName = branchName
        }
    }

    public var title: String
    public var prompt: String
    public var workflowId: String
    public var workspaceId: String
    public var overrides: Overrides?
    public var parallel: Parallel?
    public var queueIfBusy: Bool?
    public var startImmediately: Bool?
    public var attachments: [AttachmentRef]

    public init(
        title: String, prompt: String, workflowId: String, workspaceId: String,
        overrides: Overrides? = nil, parallel: Parallel? = nil,
        queueIfBusy: Bool? = nil, startImmediately: Bool? = nil,
        attachments: [AttachmentRef] = []
    ) {
        self.title = title
        self.prompt = prompt
        self.workflowId = workflowId
        self.workspaceId = workspaceId
        self.overrides = overrides
        self.parallel = parallel
        self.queueIfBusy = queueIfBusy
        self.startImmediately = startImmediately
        self.attachments = attachments
    }
}

public struct ResumeTaskRequest: Codable, Sendable, Hashable {
    public var grantIterations: Int64?
    public var fromCheckpointId: String?
    public var skipNodeIds: [String]?

    public init(grantIterations: Int64? = nil, fromCheckpointId: String? = nil, skipNodeIds: [String]? = nil) {
        self.grantIterations = grantIterations
        self.fromCheckpointId = fromCheckpointId
        self.skipNodeIds = skipNodeIds
    }
}

public enum MergeStrategy: String, WireEnum {
    case merge, squash, rebase
    case unknown = "__unknown__"
}

public struct MergeRequest: Codable, Sendable, Hashable {
    public var strategy: MergeStrategy
    public var targetBranch: String?
    public var deleteWorktree: Bool?

    public init(strategy: MergeStrategy = .merge, targetBranch: String? = nil, deleteWorktree: Bool? = nil) {
        self.strategy = strategy
        self.targetBranch = targetBranch
        self.deleteWorktree = deleteWorktree
    }
}

public struct MergeResult: Codable, Sendable, Hashable {
    public let ok: Bool
    public let strategy: MergeStrategy
    public let targetBranch: String
    public let mergedSha: String?
    public let conflicts: [String]

    public init(ok: Bool, strategy: MergeStrategy, targetBranch: String, mergedSha: String? = nil, conflicts: [String] = []) {
        self.ok = ok
        self.strategy = strategy
        self.targetBranch = targetBranch
        self.mergedSha = mergedSha
        self.conflicts = conflicts
    }
}

// MARK: - Sessions

public enum SessionState: String, WireEnum {
    case idle, running
    case waitingApproval = "waiting_approval"
    case paused, closed, failed
    case unknown = "__unknown__"
}

public enum MountMode: String, WireEnum {
    case none, read, write
    case unknown = "__unknown__"
}

public enum Provenance: String, WireEnum {
    case user, quorum, agent
    case chatgptBridge = "chatgpt_bridge"
    case mcp
    case unknown = "__unknown__"
}

public struct SessionSummary: Codable, Sendable, Hashable, Identifiable {
    public let id: String
    public let title: String
    public let agentId: String
    public let adapter: AdapterKind
    public let model: String
    public let accountId: String?
    public let taskId: String?
    public let nodeId: String?
    public let workspaceId: String?
    public let mount: MountMode
    public let state: SessionState
    public let canSteer: Bool?
    public let usage: UsageTotals
    public let createdAt: Int64
    public let lastMessageAt: Int64?

    public init(
        id: String, title: String, agentId: String, adapter: AdapterKind, model: String,
        accountId: String? = nil, taskId: String? = nil, nodeId: String? = nil,
        workspaceId: String? = nil, mount: MountMode = .none, state: SessionState = .idle,
        canSteer: Bool? = nil, usage: UsageTotals = .init(), createdAt: Int64,
        lastMessageAt: Int64? = nil
    ) {
        self.id = id
        self.title = title
        self.agentId = agentId
        self.adapter = adapter
        self.model = model
        self.accountId = accountId
        self.taskId = taskId
        self.nodeId = nodeId
        self.workspaceId = workspaceId
        self.mount = mount
        self.state = state
        self.canSteer = canSteer
        self.usage = usage
        self.createdAt = createdAt
        self.lastMessageAt = lastMessageAt
    }
}

public struct SessionDetail: Codable, Sendable, Hashable {
    public let session: SessionSummary
    public let messageCount: Int64
    public let lastSeq: Int64

    public init(session: SessionSummary, messageCount: Int64, lastSeq: Int64) {
        self.session = session
        self.messageCount = messageCount
        self.lastSeq = lastSeq
    }
}

public struct CreateSessionRequest: Codable, Sendable, Hashable {
    public var agentId: String
    public var title: String?
    public var workspaceId: String?
    public var mount: MountMode
    public var model: String?
    public var reasoningEffort: ReasoningEffort?
    public var accountId: String?
    public var initialMessage: String?

    public init(
        agentId: String, title: String? = nil, workspaceId: String? = nil, mount: MountMode = .none,
        model: String? = nil, reasoningEffort: ReasoningEffort? = nil,
        accountId: String? = nil, initialMessage: String? = nil
    ) {
        self.agentId = agentId
        self.title = title
        self.workspaceId = workspaceId
        self.mount = mount
        self.model = model
        self.reasoningEffort = reasoningEffort
        self.accountId = accountId
        self.initialMessage = initialMessage
    }
}

public struct SendMessageRequest: Codable, Sendable, Hashable {
    public var text: String
    public var attachments: [AttachmentRef]

    public init(text: String, attachments: [AttachmentRef] = []) {
        self.text = text
        self.attachments = attachments
    }
}

public enum MessageRole: String, WireEnum {
    case user, assistant, system, tool
    case unknown = "__unknown__"
}

public enum MessagePart: Codable, Sendable, Hashable {
    case text(String)
    case reasoning(String)
    case toolCall(callId: String, name: String, argumentsJson: String)
    case toolResult(callId: String, ok: Bool, contentText: String)
    case artifact(artifactId: String, kind: ArtifactKind)
    case unknown(String)

    private enum CodingKeys: String, CodingKey {
        case type, text, callId, name, argumentsJson, ok, contentText, artifactId, kind
    }

    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        let type = try container.decode(String.self, forKey: .type)
        switch type {
        case "text":
            self = .text(try container.decode(String.self, forKey: .text))
        case "reasoning":
            self = .reasoning(try container.decode(String.self, forKey: .text))
        case "tool_call":
            self = .toolCall(
                callId: try container.decode(String.self, forKey: .callId),
                name: try container.decode(String.self, forKey: .name),
                argumentsJson: try container.decode(String.self, forKey: .argumentsJson)
            )
        case "tool_result":
            self = .toolResult(
                callId: try container.decode(String.self, forKey: .callId),
                ok: try container.decode(Bool.self, forKey: .ok),
                contentText: try container.decode(String.self, forKey: .contentText)
            )
        case "artifact":
            self = .artifact(
                artifactId: try container.decode(String.self, forKey: .artifactId),
                kind: try container.decode(ArtifactKind.self, forKey: .kind)
            )
        default:
            self = .unknown(type)
        }
    }

    public func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        switch self {
        case .text(let value):
            try container.encode("text", forKey: .type)
            try container.encode(value, forKey: .text)
        case .reasoning(let value):
            try container.encode("reasoning", forKey: .type)
            try container.encode(value, forKey: .text)
        case let .toolCall(callId, name, argumentsJson):
            try container.encode("tool_call", forKey: .type)
            try container.encode(callId, forKey: .callId)
            try container.encode(name, forKey: .name)
            try container.encode(argumentsJson, forKey: .argumentsJson)
        case let .toolResult(callId, ok, contentText):
            try container.encode("tool_result", forKey: .type)
            try container.encode(callId, forKey: .callId)
            try container.encode(ok, forKey: .ok)
            try container.encode(contentText, forKey: .contentText)
        case let .artifact(artifactId, kind):
            try container.encode("artifact", forKey: .type)
            try container.encode(artifactId, forKey: .artifactId)
            try container.encode(kind, forKey: .kind)
        case .unknown(let raw):
            try container.encode(raw, forKey: .type)
        }
    }
}

public struct Message: Codable, Sendable, Hashable, Identifiable {
    public let id: String
    public let sessionId: String
    public let seq: Int64
    public let role: MessageRole
    public let provenance: Provenance
    public let parts: [MessagePart]
    public let usage: UsageTotals?
    public let createdAt: Int64

    public init(
        id: String, sessionId: String, seq: Int64, role: MessageRole,
        provenance: Provenance, parts: [MessagePart], usage: UsageTotals? = nil, createdAt: Int64
    ) {
        self.id = id
        self.sessionId = sessionId
        self.seq = seq
        self.role = role
        self.provenance = provenance
        self.parts = parts
        self.usage = usage
        self.createdAt = createdAt
    }
}

// MARK: - Workspaces

public enum WorkspaceKind: String, WireEnum {
    case repo, worktree, directory, scratch
    case unknown = "__unknown__"
}

public enum BridgeWritePolicy: String, WireEnum {
    case deny, read
    case writeWithApproval = "write_with_approval"
    case write
    case unknown = "__unknown__"
}

public enum ToolPolicy: String, WireEnum {
    case allow, ask, deny
    case unknown = "__unknown__"
}

public struct WorkspacePolicy: Codable, Sendable, Hashable {
    public var bridge: BridgeWritePolicy
    public var tools: [String: ToolPolicy]
    public var allowNetwork: Bool
    public var protectedPaths: [String]

    public init(
        bridge: BridgeWritePolicy = .read,
        tools: [String: ToolPolicy] = [:],
        allowNetwork: Bool = true,
        protectedPaths: [String] = [".git/**", ".quorum/**", ".env*"]
    ) {
        self.bridge = bridge
        self.tools = tools
        self.allowNetwork = allowNetwork
        self.protectedPaths = protectedPaths
    }
}

public struct WorkspacePolicyPatch: Codable, Sendable, Hashable {
    public var bridge: BridgeWritePolicy?
    public var tools: [String: ToolPolicy]?
    public var allowNetwork: Bool?
    public var protectedPaths: [String]?

    public init(
        bridge: BridgeWritePolicy? = nil, tools: [String: ToolPolicy]? = nil,
        allowNetwork: Bool? = nil, protectedPaths: [String]? = nil
    ) {
        self.bridge = bridge
        self.tools = tools
        self.allowNetwork = allowNetwork
        self.protectedPaths = protectedPaths
    }
}

public struct LockHolder: Codable, Sendable, Hashable {
    public enum Kind: String, WireEnum {
        case nodeRun = "node_run"
        case session, user, system
        case unknown = "__unknown__"
    }

    public let kind: Kind
    public let id: String
    public let taskId: String?
    public let nodeId: String?
    public let agentId: String?

    public init(kind: Kind, id: String, taskId: String? = nil, nodeId: String? = nil, agentId: String? = nil) {
        self.kind = kind
        self.id = id
        self.taskId = taskId
        self.nodeId = nodeId
        self.agentId = agentId
    }
}

public struct LockState: Codable, Sendable, Hashable {
    public let held: Bool
    public let holder: LockHolder?
    public let acquiredAt: Int64?
    public let waiters: Int64

    public init(held: Bool = false, holder: LockHolder? = nil, acquiredAt: Int64? = nil, waiters: Int64 = 0) {
        self.held = held
        self.holder = holder
        self.acquiredAt = acquiredAt
        self.waiters = waiters
    }
}

public struct Workspace: Codable, Sendable, Hashable, Identifiable {
    public let id: String
    public let name: String
    public let kind: WorkspaceKind
    public let path: String
    public let repoRoot: String?
    public let parentWorkspaceId: String?
    public let branch: String?
    public let headSha: String?
    public let dirty: Bool
    public let lock: LockState
    public let policy: WorkspacePolicy
    public let createdAt: Int64
    public let updatedAt: Int64

    public init(
        id: String, name: String, kind: WorkspaceKind, path: String, repoRoot: String? = nil,
        parentWorkspaceId: String? = nil, branch: String? = nil, headSha: String? = nil,
        dirty: Bool = false, lock: LockState = .init(), policy: WorkspacePolicy = .init(),
        createdAt: Int64, updatedAt: Int64
    ) {
        self.id = id
        self.name = name
        self.kind = kind
        self.path = path
        self.repoRoot = repoRoot
        self.parentWorkspaceId = parentWorkspaceId
        self.branch = branch
        self.headSha = headSha
        self.dirty = dirty
        self.lock = lock
        self.policy = policy
        self.createdAt = createdAt
        self.updatedAt = updatedAt
    }
}

public struct CreateWorkspaceRequest: Codable, Sendable, Hashable {
    public var name: String
    public var path: String
    public var kind: WorkspaceKind
    public var policy: WorkspacePolicyPatch?

    public init(name: String, path: String, kind: WorkspaceKind = .repo, policy: WorkspacePolicyPatch? = nil) {
        self.name = name
        self.path = path
        self.kind = kind
        self.policy = policy
    }
}

public struct UpdateWorkspaceRequest: Codable, Sendable, Hashable {
    public var name: String?
    public var policy: WorkspacePolicyPatch?

    public init(name: String? = nil, policy: WorkspacePolicyPatch? = nil) {
        self.name = name
        self.policy = policy
    }
}

public enum DiffFileStatus: String, WireEnum {
    case added, modified, deleted, renamed, binary
    case unknown = "__unknown__"
}

public struct DiffFileSummary: Codable, Sendable, Hashable, Identifiable {
    public var id: String { path }
    public let path: String
    public let oldPath: String?
    public let status: DiffFileStatus
    public let insertions: Int64
    public let deletions: Int64

    private enum CodingKeys: String, CodingKey {
        case path, oldPath, status, insertions, deletions
    }

    public init(path: String, oldPath: String? = nil, status: DiffFileStatus, insertions: Int64, deletions: Int64) {
        self.path = path
        self.oldPath = oldPath
        self.status = status
        self.insertions = insertions
        self.deletions = deletions
    }
}

public struct DiffStats: Codable, Sendable, Hashable {
    public let files: Int64
    public let insertions: Int64
    public let deletions: Int64

    public init(files: Int64 = 0, insertions: Int64 = 0, deletions: Int64 = 0) {
        self.files = files
        self.insertions = insertions
        self.deletions = deletions
    }
}

public struct WorkspaceDiff: Codable, Sendable, Hashable {
    public let workspaceId: String
    public let base: String
    public let head: String
    public let stats: DiffStats
    public let files: [DiffFileSummary]
    public let patch: String?
    public let truncated: Bool

    public init(
        workspaceId: String, base: String, head: String, stats: DiffStats,
        files: [DiffFileSummary], patch: String? = nil, truncated: Bool = false
    ) {
        self.workspaceId = workspaceId
        self.base = base
        self.head = head
        self.stats = stats
        self.files = files
        self.patch = patch
        self.truncated = truncated
    }
}

public enum CheckpointReason: String, WireEnum {
    case taskStart = "task_start"
    case lockTransfer = "lock_transfer"
    case nodeSucceeded = "node_succeeded"
    case loopIteration = "loop_iteration"
    case quotaPause = "quota_pause"
    case manual
    case preRollback = "pre_rollback"
    case daemonRestart = "daemon_restart"
    case unknown = "__unknown__"
}

public struct Checkpoint: Codable, Sendable, Hashable, Identifiable {
    public let id: String
    public let workspaceId: String
    public let taskId: String?
    public let nodeRunId: String?
    public let sha: String
    public let ref: String
    public let label: String
    public let reason: CheckpointReason
    public let parentCheckpointId: String?
    public let stats: DiffStats
    public let createdAt: Int64

    public init(
        id: String, workspaceId: String, taskId: String? = nil, nodeRunId: String? = nil,
        sha: String, ref: String, label: String, reason: CheckpointReason,
        parentCheckpointId: String? = nil, stats: DiffStats = .init(), createdAt: Int64
    ) {
        self.id = id
        self.workspaceId = workspaceId
        self.taskId = taskId
        self.nodeRunId = nodeRunId
        self.sha = sha
        self.ref = ref
        self.label = label
        self.reason = reason
        self.parentCheckpointId = parentCheckpointId
        self.stats = stats
        self.createdAt = createdAt
    }
}

public struct CreateTerminalRequest: Codable, Sendable, Hashable {
    public var command: [String]?
    public var cwd: String?
    public var cols: Int64
    public var rows: Int64
    public var env: [String: String]?

    public init(command: [String]? = nil, cwd: String? = nil, cols: Int64 = 120, rows: Int64 = 32, env: [String: String]? = nil) {
        self.command = command
        self.cwd = cwd
        self.cols = cols
        self.rows = rows
        self.env = env
    }
}

public struct TerminalInfo: Codable, Sendable, Hashable, Identifiable {
    public enum State: String, WireEnum {
        case running, exited
        case unknown = "__unknown__"
    }

    public let id: String
    public let workspaceId: String
    public let taskId: String?
    public let command: [String]
    public let cols: Int64
    public let rows: Int64
    public let pty: Bool
    public let state: State
    public let exitCode: Int64?
    public let createdAt: Int64

    public init(
        id: String, workspaceId: String, taskId: String? = nil, command: [String],
        cols: Int64, rows: Int64, pty: Bool, state: State, exitCode: Int64? = nil, createdAt: Int64
    ) {
        self.id = id
        self.workspaceId = workspaceId
        self.taskId = taskId
        self.command = command
        self.cols = cols
        self.rows = rows
        self.pty = pty
        self.state = state
        self.exitCode = exitCode
        self.createdAt = createdAt
    }
}

// MARK: - Accounts & Quotas

public enum Provider: String, WireEnum {
    case openai, anthropic, google, gemini, deepseek, openrouter
    case copilot, cursor, antigravity, kimi, minimax, zai, vertexai, ollama
    case custom
    case unknown = "__unknown__"
}

public enum AccountKind: String, WireEnum {
    case officialCli = "official_cli"
    case officialApi = "official_api"
    case relay
    case unknown = "__unknown__"
}

public enum ApiDialect: String, WireEnum {
    case openai, anthropic, gemini
    case unknown = "__unknown__"
}

public enum CliTool: String, WireEnum {
    case codex, claude, gemini, agy, deepseek
    case unknown = "__unknown__"
}

public enum BalanceProbeKind: String, WireEnum {
    case none
    case openaiBilling = "openai_billing"
    case newapiUser = "newapi_user"
    case litellmKey = "litellm_key"
    case openrouterKey = "openrouter_key"
    case deepseekBalance = "deepseek_balance"
    case codexAppServer = "codex_app_server"
    case customJson = "custom_json"
    case geminiOauth = "gemini_oauth"
    case claudeOauth = "claude_oauth"
    case codexOauth = "codex_oauth"
    case antigravityLocal = "antigravity_local"
    case copilotApi = "copilot_api"
    case cursorApi = "cursor_api"
    case kimiApi = "kimi_api"
    case minimaxApi = "minimax_api"
    case zaiApi = "zai_api"
    case unknown = "__unknown__"
}

public struct BalanceProbe: Codable, Sendable, Hashable {
    public enum Unit: String, WireEnum {
        case usd, cny, credits, tokens, percent
        case unknown = "__unknown__"
    }

    public var kind: BalanceProbeKind
    public var url: String?
    public var remainingPath: String?
    public var totalPath: String?
    public var usedPath: String?
    public var unit: Unit?
    public var intervalSec: Int64

    public init(
        kind: BalanceProbeKind = .none, url: String? = nil, remainingPath: String? = nil,
        totalPath: String? = nil, usedPath: String? = nil, unit: Unit? = nil, intervalSec: Int64 = 300
    ) {
        self.kind = kind
        self.url = url
        self.remainingPath = remainingPath
        self.totalPath = totalPath
        self.usedPath = usedPath
        self.unit = unit
        self.intervalSec = intervalSec
    }
}

public enum QuotaWindowKind: String, WireEnum {
    case h5 = "5h"
    case h24 = "24h"
    case d7 = "7d"
    case d30 = "30d"
    case rpm, tpm
    case billingPeriod = "billing_period"
    case custom
    case unknown = "__unknown__"
}

public struct WindowLimit: Codable, Sendable, Hashable {
    public var window: QuotaWindowKind
    public var tokens: Int64?
    public var requests: Int64?
    public var costUsd: Double?

    public init(window: QuotaWindowKind, tokens: Int64? = nil, requests: Int64? = nil, costUsd: Double? = nil) {
        self.window = window
        self.tokens = tokens
        self.requests = requests
        self.costUsd = costUsd
    }
}

public enum AccountHealth: String, WireEnum {
    case healthy
    case rateLimited = "rate_limited"
    case exhausted
    case authError = "auth_error"
    case unknown

    public static var unknownCase: AccountHealth { .unknown }
}

public struct Account: Codable, Sendable, Hashable, Identifiable {
    public let id: String
    public let label: String
    public let provider: Provider
    public let kind: AccountKind
    public let dialect: ApiDialect?
    public let baseUrl: String?
    public let cliTool: CliTool?
    public let models: [String]
    public let modelAliases: [String: String]
    public let priority: Int64
    public let enabled: Bool
    public let hasSecret: Bool
    public let secretHint: String?
    public let balanceProbe: BalanceProbe
    public let windowLimits: [WindowLimit]
    public let health: AccountHealth
    public let cooldownUntil: Int64?
    public let createdAt: Int64
    public let updatedAt: Int64

    public init(
        id: String, label: String, provider: Provider, kind: AccountKind,
        dialect: ApiDialect? = nil, baseUrl: String? = nil, cliTool: CliTool? = nil,
        models: [String] = [], modelAliases: [String: String] = [:], priority: Int64 = 100,
        enabled: Bool = true, hasSecret: Bool = false, secretHint: String? = nil,
        balanceProbe: BalanceProbe = .init(), windowLimits: [WindowLimit] = [],
        health: AccountHealth = .healthy, cooldownUntil: Int64? = nil,
        createdAt: Int64, updatedAt: Int64
    ) {
        self.id = id
        self.label = label
        self.provider = provider
        self.kind = kind
        self.dialect = dialect
        self.baseUrl = baseUrl
        self.cliTool = cliTool
        self.models = models
        self.modelAliases = modelAliases
        self.priority = priority
        self.enabled = enabled
        self.hasSecret = hasSecret
        self.secretHint = secretHint
        self.balanceProbe = balanceProbe
        self.windowLimits = windowLimits
        self.health = health
        self.cooldownUntil = cooldownUntil
        self.createdAt = createdAt
        self.updatedAt = updatedAt
    }
}

public struct CreateAccountRequest: Codable, Sendable, Hashable {
    public var label: String
    public var provider: Provider
    public var kind: AccountKind
    public var dialect: ApiDialect?
    public var baseUrl: String?
    public var cliTool: CliTool?
    public var models: [String]
    public var modelAliases: [String: String]?
    public var priority: Int64?
    public var secret: String?
    public var balanceProbe: BalanceProbe?
    public var windowLimits: [WindowLimit]?

    public init(
        label: String, provider: Provider, kind: AccountKind, dialect: ApiDialect? = nil,
        baseUrl: String? = nil, cliTool: CliTool? = nil, models: [String] = [],
        modelAliases: [String: String]? = nil, priority: Int64? = nil, secret: String? = nil,
        balanceProbe: BalanceProbe? = nil, windowLimits: [WindowLimit]? = nil
    ) {
        self.label = label
        self.provider = provider
        self.kind = kind
        self.dialect = dialect
        self.baseUrl = baseUrl
        self.cliTool = cliTool
        self.models = models
        self.modelAliases = modelAliases
        self.priority = priority
        self.secret = secret
        self.balanceProbe = balanceProbe
        self.windowLimits = windowLimits
    }
}

public struct UpdateAccountRequest: Codable, Sendable, Hashable {
    public var label: String?
    public var dialect: ApiDialect?
    public var baseUrl: String?
    public var models: [String]?
    public var modelAliases: [String: String]?
    public var priority: Int64?
    public var enabled: Bool?
    public var secret: String?
    public var balanceProbe: BalanceProbe?
    public var windowLimits: [WindowLimit]?

    public init(
        label: String? = nil, dialect: ApiDialect? = nil, baseUrl: String? = nil,
        models: [String]? = nil, modelAliases: [String: String]? = nil, priority: Int64? = nil,
        enabled: Bool? = nil, secret: String? = nil, balanceProbe: BalanceProbe? = nil,
        windowLimits: [WindowLimit]? = nil
    ) {
        self.label = label
        self.dialect = dialect
        self.baseUrl = baseUrl
        self.models = models
        self.modelAliases = modelAliases
        self.priority = priority
        self.enabled = enabled
        self.secret = secret
        self.balanceProbe = balanceProbe
        self.windowLimits = windowLimits
    }
}

public enum Severity: String, WireEnum {
    case green, yellow, red, gray
    case unknown = "__unknown__"
}

public enum QuotaSource: String, WireEnum {
    case balanceApi = "balance_api"
    case rateLimitHeaders = "rate_limit_headers"
    case cliStatus = "cli_status"
    case ledgerEstimate = "ledger_estimate"
    case oauthApi = "oauth_api"
    case localProbe = "local_probe"
    case unknown = "__unknown__"
}

public enum PaceStatus: String, WireEnum {
    case behind
    case onTrack = "on_track"
    case ahead
    case deficit
    case unknown = "__unknown__"
}

public enum Confidence: String, WireEnum {
    case exact, high, estimate
    case unknown = "__unknown__"
}

public struct QuotaWindow: Codable, Sendable, Hashable, Identifiable {
    public var id: String { "\(window.rawValue)|\(label ?? "")|\(modelId ?? "")" }
    public let window: QuotaWindowKind
    public let label: String?
    public let usedPercent: Double
    public let resetAt: Int64?
    public let source: QuotaSource
    public let windowMinutes: Int64?
    public let resetDescription: String?
    public let modelId: String?
    public let pacePercent: Double?
    public let paceStatus: PaceStatus?

    public var remainingPercent: Double {
        max(0, min(100, 100.0 - usedPercent))
    }

    public var displayTitle: String {
        if let label, !label.isEmpty { return label }
        switch window {
        case .h5: return "Session (5h)"
        case .h24: return "Daily (24h)"
        case .d7: return "Weekly"
        case .d30: return "Monthly"
        case .rpm: return "Requests / min"
        case .tpm: return "Tokens / min"
        case .billingPeriod: return "Billing"
        case .custom, .unknown: return "Quota"
        }
    }

    private enum CodingKeys: String, CodingKey {
        case window, label, usedPercent, resetAt, source
        case windowMinutes, resetDescription, modelId, pacePercent, paceStatus
    }

    public init(
        window: QuotaWindowKind, label: String? = nil, usedPercent: Double,
        resetAt: Int64? = nil, source: QuotaSource,
        windowMinutes: Int64? = nil, resetDescription: String? = nil,
        modelId: String? = nil, pacePercent: Double? = nil, paceStatus: PaceStatus? = nil
    ) {
        self.window = window
        self.label = label
        self.usedPercent = usedPercent
        self.resetAt = resetAt
        self.source = source
        self.windowMinutes = windowMinutes
        self.resetDescription = resetDescription
        self.modelId = modelId
        self.pacePercent = pacePercent
        self.paceStatus = paceStatus
    }
}

public struct QuotaIdentity: Codable, Sendable, Hashable {
    public let accountEmail: String?
    public let organization: String?
    public let plan: String?
    public let loginMethod: String?

    public init(accountEmail: String? = nil, organization: String? = nil, plan: String? = nil, loginMethod: String? = nil) {
        self.accountEmail = accountEmail
        self.organization = organization
        self.plan = plan
        self.loginMethod = loginMethod
    }
}

public struct QuotaCredits: Codable, Sendable, Hashable {
    public let remaining: Double?
    public let limit: Double?
    public let unit: String?
    public let unlimited: Bool?

    public init(remaining: Double? = nil, limit: Double? = nil, unit: String? = nil, unlimited: Bool? = nil) {
        self.remaining = remaining
        self.limit = limit
        self.unit = unit
        self.unlimited = unlimited
    }
}

public struct ProviderHealthStatus: Codable, Sendable, Hashable {
    public enum Indicator: String, WireEnum {
        case operational, degraded, outage, unknown
        public static var unknownCase: Indicator { .unknown }
    }

    public let indicator: Indicator
    public let description: String?
    public let updatedAt: Int64?

    public init(indicator: Indicator = .operational, description: String? = nil, updatedAt: Int64? = nil) {
        self.indicator = indicator
        self.description = description
        self.updatedAt = updatedAt
    }
}

public struct Money: Codable, Sendable, Hashable {
    public enum Currency: String, WireEnum {
        case usd = "USD"
        case cny = "CNY"
        case credits
        case unknown = "__unknown__"
    }

    public let amount: Double
    public let currency: Currency

    public init(amount: Double, currency: Currency) {
        self.amount = amount
        self.currency = currency
    }

    public var formatted: String {
        switch currency {
        case .usd: String(format: "$%.2f", amount)
        case .cny: String(format: "¥%.2f", amount)
        case .credits, .unknown: String(format: "%.0f cr", amount)
        }
    }
}

public struct BurnRate: Codable, Sendable, Hashable {
    public let tokensPerMin: Double
    public let costUsdPerHour: Double?

    public init(tokensPerMin: Double, costUsdPerHour: Double? = nil) {
        self.tokensPerMin = tokensPerMin
        self.costUsdPerHour = costUsdPerHour
    }
}

public struct QuotaSnapshot: Codable, Sendable, Hashable, Identifiable {
    public var id: String { accountId }
    public let accountId: String
    public let provider: Provider
    public let label: String
    public let usedPercent: Double?
    public let severity: Severity
    public let exhausted: Bool
    public let windows: [QuotaWindow]
    public let balance: Money?
    public let burnRate: BurnRate?
    public let projectedExhaustAt: Int64?
    public let primarySource: QuotaSource
    public let confidence: Confidence
    public let sampledAt: Int64
    public let staleAt: Int64
    public let identity: QuotaIdentity?
    public let credits: QuotaCredits?
    public let providerStatus: ProviderHealthStatus?
    public let sourceLabel: String?
    public let error: String?

    public var remainingPercent: Double? {
        usedPercent.map { max(0, min(100, 100.0 - $0)) }
    }

    private enum CodingKeys: String, CodingKey {
        case accountId, provider, label, usedPercent, severity, exhausted, windows
        case balance, burnRate, projectedExhaustAt, primarySource, confidence, sampledAt, staleAt
        case identity, credits, providerStatus, sourceLabel, error
    }

    public init(
        accountId: String, provider: Provider, label: String, usedPercent: Double? = nil,
        severity: Severity, exhausted: Bool = false, windows: [QuotaWindow] = [],
        balance: Money? = nil, burnRate: BurnRate? = nil, projectedExhaustAt: Int64? = nil,
        primarySource: QuotaSource = .ledgerEstimate, confidence: Confidence = .high,
        sampledAt: Int64, staleAt: Int64,
        identity: QuotaIdentity? = nil, credits: QuotaCredits? = nil,
        providerStatus: ProviderHealthStatus? = nil, sourceLabel: String? = nil, error: String? = nil
    ) {
        self.accountId = accountId
        self.provider = provider
        self.label = label
        self.usedPercent = usedPercent
        self.severity = severity
        self.exhausted = exhausted
        self.windows = windows
        self.balance = balance
        self.burnRate = burnRate
        self.projectedExhaustAt = projectedExhaustAt
        self.primarySource = primarySource
        self.confidence = confidence
        self.sampledAt = sampledAt
        self.staleAt = staleAt
        self.identity = identity
        self.credits = credits
        self.providerStatus = providerStatus
        self.sourceLabel = sourceLabel
        self.error = error
    }
}

public struct QuotaOverview: Codable, Sendable, Hashable {
    public struct Overall: Codable, Sendable, Hashable {
        public let severity: Severity
        public let maxUsedPercent: Double?
        public let accountId: String?

        public init(severity: Severity, maxUsedPercent: Double? = nil, accountId: String? = nil) {
            self.severity = severity
            self.maxUsedPercent = maxUsedPercent
            self.accountId = accountId
        }
    }

    public let items: [QuotaSnapshot]
    public let overall: Overall

    public init(items: [QuotaSnapshot], overall: Overall) {
        self.items = items
        self.overall = overall
    }
}

public struct QuotaHistoryPoint: Codable, Sendable, Hashable, Identifiable {
    public var id: Int64 { t }
    public let t: Int64
    public let inputTokens: Int64
    public let outputTokens: Int64
    public let costUsd: Double?
    public let usedPercent: Double?

    private enum CodingKeys: String, CodingKey {
        case t, inputTokens, outputTokens, costUsd, usedPercent
    }

    public init(t: Int64, inputTokens: Int64, outputTokens: Int64, costUsd: Double? = nil, usedPercent: Double? = nil) {
        self.t = t
        self.inputTokens = inputTokens
        self.outputTokens = outputTokens
        self.costUsd = costUsd
        self.usedPercent = usedPercent
    }
}

public struct QuotaHistory: Codable, Sendable, Hashable {
    public let accountId: String
    public let window: QuotaWindowKind
    public let bucketMs: Int64
    public let points: [QuotaHistoryPoint]

    public init(accountId: String, window: QuotaWindowKind, bucketMs: Int64, points: [QuotaHistoryPoint]) {
        self.accountId = accountId
        self.window = window
        self.bucketMs = bucketMs
        self.points = points
    }
}

public struct AccountTestResult: Codable, Sendable, Hashable {
    public let ok: Bool
    public let latencyMs: Double
    public let model: String?
    public let errorCode: String?
    public let message: String?
    public let quota: QuotaSnapshot?

    public init(ok: Bool, latencyMs: Double, model: String? = nil, errorCode: String? = nil, message: String? = nil, quota: QuotaSnapshot? = nil) {
        self.ok = ok
        self.latencyMs = latencyMs
        self.model = model
        self.errorCode = errorCode
        self.message = message
        self.quota = quota
    }
}

// MARK: - Approvals

public enum ApprovalKind: String, WireEnum {
    case toolCall = "tool_call"
    case command
    case fileChange = "file_change"
    case gate
    case loopExhausted = "loop_exhausted"
    case quotaResume = "quota_resume"
    case merge
    case bridgeWrite = "bridge_write"
    case unknown = "__unknown__"
}

public enum ApprovalDecision: String, WireEnum {
    case allowOnce = "allow_once"
    case alwaysAllow = "always_allow"
    case deny
    case unknown = "__unknown__"
}

public enum ApprovalState: String, WireEnum {
    case pending, allowed, denied, expired, cancelled
    case unknown = "__unknown__"
}

public enum Risk: String, WireEnum {
    case low, medium, high
    case unknown = "__unknown__"
}

public struct ResolvedBy: Codable, Sendable, Hashable {
    public let deviceId: String
    public let deviceName: String

    public init(deviceId: String, deviceName: String) {
        self.deviceId = deviceId
        self.deviceName = deviceName
    }
}

public struct Approval: Codable, Sendable, Hashable, Identifiable {
    public let id: String
    public let kind: ApprovalKind
    public let state: ApprovalState
    public let risk: Risk
    public let title: String
    public let summary: String
    public let detail: String?
    public let taskId: String?
    public let nodeId: String?
    public let sessionId: String?
    public let workspaceId: String?
    public let agentId: String?
    public let tool: String?
    public let command: String?
    public let files: [String]
    public let provenance: Provenance
    public let allowAlways: Bool
    public let allowGrantIterations: Bool
    public let requestedAt: Int64
    public let expiresAt: Int64?
    public let decision: ApprovalDecision?
    public let resolvedAt: Int64?
    public let resolvedBy: ResolvedBy?
    public let note: String?

    public init(
        id: String, kind: ApprovalKind, state: ApprovalState = .pending, risk: Risk = .medium,
        title: String, summary: String, detail: String? = nil, taskId: String? = nil,
        nodeId: String? = nil, sessionId: String? = nil, workspaceId: String? = nil,
        agentId: String? = nil, tool: String? = nil, command: String? = nil,
        files: [String] = [], provenance: Provenance = .quorum, allowAlways: Bool = true,
        allowGrantIterations: Bool = false, requestedAt: Int64, expiresAt: Int64? = nil,
        decision: ApprovalDecision? = nil, resolvedAt: Int64? = nil, resolvedBy: ResolvedBy? = nil,
        note: String? = nil
    ) {
        self.id = id
        self.kind = kind
        self.state = state
        self.risk = risk
        self.title = title
        self.summary = summary
        self.detail = detail
        self.taskId = taskId
        self.nodeId = nodeId
        self.sessionId = sessionId
        self.workspaceId = workspaceId
        self.agentId = agentId
        self.tool = tool
        self.command = command
        self.files = files
        self.provenance = provenance
        self.allowAlways = allowAlways
        self.allowGrantIterations = allowGrantIterations
        self.requestedAt = requestedAt
        self.expiresAt = expiresAt
        self.decision = decision
        self.resolvedAt = resolvedAt
        self.resolvedBy = resolvedBy
        self.note = note
    }
}

public struct ResolveApprovalRequest: Codable, Sendable, Hashable {
    public var decision: ApprovalDecision
    public var note: String?
    public var grantIterations: Int64?
    public var idempotencyKey: String

    public init(
        decision: ApprovalDecision, note: String? = nil,
        grantIterations: Int64? = nil, idempotencyKey: String = UUID().uuidString
    ) {
        self.decision = decision
        self.note = note
        self.grantIterations = grantIterations
        self.idempotencyKey = idempotencyKey
    }
}

// MARK: - Sync & Devices

public enum DeviceScope: String, WireEnum {
    case full, read, approve
    case unknown = "__unknown__"
}

public enum DevicePlatform: String, WireEnum {
    case macos, ios, watchos
    case unknown = "__unknown__"
}

public struct Endpoint: Codable, Sendable, Hashable, Identifiable {
    public var id: String { "\(kind.rawValue):\(url)" }
    public enum Kind: String, WireEnum {
        case loopback, lan, tailscale, relay
        case unknown = "__unknown__"
    }

    public let kind: Kind
    public let url: String
    public let priority: Int64

    private enum CodingKeys: String, CodingKey {
        case kind, url, priority
    }

    public init(kind: Kind, url: String, priority: Int64) {
        self.kind = kind
        self.url = url
        self.priority = priority
    }
}

public struct SyncSettings: Codable, Sendable, Hashable {
    public var lanEnabled: Bool
    public var tailscaleEnabled: Bool
    public var relayEnabled: Bool
    public var relayUrl: String?
    public var daemonName: String

    public init(
        lanEnabled: Bool = true, tailscaleEnabled: Bool = true, relayEnabled: Bool = false,
        relayUrl: String? = nil, daemonName: String = "Quorum Studio"
    ) {
        self.lanEnabled = lanEnabled
        self.tailscaleEnabled = tailscaleEnabled
        self.relayEnabled = relayEnabled
        self.relayUrl = relayUrl
        self.daemonName = daemonName
    }
}

public struct SyncSettingsPatch: Codable, Sendable, Hashable {
    public var lanEnabled: Bool?
    public var tailscaleEnabled: Bool?
    public var relayEnabled: Bool?
    public var relayUrl: String?
    public var daemonName: String?

    public init(
        lanEnabled: Bool? = nil, tailscaleEnabled: Bool? = nil, relayEnabled: Bool? = nil,
        relayUrl: String? = nil, daemonName: String? = nil
    ) {
        self.lanEnabled = lanEnabled
        self.tailscaleEnabled = tailscaleEnabled
        self.relayEnabled = relayEnabled
        self.relayUrl = relayUrl
        self.daemonName = daemonName
    }
}

public struct SyncStatus: Codable, Sendable, Hashable {
    public struct Lan: Codable, Sendable, Hashable {
        public let advertising: Bool
        public let port: Int64
        public let addresses: [String]
        public init(advertising: Bool, port: Int64, addresses: [String]) {
            self.advertising = advertising; self.port = port; self.addresses = addresses
        }
    }
    public struct Tailscale: Codable, Sendable, Hashable {
        public let detected: Bool
        public let magicDnsName: String?
        public let ips: [String]
        public let backendState: String?
        public init(detected: Bool, magicDnsName: String? = nil, ips: [String] = [], backendState: String? = nil) {
            self.detected = detected; self.magicDnsName = magicDnsName; self.ips = ips; self.backendState = backendState
        }
    }
    public struct Relay: Codable, Sendable, Hashable {
        public let connected: Bool
        public let roomId: String?
        public let lastConnectedAt: Int64?
        public let lastError: String?
        public init(connected: Bool, roomId: String? = nil, lastConnectedAt: Int64? = nil, lastError: String? = nil) {
            self.connected = connected; self.roomId = roomId; self.lastConnectedAt = lastConnectedAt; self.lastError = lastError
        }
    }

    public let daemonId: String
    public let daemonName: String
    public let certFingerprint: String
    public let identityPublicKey: String
    public let agreementPublicKey: String
    public let settings: SyncSettings
    public let lan: Lan
    public let tailscale: Tailscale
    public let relay: Relay
    public let endpoints: [Endpoint]
    public let pairedDevices: Int64
    public let connectedClients: Int64

    public init(
        daemonId: String, daemonName: String, certFingerprint: String,
        identityPublicKey: String, agreementPublicKey: String, settings: SyncSettings,
        lan: Lan, tailscale: Tailscale, relay: Relay, endpoints: [Endpoint],
        pairedDevices: Int64, connectedClients: Int64
    ) {
        self.daemonId = daemonId
        self.daemonName = daemonName
        self.certFingerprint = certFingerprint
        self.identityPublicKey = identityPublicKey
        self.agreementPublicKey = agreementPublicKey
        self.settings = settings
        self.lan = lan
        self.tailscale = tailscale
        self.relay = relay
        self.endpoints = endpoints
        self.pairedDevices = pairedDevices
        self.connectedClients = connectedClients
    }
}

public struct PairingOffer: Codable, Sendable, Hashable {
    public let code: String
    public let scope: DeviceScope
    public let expiresAt: Int64
    public let qrPayload: String

    public init(code: String, scope: DeviceScope, expiresAt: Int64, qrPayload: String) {
        self.code = code; self.scope = scope; self.expiresAt = expiresAt; self.qrPayload = qrPayload
    }
}

public struct PairRequest: Codable, Sendable, Hashable {
    public enum Method: String, WireEnum {
        case qr, code
        case unknown = "__unknown__"
    }

    public var code: String
    public var method: Method
    public var deviceName: String
    public var platform: DevicePlatform
    public var devicePublicKey: String
    public var deviceAgreementKey: String
    public var proof: String

    public init(
        code: String, method: Method, deviceName: String, platform: DevicePlatform,
        devicePublicKey: String, deviceAgreementKey: String, proof: String
    ) {
        self.code = code; self.method = method; self.deviceName = deviceName; self.platform = platform
        self.devicePublicKey = devicePublicKey; self.deviceAgreementKey = deviceAgreementKey; self.proof = proof
    }
}

public struct DelegateDeviceRequest: Codable, Sendable, Hashable {
    public var deviceName: String
    public var platform: DevicePlatform
    public var scope: DeviceScope
    public var devicePublicKey: String
    public var deviceAgreementKey: String

    public init(
        deviceName: String, platform: DevicePlatform = .watchos, scope: DeviceScope = .approve,
        devicePublicKey: String, deviceAgreementKey: String
    ) {
        self.deviceName = deviceName; self.platform = platform; self.scope = scope
        self.devicePublicKey = devicePublicKey; self.deviceAgreementKey = deviceAgreementKey
    }
}

public struct PairResponse: Codable, Sendable, Hashable {
    public let deviceId: String
    public let deviceToken: String
    public let scope: DeviceScope
    public let daemonId: String
    public let daemonName: String
    public let certFingerprint: String
    public let identityPublicKey: String
    public let agreementPublicKey: String
    public let endpoints: [Endpoint]
    public let relayRoomId: String?

    public init(
        deviceId: String, deviceToken: String, scope: DeviceScope, daemonId: String,
        daemonName: String, certFingerprint: String, identityPublicKey: String,
        agreementPublicKey: String, endpoints: [Endpoint], relayRoomId: String? = nil
    ) {
        self.deviceId = deviceId; self.deviceToken = deviceToken; self.scope = scope; self.daemonId = daemonId
        self.daemonName = daemonName; self.certFingerprint = certFingerprint; self.identityPublicKey = identityPublicKey
        self.agreementPublicKey = agreementPublicKey; self.endpoints = endpoints; self.relayRoomId = relayRoomId
    }
}

public struct Device: Codable, Sendable, Hashable, Identifiable {
    public let id: String
    public let name: String
    public let platform: DevicePlatform
    public let scope: DeviceScope
    public let createdAt: Int64
    public let lastSeenAt: Int64?
    public let revoked: Bool

    public init(
        id: String, name: String, platform: DevicePlatform, scope: DeviceScope,
        createdAt: Int64, lastSeenAt: Int64? = nil, revoked: Bool = false
    ) {
        self.id = id; self.name = name; self.platform = platform; self.scope = scope
        self.createdAt = createdAt; self.lastSeenAt = lastSeenAt; self.revoked = revoked
    }
}
