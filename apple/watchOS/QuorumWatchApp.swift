import Observation
import QuorumKit
import QuorumUI
import SwiftUI

@MainActor
@Observable
final class QuorumWatchRuntime {
    let store = QuorumAppStore()
}

@main
struct QuorumWatchApp: App {
    private let runtime = QuorumWatchRuntime()

    var body: some Scene {
        WindowGroup {
            WatchRootView(store: runtime.store)
                .task {
                    await runtime.store.connect()
                }
        }
    }
}
