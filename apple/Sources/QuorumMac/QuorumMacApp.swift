import AppKit
import Observation
import QuorumKit
import QuorumUI
import SwiftUI

@MainActor
@Observable
final class QuorumMacRuntime {
    let store = QuorumAppStore()
    let daemonManager = DaemonManager()
    var hudController: NotchPanelController?

    func bootstrap() async {
        if hudController == nil {
            let controller = NotchPanelController(store: store) {
                NSApplication.shared.activate(ignoringOtherApps: true)
            }
            hudController = controller
            controller.show()
        }
        await daemonManager.ensureStarted()
        await store.connect()
    }

    func toggleHUD() {
        hudController?.toggle()
    }
}

@main
struct QuorumMacApp: App {
    private let runtime = QuorumMacRuntime()

    var body: some Scene {
        WindowGroup("Quorum Studio", id: "workbench") {
            MainWorkbenchView(store: runtime.store, onToggleHUD: { runtime.toggleHUD() })
                .frame(minWidth: 1080, minHeight: 680)
                .task {
                    await runtime.bootstrap()
                }
        }
        .windowToolbarStyle(.unified)
        .defaultSize(width: 1360, height: 860)
        .commands {
            CommandMenu("Quorum") {
                Button("Toggle Floating Liquid Glass HUD") { runtime.toggleHUD() }
                    .keyboardShortcut("h", modifiers: [.command, .shift])
                Button("Pause / Resume Active Pipeline") {
                    Task { await runtime.store.togglePauseActiveTask() }
                }
                .keyboardShortcut("p", modifiers: [.command, .shift])
                Divider()
                Button("Refresh Multi-AI Quotas & Sessions") {
                    Task {
                        await runtime.store.refreshMultiAIQuotas()
                        await runtime.store.refreshAll()
                    }
                }
                .keyboardShortcut("r", modifiers: .command)
            }
        }

        // Native macOS Settings scene (Apple HIG)
        Settings {
            AccountsAndSyncSheet(store: runtime.store, embeddedInSettings: true)
                .frame(minWidth: 780, minHeight: 600)
        }

        // CodexBar-inspired macOS 26 Liquid Glass Menu Bar Popover
        MenuBarExtra {
            CodexBarMenuBarPopover(
                store: runtime.store,
                onToggleHUD: { runtime.toggleHUD() },
                onOpenWorkbench: { NSApplication.shared.activate(ignoringOtherApps: true) },
                onQuit: {
                    runtime.daemonManager.stopIfManaged()
                    NSApplication.shared.terminate(nil)
                }
            )
        } label: {
            Label(
                "Quorum",
                systemImage: runtime.store.pendingApprovals.isEmpty
                    ? "point.3.connected.trianglepath.dotted"
                    : "hand.raised.fill"
            )
        }
        .menuBarExtraStyle(.window)
    }
}

// MARK: - CodexBar-Style Liquid Glass Menu Bar Popover

private struct CodexBarMenuBarPopover: View {
    @Environment(\.colorScheme) private var scheme
    @Bindable var store: QuorumAppStore
    let onToggleHUD: () -> Void
    let onOpenWorkbench: () -> Void
    let onQuit: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            // Top bar: Title + Connection + Refresh
            HStack(spacing: 8) {
                VStack(alignment: .leading, spacing: 1) {
                    Text("Quorum Studio")
                        .font(.system(size: 14, weight: .semibold))
                        .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                    HStack(spacing: 5) {
                        Circle()
                            .fill(store.connectionState.isLive
                                  ? QuorumTheme.severityColor(.green, scheme: scheme)
                                  : QuorumTheme.severityColor(.yellow, scheme: scheme))
                            .frame(width: 6.5, height: 6.5)
                        Text(store.connectionState.label)
                            .font(.system(size: 11))
                            .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                            .lineLimit(1)
                    }
                }
                Spacer()
                Button {
                    Task { await store.refreshMultiAIQuotas() }
                } label: {
                    Image(systemName: "arrow.clockwise")
                        .font(.system(size: 11.5, weight: .semibold))
                }
                .buttonStyle(.glass)
                .controlSize(.small)
                .disabled(store.isRefreshingQuotas)
                .help("Refresh all AI provider quotas")
            }

            // CodexBar Multi-AI Provider Switcher (Codex, Gemini, Claude, Antigravity, DeepSeek, Copilot, OpenRouter)
            if !store.quotaOverview.items.isEmpty {
                CodexBarProviderSwitcher(
                    snapshots: store.quotaOverview.items,
                    selectedAccountId: $store.selectedQuotaAccountId,
                    showRemaining: store.quotaDisplayRemaining
                )

                if let activeSnap = store.selectedQuotaSnapshot {
                    CodexBarQuotaCard(
                        snapshot: activeSnap,
                        showRemaining: $store.quotaDisplayRemaining,
                        compact: true
                    ) {
                        Task { await store.refreshMultiAIQuotas() }
                    }
                }
            }

            // Urgent Approval Inline Card
            if let approval = store.pendingApprovals.first {
                ApprovalActionBanner(approval: approval, compact: true) { decision in
                    Task { await store.resolveApproval(approval, decision: decision) }
                }
            }

            // Bottom Liquid Glass Action Cluster
            GlassEffectContainer(spacing: 8) {
                HStack(spacing: 8) {
                    Button {
                        onToggleHUD()
                    } label: {
                        Label("HUD", systemImage: "macwindow.on.rectangle")
                            .font(.system(size: 11.5, weight: .medium))
                    }
                    .buttonStyle(.glass)
                    .controlSize(.small)

                    Button {
                        onOpenWorkbench()
                    } label: {
                        Label("Workbench", systemImage: "arrow.up.forward.app")
                            .font(.system(size: 11.5, weight: .semibold))
                    }
                    .buttonStyle(.glassProminent)
                    .controlSize(.small)

                    Spacer()

                    Button(role: .destructive) {
                        onQuit()
                    } label: {
                        Image(systemName: "power")
                            .font(.system(size: 11, weight: .semibold))
                    }
                    .buttonStyle(.glass)
                    .controlSize(.small)
                    .help("Quit Quorum Studio")
                }
            }
        }
        .padding(14)
        .frame(width: 368)
        .background(QuorumAmbientBackdrop())
    }
}
