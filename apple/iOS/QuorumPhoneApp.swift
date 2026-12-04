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

/// Official iOS 26 native navigation root using modern `Tab(...)`, `.tabBarMinimizeBehavior(.onScrollDown)`,
/// and `.tabViewBottomAccessory` with Apple Liquid Glass refraction.
struct PhoneRootTabView: View {
    @Environment(\.colorScheme) private var scheme
    @Bindable var store: QuorumAppStore
    @State private var selectedTab: PhoneTab = .pulse

    enum PhoneTab: Hashable {
        case pulse, quotas, sessions, pipelines
    }

    var body: some View {
        TabView(selection: $selectedTab) {
            Tab("Pulse", systemImage: "waveform.path.ecg", value: .pulse) {
                PulseView(store: store, onOpenQuotas: { selectedTab = .quotas })
            }
            .badge(store.pendingApprovals.count)

            Tab("Quotas", systemImage: "gauge.with.dots.needle.67percent", value: .quotas) {
                PhoneAccountsView(store: store)
            }

            Tab("Sessions", systemImage: "bubble.left.and.bubble.right", value: .sessions) {
                PhoneSessionsView(store: store)
            }

            Tab("Pipelines", systemImage: "point.3.connected.trianglepath.dotted", value: .pipelines) {
                PhonePipelinesView(store: store)
            }
        }
        .tabBarMinimizeBehavior(.onScrollDown)
        .tabViewBottomAccessory {
            bottomLiveAccessory
        }
    }

    @ViewBuilder
    private var bottomLiveAccessory: some View {
        if let approval = store.pendingApprovals.first {
            Button {
                selectedTab = .pulse
            } label: {
                HStack(spacing: 8) {
                    Image(systemName: "hand.raised.fill")
                        .font(.caption.weight(.bold))
                        .foregroundStyle(QuorumTheme.severityColor(.yellow, scheme: scheme))
                    Text(approval.title)
                        .font(.caption.weight(.semibold))
                        .lineLimit(1)
                    Spacer()
                    Text("Review")
                        .font(.caption2.weight(.bold))
                        .foregroundStyle(QuorumTheme.accent(scheme))
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 6)
            }
            .buttonStyle(.plain)
        } else if let task = store.activeTask {
            Button {
                selectedTab = .pipelines
            } label: {
                HStack(spacing: 8) {
                    Circle()
                        .fill(QuorumTheme.severityColor(store.overallSeverity, scheme: scheme))
                        .frame(width: 7, height: 7)
                    Text(task.title)
                        .font(.caption.weight(.semibold))
                        .lineLimit(1)
                    Spacer()
                    Text("\(task.progress.done)/\(task.progress.total)")
                        .font(.caption2.weight(.semibold).monospacedDigit())
                        .foregroundStyle(.secondary)
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 6)
            }
            .buttonStyle(.plain)
        }
    }
}
