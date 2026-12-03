import Foundation

public enum ReviewSeverity: String, WireEnum {
    case critical, major, minor, nit
    case unknown = "__unknown__"
}

public struct TaskInputArtifact: Codable, Sendable, Hashable {
    public let title: String
    public let prompt: String
    public let attachments: [AttachmentRef]
}

public struct PlanStep: Codable, Sendable, Hashable, Identifiable {
    public let id: String
    public let title: String
    public let detail: String
    public let files: [String]
    public let dependsOn: [String]
}

public struct AcceptanceCriterion: Codable, Sendable, Hashable, Identifiable {
    public enum Verification: String, WireEnum { case test, manual, visual, metric, unknown = "__unknown__" }
    public let id: String
    public let description: String
    public let verification: Verification
    public let command: String?
}

public struct PlanRisk: Codable, Sendable, Hashable {
    public let risk: String
    public let mitigation: String
    public let severity: Risk
}

public struct PlanArtifact: Codable, Sendable, Hashable {
    public enum Status: String, WireEnum { case draft, revised, approved, unknown = "__unknown__" }
    public let title: String
    public let summary: String
    public let goals: [String]
    public let nonGoals: [String]
    public let assumptions: [String]
    public let architecture: String
    public let steps: [PlanStep]
    public let risks: [PlanRisk]
    public let acceptanceCriteria: [AcceptanceCriterion]
    public let filesToTouch: [String]
    public let openQuestions: [String]
    public let status: Status
    public let approvedBy: String?
}

public struct PlanSet: Codable, Sendable, Hashable {
    public struct AgentPlan: Codable, Sendable, Hashable { public let agentId: String; public let plan: PlanArtifact }
    public struct DebateTurn: Codable, Sendable, Hashable { public let round: Int64; public let agentId: String; public let critiqueOf: String; public let points: [String] }
    public let plans: [AgentPlan]
    public let debate: [DebateTurn]
    public let consensus: [String]
    public let disagreements: [String]
}

public struct ReviewIssue: Codable, Sendable, Hashable, Identifiable {
    public enum Category: String, WireEnum {
        case correctness, security, concurrency, performance, tests
        case specDeviation = "spec_deviation"
        case style, ux, docs
        case unknown = "__unknown__"
    }
    public enum Status: String, WireEnum { case open, resolved, unknown = "__unknown__" }
    public let id: String
    public let fingerprint: String
    public let severity: ReviewSeverity
    public let category: Category
    public let file: String?
    public let line: Int64?
    public let title: String
    public let detail: String
    public let suggestion: String?
    public let status: Status
}

public struct ReviewVerdict: Codable, Sendable, Hashable {
    public enum Subject: String, WireEnum { case plan, patch, acceptance, experiment, unknown = "__unknown__" }
    public enum Decision: String, WireEnum {
        case approve
        case requestChanges = "request_changes"
        case reject
        case unknown = "__unknown__"
    }
    public struct CriterionResult: Codable, Sendable, Hashable { public let criterionId: String; public let met: Bool; public let evidence: String }

    public let subject: Subject
    public let decision: Decision
    public let summary: String
    public let issues: [ReviewIssue]
    public let criteriaResults: [CriterionResult]
    public let approvedPlan: PlanArtifact?
    public let confidence: Double
}

public struct VerifyResult: Codable, Sendable, Hashable {
    public let name: String
    public let command: String
    public let required: Bool
    public let exitCode: Int64
    public let passed: Bool
    public let durationMs: Int64
    public let outputTail: String
}

public struct PatchCheckpoint: Codable, Sendable, Hashable {
    public let checkpointId: String
    public let sha: String
    public let baseCheckpointId: String
    public let stats: DiffStats
    public let files: [DiffFileSummary]
    public let verify: [VerifyResult]
    public let summary: String
    public let addressedIssueIds: [String]
    public let notes: [String]
}

public struct PolishScores: Codable, Sendable, Hashable {
    public let functional: Double
    public let aesthetic: Double
    public let interaction: Double
}

public struct TestPolishReport: Codable, Sendable, Hashable {
    public struct Defect: Codable, Sendable, Hashable, Identifiable {
        public enum Area: String, WireEnum { case functional, visual, interaction, performance, accessibility, unknown = "__unknown__" }
        public let id: String
        public let area: Area
        public let severity: ReviewSeverity
        public let description: String
        public let fixed: Bool
    }
    public let passed: Bool
    public let checks: [VerifyResult]
    public let checkpointId: String
    public let scores: PolishScores
    public let thresholds: PolishScores
    public let defects: [Defect]
    public let fixesApplied: [String]
    public let screenshots: [String]
}

public struct Paper: Codable, Sendable, Hashable, Identifiable {
    public let id: String
    public let title: String
    public let authors: [String]
    public let year: Int64?
    public let venue: String?
    public let abstract: String
    public let url: String
    public let pdfUrl: String?
    public let citationCount: Int64?
}

public struct LiteratureReview: Codable, Sendable, Hashable {
    public let query: String
    public let papers: [Paper]
    public let synthesis: String
    public let gaps: [String]
    public let bibtex: String
}

public struct RuntimeSpec: Codable, Sendable, Hashable {
    public enum Kind: String, WireEnum { case local, ssh, unknown = "__unknown__" }
    public let kind: Kind
    public let host: String?
    public let remoteDir: String?
    public let gpus: String?
}

public struct ExperimentSpec: Codable, Sendable, Hashable {
    public struct Metric: Codable, Sendable, Hashable {
        public enum Goal: String, WireEnum { case max, min, unknown = "__unknown__" }
        public let name: String; public let goal: Goal; public let target: Double?
    }
    public struct Budget: Codable, Sendable, Hashable { public let maxRuns: Int64; public let maxWallClockMin: Int64 }
    public let hypothesis: String
    public let datasets: [String]
    public let baselines: [String]
    public let metrics: [Metric]
    public let command: String
    public let configPath: String?
    public let envLockPath: String
    public let seeds: [Int64]
    public let runtime: RuntimeSpec
    public let budget: Budget
}

public struct ExperimentRun: Codable, Sendable, Hashable, Identifiable {
    public var id: String { runId }
    public enum Status: String, WireEnum { case queued, running, succeeded, failed, cancelled, unknown = "__unknown__" }
    public let runId: String
    public let status: Status
    public let commitSha: String
    public let checkpointId: String
    public let configHash: String
    public let seed: Int64
    public let runtime: RuntimeSpec
    public let command: String
    public let envLock: String
    public let metrics: [String: Double]
    public let logsPath: String
    public let durationMs: Int64
    public let exitCode: Int64?

    private enum CodingKeys: String, CodingKey {
        case runId, status, commitSha, checkpointId, configHash, seed, runtime, command, envLock, metrics, logsPath, durationMs, exitCode
    }
}

public struct ExperimentReport: Codable, Sendable, Hashable {
    public struct Row: Codable, Sendable, Hashable { public let metric: String; public let baseline: Double?; public let result: Double; public let delta: Double? }
    public struct Reproducibility: Codable, Sendable, Hashable {
        public let commitSha: String; public let configHash: String; public let seeds: [Int64]
        public let command: String; public let envLock: String; public let runtime: RuntimeSpec
    }
    public let summary: String
    public let runs: [ExperimentRun]
    public let table: [Row]
    public let reproducibility: Reproducibility
    public let conclusions: [String]
    public let limitations: [String]
}

public struct GateDecision: Codable, Sendable, Hashable {
    public let decision: ApprovalDecision
    public let by: String?
    public let note: String?
}

public struct CommandResult: Codable, Sendable, Hashable {
    public let command: String
    public let exitCode: Int64
    public let durationMs: Int64
    public let outputTail: String
}

public struct TextArtifactBody: Codable, Sendable, Hashable {
    public let text: String
}

public enum ArtifactBody: Sendable, Hashable {
    case taskInput(TaskInputArtifact)
    case plan(PlanArtifact)
    case planSet(PlanSet)
    case reviewVerdict(ReviewVerdict)
    case patchCheckpoint(PatchCheckpoint)
    case testPolishReport(TestPolishReport)
    case literatureReview(LiteratureReview)
    case experimentSpec(ExperimentSpec)
    case experimentRun(ExperimentRun)
    case experimentReport(ExperimentReport)
    case gateDecision(GateDecision)
    case commandResult(CommandResult)
    case text(TextArtifactBody)
    case unknown(JSONValue)
}

public struct Artifact: Codable, Sendable, Hashable, Identifiable {
    public struct Producer: Codable, Sendable, Hashable {
        public let agentId: String?
        public let model: String?
        public let accountId: String?
        public let engine: Bool
    }

    public let id: String
    public let kind: ArtifactKind
    public let schemaVersion: Int64
    public let taskId: String
    public let nodeId: String
    public let runId: String
    public let iteration: Int64
    public let producedBy: Producer
    public let supersededBy: String?
    public let sha256: String
    public let createdAt: Int64
    public let body: ArtifactBody

    private enum CodingKeys: String, CodingKey {
        case id, kind, schemaVersion, taskId, nodeId, runId, iteration, producedBy, supersededBy, sha256, createdAt, body
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        self.id = try c.decode(String.self, forKey: .id)
        self.kind = try c.decode(ArtifactKind.self, forKey: .kind)
        self.schemaVersion = try c.decode(Int64.self, forKey: .schemaVersion)
        self.taskId = try c.decode(String.self, forKey: .taskId)
        self.nodeId = try c.decode(String.self, forKey: .nodeId)
        self.runId = try c.decode(String.self, forKey: .runId)
        self.iteration = try c.decode(Int64.self, forKey: .iteration)
        self.producedBy = try c.decode(Producer.self, forKey: .producedBy)
        self.supersededBy = try c.decodeIfPresent(String.self, forKey: .supersededBy)
        self.sha256 = try c.decode(String.self, forKey: .sha256)
        self.createdAt = try c.decode(Int64.self, forKey: .createdAt)
        switch kind {
        case .taskInput: self.body = .taskInput(try c.decode(TaskInputArtifact.self, forKey: .body))
        case .plan: self.body = .plan(try c.decode(PlanArtifact.self, forKey: .body))
        case .planSet: self.body = .planSet(try c.decode(PlanSet.self, forKey: .body))
        case .reviewVerdict: self.body = .reviewVerdict(try c.decode(ReviewVerdict.self, forKey: .body))
        case .patchCheckpoint: self.body = .patchCheckpoint(try c.decode(PatchCheckpoint.self, forKey: .body))
        case .testPolishReport: self.body = .testPolishReport(try c.decode(TestPolishReport.self, forKey: .body))
        case .literatureReview: self.body = .literatureReview(try c.decode(LiteratureReview.self, forKey: .body))
        case .experimentSpec: self.body = .experimentSpec(try c.decode(ExperimentSpec.self, forKey: .body))
        case .experimentRun: self.body = .experimentRun(try c.decode(ExperimentRun.self, forKey: .body))
        case .experimentReport: self.body = .experimentReport(try c.decode(ExperimentReport.self, forKey: .body))
        case .gateDecision: self.body = .gateDecision(try c.decode(GateDecision.self, forKey: .body))
        case .commandResult: self.body = .commandResult(try c.decode(CommandResult.self, forKey: .body))
        case .text: self.body = .text(try c.decode(TextArtifactBody.self, forKey: .body))
        case .unknown: self.body = .unknown(try c.decode(JSONValue.self, forKey: .body))
        }
    }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(id, forKey: .id)
        try c.encode(kind, forKey: .kind)
        try c.encode(schemaVersion, forKey: .schemaVersion)
        try c.encode(taskId, forKey: .taskId)
        try c.encode(nodeId, forKey: .nodeId)
        try c.encode(runId, forKey: .runId)
        try c.encode(iteration, forKey: .iteration)
        try c.encode(producedBy, forKey: .producedBy)
        try c.encodeIfPresent(supersededBy, forKey: .supersededBy)
        try c.encode(sha256, forKey: .sha256)
        try c.encode(createdAt, forKey: .createdAt)
        switch body {
        case .taskInput(let v): try c.encode(v, forKey: .body)
        case .plan(let v): try c.encode(v, forKey: .body)
        case .planSet(let v): try c.encode(v, forKey: .body)
        case .reviewVerdict(let v): try c.encode(v, forKey: .body)
        case .patchCheckpoint(let v): try c.encode(v, forKey: .body)
        case .testPolishReport(let v): try c.encode(v, forKey: .body)
        case .literatureReview(let v): try c.encode(v, forKey: .body)
        case .experimentSpec(let v): try c.encode(v, forKey: .body)
        case .experimentRun(let v): try c.encode(v, forKey: .body)
        case .experimentReport(let v): try c.encode(v, forKey: .body)
        case .gateDecision(let v): try c.encode(v, forKey: .body)
        case .commandResult(let v): try c.encode(v, forKey: .body)
        case .text(let v): try c.encode(v, forKey: .body)
        case .unknown(let v): try c.encode(v, forKey: .body)
        }
    }
}
