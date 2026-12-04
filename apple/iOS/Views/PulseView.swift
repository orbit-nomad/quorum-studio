import QuorumKit
import QuorumUI
import SwiftUI

struct PulseView: View {
    @Environment(\.colorScheme) private var scheme
    @Bindable var store: QuorumAppStore
    var onOpenQuotas: () -> Void = {}

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    // Liquid Glass Connection Pill (LAN · Tailscale · Self-Hosted Relay)
                    HStack(spacing: 8) {
                        Circle()
                            .fill(store.connectionState.isLive
                                  ? QuorumTheme.severityColor(.green, scheme: scheme)
                                  : QuorumTheme.severityColor(.yellow, scheme: scheme))
                            .frame(width: 8, height: 8)
                        Text(store.connectionState.label)
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                            .lineLimit(1)
                        Spacer()
                        if let ts = store.syncStatus?.tailscale, ts.detected {
                            Label("Tailscale", systemImage: "network")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(QuorumTheme.accent(scheme))
                        }
                    }
                    .padding(.horizontal, 14)
                    .padding(.vertical, 11)
                    .quorumGlassCard(.regular, cornerRadius: 16)

                    // Urgent Approvals First (Apple HIG: action-first mobile continuity)
                    if !store.pendingApprovals.isEmpty {
                        VStack(alignment: .leading, spacing: 10) {
                            Label("Waiting for Approval", systemImage: "hand.raised.fill")
                                .font(.headline)
                                .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                            ForEach(store.pendingApprovals) { approval in
                                ApprovalActionBanner(approval: approval) { decision in
                                    #if os(iOS)
                                    let generator = UINotificationFeedbackGenerator()
                                    generator.notificationOccurred(decision == .deny ? .warning : .success)
                                    #endif
                                    Task { await store.resolveApproval(approval, decision: decision) }
                                }
                            }
                        }
                    }

                    // CodexBar Multi-AI Quota Switcher + Featured Card (Gemini, Codex, Claude, Antigravity, DeepSeek, Copilot)
                    if !store.quotaOverview.items.isEmpty {
                        VStack(alignment: .leading, spacing: 10) {
                            HStack {
                                Text("Multi-AI Quotas")
                                    .font(.headline)
                                Spacer()
                                Button("All \(store.quotaOverview.items.count) Providers", action: onOpenQuotas)
                                    .font(.caption.weight(.semibold))
                                    .buttonStyle(.glass)
                                    .controlSize(.mini)
                            }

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
                    }

                    // Active Pipelines
                    VStack(alignment: .leading, spacing: 10) {
                        Text("Active Pipelines")
                            .font(.headline)
                        ForEach(store.tasks) { task in
                            VStack(alignment: .leading, spacing: 8) {
                                HStack {
                                    Text(task.title)
                                        .font(.subheadline.weight(.semibold))
                                        .lineLimit(1)
                                    Spacer()
                                    HudStatusChip(status: task.hudStatus)
                                }
                                CodexBarProgressBar(
                                    percent: Double(task.progress.done) / max(Double(task.progress.total), 1) * 100,
                                    tint: QuorumTheme.accent(scheme),
                                    warningMarkerPercent: nil,
                                    height: 6,
                                    accessibilityLabel: task.title
                                )
                                HStack {
                                    Text("\(task.mode == .serialShared ? "Serial Shared" : "Parallel Worktree") · Step \(task.progress.done)/\(task.progress.total)")
                                        .font(.caption)
                                        .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                                    Spacer()
                                    if let cost = task.usage.costUsd {
                                        Text(String(format: "$%.2f", cost))
                                            .font(.caption.monospacedDigit())
                                            .foregroundStyle(QuorumTheme.inkTertiary(scheme))
                                    }
                                }
                            }
                            .padding(14)
                            .quorumGlassCard(.regular, cornerRadius: 16)
                        }
                    }
                }
                .padding()
            }
            .quorumScrollEdgeRefraction()
            .background(QuorumAmbientBackdrop())
            .navigationTitle("Pulse")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        Task {
                            await store.refreshMultiAIQuotas()
                            await store.refreshAll()
                        }
                    } label: {
                        Image(systemName: "arrow.clockwise")
                    }
                    .disabled(store.isRefreshingQuotas)
                }
            }
            .refreshable {
                await store.refreshMultiAIQuotas()
                await store.refreshAll()
            }
        }
    }
}
