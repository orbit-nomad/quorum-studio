#if os(macOS)
import Foundation
import QuorumKit
import Testing

@Suite("Live Daemon ↔ QuorumKit E2E Integration")
struct LiveDaemonIntegrationTests {
    @Test("QuorumAppStore connects to live quorumd over HTTP/WS, loads built-in workflows, and previews DAG node deletion")
    @MainActor
    func liveDaemonRoundTrip() async throws {
        let testFileURL = URL(fileURLWithPath: #filePath)
        let repoRoot = testFileURL
            .deletingLastPathComponent() // QuorumKitTests
            .deletingLastPathComponent() // Tests
            .deletingLastPathComponent() // apple
            .deletingLastPathComponent() // repo root

        let mainEntry = repoRoot.appendingPathComponent("core/src/main.ts")
        guard FileManager.default.fileExists(atPath: mainEntry.path) else {
            return
        }

        let tempHome = FileManager.default.temporaryDirectory
            .appendingPathComponent("quorum-swift-e2e-\(UUID().uuidString.prefix(8))", isDirectory: true)
        try FileManager.default.createDirectory(at: tempHome, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: tempHome) }

        let port = Int.random(in: 47310 ... 47890)
        let configJSON = """
        {
          "server": { "loopbackPort": \(port), "remotePort": \(port + 1) },
          "sync": { "lanEnabled": false, "tailscaleEnabled": false, "relayEnabled": false }
        }
        """
        try configJSON.write(to: tempHome.appendingPathComponent("config.json"), atomically: true, encoding: .utf8)

        let daemon = Process()
        daemon.executableURL = URL(fileURLWithPath: "/usr/bin/env")
        daemon.arguments = ["node", mainEntry.path, "serve"]
        daemon.currentDirectoryURL = repoRoot
        var env = ProcessInfo.processInfo.environment
        env["QUORUM_HOME"] = tempHome.path
        env["QUORUM_IN_MEMORY_KEYCHAIN"] = "1"
        daemon.environment = env
        let outPipe = Pipe()
        let errPipe = Pipe()
        daemon.standardOutput = outPipe
        daemon.standardError = errPipe

        try daemon.run()
        defer {
            if daemon.isRunning {
                daemon.terminate()
                daemon.waitUntilExit()
            }
        }

        let baseURL = URL(string: "http://127.0.0.1:\(port)")!
        let tokenURL = tempHome.appendingPathComponent("local-token")

        var token: String?
        for _ in 0 ..< 50 {
            if let raw = try? String(contentsOf: tokenURL, encoding: .utf8) {
                let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
                if !trimmed.isEmpty {
                    token = trimmed
                    break
                }
            }
            try await Task.sleep(for: .milliseconds(100))
        }
        let localToken = try #require(token, "quorumd did not write local-token within 5s")

        let store = QuorumAppStore(baseURL: baseURL, bearerToken: localToken, loadPreviewIfOffline: false)
        var connected = false
        for _ in 0 ..< 30 {
            await store.connect(baseURL: baseURL, token: localToken)
            if store.connectionState.isLive {
                connected = true
                break
            }
            try await Task.sleep(for: .milliseconds(150))
        }
        #expect(connected, "QuorumAppStore failed to connect to live quorumd: \(store.connectionState.label)")
        #expect(store.health?.status == .ok || store.health?.status == .degraded)
        #expect(store.health?.protocolVersion == 1)
        #expect(store.workflows.contains(where: { $0.id == "default-six-agent" }))
        #expect(store.workflows.contains(where: { $0.id == "research-experiment" }))
        #expect(store.syncStatus != nil)

        // Clone default-six-agent and run real DAG node deletion dry-run through QuorumAPIClient
        let cloned = try await store.apiClient.cloneWorkflow(
            id: "default-six-agent",
            newId: "custom-e2e-flow",
            name: "Custom E2E Flow"
        )
        #expect(cloned.summary.id == "custom-e2e-flow")

        let plan = try await store.apiClient.deleteWorkflowNode(
            workflowId: "custom-e2e-flow",
            nodeId: "plan_review",
            request: DeleteNodeRequest(dryRun: true, rewire: .suggested, baseRevision: cloned.summary.revision)
        )
        #expect(plan.dryRun == true)
        #expect(plan.applied == false)
        #expect(plan.validation.valid == true)
        #expect(!plan.suggestedEdges.isEmpty)
    }
}
#endif
