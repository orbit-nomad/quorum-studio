import Foundation
import QuorumKit
import Testing

@Suite("QuorumKit Wire Protocol & Store")
struct WireFixtureTests {
    private let decoder = QuorumJSON.makeDecoder()
    private let encoder = QuorumJSON.makeEncoder()

    @Test("Decodes Health with >32-bit timestamps and unknown enum forward-compat")
    func decodesHealthAndUnknownEnums() throws {
        let json = """
        {
          "status": "ok",
          "protocolVersion": 1,
          "version": "1.0.0",
          "daemonId": "qrm_0123456789abcdef",
          "daemonName": "MacBook Pro",
          "startedAt": 1796335317759,
          "uptimeMs": 9876543210,
          "capabilities": ["pty", "worktree", "tailscale", "relay", "future_cap_v2"],
          "degradedReasons": []
        }
        """
        let health = try decoder.decode(Health.self, from: Data(json.utf8))
        #expect(health.status == .ok)
        #expect(health.startedAt == 1_796_335_317_759)
        #expect(health.uptimeMs == 9_876_543_210)
        #expect(health.capabilities.contains(.tailscale))
        #expect(health.capabilities.contains(.unknown))
    }

    @Test("AccountHealth decodes literal unknown without trapping")
    func accountHealthLiteralUnknown() throws {
        let json = "\"unknown\""
        let health = try decoder.decode(AccountHealth.self, from: Data(json.utf8))
        #expect(health == .unknown)
        let future = try decoder.decode(AccountHealth.self, from: Data("\"throttled_v9\"".utf8))
        #expect(future == .unknown)
    }

    @Test("ServerFrame decodes durable event, enforces volatile/seq invariant, and handles unknown events")
    func serverFrameDecodeAndInvariant() throws {
        let validDurable = """
        {
          "op": "event",
          "v": 1,
          "id": "evt_01JTEST",
          "seq": 5000000001,
          "type": "future.custom_event",
          "topic": "task:task_1",
          "ts": 1796335317759,
          "volatile": false,
          "payload": { "hello": "world" }
        }
        """
        let frame = try decoder.decode(ServerFrame.self, from: Data(validDurable.utf8))
        guard case .event(let evt) = frame else {
            Issue.record("Expected event frame")
            return
        }
        #expect(evt.seq == 5_000_000_001)
        #expect(evt.type == .unknown)

        // Volatile event carrying seq must fail invariant
        let invalidVolatile = """
        {
          "op": "event",
          "v": 1,
          "id": "evt_bad",
          "seq": 10,
          "type": "session.delta",
          "topic": "session:s1",
          "ts": 1796335317759,
          "volatile": true,
          "payload": {}
        }
        """
        #expect(throws: Error.self) {
            _ = try decoder.decode(ServerFrame.self, from: Data(invalidVolatile.utf8))
        }
    }

    @Test("ClientFrame encodes subscribe & ping with exact wire keys")
    func clientFrameEncoding() throws {
        let sub = ClientFrame.subscribe(topics: ["task:*", "quota"], sinceSeq: 42)
        let data = try encoder.encode(sub)
        let text = String(decoding: data, as: UTF8.self)
        #expect(text.contains("\"op\":\"subscribe\""))
        #expect(text.contains("\"sinceSeq\":42"))
    }

    @Test("Discovery prioritizes loopback > lan > tailscale > relay")
    func discoveryPriorityOrder() {
        let routes = [
            Endpoint(kind: .relay, url: "wss://relay.example/v1/link", priority: 1),
            Endpoint(kind: .tailscale, url: "https://mac.ts.net:47201", priority: 1),
            Endpoint(kind: .lan, url: "https://192.168.1.2:47201", priority: 1),
            Endpoint(kind: .loopback, url: "http://127.0.0.1:47200", priority: 1)
        ]
        let ordered = QuorumDiscovery.prioritizedRoutes(from: routes)
        #expect(ordered.map(\.kind) == [.loopback, .lan, .tailscale, .relay])
    }

    @Test("AppStore reduces quota.exhausted pause and approval resolution deterministically")
    @MainActor
    func storeEventReduction() async {
        let store = QuorumAppStore(loadPreviewIfOffline: true)
        #expect(store.pendingApprovals.count == 1)

        if let first = store.pendingApprovals.first {
            await store.resolveApproval(first, decision: .allowOnce)
        }
        #expect(store.pendingApprovals.isEmpty)

        let exhausted = QuotaExhaustedPayload(
            accountId: "acct_codex_1",
            provider: .openai,
            model: "gpt-6.2-sol",
            signal: .appServerRateLimit,
            action: .paused,
            affectedTaskIds: ["task_demo_serial"],
            checkpointIds: ["ckpt_pause_1"],
            message: "Codex reached 100% session limit; pipeline paused."
        )
        let frame = EventFrame(
            id: "evt_q1", seq: 99, type: .quotaExhausted, topic: "quota",
            ts: 1_796_335_317_759, volatile: false, payload: .quotaExhausted(exhausted)
        )
        store.reduce(event: frame)
        #expect(store.activeQuotaPauseAlert?.checkpointIds.first == "ckpt_pause_1")
    }

    @Test("Cross-decodes shared golden wire fixtures from core/test/fixtures/wire when present")
    func decodesSharedGoldenFixtures() throws {
        let testFileURL = URL(fileURLWithPath: #filePath)
        let fixturesDir = testFileURL
            .deletingLastPathComponent() // QuorumKitTests
            .deletingLastPathComponent() // Tests
            .deletingLastPathComponent() // apple
            .deletingLastPathComponent() // repo root
            .appendingPathComponent("core/test/fixtures/wire", isDirectory: true)

        guard FileManager.default.fileExists(atPath: fixturesDir.path) else {
            return
        }
        let files = try FileManager.default.contentsOfDirectory(at: fixturesDir, includingPropertiesForKeys: nil)
            .filter { $0.pathExtension == "json" }
            .sorted { $0.lastPathComponent < $1.lastPathComponent }

        var decodedCount = 0
        for file in files {
            let name = file.deletingPathExtension().lastPathComponent
            let prefix = name.split(separator: ".").first.map(String.init) ?? ""
            let data = try Data(contentsOf: file)
            switch prefix {
            case "Health": _ = try decoder.decode(Health.self, from: data); decodedCount += 1
            case "TaskSummary": _ = try decoder.decode(TaskSummary.self, from: data); decodedCount += 1
            case "TaskDetail": _ = try decoder.decode(TaskDetail.self, from: data); decodedCount += 1
            case "SessionDetail": _ = try decoder.decode(SessionDetail.self, from: data); decodedCount += 1
            case "Workspace": _ = try decoder.decode(Workspace.self, from: data); decodedCount += 1
            case "WorkspaceDiff": _ = try decoder.decode(WorkspaceDiff.self, from: data); decodedCount += 1
            case "QuotaOverview": _ = try decoder.decode(QuotaOverview.self, from: data); decodedCount += 1
            case "QuotaSnapshot": _ = try decoder.decode(QuotaSnapshot.self, from: data); decodedCount += 1
            case "Approval": _ = try decoder.decode(Approval.self, from: data); decodedCount += 1
            case "SyncStatus": _ = try decoder.decode(SyncStatus.self, from: data); decodedCount += 1
            case "NodeDeletionPlan": _ = try decoder.decode(NodeDeletionPlan.self, from: data); decodedCount += 1
            case "ServerFrame", "EventFrame": _ = try decoder.decode(ServerFrame.self, from: data); decodedCount += 1
            case "Artifact": _ = try decoder.decode(Artifact.self, from: data); decodedCount += 1
            case "WorkflowDocument": _ = try decoder.decode(WorkflowDocument.self, from: data); decodedCount += 1
            case "Account": _ = try decoder.decode(Account.self, from: data); decodedCount += 1
            default: continue
            }
        }
        #expect(files.isEmpty || decodedCount > 0)
    }

    @Test("Decodes enriched CodexBar-style Gemini QuotaSnapshot with pace, identity, credits, and remainingPercent")
    func decodesEnrichedGeminiQuotaSnapshot() throws {
        let testFileURL = URL(fileURLWithPath: #filePath)
        let fixtureURL = testFileURL
            .deletingLastPathComponent()
            .deletingLastPathComponent()
            .deletingLastPathComponent()
            .deletingLastPathComponent()
            .appendingPathComponent("core/test/fixtures/wire/QuotaSnapshot.enriched.json")

        let data = try Data(contentsOf: fixtureURL)
        let snap = try decoder.decode(QuotaSnapshot.self, from: data)
        #expect(snap.accountId == "discovered-gemini")
        #expect(snap.provider == .gemini)
        #expect(snap.usedPercent == 75)
        #expect(snap.remainingPercent == 25)
        #expect(snap.primarySource == .oauthApi)
        #expect(snap.sourceLabel == "oauth-api")
        #expect(snap.identity?.accountEmail == "gemini@example.com")
        #expect(snap.identity?.plan == "Workspace")
        #expect(snap.credits?.remaining == 10)
        #expect(snap.credits?.limit == 20)
        #expect(snap.providerStatus?.indicator == .operational)

        let proWindow = try #require(snap.windows.first)
        #expect(proWindow.label == "Pro")
        #expect(proWindow.windowMinutes == 1440)
        #expect(proWindow.modelId == "gemini-2.5-pro")
        #expect(proWindow.pacePercent == 75)
        #expect(proWindow.paceStatus == .onTrack)
        #expect(proWindow.resetDescription == "Resets in 6h")
        #expect(proWindow.remainingPercent == 25)
    }
}
