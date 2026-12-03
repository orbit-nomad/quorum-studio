import QuorumKit
import QuorumUI
import SwiftUI

struct PulseView: View {
    @Environment(\.colorScheme) private var scheme
    @Bindable var store: QuorumAppStore

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    // Connection pill (LAN / Tailscale / Self-Hosted Relay)
                    HStack(spacing: 8) {
                        Circle()
                            .fill(store.connectionState.isLive
                                  ? QuorumTheme.severityColor(.green, scheme: scheme)
                                  : QuorumTheme.severityColor(.yellow, scheme: scheme))
                            .frame(width: 8, height: 8)
                        Text(store.connectionState.label)
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                        Spacer()
                        if let ts = store.syncStatus?.tailscale, ts.detected {
                            Label("Tailscale", systemImage: "network")
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(QuorumTheme.accent(scheme))
                        }
                    }
                    .padding(12)
                    .background(QuorumTheme.surfaceElevated(scheme), in: RoundedRectangle(cornerRadius: 12))

                    // Urgent Approvals First
                    if !store.pendingApprovals.isEmpty {
                        VStack(alignment: .leading, spacing: 10) {
                            Text("Waiting for Approval")
                                .font(.headline)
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

                    // Horizontal Quota & Balance Rings
                    VStack(alignment: .leading, spacing: 10) {
                        Text("Live Quotas & Balances")
                            .font(.headline)
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 12) {
                                ForEach(store.quotaOverview.items) { snap in
                                    VStack(spacing: 8) {
                                        QuotaRingGauge(snapshot: snap, size: 48, lineWidth: 4.5)
                                        Text(snap.label)
                                            .font(.caption.weight(.semibold))
                                            .lineLimit(1)
                                        if let bal = snap.balance {
                                            Text(bal.formatted)
                                                .font(.caption2.monospacedDigit())
                                                .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                                        }
                                    }
                                    .frame(width: 112)
                                    .padding(12)
                                    .background(QuorumTheme.surfaceElevated(scheme), in: RoundedRectangle(cornerRadius: 14))
                                    .overlay(RoundedRectangle(cornerRadius: 14).stroke(QuorumTheme.rimBorder(scheme), lineWidth: 0.75))
                                }
                            }
                        }
                    }

                    // Active Tasks
                    VStack(alignment: .leading, spacing: 10) {
                        Text("Active Pipelines")
                            .font(.headline)
                        ForEach(store.tasks) { task in
                            VStack(alignment: .leading, spacing: 6) {
                                HStack {
                                    Text(task.title)
                                        .font(.subheadline.weight(.semibold))
                                        .lineLimit(1)
                                    Spacer()
                                    HudStatusChip(status: task.hudStatus)
                                }
                                ProgressView(value: Double(task.progress.done), total: max(Double(task.progress.total), 1))
                                    .tint(QuorumTheme.accent(scheme))
                                HStack {
                                    Text("\(task.mode == .serialShared ? "Serial Shared" : "Parallel Worktree") · Step \(task.progress.done)/\(task.progress.total)")
                                        .font(.caption)
                                        .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                                    Spacer()
                                }
                            }
                            .padding(14)
                            .background(QuorumTheme.surfaceElevated(scheme), in: RoundedRectangle(cornerRadius: 14))
                            .overlay(RoundedRectangle(cornerRadius: 14).stroke(QuorumTheme.rimBorder(scheme), lineWidth: 0.75))
                        }
                    }
                }
                .padding()
            }
            .background(QuorumTheme.canvas(scheme))
            .navigationTitle("Pulse")
            .refreshable {
                await store.refreshAll()
            }
        }
    }
}
