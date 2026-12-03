import Foundation

public actor QuorumEventStream {
    private let apiClient: QuorumAPIClient
    private let decoder = QuorumJSON.makeDecoder()
    private let encoder = QuorumJSON.makeEncoder()
    private var activeTask: Task<Void, Never>?
    private var lastDurableSeq: Int64?
    private var topics: [String] = ["task:*", "quota", "approvals", "workspace:*", "session:*"]

    public init(apiClient: QuorumAPIClient) {
        self.apiClient = apiClient
    }

    public func updateTopics(_ newTopics: [String]) {
        self.topics = newTopics
    }

    public func start(
        onFrame: @escaping @Sendable (ServerFrame) async -> Void,
        onStateChange: @escaping @Sendable (Bool) async -> Void
    ) {
        activeTask?.cancel()
        activeTask = Task { [weak self] in
            guard let self else { return }
            var backoffSec: Double = 0.5
            while !Task.isCancelled {
                guard let request = await self.apiClient.currentWebSocketRequest() else {
                    await onStateChange(false)
                    try? await Task.sleep(for: .seconds(2))
                    continue
                }
                let pinned = await self.apiClient.pinnedFingerprint
                let session = URLSession(
                    configuration: .default,
                    delegate: PinnedCertificateDelegate(expectedFingerprintHex: pinned),
                    delegateQueue: nil
                )
                let socket = session.webSocketTask(with: request)
                socket.resume()

                do {
                    await onStateChange(true)
                    backoffSec = 0.5
                    try await self.sendSubscribe(on: socket)

                    let pingTask = Task {
                        while !Task.isCancelled {
                            try? await Task.sleep(for: .seconds(25))
                            guard !Task.isCancelled else { break }
                            let frame = ClientFrame.ping(nonce: UUID().uuidString)
                            if let data = try? QuorumJSON.makeEncoder().encode(frame),
                               let text = String(data: data, encoding: .utf8) {
                                try? await socket.send(.string(text))
                            }
                        }
                    }
                    defer { pingTask.cancel() }

                    while !Task.isCancelled {
                        let message = try await socket.receive()
                        let payloadData: Data
                        switch message {
                        case .string(let text): payloadData = Data(text.utf8)
                        case .data(let data): payloadData = data
                        @unknown default: continue
                        }
                        if let frame = try? self.decoder.decode(ServerFrame.self, from: payloadData) {
                            if case .event(let event) = frame, let seq = event.seq {
                                await self.recordLastSeq(seq)
                            }
                            await onFrame(frame)
                        }
                    }
                } catch {
                    socket.cancel(with: .goingAway, reason: nil)
                    await onStateChange(false)
                }

                let jitter = Double.random(in: 0.85 ... 1.15)
                try? await Task.sleep(for: .seconds(min(backoffSec * jitter, 30)))
                backoffSec = min(backoffSec * 2, 30)
            }
        }
    }

    public func stop() {
        activeTask?.cancel()
        activeTask = nil
    }

    private func recordLastSeq(_ seq: Int64) {
        self.lastDurableSeq = seq
    }

    private func sendSubscribe(on socket: URLSessionWebSocketTask) async throws {
        let frame = ClientFrame.subscribe(topics: topics, sinceSeq: lastDurableSeq)
        let data = try encoder.encode(frame)
        guard let text = String(data: data, encoding: .utf8) else { return }
        try await socket.send(.string(text))
    }
}
