import Foundation

public enum ArtifactKind: String, WireEnum {
    case taskInput = "task_input"
    case plan
    case planSet = "plan_set"
    case reviewVerdict = "review_verdict"
    case patchCheckpoint = "patch_checkpoint"
    case testPolishReport = "test_polish_report"
    case literatureReview = "literature_review"
    case experimentSpec = "experiment_spec"
    case experimentRun = "experiment_run"
    case experimentReport = "experiment_report"
    case gateDecision = "gate_decision"
    case commandResult = "command_result"
    case text
    case unknown = "__unknown__"
}

public enum AccessMode: String, WireEnum {
    case none, read, write
    case unknown = "__unknown__"
}

public enum ToolName: String, WireEnum {
    case quorumRunCodex = "quorum_run_codex"
    case quorumInspectDiff = "quorum_inspect_diff"
    case quorumCreateCheckpoint = "quorum_create_checkpoint"
    case quorumRequestApproval = "quorum_request_approval"
    case quorumSearchPapers = "quorum_search_papers"
    case quorumRunExperiment = "quorum_run_experiment"
    case quorumExperimentStatus = "quorum_experiment_status"
    case quorumBridgeInbox = "quorum_bridge_inbox"
    case quorumBridgeReply = "quorum_bridge_reply"
    case unknown = "__unknown__"
}

public enum ApprovalActionScope: String, WireEnum {
    case shell, network
    case gitPush = "git_push"
    case merge
    case writeOutsideWorkspace = "write_outside_workspace"
    case unknown = "__unknown__"
}

public struct WorkflowPolicy: Codable, Sendable, Hashable {
    public enum PauseScope: String, WireEnum { case task, global, unknown = "__unknown__" }
    public enum FailoverMode: String, WireEnum { case none, sameModelPool = "same_model_pool", unknown = "__unknown__" }

    public var pauseOnQuotaExhausted: Bool
    public var pauseScope: PauseScope
    public var autoResumeOnReset: Bool
    public var failover: FailoverMode
    public var quotaPreemptPercent: Double
    public var checkpointOn: [CheckpointReason]
    public var maxParallelReaders: Int64
    public var maxParallelTasks: Int64
    public var nodeTimeoutSec: Int64
    public var maxTotalAgentRuns: Int64
    public var schemaRepairAttempts: Int64
    public var humanGateOnLoopExhausted: Bool
    public var requireApprovalFor: [ApprovalActionScope]

    public init(
        pauseOnQuotaExhausted: Bool = true,
        pauseScope: PauseScope = .global,
        autoResumeOnReset: Bool = false,
        failover: FailoverMode = .none,
        quotaPreemptPercent: Double = 98,
        checkpointOn: [CheckpointReason] = [.taskStart, .lockTransfer, .nodeSucceeded, .loopIteration, .quotaPause],
        maxParallelReaders: Int64 = 4,
        maxParallelTasks: Int64 = 4,
        nodeTimeoutSec: Int64 = 3600,
        maxTotalAgentRuns: Int64 = 40,
        schemaRepairAttempts: Int64 = 2,
        humanGateOnLoopExhausted: Bool = true,
        requireApprovalFor: [ApprovalActionScope] = [.gitPush, .merge, .writeOutsideWorkspace]
    ) {
        self.pauseOnQuotaExhausted = pauseOnQuotaExhausted
        self.pauseScope = pauseScope
        self.autoResumeOnReset = autoResumeOnReset
        self.failover = failover
        self.quotaPreemptPercent = quotaPreemptPercent
        self.checkpointOn = checkpointOn
        self.maxParallelReaders = maxParallelReaders
        self.maxParallelTasks = maxParallelTasks
        self.nodeTimeoutSec = nodeTimeoutSec
        self.maxTotalAgentRuns = maxTotalAgentRuns
        self.schemaRepairAttempts = schemaRepairAttempts
        self.humanGateOnLoopExhausted = humanGateOnLoopExhausted
        self.requireApprovalFor = requireApprovalFor
    }
}

public struct WorkflowPolicyPatch: Codable, Sendable, Hashable {
    public var pauseOnQuotaExhausted: Bool?
    public var pauseScope: WorkflowPolicy.PauseScope?
    public var autoResumeOnReset: Bool?
    public var failover: WorkflowPolicy.FailoverMode?
    public var quotaPreemptPercent: Double?
    public var checkpointOn: [CheckpointReason]?
    public var maxParallelReaders: Int64?
    public var maxParallelTasks: Int64?
    public var nodeTimeoutSec: Int64?
    public var maxTotalAgentRuns: Int64?
    public var schemaRepairAttempts: Int64?
    public var humanGateOnLoopExhausted: Bool?
    public var requireApprovalFor: [ApprovalActionScope]?

    public init(
        pauseOnQuotaExhausted: Bool? = nil,
        pauseScope: WorkflowPolicy.PauseScope? = nil,
        autoResumeOnReset: Bool? = nil,
        failover: WorkflowPolicy.FailoverMode? = nil,
        quotaPreemptPercent: Double? = nil,
        checkpointOn: [CheckpointReason]? = nil,
        maxParallelReaders: Int64? = nil,
        maxParallelTasks: Int64? = nil,
        nodeTimeoutSec: Int64? = nil,
        maxTotalAgentRuns: Int64? = nil,
        schemaRepairAttempts: Int64? = nil,
        humanGateOnLoopExhausted: Bool? = nil,
        requireApprovalFor: [ApprovalActionScope]? = nil
    ) {
        self.pauseOnQuotaExhausted = pauseOnQuotaExhausted
        self.pauseScope = pauseScope
        self.autoResumeOnReset = autoResumeOnReset
        self.failover = failover
        self.quotaPreemptPercent = quotaPreemptPercent
        self.checkpointOn = checkpointOn
        self.maxParallelReaders = maxParallelReaders
        self.maxParallelTasks = maxParallelTasks
        self.nodeTimeoutSec = nodeTimeoutSec
        self.maxTotalAgentRuns = maxTotalAgentRuns
        self.schemaRepairAttempts = schemaRepairAttempts
        self.humanGateOnLoopExhausted = humanGateOnLoopExhausted
        self.requireApprovalFor = requireApprovalFor
    }
}

public struct AgentBinding: Codable, Sendable, Hashable {
    public var profile: String
    public var model: String?
    public var reasoningEffort: ReasoningEffort?
    public var accountPool: [String]?

    public init(profile: String, model: String? = nil, reasoningEffort: ReasoningEffort? = nil, accountPool: [String]? = nil) {
        self.profile = profile; self.model = model; self.reasoningEffort = reasoningEffort; self.accountPool = accountPool
    }
}

public struct InputBinding: Codable, Sendable, Hashable {
    public enum Select: String, WireEnum { case latest, all, unknown = "__unknown__" }

    public var from: String
    public var kinds: [ArtifactKind]
    public var optional: Bool?
    public var select: Select?

    public init(from: String, kinds: [ArtifactKind], optional: Bool? = nil, select: Select? = nil) {
        self.from = from; self.kinds = kinds; self.optional = optional; self.select = select
    }
}

public struct VerifyStep: Codable, Sendable, Hashable {
    public var name: String
    public var run: String
    public var required: Bool
    public var timeoutSec: Int64?

    public init(name: String, run: String, required: Bool = true, timeoutSec: Int64? = nil) {
        self.name = name; self.run = run; self.required = required; self.timeoutSec = timeoutSec
    }
}

public struct AgentNode: Codable, Sendable, Hashable {
    public struct OnVerdict: Codable, Sendable, Hashable {
        public enum Action: String, WireEnum { case `continue`, pause, fail, unknown = "__unknown__" }
        public var request_changes: Action
        public var reject: Action
        public init(request_changes: Action = .pause, reject: Action = .fail) {
            self.request_changes = request_changes; self.reject = reject
        }
    }

    public var id: String
    public var kind: NodeKind
    public var title: String?
    public var agent: String
    public var role: String
    public var access: AccessMode
    public var needs: [String]
    public var inputs: [String: InputBinding]
    public var prompt: String
    public var tools: [ToolName]
    public var output: ArtifactKind
    public var verify: [VerifyStep]
    public var onVerdict: OnVerdict?
    public var timeoutSec: Int64?
    public var maxRetries: Int64?
    public var lane: String?

    public init(
        id: String, title: String? = nil, agent: String, role: String, access: AccessMode = .read,
        needs: [String] = [], inputs: [String: InputBinding] = [:], prompt: String = "",
        tools: [ToolName] = [], output: ArtifactKind = .text, verify: [VerifyStep] = [],
        onVerdict: OnVerdict? = nil, timeoutSec: Int64? = nil, maxRetries: Int64? = nil, lane: String? = nil
    ) {
        self.id = id; self.kind = .agent; self.title = title; self.agent = agent; self.role = role
        self.access = access; self.needs = needs; self.inputs = inputs; self.prompt = prompt
        self.tools = tools; self.output = output; self.verify = verify; self.onVerdict = onVerdict
        self.timeoutSec = timeoutSec; self.maxRetries = maxRetries; self.lane = lane
    }
}

public struct DebateNode: Codable, Sendable, Hashable {
    public struct Participant: Codable, Sendable, Hashable {
        public var agent: String
        public var planInput: String
        public init(agent: String, planInput: String) { self.agent = agent; self.planInput = planInput }
    }

    public var id: String
    public var kind: NodeKind
    public var title: String?
    public var needs: [String]
    public var inputs: [String: InputBinding]
    public var participants: [Participant]
    public var rounds: Int64
    public var prompt: String
    public var output: ArtifactKind
    public var timeoutSec: Int64?
    public var maxRetries: Int64?
    public var lane: String?

    public init(
        id: String, title: String? = nil, needs: [String] = [], inputs: [String: InputBinding] = [:],
        participants: [Participant], rounds: Int64 = 1, prompt: String = "",
        timeoutSec: Int64? = nil, maxRetries: Int64? = nil, lane: String? = nil
    ) {
        self.id = id; self.kind = .debate; self.title = title; self.needs = needs; self.inputs = inputs
        self.participants = participants; self.rounds = rounds; self.prompt = prompt; self.output = .planSet
        self.timeoutSec = timeoutSec; self.maxRetries = maxRetries; self.lane = lane
    }
}

public struct LoopStep: Codable, Sendable, Hashable {
    public var agent: String
    public var access: AccessMode
    public var prompt: String
    public var tools: [ToolName]
    public var output: ArtifactKind
    public var verify: [VerifyStep]

    public init(agent: String, access: AccessMode, prompt: String = "", tools: [ToolName] = [], output: ArtifactKind, verify: [VerifyStep] = []) {
        self.agent = agent; self.access = access; self.prompt = prompt; self.tools = tools; self.output = output; self.verify = verify
    }
}

public struct LoopNode: Codable, Sendable, Hashable {
    public enum LoopType: String, WireEnum {
        case makerChecker = "maker_checker"
        case selfRefine = "self_refine"
        case unknown = "__unknown__"
    }
    public enum OnExhausted: String, WireEnum { case pause, fail, accept, unknown = "__unknown__" }
    public struct MinScores: Codable, Sendable, Hashable {
        public var functional: Double?
        public var aesthetic: Double?
        public var interaction: Double?
        public init(functional: Double? = nil, aesthetic: Double? = nil, interaction: Double? = nil) {
            self.functional = functional; self.aesthetic = aesthetic; self.interaction = interaction
        }
    }
    public struct ExitCriteria: Codable, Sendable, Hashable {
        public var approveDecision: String?
        public var blockingSeverities: [ReviewSeverity]?
        public var minScores: MinScores?
        public var requireVerifyPass: Bool?
        public init(approveDecision: String? = nil, blockingSeverities: [ReviewSeverity]? = nil, minScores: MinScores? = nil, requireVerifyPass: Bool? = true) {
            self.approveDecision = approveDecision; self.blockingSeverities = blockingSeverities
            self.minScores = minScores; self.requireVerifyPass = requireVerifyPass
        }
    }

    public var id: String
    public var kind: NodeKind
    public var title: String?
    public var loopType: LoopType
    public var needs: [String]
    public var inputs: [String: InputBinding]
    public var maxIterations: Int64
    public var onExhausted: OnExhausted
    public var stagnationWindow: Int64
    public var maker: LoopStep?
    public var checker: LoopStep?
    public var worker: LoopStep?
    public var exit: ExitCriteria
    public var timeoutSec: Int64?
    public var maxRetries: Int64?
    public var lane: String?

    public init(
        id: String, title: String? = nil, loopType: LoopType, needs: [String] = [],
        inputs: [String: InputBinding] = [:], maxIterations: Int64 = 3, onExhausted: OnExhausted = .pause,
        stagnationWindow: Int64 = 2, maker: LoopStep? = nil, checker: LoopStep? = nil,
        worker: LoopStep? = nil, exit: ExitCriteria = .init(), timeoutSec: Int64? = nil,
        maxRetries: Int64? = nil, lane: String? = nil
    ) {
        self.id = id; self.kind = .loop; self.title = title; self.loopType = loopType; self.needs = needs
        self.inputs = inputs; self.maxIterations = maxIterations; self.onExhausted = onExhausted
        self.stagnationWindow = stagnationWindow; self.maker = maker; self.checker = checker
        self.worker = worker; self.exit = exit; self.timeoutSec = timeoutSec; self.maxRetries = maxRetries; self.lane = lane
    }
}

public struct GateNode: Codable, Sendable, Hashable {
    public struct ApprovalSpec: Codable, Sendable, Hashable {
        public var title: String
        public var summary: String
        public var risk: Risk
        public init(title: String, summary: String, risk: Risk = .medium) {
            self.title = title; self.summary = summary; self.risk = risk
        }
    }

    public var id: String
    public var kind: NodeKind
    public var title: String?
    public var needs: [String]
    public var inputs: [String: InputBinding]
    public var approval: ApprovalSpec
    public var output: ArtifactKind
    public var timeoutSec: Int64?
    public var maxRetries: Int64?
    public var lane: String?

    public init(
        id: String, title: String? = nil, needs: [String] = [], inputs: [String: InputBinding] = [:],
        approval: ApprovalSpec, timeoutSec: Int64? = nil, maxRetries: Int64? = nil, lane: String? = nil
    ) {
        self.id = id; self.kind = .gate; self.title = title; self.needs = needs; self.inputs = inputs
        self.approval = approval; self.output = .gateDecision; self.timeoutSec = timeoutSec; self.maxRetries = maxRetries; self.lane = lane
    }
}

public struct CommandNode: Codable, Sendable, Hashable {
    public var id: String
    public var kind: NodeKind
    public var title: String?
    public var needs: [String]
    public var inputs: [String: InputBinding]
    public var run: String
    public var access: AccessMode
    public var env: [String: String]?
    public var output: ArtifactKind
    public var timeoutSec: Int64?
    public var maxRetries: Int64?
    public var lane: String?

    public init(
        id: String, title: String? = nil, needs: [String] = [], inputs: [String: InputBinding] = [:],
        run: String, access: AccessMode = .read, env: [String: String]? = nil,
        timeoutSec: Int64? = nil, maxRetries: Int64? = nil, lane: String? = nil
    ) {
        self.id = id; self.kind = .command; self.title = title; self.needs = needs; self.inputs = inputs
        self.run = run; self.access = access; self.env = env; self.output = .commandResult
        self.timeoutSec = timeoutSec; self.maxRetries = maxRetries; self.lane = lane
    }
}

public enum WorkflowNode: Codable, Sendable, Hashable, Identifiable {
    case agent(AgentNode)
    case debate(DebateNode)
    case loop(LoopNode)
    case gate(GateNode)
    case command(CommandNode)
    case unknown(id: String, kind: String)

    public var id: String {
        switch self {
        case .agent(let n): n.id
        case .debate(let n): n.id
        case .loop(let n): n.id
        case .gate(let n): n.id
        case .command(let n): n.id
        case .unknown(let id, _): id
        }
    }

    public var displayTitle: String {
        switch self {
        case .agent(let n): n.title ?? n.id
        case .debate(let n): n.title ?? n.id
        case .loop(let n): n.title ?? n.id
        case .gate(let n): n.title ?? n.id
        case .command(let n): n.title ?? n.id
        case .unknown(let id, _): id
        }
    }

    public var needs: [String] {
        switch self {
        case .agent(let n): n.needs
        case .debate(let n): n.needs
        case .loop(let n): n.needs
        case .gate(let n): n.needs
        case .command(let n): n.needs
        case .unknown: []
        }
    }

    public var primaryAgentAlias: String? {
        switch self {
        case .agent(let n): n.agent
        case .debate(let n): n.participants.first?.agent
        case .loop(let n): n.maker?.agent ?? n.worker?.agent
        case .gate, .command, .unknown: nil
        }
    }

    public var secondaryAgentAlias: String? {
        switch self {
        case .debate(let n): n.participants.dropFirst().first?.agent
        case .loop(let n): n.checker?.agent
        case .agent, .gate, .command, .unknown: nil
        }
    }

    private enum CodingKeys: String, CodingKey { case id, kind }

    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        let kind = try container.decode(String.self, forKey: .kind)
        switch kind {
        case "agent": self = .agent(try AgentNode(from: decoder))
        case "debate": self = .debate(try DebateNode(from: decoder))
        case "loop": self = .loop(try LoopNode(from: decoder))
        case "gate": self = .gate(try GateNode(from: decoder))
        case "command": self = .command(try CommandNode(from: decoder))
        default:
            let id = (try? container.decode(String.self, forKey: .id)) ?? UUID().uuidString
            self = .unknown(id: id, kind: kind)
        }
    }

    public func encode(to encoder: Encoder) throws {
        switch self {
        case .agent(let n): try n.encode(to: encoder)
        case .debate(let n): try n.encode(to: encoder)
        case .loop(let n): try n.encode(to: encoder)
        case .gate(let n): try n.encode(to: encoder)
        case .command(let n): try n.encode(to: encoder)
        case let .unknown(id, kind):
            var container = encoder.container(keyedBy: CodingKeys.self)
            try container.encode(id, forKey: .id)
            try container.encode(kind, forKey: .kind)
        }
    }
}

public struct WorkflowDefinition: Codable, Sendable, Hashable, Identifiable {
    public struct UILayout: Codable, Sendable, Hashable {
        public struct Point: Codable, Sendable, Hashable {
            public var x: Double
            public var y: Double
            public init(x: Double, y: Double) { self.x = x; self.y = y }
        }
        public var positions: [String: Point]
        public init(positions: [String: Point] = [:]) { self.positions = positions }
    }

    public var schemaVersion: Int64
    public var id: String
    public var name: String
    public var description: String
    public var mode: WorkflowMode
    public var policy: WorkflowPolicy
    public var agents: [String: AgentBinding]
    public var nodes: [WorkflowNode]
    public var ui: UILayout?

    public init(
        schemaVersion: Int64 = 1, id: String, name: String, description: String,
        mode: WorkflowMode, policy: WorkflowPolicy = .init(),
        agents: [String: AgentBinding] = [:], nodes: [WorkflowNode] = [], ui: UILayout? = nil
    ) {
        self.schemaVersion = schemaVersion; self.id = id; self.name = name; self.description = description
        self.mode = mode; self.policy = policy; self.agents = agents; self.nodes = nodes; self.ui = ui
    }
}
