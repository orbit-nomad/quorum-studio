import Observation
import QuorumKit
import QuorumUI
import SwiftUI

@MainActor
@Observable
final class QuorumPhoneRuntime {
    let store = QuorumAppStore()
}

@main
struct QuorumPhoneApp: App {
    private let runtime = QuorumPhoneRuntime()

    var body: some Scene {
        WindowGroup {
            PhoneRootTabView(store: runtime.store)
                .task {
                    await runtime.store.connect()
                }
        }
    }
}

struct PhoneRootTabView: View {
    @Bindable var store: QuorumAppStore

    var body: some View {
        TabView {
            PulseView(store: store)
                .tabItem {
                    Label("Pulse", systemImage: "waveform.path.ecg")
                }
                .badge(store.pendingApprovals.count)

            PhoneSessionsView(store: store)
                .tabItem {
                    Label("Sessions", systemImage: "bubble.left.and.bubble.right")
                }

            PhonePipelinesView(store: store)
                .tabItem {
                    Label("Pipelines", systemImage: "point.3.connected.trianglepath.dotted")
                }

            PhoneAccountsView(store: store)
                .tabItem {
                    Label("Accounts", systemImage: "gauge.with.dots.needle.67percent")
                }
        }
    }
}
