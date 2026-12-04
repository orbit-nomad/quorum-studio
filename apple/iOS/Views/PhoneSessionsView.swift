import Observation
import QuorumKit
import QuorumUI
import SwiftUI

@MainActor
@Observable
final class PhoneSessionUIState {
    var draftMessage: String = ""
    var searchQuery: String = ""
    var showDiffSheet: Bool = false
}

struct PhoneSessionsView: View {
    @Environment(\.colorScheme) private var scheme
    @Bindable var store: QuorumAppStore
    @Bindable var ui: PhoneSessionUIState = PhoneSessionUIState()

    private var filteredSessions: [SessionSummary] {
        let q = ui.searchQuery.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !q.isEmpty else { return store.sessions }
        return store.sessions.filter { $0.title.localizedCaseInsensitiveContains(q) || $0.agentId.localizedCaseInsensitiveContains(q) }
    }

    var body: some View {
        NavigationStack {
            List(filteredSessions) { session in
                NavigationLink {
                    sessionDetail(session)
                } label: {
                    VStack(alignment: .leading, spacing: 6) {
                        HStack {
                            Text(session.title)
                                .font(.subheadline.weight(.semibold))
                            Spacer()
                            AgentBadgePill(agentId: session.agentId)
                        }
                        Text("\(session.model) · mount: \(session.mount.rawValue)")
                            .font(.caption)
                            .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                    }
                    .padding(.vertical, 4)
                }
            }
            .scrollContentBackground(.hidden)
            .background(QuorumAmbientBackdrop())
            .quorumScrollEdgeRefraction()
            .searchable(text: $ui.searchQuery, prompt: "Search sessions or agents")
            .navigationTitle("Sessions")
        }
    }

    private func sessionDetail(_ session: SessionSummary) -> some View {
        ZStack(alignment: .bottom) {
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 12) {
                    ForEach(store.messagesBySession[session.id] ?? []) { msg in
                        VStack(alignment: .leading, spacing: 6) {
                            Text(msg.role == .user ? "You" : QuorumTheme.agentDisplayName(session.agentId))
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(msg.role == .user ? QuorumTheme.accent(scheme) : QuorumTheme.agentColor(session.agentId, scheme: scheme))
                            ForEach(Array(msg.parts.enumerated()), id: \.offset) { _, part in
                                if case .text(let text) = part {
                                    Text(text).font(.body)
                                }
                            }
                        }
                        .padding(13)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(QuorumTheme.surfaceElevated(scheme).opacity(0.88), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                }
                .padding()
                .padding(.bottom, 92)
            }
            .quorumScrollEdgeRefraction()

            VStack(spacing: 8) {
                if let approval = store.pendingApprovals.first(where: { $0.sessionId == session.id || $0.taskId == session.taskId }) {
                    ApprovalActionBanner(approval: approval, compact: true) { decision in
                        Task { await store.resolveApproval(approval, decision: decision) }
                    }
                }

                GlassEffectContainer(spacing: 8) {
                    HStack(spacing: 8) {
                        TextField("Reply or steer agent…", text: $ui.draftMessage)
                            .textFieldStyle(.plain)
                            .padding(.horizontal, 12)
                            .padding(.vertical, 10)
                            .quorumGlass(.regular, in: Capsule())

                        Button {
                            let msg = ui.draftMessage
                            ui.draftMessage = ""
                            store.selectedSessionId = session.id
                            Task { await store.sendChatMessage(text: msg) }
                        } label: {
                            Image(systemName: "arrow.up")
                                .font(.body.weight(.bold))
                                .frame(width: 36, height: 36)
                        }
                        .buttonStyle(.glassProminent)
                        .clipShape(Circle())
                        .disabled(ui.draftMessage.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    }
                }
            }
            .padding(.horizontal)
            .padding(.bottom, 10)
        }
        .background(QuorumAmbientBackdrop())
        .navigationTitle(session.title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    ui.showDiffSheet = true
                } label: {
                    Label("Diff", systemImage: "doc.badge.gearshape")
                }
            }
        }
        .sheet(isPresented: $ui.showDiffSheet) {
            NavigationStack {
                ScrollView {
                    if let diff = store.activeDiff {
                        UnifiedDiffCard(diff: diff).padding()
                    } else {
                        ContentUnavailableView("Clean Workspace", systemImage: "checkmark.circle", description: Text("No uncommitted changes."))
                    }
                }
                .quorumScrollEdgeRefraction()
                .background(QuorumAmbientBackdrop())
                .navigationTitle("Workspace Changes")
                .navigationBarTitleDisplayMode(.inline)
            }
            .presentationDetents([.medium, .large])
        }
    }
}

struct PhonePipelinesView: View {
    @Environment(\.colorScheme) private var scheme
    @Bindable var store: QuorumAppStore

    var body: some View {
        NavigationStack {
            List {
                if let doc = store.activeWorkflowDoc {
                    Section(doc.summary.name) {
                        ForEach(doc.definition.nodes) { node in
                            HStack(spacing: 10) {
                                Image(systemName: QuorumTheme.agentSymbol(node.primaryAgentAlias))
                                    .foregroundStyle(QuorumTheme.agentColor(node.primaryAgentAlias, scheme: scheme))
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(node.displayTitle).font(.subheadline.weight(.semibold))
                                    Text(node.needs.isEmpty ? "Entry node" : "Needs: \(node.needs.joined(separator: ", "))")
                                        .font(.caption)
                                        .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                                }
                                Spacer()
                            }
                            .padding(.vertical, 3)
                        }
                    }
                }
                Section("Guardrail Policy") {
                    Toggle("Hard-pause when any Agent exhausts quota", isOn: $store.strictPauseOnQuotaExhausted)
                }
            }
            .scrollContentBackground(.hidden)
            .background(QuorumAmbientBackdrop())
            .quorumScrollEdgeRefraction()
            .navigationTitle("Pipelines")
        }
    }
}

/// Dedicated iOS 26 CodexBar-style Multi-AI Quota & Remote Sync Hub (Gemini, Codex, Claude, Antigravity, DeepSeek, Copilot, OpenRouter).
struct PhoneAccountsView: View {
    @Environment(\.colorScheme) private var scheme
    @Bindable var store: QuorumAppStore

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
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
                                compact: false
                            ) {
                                Task { await store.refreshMultiAIQuotas() }
                            }
                        }

                        VStack(alignment: .leading, spacing: 10) {
                            Text("All Monitored AI Providers")
                                .font(.headline)
                            ForEach(store.quotaOverview.items) { snap in
                                Button {
                                    store.selectedQuotaAccountId = snap.accountId
                                } label: {
                                    QuotaBarRow(snapshot: snap, showRemaining: store.quotaDisplayRemaining)
                                        .padding(12)
                                        .quorumGlassCard(
                                            store.selectedQuotaAccountId == snap.accountId
                                                ? .tinted(QuorumTheme.providerColor(snap.provider, scheme: scheme))
                                                : .regular,
                                            cornerRadius: 14
                                        )
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }

                    if let sync = store.syncStatus {
                        VStack(alignment: .leading, spacing: 10) {
                            Text("Remote Route (LAN · Tailscale · E2EE Relay)")
                                .font(.headline)
                            ForEach(QuorumDiscovery.prioritizedRoutes(from: sync.endpoints)) { endpoint in
                                Button {
                                    Task { await store.switchRoute(endpoint) }
                                } label: {
                                    HStack {
                                        Label(endpoint.kind.rawValue.capitalized, systemImage: routeIcon(endpoint.kind))
                                            .font(.subheadline.weight(.semibold))
                                        Spacer()
                                        Text(endpoint.url)
                                            .font(.caption.monospaced())
                                            .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                                            .lineLimit(1)
                                    }
                                    .padding(12)
                                    .quorumGlassCard(.regular, cornerRadius: 14)
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }
                }
                .padding()
            }
            .quorumScrollEdgeRefraction()
            .background(QuorumAmbientBackdrop())
            .navigationTitle("Quotas & Sync")
            .toolbar {
                ToolbarItemGroup(placement: .topBarTrailing) {
                    Button(store.quotaDisplayRemaining ? "Left" : "Used") {
                        store.quotaDisplayRemaining.toggle()
                    }
                    Button {
                        Task { await store.refreshMultiAIQuotas() }
                    } label: {
                        Image(systemName: "arrow.clockwise")
                    }
                    .disabled(store.isRefreshingQuotas)
                }
            }
            .refreshable {
                await store.refreshMultiAIQuotas()
            }
        }
    }

    private func routeIcon(_ kind: Endpoint.Kind) -> String {
        switch kind {
        case .loopback: "desktopcomputer"
        case .lan: "wifi"
        case .tailscale: "network"
        case .relay: "lock.shield"
        case .unknown: "globe"
        }
    }
}
