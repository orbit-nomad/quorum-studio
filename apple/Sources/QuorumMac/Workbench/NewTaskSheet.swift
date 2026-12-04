import Observation
import QuorumKit
import QuorumUI
import SwiftUI

@MainActor
@Observable
public final class NewTaskSheetState {
    public var mode: WorkflowMode = .serialShared
    public var title: String = ""
    public var prompt: String = ""
    public var workflowId: String = "default-six-agent"
    public var workspaceId: String = ""
    public var agentId: String = "codex"
    public var mount: MountMode = .write
    public var branchName: String = ""
    public var isSubmitting: Bool = false
    public var errorText: String?
    public init() {}
}

public struct NewTaskSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.colorScheme) private var scheme
    @Bindable public var store: QuorumAppStore
    @Bindable public var state: NewTaskSheetState
    public let onCreated: (String) -> Void

    public init(store: QuorumAppStore, state: NewTaskSheetState = NewTaskSheetState(), onCreated: @escaping (String) -> Void) {
        self.store = store
        self.state = state
        self.onCreated = onCreated
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text("New Task or Session")
                        .font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                    Text("Choose Single-Agent Chat, Serial Shared Workspace, or Parallel Git Worktrees.")
                        .font(.system(size: 12))
                        .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                }
                Spacer()
                Button("Cancel") { dismiss() }
                    .buttonStyle(.glass)
            }

            Picker("Execution Mode", selection: $state.mode) {
                Text("Single Agent").tag(WorkflowMode.single)
                Text("Serial · Shared Workspace").tag(WorkflowMode.serialShared)
                Text("Parallel · Git Worktrees").tag(WorkflowMode.parallelWorktree)
            }
            .pickerStyle(.segmented)

            VStack(alignment: .leading, spacing: 10) {
                TextField("Task or Session Title", text: $state.title)
                    .textFieldStyle(.roundedBorder)

                HStack(spacing: 12) {
                    if state.mode == .single {
                        Picker("Agent", selection: $state.agentId) {
                            ForEach(store.agents) { agent in
                                Text("\(agent.displayName) (\(agent.model))").tag(agent.id)
                            }
                        }
                        Picker("Mount", selection: $state.mount) {
                            Text("None (Scratch)").tag(MountMode.none)
                            Text("Read-Only Snapshot").tag(MountMode.read)
                            Text("Read-Write Lock").tag(MountMode.write)
                        }
                    } else {
                        Picker("Workflow Template", selection: $state.workflowId) {
                            ForEach(store.workflows) { wf in
                                Text(wf.name).tag(wf.id)
                            }
                        }
                    }

                    Picker("Workspace", selection: $state.workspaceId) {
                        ForEach(store.workspaces) { ws in
                            Text(ws.name).tag(ws.id)
                        }
                    }
                }

                if state.mode == .parallelWorktree {
                    TextField("Optional Worktree Branch Stem (e.g. feat/gpu-eval)", text: $state.branchName)
                        .textFieldStyle(.roundedBorder)
                        .font(.system(size: 12, design: .monospaced))
                }

                VStack(alignment: .leading, spacing: 4) {
                    Text("Prompt / Research Goal")
                        .font(.system(size: 12, weight: .medium))
                        .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                    TextEditor(text: $state.prompt)
                        .font(.system(size: 13))
                        .frame(minHeight: 110)
                        .padding(8)
                        .scrollContentBackground(.hidden)
                        .background(QuorumTheme.surfaceElevated(scheme).opacity(0.75), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(QuorumTheme.rimBorder(scheme), lineWidth: 1))
                }
            }
            .padding(14)
            .quorumGlassCard(.regular, cornerRadius: 16)

            if let errorText = state.errorText {
                Text(errorText)
                    .font(.system(size: 12))
                    .foregroundStyle(QuorumTheme.severityColor(.red, scheme: scheme))
            }

            HStack {
                Text("Quota guardrail: \(store.strictPauseOnQuotaExhausted ? "Hard pause on exhaustion" : "Exact-model failover")")
                    .font(.system(size: 11.5))
                    .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                Spacer()
                Button {
                    Task { await submit() }
                } label: {
                    Label(state.mode == .single ? "Start Session" : "Launch Pipeline", systemImage: "play.fill")
                        .font(.system(size: 12.5, weight: .semibold))
                }
                .buttonStyle(.glassProminent)
                .disabled(state.isSubmitting || state.title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
        }
        .padding(20)
        .background(QuorumAmbientBackdrop())
        .onAppear {
            state.mode = store.selectedMode
            if state.workspaceId.isEmpty {
                state.workspaceId = store.selectedWorkspaceId ?? store.workspaces.first?.id ?? ""
            }
        }
    }

    private func submit() async {
        state.isSubmitting = true
        state.errorText = nil
        defer { state.isSubmitting = false }
        let title = state.title.trimmingCharacters(in: .whitespacesAndNewlines)
        let prompt = state.prompt.trimmingCharacters(in: .whitespacesAndNewlines)

        if !store.connectionState.isLive {
            store.selectedMode = state.mode
            onCreated("Created preview \(state.mode == .single ? "session" : "pipeline") \"\(title)\"")
            dismiss()
            return
        }

        do {
            if state.mode == .single {
                let created = try await store.apiClient.createSession(CreateSessionRequest(
                    agentId: state.agentId,
                    title: title,
                    workspaceId: state.workspaceId.isEmpty ? nil : state.workspaceId,
                    mount: state.mount,
                    initialMessage: prompt.isEmpty ? nil : prompt
                ))
                store.selectedMode = .single
                store.selectedSessionId = created.session.id
                await store.refreshAll()
                onCreated("Started session \"\(title)\"")
            } else {
                let parallel: CreateTaskRequest.Parallel? = state.mode == .parallelWorktree
                    ? .init(branchName: state.branchName.isEmpty ? nil : state.branchName)
                    : nil
                let detail = try await store.apiClient.createTask(CreateTaskRequest(
                    title: title,
                    prompt: prompt.isEmpty ? title : prompt,
                    workflowId: state.workflowId,
                    workspaceId: state.workspaceId,
                    parallel: parallel
                ))
                store.selectedMode = state.mode
                store.selectedTaskId = detail.task.id
                await store.refreshAll()
                onCreated("Launched pipeline \"\(title)\"")
            }
            dismiss()
        } catch {
            state.errorText = error.localizedDescription
        }
    }
}
