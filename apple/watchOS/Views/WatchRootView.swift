import Observation
import QuorumKit
import QuorumUI
import SwiftUI

@MainActor
@Observable
final class WatchUIState {
    var voiceNote: String = ""
}

struct WatchRootView: View {
    @Bindable var store: QuorumAppStore
    @Bindable var ui: WatchUIState = WatchUIState()

    var body: some View {
        TabView {
            // Screen 1: Approvals First (2-second glance & 1-tap Liquid Glass decision)
            ScrollView {
                VStack(alignment: .leading, spacing: 10) {
                    if let approval = store.pendingApprovals.first {
                        Text(approval.title)
                            .font(.headline)
                            .lineLimit(2)
                        Text(approval.summary)
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                            .lineLimit(3)
                        GlassEffectContainer(spacing: 6) {
                            VStack(spacing: 6) {
                                Button {
                                    Task { await store.resolveApproval(approval, decision: .allowOnce) }
                                } label: {
                                    Label("Allow", systemImage: "checkmark")
                                        .frame(maxWidth: .infinity)
                                }
                                .buttonStyle(.glassProminent)
                                .tint(.green)

                                Button(role: .destructive) {
                                    Task { await store.resolveApproval(approval, decision: .deny) }
                                } label: {
                                    Label("Deny", systemImage: "xmark")
                                        .frame(maxWidth: .infinity)
                                }
                                .buttonStyle(.glass)
                            }
                        }
                    } else {
                        VStack(spacing: 6) {
                            Image(systemName: "checkmark.shield.fill")
                                .font(.title2)
                                .foregroundStyle(.green)
                            Text("All Clear")
                                .font(.headline)
                            Text("No pending approvals")
                                .font(.caption2)
                                .foregroundStyle(.secondary)
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.top, 20)
                    }
                }
                .padding(.horizontal, 6)
            }
            .containerBackground(.black, for: .tabView)

            // Screen 2: Active Pipeline + Pause/Resume + Quick Steer
            ScrollView {
                VStack(alignment: .leading, spacing: 8) {
                    if let task = store.activeTask {
                        Text(task.title)
                            .font(.footnote.weight(.semibold))
                            .lineLimit(2)
                        ProgressView(value: Double(task.progress.done), total: max(Double(task.progress.total), 1))
                        Text("Step \(task.progress.done)/\(task.progress.total) · \(task.hudStatus.rawValue)")
                            .font(.caption2.monospacedDigit())
                            .foregroundStyle(.secondary)
                        Button {
                            Task { await store.togglePauseActiveTask() }
                        } label: {
                            Label(task.state == .paused ? "Resume" : "Pause", systemImage: task.state == .paused ? "play.fill" : "pause.fill")
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.glassProminent)

                        TextField("Voice steer…", text: $ui.voiceNote)
                            .onSubmit {
                                let msg = ui.voiceNote
                                ui.voiceNote = ""
                                Task { await store.sendChatMessage(text: msg) }
                            }
                    }
                }
                .padding(.horizontal, 6)
            }
            .containerBackground(.black, for: .tabView)

            // Screen 3: CodexBar Multi-AI Quota Glance Grid (Gemini, Codex, Claude, Antigravity, DeepSeek, Copilot)
            ScrollView {
                LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                    ForEach(store.quotaOverview.items.prefix(6)) { snap in
                        VStack(spacing: 4) {
                            QuotaRingGauge(
                                snapshot: snap,
                                size: 42,
                                lineWidth: 4,
                                showRemaining: store.quotaDisplayRemaining
                            )
                            Text(snap.label)
                                .font(.caption2.weight(.medium))
                                .lineLimit(1)
                        }
                        .padding(.vertical, 6)
                        .frame(maxWidth: .infinity)
                        .quorumGlassCard(.regular, cornerRadius: 12)
                    }
                }
                .padding(.horizontal, 4)
            }
            .containerBackground(.black, for: .tabView)
        }
        .tabViewStyle(.verticalPage)
    }
}
