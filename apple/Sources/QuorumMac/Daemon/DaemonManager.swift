import Foundation
import Observation
import os

@MainActor
@Observable
public final class DaemonManager {
    public private(set) var isManagedProcessRunning: Bool = false
    public private(set) var lastStatusNote: String = "Idle"

    private var process: Process?
    private let logger = Logger(subsystem: "studio.quorum.mac", category: "DaemonManager")

    public init() {}

    /// Attempts to spawn local `quorumd` (`node core/src/main.ts serve`) if not already running.
    public func ensureStarted(repoRoot: URL? = nil) async {
        if await isPortReachable() {
            lastStatusNote = "Connected to running quorumd on :47200"
            return
        }
        guard let root = repoRoot ?? detectRepoRoot() else {
            lastStatusNote = "quorumd binary not located — running in offline preview mode"
            return
        }
        let mainEntry = root.appendingPathComponent("core/src/main.ts")
        guard FileManager.default.fileExists(atPath: mainEntry.path) else {
            lastStatusNote = "core/src/main.ts missing — preview mode"
            return
        }

        let proc = Process()
        proc.executableURL = URL(fileURLWithPath: "/usr/bin/env")
        proc.arguments = ["node", mainEntry.path, "serve"]
        proc.currentDirectoryURL = root
        proc.standardOutput = Pipe()
        proc.standardError = Pipe()

        do {
            try proc.run()
            self.process = proc
            self.isManagedProcessRunning = true
            self.lastStatusNote = "Spawned local quorumd (pid \(proc.processIdentifier))"
            logger.info("Spawned local quorumd pid=\(proc.processIdentifier)")
            for _ in 0 ..< 15 {
                try? await Task.sleep(for: .milliseconds(200))
                if await isPortReachable() { break }
            }
        } catch {
            lastStatusNote = "Failed to spawn quorumd: \(error.localizedDescription)"
            logger.error("Failed to start quorumd: \(error.localizedDescription)")
        }
    }

    public func stopIfManaged() {
        guard let process, process.isRunning else { return }
        process.terminate()
        self.process = nil
        self.isManagedProcessRunning = false
    }

    private func isPortReachable() async -> Bool {
        guard let url = URL(string: "http://127.0.0.1:47200/api/v1/health") else { return false }
        var req = URLRequest(url: url)
        req.timeoutInterval = 0.8
        do {
            let (_, resp) = try await URLSession.shared.data(for: req)
            return (resp as? HTTPURLResponse)?.statusCode == 200
        } catch {
            return false
        }
    }

    private func detectRepoRoot() -> URL? {
        let cwd = URL(fileURLWithPath: FileManager.default.currentDirectoryPath, isDirectory: true)
        let candidates = [
            cwd,
            cwd.deletingLastPathComponent(),
            Bundle.main.bundleURL.deletingLastPathComponent().deletingLastPathComponent()
        ]
        for candidate in candidates {
            if FileManager.default.fileExists(atPath: candidate.appendingPathComponent("core/src/main.ts").path) {
                return candidate
            }
        }
        return nil
    }
}
