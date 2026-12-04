import CryptoKit
import Foundation
import Security

public enum QuorumClientError: Error, Sendable, LocalizedError {
    case invalidURL(String)
    case httpError(status: Int, body: ApiErrorBody?)
    case protocolVersionMismatch(server: Int64, supported: Int64)
    case decodingFailed(String)

    public var errorDescription: String? {
        switch self {
        case .invalidURL(let raw): "Invalid daemon URL: \(raw)"
        case .httpError(let status, let body):
            body?.error.message ?? "Daemon request failed with HTTP \(status)"
        case .protocolVersionMismatch(let server, let supported):
            "Daemon protocol v\(server) is newer than client v\(supported). Update Quorum Studio."
        case .decodingFailed(let detail): "Failed to decode daemon payload: \(detail)"
        }
    }
}

public final class PinnedCertificateDelegate: NSObject, URLSessionDelegate, Sendable {
    public let expectedFingerprintHex: String?

    public init(expectedFingerprintHex: String?) {
        self.expectedFingerprintHex = expectedFingerprintHex?.lowercased()
    }

    public func urlSession(
        _ session: URLSession,
        didReceive challenge: URLAuthenticationChallenge
    ) async -> (URLSession.AuthChallengeDisposition, URLCredential?) {
        guard challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust,
              let trust = challenge.protectionSpace.serverTrust else {
            return (.performDefaultHandling, nil)
        }
        guard let expected = expectedFingerprintHex, !expected.isEmpty else {
            return (.performDefaultHandling, nil)
        }
        guard let chain = SecTrustCopyCertificateChain(trust) as? [SecCertificate],
              let leaf = chain.first else {
            return (.cancelAuthenticationChallenge, nil)
        }
        let der = SecCertificateCopyData(leaf) as Data
        let digest = SHA256.hash(data: der)
        let hex = digest.map { String(format: "%02x", $0) }.joined()
        if hex == expected {
            return (.useCredential, URLCredential(trust: trust))
        }
        return (.cancelAuthenticationChallenge, nil)
    }
}

public actor QuorumAPIClient {
    public private(set) var baseURL: URL
    public private(set) var bearerToken: String?
    public private(set) var pinnedFingerprint: String?

    private var session: URLSession
    private let decoder = QuorumJSON.makeDecoder()
    private let encoder = QuorumJSON.makeEncoder()

    public init(
        baseURL: URL = URL(string: "http://127.0.0.1:47200")!,
        bearerToken: String? = nil,
        pinnedFingerprint: String? = nil
    ) {
        self.baseURL = baseURL
        self.bearerToken = bearerToken
        self.pinnedFingerprint = pinnedFingerprint
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 30
        config.waitsForConnectivity = false
        self.session = URLSession(
            configuration: config,
            delegate: PinnedCertificateDelegate(expectedFingerprintHex: pinnedFingerprint),
            delegateQueue: nil
        )
    }

    public func configure(baseURL: URL, bearerToken: String?, pinnedFingerprint: String? = nil) {
        self.baseURL = baseURL
        self.bearerToken = bearerToken
        if self.pinnedFingerprint != pinnedFingerprint {
            self.pinnedFingerprint = pinnedFingerprint
            let config = URLSessionConfiguration.default
            config.timeoutIntervalForRequest = 30
            config.waitsForConnectivity = false
            self.session = URLSession(
                configuration: config,
                delegate: PinnedCertificateDelegate(expectedFingerprintHex: pinnedFingerprint),
                delegateQueue: nil
            )
        }
    }

    public func currentWebSocketRequest() -> URLRequest? {
        guard var components = URLComponents(url: baseURL, resolvingAgainstBaseURL: false) else { return nil }
        components.scheme = (components.scheme == "https") ? "wss" : "ws"
        components.path = "/ws"
        guard let url = components.url else { return nil }
        var request = URLRequest(url: url)
        request.setValue("quorum.v1", forHTTPHeaderField: "Sec-WebSocket-Protocol")
        if let bearerToken {
            request.setValue("Bearer \(bearerToken)", forHTTPHeaderField: "Authorization")
        }
        return request
    }

    // MARK: - Core Requests

    public func health() async throws -> Health {
        let value: Health = try await send(method: "GET", path: "/api/v1/health", authenticated: false)
        if value.protocolVersion > 1 {
            throw QuorumClientError.protocolVersionMismatch(server: value.protocolVersion, supported: 1)
        }
        return value
    }

    public func listAgents() async throws -> [AgentProfile] {
        let page: Page<AgentProfile> = try await send(method: "GET", path: "/api/v1/agents")
        return page.items
    }

    public func updateAgent(_ profile: AgentProfile) async throws -> AgentProfile {
        try await send(method: "PUT", path: "/api/v1/agents/\(profile.id)", body: profile)
    }

    public func listWorkflows() async throws -> [WorkflowSummary] {
        let page: Page<WorkflowSummary> = try await send(method: "GET", path: "/api/v1/workflows")
        return page.items
    }

    public func getWorkflow(id: String) async throws -> WorkflowDocument {
        try await send(method: "GET", path: "/api/v1/workflows/\(id)")
    }

    public func cloneWorkflow(id: String, newId: String, name: String) async throws -> WorkflowDocument {
        struct Payload: Encodable { let newId: String; let name: String }
        return try await send(method: "POST", path: "/api/v1/workflows/\(id)/clone", body: Payload(newId: newId, name: name))
    }

    public func saveWorkflow(id: String, request: SaveWorkflowRequest) async throws -> WorkflowDocument {
        try await send(method: "PUT", path: "/api/v1/workflows/\(id)", body: request)
    }

    public func deleteWorkflowNode(workflowId: String, nodeId: String, request: DeleteNodeRequest) async throws -> NodeDeletionPlan {
        try await send(method: "POST", path: "/api/v1/workflows/\(workflowId)/nodes/\(nodeId)/delete", body: request)
    }

    public func listTasks() async throws -> [TaskSummary] {
        let page: Page<TaskSummary> = try await send(method: "GET", path: "/api/v1/tasks")
        return page.items
    }

    public func createTask(_ request: CreateTaskRequest) async throws -> TaskDetail {
        try await send(method: "POST", path: "/api/v1/tasks", body: request, idempotencyKey: UUID().uuidString)
    }

    public func getTask(id: String) async throws -> TaskDetail {
        try await send(method: "GET", path: "/api/v1/tasks/\(id)")
    }

    public func pauseTask(id: String, reason: String? = nil) async throws -> TaskSummary {
        struct Payload: Encodable { let reason: String? }
        return try await send(method: "POST", path: "/api/v1/tasks/\(id)/pause", body: Payload(reason: reason))
    }

    public func resumeTask(id: String, request: ResumeTaskRequest = .init()) async throws -> TaskSummary {
        try await send(method: "POST", path: "/api/v1/tasks/\(id)/resume", body: request)
    }

    public func cancelTask(id: String) async throws -> TaskSummary {
        try await send(method: "POST", path: "/api/v1/tasks/\(id)/cancel")
    }

    public func listTaskArtifacts(taskId: String) async throws -> [Artifact] {
        let page: Page<Artifact> = try await send(method: "GET", path: "/api/v1/tasks/\(taskId)/artifacts")
        return page.items
    }

    public func listTaskCheckpoints(taskId: String) async throws -> [Checkpoint] {
        let page: Page<Checkpoint> = try await send(method: "GET", path: "/api/v1/tasks/\(taskId)/checkpoints")
        return page.items
    }

    public func mergeTask(id: String, request: MergeRequest) async throws -> MergeResult {
        try await send(method: "POST", path: "/api/v1/tasks/\(id)/merge", body: request)
    }

    public func listSessions() async throws -> [SessionSummary] {
        let page: Page<SessionSummary> = try await send(method: "GET", path: "/api/v1/sessions")
        return page.items
    }

    public func createSession(_ request: CreateSessionRequest) async throws -> SessionDetail {
        try await send(method: "POST", path: "/api/v1/sessions", body: request, idempotencyKey: UUID().uuidString)
    }

    public func listMessages(sessionId: String, afterSeq: Int64? = nil) async throws -> [Message] {
        let query = afterSeq.map { "?afterSeq=\($0)" } ?? ""
        let page: Page<Message> = try await send(method: "GET", path: "/api/v1/sessions/\(sessionId)/messages\(query)")
        return page.items
    }

    public func sendMessage(sessionId: String, request: SendMessageRequest) async throws -> Message {
        try await send(method: "POST", path: "/api/v1/sessions/\(sessionId)/messages", body: request, idempotencyKey: UUID().uuidString)
    }

    public func steerSession(sessionId: String, text: String) async throws {
        struct Payload: Encodable { let text: String }
        let _: EmptyResponse = try await send(method: "POST", path: "/api/v1/sessions/\(sessionId)/steer", body: Payload(text: text), allowEmpty: true)
    }

    public func listWorkspaces() async throws -> [Workspace] {
        let page: Page<Workspace> = try await send(method: "GET", path: "/api/v1/workspaces")
        return page.items
    }

    public func createWorkspace(_ request: CreateWorkspaceRequest) async throws -> Workspace {
        try await send(method: "POST", path: "/api/v1/workspaces", body: request)
    }

    public func workspaceDiff(workspaceId: String, base: String = "HEAD", format: String = "patch") async throws -> WorkspaceDiff {
        try await send(method: "GET", path: "/api/v1/workspaces/\(workspaceId)/diff?base=\(base)&format=\(format)")
    }

    public func listAccounts() async throws -> [Account] {
        let page: Page<Account> = try await send(method: "GET", path: "/api/v1/accounts")
        return page.items
    }

    public func createAccount(_ request: CreateAccountRequest) async throws -> Account {
        try await send(method: "POST", path: "/api/v1/accounts", body: request)
    }

    public func updateAccount(id: String, request: UpdateAccountRequest) async throws -> Account {
        try await send(method: "PATCH", path: "/api/v1/accounts/\(id)", body: request)
    }

    public func deleteAccount(id: String) async throws {
        let _: EmptyResponse = try await send(method: "DELETE", path: "/api/v1/accounts/\(id)", allowEmpty: true)
    }

    public func testAccount(id: String) async throws -> AccountTestResult {
        try await send(method: "POST", path: "/api/v1/accounts/\(id)/test")
    }

    public func getQuotas(includeDiscovered: Bool = false) async throws -> QuotaOverview {
        let query = includeDiscovered ? "?includeDiscovered=true" : ""
        return try await send(method: "GET", path: "/api/v1/quotas\(query)")
    }

    public func getProviderQuotas(refresh: Bool = false) async throws -> QuotaOverview {
        let query = refresh ? "?refresh=true" : ""
        return try await send(method: "GET", path: "/api/v1/quotas/providers\(query)")
    }

    public func getQuotaHistory(accountId: String, window: String = "24h", bucket: String = "1h") async throws -> QuotaHistory {
        try await send(method: "GET", path: "/api/v1/quotas/\(accountId)/history?window=\(window)&bucket=\(bucket)")
    }

    public func refreshQuotas(accountIds: [String]? = nil, includeDiscovered: Bool? = nil) async throws {
        struct Payload: Encodable {
            let accountIds: [String]?
            let includeDiscovered: Bool?
        }
        let _: EmptyResponse = try await send(
            method: "POST",
            path: "/api/v1/quotas/refresh",
            body: Payload(accountIds: accountIds, includeDiscovered: includeDiscovered),
            allowEmpty: true
        )
    }

    public func listApprovals(state: String? = nil) async throws -> [Approval] {
        let query = state.map { "?state=\($0)" } ?? ""
        let page: Page<Approval> = try await send(method: "GET", path: "/api/v1/approvals\(query)")
        return page.items
    }

    public func resolveApproval(id: String, request: ResolveApprovalRequest) async throws -> Approval {
        try await send(
            method: "POST",
            path: "/api/v1/approvals/\(id)/resolve",
            body: request,
            idempotencyKey: request.idempotencyKey
        )
    }

    public func getSyncStatus() async throws -> SyncStatus {
        try await send(method: "GET", path: "/api/v1/sync/status")
    }

    public func updateSyncSettings(_ patch: SyncSettingsPatch) async throws -> SyncStatus {
        try await send(method: "PATCH", path: "/api/v1/sync/settings", body: patch)
    }

    public func createPairingOffer(scope: DeviceScope = .full, ttlSec: Int64 = 180) async throws -> PairingOffer {
        struct Payload: Encodable { let scope: DeviceScope; let ttlSec: Int64 }
        return try await send(method: "POST", path: "/api/v1/sync/pairing", body: Payload(scope: scope, ttlSec: ttlSec))
    }

    public func listDevices() async throws -> [Device] {
        let page: Page<Device> = try await send(method: "GET", path: "/api/v1/sync/devices")
        return page.items
    }

    // MARK: - Transport

    private struct EmptyResponse: Decodable {}
    private struct NoBody: Encodable {}

    private func send<Response: Decodable>(
        method: String,
        path: String,
        authenticated: Bool = true,
        idempotencyKey: String? = nil,
        allowEmpty: Bool = false
    ) async throws -> Response {
        try await send(
            method: method, path: path, body: Optional<NoBody>.none,
            authenticated: authenticated, idempotencyKey: idempotencyKey, allowEmpty: allowEmpty
        )
    }

    private func send<Body: Encodable, Response: Decodable>(
        method: String,
        path: String,
        body: Body?,
        authenticated: Bool = true,
        idempotencyKey: String? = nil,
        allowEmpty: Bool = false
    ) async throws -> Response {
        guard let url = URL(string: path, relativeTo: baseURL) else {
            throw QuorumClientError.invalidURL(path)
        }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if authenticated, let bearerToken {
            request.setValue("Bearer \(bearerToken)", forHTTPHeaderField: "Authorization")
        }
        if let idempotencyKey {
            request.setValue(idempotencyKey, forHTTPHeaderField: "Idempotency-Key")
        }
        if let body {
            request.httpBody = try encoder.encode(body)
            request.setValue("application/json; charset=utf-8", forHTTPHeaderField: "Content-Type")
        }

        let (data, rawResponse) = try await session.data(for: request)
        guard let http = rawResponse as? HTTPURLResponse else {
            throw QuorumClientError.httpError(status: 0, body: nil)
        }
        guard (200 ..< 300).contains(http.statusCode) else {
            let apiError = try? decoder.decode(ApiErrorBody.self, from: data)
            throw QuorumClientError.httpError(status: http.statusCode, body: apiError)
        }
        if allowEmpty && (data.isEmpty || http.statusCode == 204 || http.statusCode == 202),
           let empty = EmptyResponse() as? Response {
            return empty
        }
        do {
            return try decoder.decode(Response.self, from: data)
        } catch {
            throw QuorumClientError.decodingFailed("\(error)")
        }
    }
}
