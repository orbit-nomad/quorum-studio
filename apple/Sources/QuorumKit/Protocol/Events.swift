import Foundation

public enum EventType: String, WireEnum {
    case sessionDelta = "session.delta"
    case taskState = "task.state"
    case nodeTransition = "workflow.node_transition"
    case workspaceDiff = "workspace.diff"
    case quotaUpdated = "quota.updated"
    case quotaExhausted = "quota.exhausted"
    case approvalRequested = "approval.requested"
    case approvalResolved = "approval.resolved"
    case terminalOutput = "terminal.output"
    case unknown = "__unknown__"
}

public struct SessionDeltaPayload: Codable, Sendable, Hashable {
    public enum Part: String, WireEnum {
        case text, reasoning
        case toolCall = "tool_call"
        case toolResult = "tool_result"
        case unknown = "__unknown__"
    }

    public struct ToolCallDelta: Codable, Sendable, Hashable {
        public let callId: String
        public let name: String
        public let argumentsJsonDelta: String?

        public init(callId: String, name: String, argumentsJsonDelta: String? = nil) {
            self.callId = callId; self.name = name; self.argumentsJsonDelta = argumentsJsonDelta
        }
    }

    public let sessionId: String
    public let messageId: String
    public let taskId: String?
    public let nodeId: String?
    public let index: Int64
    public let part: Part
    public let text: String?
    public let toolCall: ToolCallDelta?
    public let done: Bool
    public let usage: UsageTotals?

    public init(
        sessionId: String, messageId: String, taskId: String? = nil, nodeId: String? = nil,
        index: Int64, part: Part, text: String? = nil, toolCall: ToolCallDelta? = nil,
        done: Bool, usage: UsageTotals? = nil
    ) {
        self.sessionId = sessionId; self.messageId = messageId; self.taskId = taskId; self.nodeId = nodeId
        self.index = index; self.part = part; self.text = text; self.toolCall = toolCall
        self.done = done; self.usage = usage
    }
}

public struct TaskStatePayload: Codable, Sendable, Hashable {
    public let taskId: String
    public let from: TaskState
    public let to: TaskState
    public let pauseReason: PauseReason?
    public let reason: String?
    public let task: TaskSummary

    public init(
        taskId: String, from: TaskState, to: TaskState,
        pauseReason: PauseReason? = nil, reason: String? = nil, task: TaskSummary
    ) {
        self.taskId = taskId; self.from = from; self.to = to
        self.pauseReason = pauseReason; self.reason = reason; self.task = task
    }
}

public struct NodeTransitionPayload: Codable, Sendable, Hashable {
    public let taskId: String
    public let workflowId: String
    public let nodeId: String
    public let runId: String
    public let kind: NodeKind
    public let loopId: String?
    public let role: NodeRole?
    public let iteration: Int64
    public let attempt: Int64
    public let maxIterations: Int64?
    public let from: NodeState
    public let to: NodeState
    public let reason: String?
    public let agentId: String?
    public let accountId: String?
    public let model: String?
    public let artifactId: String?
    public let artifactKind: ArtifactKind?
    public let checkpointId: String?
    public let error: NodeError?

    public init(
        taskId: String, workflowId: String, nodeId: String, runId: String, kind: NodeKind,
        loopId: String? = nil, role: NodeRole? = nil, iteration: Int64, attempt: Int64,
        maxIterations: Int64? = nil, from: NodeState, to: NodeState, reason: String? = nil,
        agentId: String? = nil, accountId: String? = nil, model: String? = nil,
        artifactId: String? = nil, artifactKind: ArtifactKind? = nil, checkpointId: String? = nil,
        error: NodeError? = nil
    ) {
        self.taskId = taskId; self.workflowId = workflowId; self.nodeId = nodeId; self.runId = runId
        self.kind = kind; self.loopId = loopId; self.role = role; self.iteration = iteration
        self.attempt = attempt; self.maxIterations = maxIterations; self.from = from; self.to = to
        self.reason = reason; self.agentId = agentId; self.accountId = accountId; self.model = model
        self.artifactId = artifactId; self.artifactKind = artifactKind; self.checkpointId = checkpointId
        self.error = error
    }
}

public struct WorkspaceDiffPayload: Codable, Sendable, Hashable {
    public let workspaceId: String
    public let taskId: String?
    public let nodeRunId: String?
    public let checkpointId: String?
    public let base: String
    public let stats: DiffStats
    public let files: [DiffFileSummary]
    public let truncated: Bool

    public init(
        workspaceId: String, taskId: String? = nil, nodeRunId: String? = nil, checkpointId: String? = nil,
        base: String, stats: DiffStats, files: [DiffFileSummary], truncated: Bool
    ) {
        self.workspaceId = workspaceId; self.taskId = taskId; self.nodeRunId = nodeRunId
        self.checkpointId = checkpointId; self.base = base; self.stats = stats
        self.files = files; self.truncated = truncated
    }
}

public enum ExhaustionSignal: String, WireEnum {
    case http402 = "http_402"
    case http429Quota = "http_429_quota"
    case resourceExhausted = "resource_exhausted"
    case balanceZero = "balance_zero"
    case threshold
    case cliLimitMessage = "cli_limit_message"
    case appServerRateLimit = "app_server_rate_limit"
    case unknown = "__unknown__"
}

public struct QuotaExhaustedPayload: Codable, Sendable, Hashable {
    public enum Action: String, WireEnum {
        case paused, failover, none
        case unknown = "__unknown__"
    }

    public let accountId: String
    public let provider: Provider
    public let model: String?
    public let signal: ExhaustionSignal
    public let httpStatus: Int64?
    public let resetAt: Int64?
    public let action: Action
    public let failoverToAccountId: String?
    public let affectedTaskIds: [String]
    public let checkpointIds: [String]
    public let message: String

    public init(
        accountId: String, provider: Provider, model: String? = nil, signal: ExhaustionSignal,
        httpStatus: Int64? = nil, resetAt: Int64? = nil, action: Action,
        failoverToAccountId: String? = nil, affectedTaskIds: [String] = [],
        checkpointIds: [String] = [], message: String
    ) {
        self.accountId = accountId; self.provider = provider; self.model = model; self.signal = signal
        self.httpStatus = httpStatus; self.resetAt = resetAt; self.action = action
        self.failoverToAccountId = failoverToAccountId; self.affectedTaskIds = affectedTaskIds
        self.checkpointIds = checkpointIds; self.message = message
    }
}

public struct TerminalOutputPayload: Codable, Sendable, Hashable {
    public enum Stream: String, WireEnum {
        case pty, stdout, stderr
        case unknown = "__unknown__"
    }

    public let terminalId: String
    public let workspaceId: String
    public let taskId: String?
    public let offset: Int64
    public let dataB64: String
    public let stream: Stream
    public let gap: Bool
    public let exitCode: Int64?

    public init(
        terminalId: String, workspaceId: String, taskId: String? = nil, offset: Int64,
        dataB64: String, stream: Stream, gap: Bool, exitCode: Int64? = nil
    ) {
        self.terminalId = terminalId; self.workspaceId = workspaceId; self.taskId = taskId
        self.offset = offset; self.dataB64 = dataB64; self.stream = stream
        self.gap = gap; self.exitCode = exitCode
    }
}

public enum EventPayload: Sendable, Hashable {
    case sessionDelta(SessionDeltaPayload)
    case taskState(TaskStatePayload)
    case nodeTransition(NodeTransitionPayload)
    case workspaceDiff(WorkspaceDiffPayload)
    case quotaUpdated(QuotaSnapshot)
    case quotaExhausted(QuotaExhaustedPayload)
    case approvalRequested(Approval)
    case approvalResolved(Approval)
    case terminalOutput(TerminalOutputPayload)
    case unknown(type: String)
}

public struct EventFrame: Sendable, Hashable, Identifiable {
    public let id: String
    public let seq: Int64?
    public let type: EventType
    public let topic: String
    public let ts: Int64
    public let volatile: Bool
    public let payload: EventPayload

    public init(id: String, seq: Int64?, type: EventType, topic: String, ts: Int64, volatile: Bool, payload: EventPayload) {
        self.id = id; self.seq = seq; self.type = type; self.topic = topic
        self.ts = ts; self.volatile = volatile; self.payload = payload
    }
}

public enum ServerFrame: Decodable, Sendable, Hashable {
    case hello(protocolVersion: Int64, daemonId: String, serverTime: Int64, lastSeq: Int64, oldestSeq: Int64, scope: String)
    case replayDone(lastSeq: Int64)
    case pong(nonce: String, serverTime: Int64)
    case resyncRequired(reason: String, lastSeq: Int64)
    case error(code: ErrorCode, message: String)
    case event(EventFrame)
    case unknown(op: String)

    private enum CodingKeys: String, CodingKey {
        case op, v, protocolVersion, daemonId, serverTime, lastSeq, oldestSeq, scope
        case nonce, reason, code, message, id, seq, type, topic, ts, volatile, payload
    }

    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        switch try container.decode(String.self, forKey: .op) {
        case "hello":
            self = .hello(
                protocolVersion: try container.decode(Int64.self, forKey: .protocolVersion),
                daemonId: try container.decode(String.self, forKey: .daemonId),
                serverTime: try container.decode(Int64.self, forKey: .serverTime),
                lastSeq: try container.decode(Int64.self, forKey: .lastSeq),
                oldestSeq: try container.decode(Int64.self, forKey: .oldestSeq),
                scope: try container.decode(String.self, forKey: .scope)
            )
        case "replay_done":
            self = .replayDone(lastSeq: try container.decode(Int64.self, forKey: .lastSeq))
        case "pong":
            self = .pong(
                nonce: try container.decode(String.self, forKey: .nonce),
                serverTime: try container.decode(Int64.self, forKey: .serverTime)
            )
        case "resync_required":
            self = .resyncRequired(
                reason: try container.decode(String.self, forKey: .reason),
                lastSeq: try container.decode(Int64.self, forKey: .lastSeq)
            )
        case "error":
            self = .error(
                code: try container.decode(ErrorCode.self, forKey: .code),
                message: try container.decode(String.self, forKey: .message)
            )
        case "event":
            let version = try container.decode(Int64.self, forKey: .v)
            guard version == 1 else {
                self = .unknown(op: "event")
                return
            }
            let volatile = try container.decode(Bool.self, forKey: .volatile)
            let seq = try container.decodeIfPresent(Int64.self, forKey: .seq)
            guard volatile == (seq == nil) else {
                throw DecodingError.dataCorruptedError(
                    forKey: .seq, in: container,
                    debugDescription: "Expected seq only on durable events"
                )
            }
            let rawType = try container.decode(String.self, forKey: .type)
            let type = EventType(rawValue: rawType) ?? .unknown
            let payload: EventPayload
            switch type {
            case .sessionDelta: payload = .sessionDelta(try container.decode(SessionDeltaPayload.self, forKey: .payload))
            case .taskState: payload = .taskState(try container.decode(TaskStatePayload.self, forKey: .payload))
            case .nodeTransition: payload = .nodeTransition(try container.decode(NodeTransitionPayload.self, forKey: .payload))
            case .workspaceDiff: payload = .workspaceDiff(try container.decode(WorkspaceDiffPayload.self, forKey: .payload))
            case .quotaUpdated: payload = .quotaUpdated(try container.decode(QuotaSnapshot.self, forKey: .payload))
            case .quotaExhausted: payload = .quotaExhausted(try container.decode(QuotaExhaustedPayload.self, forKey: .payload))
            case .approvalRequested: payload = .approvalRequested(try container.decode(Approval.self, forKey: .payload))
            case .approvalResolved: payload = .approvalResolved(try container.decode(Approval.self, forKey: .payload))
            case .terminalOutput: payload = .terminalOutput(try container.decode(TerminalOutputPayload.self, forKey: .payload))
            case .unknown: payload = .unknown(type: rawType)
            }
            self = .event(EventFrame(
                id: try container.decode(String.self, forKey: .id),
                seq: seq,
                type: type,
                topic: try container.decode(String.self, forKey: .topic),
                ts: try container.decode(Int64.self, forKey: .ts),
                volatile: volatile,
                payload: payload
            ))
        case let op:
            self = .unknown(op: op)
        }
    }
}

public enum ClientFrame: Encodable, Sendable, Hashable {
    case subscribe(topics: [String], sinceSeq: Int64?)
    case unsubscribe(topics: [String])
    case ping(nonce: String)

    private enum CodingKeys: String, CodingKey {
        case op, topics, sinceSeq, nonce
    }

    public func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        switch self {
        case let .subscribe(topics, sinceSeq):
            try container.encode("subscribe", forKey: .op)
            try container.encode(topics, forKey: .topics)
            try container.encodeIfPresent(sinceSeq, forKey: .sinceSeq)
        case let .unsubscribe(topics):
            try container.encode("unsubscribe", forKey: .op)
            try container.encode(topics, forKey: .topics)
        case let .ping(nonce):
            try container.encode("ping", forKey: .op)
            try container.encode(nonce, forKey: .nonce)
        }
    }
}
