import Observation
import QuorumKit
import QuorumUI
import SwiftUI

@MainActor
@Observable
public final class CommandPaletteState {
    public var query: String = ""
    public init() {}
}

public struct CommandPaletteView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.colorScheme) private var scheme
    @Bindable public var store: QuorumAppStore
    @Bindable public var paletteState: CommandPaletteState

    public let onOpenPipeline: () -> Void
    public let onOpenAccounts: () -> Void
    public let onToggleHUD: () -> Void

    public init(
        store: QuorumAppStore,
        paletteState: CommandPaletteState = CommandPaletteState(),
        onOpenPipeline: @escaping () -> Void,
        onOpenAccounts: @escaping () -> Void,
        onToggleHUD: @escaping () -> Void
    ) {
        self.store = store
        self.paletteState = paletteState
        self.onOpenPipeline = onOpenPipeline
        self.onOpenAccounts = onOpenAccounts
        self.onToggleHUD = onToggleHUD
    }

    private struct ActionItem: Identifiable {
        let id: String
        let title: String
        let subtitle: String
        let icon: String
        let perform: () -> Void
    }

    public var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 10) {
                Image(systemName: "magnifyingglass")
                    .foregroundStyle(QuorumTheme.accent(scheme))
                TextField("Jump to session, switch mode, inspect Gemini/Codex quotas…", text: $paletteState.query)
                    .textFieldStyle(.plain)
                    .font(.system(size: 14))
                Button("Esc") { dismiss() }
                    .font(.system(size: 11, design: .monospaced))
                    .buttonStyle(.glass)
                    .controlSize(.mini)
            }
            .padding(14)
            .quorumGlassCard(.regular, cornerRadius: 14)
            .padding(12)

            List(filteredItems) { item in
                Button {
                    dismiss()
                    item.perform()
                } label: {
                    HStack(spacing: 10) {
                        Image(systemName: item.icon)
                            .foregroundStyle(QuorumTheme.accent(scheme))
                            .frame(width: 22)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(item.title)
                                .font(.system(size: 13, weight: .semibold))
                                .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                            Text(item.subtitle)
                                .font(.system(size: 11.5))
                                .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                        }
                        Spacer()
                    }
                    .padding(.vertical, 4)
                }
                .buttonStyle(.plain)
            }
            .listStyle(.plain)
            .scrollContentBackground(.hidden)
            .quorumScrollEdgeRefraction()
        }
        .background(QuorumAmbientBackdrop())
    }

    private var allItems: [ActionItem] {
        var items: [ActionItem] = [
            ActionItem(id: "mode_single", title: "Switch to Single-Agent Chat", subtitle: "Direct conversation with any AI", icon: "bubble.left.and.bubble.right") {
                store.selectedMode = .single
            },
            ActionItem(id: "mode_serial", title: "Switch to Serial Shared Workspace", subtitle: "Multi-AI sequential collaboration with write locks", icon: "arrow.right.arrow.left") {
                store.selectedMode = .serialShared
            },
            ActionItem(id: "mode_parallel", title: "Switch to Parallel Git Worktrees", subtitle: "Independent multi-AI coding lanes", icon: "arrow.triangle.branch") {
                store.selectedMode = .parallelWorktree
            },
            ActionItem(id: "quotas_refresh", title: "Refresh All Multi-AI Quotas (CodexBar)", subtitle: "Probe Gemini, Codex, Claude, Antigravity, DeepSeek & Copilot", icon: "gauge.with.dots.needle.67percent") {
                Task { await store.refreshMultiAIQuotas() }
            },
            ActionItem(id: "pipeline", title: "Customize Multi-Agent Pipeline", subtitle: "Edit, reorder, or delete AI nodes with DAG validation", icon: "point.3.connected.trianglepath.dotted", perform: onOpenPipeline),
            ActionItem(id: "accounts", title: "Open Multi-AI Quotas, Relays & Tailscale Sync", subtitle: "Live balances, pace markers, multi-account failover & pairing", icon: "person.2.badge.key", perform: onOpenAccounts),
            ActionItem(id: "hud", title: "Toggle Floating Liquid Glass HUD", subtitle: "Show or hide the always-on-top Notch / Edge quota & approval pill", icon: "macwindow.on.rectangle", perform: onToggleHUD)
        ]
        for task in store.tasks {
            items.append(ActionItem(id: "task:\(task.id)", title: task.title, subtitle: "Task · \(task.hudStatus.rawValue)", icon: "checklist") {
                store.selectedMode = task.mode
                store.selectedTaskId = task.id
                store.selectedWorkspaceId = task.workspaceId
            })
        }
        return items
    }

    private var filteredItems: [ActionItem] {
        let trimmed = paletteState.query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return allItems }
        return allItems.filter {
            $0.title.localizedCaseInsensitiveContains(trimmed) || $0.subtitle.localizedCaseInsensitiveContains(trimmed)
        }
    }
}
