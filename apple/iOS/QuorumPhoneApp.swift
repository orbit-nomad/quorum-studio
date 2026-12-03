import QuorumKit
import QuorumUI
import SwiftUI

@main
struct QuorumPhoneApp: App {
    @State private var store = QuorumAppStore()

    var body: some Scene {
        WindowGroup {
            PhoneRootTabView(store: store)
                .task {
                    await store.connect()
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
