import Observation
import QuorumKit
import QuorumUI
import SwiftUI

@MainActor
@Observable
final class PhoneSessionUIState {
    var draftMessage: String = ""
    var showDiffSheet: Bool = false
}

struct PhoneSessionsView: View {
    @Environment(\.colorScheme) private var scheme
    @Bindable var store: QuorumAppStore
    @Bindable var ui: PhoneSessionUIState = PhoneSessionUIState()

    var body: some View {
        NavigationStack {
            List(store.sessions) { session in
                NavigationLink {
                    sessionDetail(session)
                } label: {
                    VStack(alignment: .leading, spacing: 5) {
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
            .navigationTitle("Sessions")
        }
    }

    private func sessionDetail(_ session: SessionSummary) -> some View {
        VStack(spacing: 0) {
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
                        .padding(12)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(QuorumTheme.surfaceElevated(scheme), in: RoundedRectangle(cornerRadius: 12))
                    }
                }
                .padding()
            }

            if let approval = store.pendingApprovals.first(where: { $0.sessionId == session.id || $0.taskId == session.taskId }) {
                ApprovalActionBanner(approval: approval, compact: true) { decision in
                    Task { await store.resolveApproval(approval, decision: decision) }
                }
                .padding(.horizontal)
                .padding(.bottom, 8)
            }

            HStack(spacing: 8) {
                TextField("Reply or steer agent…", text: $ui.draftMessage)
                    .textFieldStyle(.roundedBorder)
                Button {
                    let msg = ui.draftMessage
                    ui.draftMessage = ""
                    store.selectedSessionId = session.id
                    Task { await store.sendChatMessage(text: msg) }
                } label: {
                    Image(systemName: "arrow.up.circle.fill")
                        .font(.title2)
                }
                .frame(minWidth: 44, minHeight: 44)
                .disabled(ui.draftMessage.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
            .padding()
            .background(.ultraThinMaterial)
        }
        .navigationTitle(session.title)
        .toolbar {
            ToolbarItem(placement: .automatic) {
                Button("Diff") { ui.showDiffSheet = true }
            }
        }
        .sheet(isPresented: $ui.showDiffSheet) {
            NavigationStack {
                ScrollView {
                    if let diff = store.activeDiff {
                        UnifiedDiffCard(diff: diff).padding()
                    } else {
                        Text("No diff available.").padding()
                    }
                }
                .navigationTitle("Workspace Changes")
            }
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
                            HStack {
                                Image(systemName: QuorumTheme.agentSymbol(node.primaryAgentAlias))
                                    .foregroundStyle(QuorumTheme.agentColor(node.primaryAgentAlias, scheme: scheme))
                                VStack(alignment: .leading) {
                                    Text(node.displayTitle).font(.subheadline.weight(.semibold))
                                    Text(node.needs.isEmpty ? "Entry node" : "Needs: \(node.needs.joined(separator: ", "))")
                                        .font(.caption)
                                        .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                                }
                                Spacer()
                            }
                        }
                    }
                }
                Section("Guardrail") {
                    Toggle("Hard-pause when any Agent exhausts quota", isOn: $store.strictPauseOnQuotaExhausted)
                }
            }
            .navigationTitle("Pipelines")
        }
    }
}

struct PhoneAccountsView: View {
    @Environment(\.colorScheme) private var scheme
    @Bindable var store: QuorumAppStore

    var body: some View {
        NavigationStack {
            List {
                Section("Accounts & API Relays") {
                    ForEach(store.quotaOverview.items) { snap in
                        VStack(alignment: .leading, spacing: 6) {
                            QuotaBarRow(snapshot: snap)
                            if let burn = snap.burnRate {
                                Text("Burn rate: \(Int(burn.tokensPerMin)) tok/min · Source: \(snap.primarySource.rawValue)")
                                    .font(.caption2)
                                    .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                            }
                        }
                        .padding(.vertical, 4)
                    }
                }
                if let sync = store.syncStatus {
                    Section("Remote Route (LAN · Tailscale · Self-Hosted Relay)") {
                        ForEach(QuorumDiscovery.prioritizedRoutes(from: sync.endpoints)) { endpoint in
                            Button {
                                Task { await store.switchRoute(endpoint) }
                            } label: {
                                HStack {
                                    Text(endpoint.kind.rawValue.capitalized)
                                        .font(.subheadline.weight(.semibold))
                                    Spacer()
                                    Text(endpoint.url)
                                        .font(.caption.monospaced())
                                        .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                                        .lineLimit(1)
                                }
                            }
                        }
                    }
                }
            }
            .navigationTitle("Accounts & Sync")
        }
    }
}
