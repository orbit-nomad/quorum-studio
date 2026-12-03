import QuorumKit
import QuorumUI
import SwiftUI

@main
struct QuorumWatchApp: App {
    @State private var store = QuorumAppStore()

    var body: some Scene {
        WindowGroup {
            WatchRootView(store: store)
                .task {
                    await store.connect()
                }
        }
    }
}
