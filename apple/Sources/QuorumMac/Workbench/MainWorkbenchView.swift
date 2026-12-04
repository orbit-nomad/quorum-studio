import Observation
import QuorumKit
import QuorumUI
import SwiftUI

public enum InspectorTab: String, CaseIterable, Identifiable {
    case tasks = "Tasks"
    case changes = "Changes"
    case terminal = "Terminal"
    case research = "Research"
    public var id: String { rawValue }
}

@MainActor
@Observable
public final class WorkbenchUIState {
    public var showInspector: Bool = true
    public var inspectorTab: InspectorTab = .tasks
    public var showPipelineEditor: Bool = false
    public var showAccountsSheet: Bool = false
    public var showCommandPalette: Bool = false
    public var showNewTaskSheet: Bool = false
    public var inspectedPipelineNodeId: String?
    public var composerText: String = ""
    public var selectedTargetAgent: String = "codex"
    public var showBurnRatesInDock: Bool = false
    public var toastMessage: String?
    public var toastTask: Task<Void, Never>?
    public init() {}

    public func showToast(_ message: String) {
        toastTask?.cancel()
        toastMessage = message
        toastTask = Task {
            try? await Task.sleep(for: .seconds(2.6))
            guard !Task.isCancelled else { return }
            toastMessage = nil
        }
    }
}

public struct MainWorkbenchView: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    @Bindable public var store: QuorumAppStore
    @Bindable public var ui: WorkbenchUIState
    public let onToggleHUD: () -> Void

    public init(store: QuorumAppStore, ui: WorkbenchUIState = WorkbenchUIState(), onToggleHUD: @escaping () -> Void) {
        self.store = store
        self.ui = ui
        self.onToggleHUD = onToggleHUD
    }

    public var body: some View {
        NavigationSplitView {
            leftRail
                .navigationSplitViewColumnWidth(min: 244, ideal: 268, max: 310)
        } detail: {
            HSplitView {
                centerStage
                    .frame(minWidth: 520, maxWidth: .infinity, maxHeight: .infinity)
                if ui.showInspector {
                    rightInspector
                        .frame(minWidth: 300, idealWidth: 350, maxWidth: 440, maxHeight: .infinity)
                }
            }
            .background(QuorumTheme.canvas(scheme))
        }
        .toolbar {
            ToolbarItemGroup(placement: .automatic) {
                Button {
                    ui.showNewTaskSheet = true
                } label: {
                    Label("New", systemImage: "plus")
                }
                .help("New Task or Session (⌘N)")

                Button {
                    ui.showPipelineEditor.toggle()
                } label: {
                    Label("Pipeline", systemImage: "point.3.connected.trianglepath.dotted")
                }
                .help("Customize Multi-Agent Pipeline")

                Button {
                    ui.showAccountsSheet.toggle()
                } label: {
                    Label("Accounts & Sync", systemImage: "person.2.badge.key")
                }
                .help("Accounts, API Relays, Quotas & Tailscale/Relay Sync")

                Button(action: onToggleHUD) {
                    Label("Floating HUD", systemImage: "macwindow.on.rectangle")
                }
                .help("Toggle Notch / Edge Quota HUD (⌘⇧H)")

                Button {
                    withAnimation(QuorumTheme.uiSpring(reduceMotion: reduceMotion)) {
                        ui.showInspector.toggle()
                    }
                } label: {
                    Label("Inspector", systemImage: "sidebar.right")
                }
                .help("Toggle Inspector (⌘⌥I)")
            }
        }
        .sheet(isPresented: $ui.showNewTaskSheet) {
            NewTaskSheet(store: store) { message in
                ui.showToast(message)
            }
            .frame(width: 560, height: 420)
        }
        .sheet(isPresented: $ui.showPipelineEditor) {
            PipelineEditorView(store: store)
                .frame(minWidth: 760, minHeight: 540)
        }
        .sheet(isPresented: $ui.showAccountsSheet) {
            AccountsAndSyncSheet(store: store)
                .frame(minWidth: 720, minHeight: 580)
        }
        .sheet(isPresented: $ui.showCommandPalette) {
            CommandPaletteView(
                store: store,
                onOpenPipeline: { ui.showPipelineEditor = true },
                onOpenAccounts: { ui.showAccountsSheet = true },
                onToggleHUD: onToggleHUD
            )
            .frame(width: 520, height: 380)
        }
        .overlay(alignment: .bottom) {
            if let toast = ui.toastMessage {
                QuorumToastPill(message: toast)
                    .padding(.bottom, 76)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .animation(QuorumTheme.uiSpring(reduceMotion: reduceMotion), value: ui.toastMessage)
        .background {
            Button("") { ui.showCommandPalette = true }
                .keyboardShortcut("k", modifiers: .command)
                .hidden()
            Button("") { ui.showNewTaskSheet = true }
                .keyboardShortcut("n", modifiers: .command)
                .hidden()
            Button("") {
                withAnimation(QuorumTheme.uiSpring(reduceMotion: reduceMotion)) { ui.showInspector.toggle() }
            }
            .keyboardShortcut("i", modifiers: [.command, .option])
            .hidden()
            Button("") { Task { await store.togglePauseActiveTask() } }
                .keyboardShortcut("p", modifiers: [.command, .shift])
                .hidden()
        }
    }

    // MARK: - Left Rail

    private var leftRail: some View {
        VStack(spacing: 0) {
            // Connection & Mode Header
            VStack(alignment: .leading, spacing: 10) {
                HStack(spacing: 8) {
                    Circle()
                        .fill(store.connectionState.isLive
                              ? QuorumTheme.severityColor(.green, scheme: scheme)
                              : QuorumTheme.severityColor(.yellow, scheme: scheme))
                        .frame(width: 8, height: 8)
                    Text(store.connectionState.label)
                        .font(.system(size: 11.5, weight: .medium))
                        .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                        .lineLimit(1)
                    Spacer()
                    Button {
                        Task { await store.connect() }
                    } label: {
                        Image(systemName: "arrow.clockwise")
                            .font(.system(size: 11))
                    }
                    .buttonStyle(.plain)
                    .help("Reconnect / Refresh Daemon")
                }

                Picker("Mode", selection: $store.selectedMode) {
                    Text("Single").tag(WorkflowMode.single)
                    Text("Serial").tag(WorkflowMode.serialShared)
                    Text("Parallel").tag(WorkflowMode.parallelWorktree)
                }
                .pickerStyle(.segmented)
                .labelsHidden()
            }
            .padding(12)

            Divider().opacity(0.4)

            // Sessions & Workspaces List
            List {
                if store.selectedMode == .single {
                    Section("Single-Agent Sessions") {
                        ForEach(store.sessions) { session in
                            Button {
                                store.selectedSessionId = session.id
                            } label: {
                                VStack(alignment: .leading, spacing: 4) {
                                    HStack {
                                        Text(session.title)
                                            .font(.system(size: 12.5, weight: .semibold))
                                            .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                                            .lineLimit(1)
                                        Spacer()
                                    }
                                    HStack(spacing: 6) {
                                        AgentBadgePill(agentId: session.agentId)
                                        Text(session.mount.rawValue)
                                            .font(.system(size: 10.5, design: .monospaced))
                                            .foregroundStyle(QuorumTheme.inkTertiary(scheme))
                                    }
                                }
                                .padding(.vertical, 3)
                            }
                            .buttonStyle(.plain)
                        }
                    }
                } else {
                    Section(store.selectedMode == .serialShared ? "Serial · Shared Workspace" : "Parallel · Git Worktrees") {
                        ForEach(filteredTasks) { task in
                            Button {
                                store.selectedTaskId = task.id
                                store.selectedWorkspaceId = task.workspaceId
                            } label: {
                                VStack(alignment: .leading, spacing: 5) {
                                    HStack(alignment: .firstTextBaseline) {
                                        Text(task.title)
                                            .font(.system(size: 12.5, weight: .semibold))
                                            .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                                            .lineLimit(1)
                                        Spacer()
                                    }
                                    HStack(spacing: 6) {
                                        HudStatusChip(status: task.hudStatus)
                                        Text("\(task.progress.done)/\(task.progress.total)")
                                            .font(.system(size: 11, design: .rounded))
                                            .monospacedDigit()
                                            .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                                        Spacer()
                                        if let ws = store.workspaces.first(where: { $0.id == task.workspaceId }), let branch = ws.branch {
                                            Label(branch, systemImage: "arrow.triangle.branch")
                                                .font(.system(size: 10.5, design: .monospaced))
                                                .foregroundStyle(QuorumTheme.inkTertiary(scheme))
                                                .lineLimit(1)
                                        }
                                    }
                                }
                                .padding(.vertical, 4)
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }

                Section("Workspaces") {
                    ForEach(store.workspaces) { ws in
                        HStack(spacing: 6) {
                            Image(systemName: ws.kind == .worktree ? "arrow.triangle.branch" : "folder")
                                .font(.system(size: 11))
                                .foregroundStyle(QuorumTheme.accent(scheme))
                            VStack(alignment: .leading, spacing: 1) {
                                Text(ws.name)
                                    .font(.system(size: 12, weight: .medium))
                                    .lineLimit(1)
                                if let branch = ws.branch {
                                    Text(branch)
                                        .font(.system(size: 10.5, design: .monospaced))
                                        .foregroundStyle(QuorumTheme.inkTertiary(scheme))
                                        .lineLimit(1)
                                }
                            }
                            Spacer()
                            if ws.lock.held {
                                Image(systemName: "lock.fill")
                                    .font(.system(size: 10))
                                    .foregroundStyle(QuorumTheme.severityColor(.yellow, scheme: scheme))
                                    .help("Write lock held by \(ws.lock.holder?.agentId ?? "active node")")
                            }
                        }
                        .contentShape(Rectangle())
                        .onTapGesture { store.selectedWorkspaceId = ws.id }
                    }
                }
            }
            .listStyle(.sidebar)

            Divider().opacity(0.4)

            // Bottom Live Quota Dock (agent-hud-open inspired)
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Text("Live Quotas")
                        .font(.system(size: 11.5, weight: .semibold))
                        .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                    Spacer()
                    Button(ui.showBurnRatesInDock ? "Usage" : "Burn") {
                        withAnimation(QuorumTheme.uiSpring(reduceMotion: reduceMotion)) {
                            ui.showBurnRatesInDock.toggle()
                        }
                    }
                    .font(.system(size: 10.5, weight: .medium))
                    .buttonStyle(.plain)
                    .foregroundStyle(QuorumTheme.accent(scheme))

                    Button {
                        ui.showAccountsSheet = true
                    } label: {
                        Image(systemName: "slider.horizontal.3")
                            .font(.system(size: 11))
                            .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                    }
                    .buttonStyle(.plain)
                    .help("Manage Accounts & API Relays")
                }

                ForEach(store.quotaOverview.items) { snap in
                    QuotaBarRow(snapshot: snap, showBurnRate: ui.showBurnRatesInDock)
                }
            }
            .padding(12)
            .background(QuorumTheme.surfaceElevated(scheme).opacity(0.65))
        }
    }

    private var filteredTasks: [TaskSummary] {
        let matches = store.tasks.filter { $0.mode == store.selectedMode }
        return matches.isEmpty ? store.tasks : matches
    }

    // MARK: - Center Stage

    private var centerStage: some View {
        VStack(spacing: 0) {
            // Top Mode & Write-Lock Bar
            modeStatusBar
            Divider().opacity(0.35)

            // Interactive Pipeline Strip (for Serial / Parallel multi-agent modes)
            if store.selectedMode != .single, let doc = store.activeWorkflowDoc {
                pipelineStrip(doc: doc)
                Divider().opacity(0.35)
            }

            // Quota Hard-Pause Alert (if triggered)
            if let alert = store.activeQuotaPauseAlert {
                QuotaPausedCard(alert: alert) {
                    store.activeQuotaPauseAlert = nil
                    Task { await store.togglePauseActiveTask() }
                }
                .padding(.horizontal, 16)
                .padding(.top, 12)
            }

            // Conversation & Execution Stream
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 14) {
                    if let task = store.activeTask, store.selectedMode != .single {
                        HStack(alignment: .center, spacing: 10) {
                            VStack(alignment: .leading, spacing: 3) {
                                Text(task.title)
                                    .font(.system(size: 17, weight: .semibold))
                                    .tracking(-0.3)
                                    .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                                Text("Workflow: \(task.workflowId) · \(task.mode == .serialShared ? "Shared Workspace (Serial Writes)" : "Isolated Git Worktree")")
                                    .font(.system(size: 12))
                                    .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                            }
                            Spacer()
                            HudStatusChip(status: task.hudStatus)
                        }
                        .padding(.bottom, 4)
                    }

                    ForEach(currentMessages) { msg in
                        messageBubble(msg)
                    }

                    if let sid = store.activeSession?.id, let streaming = store.streamingBuffers[sid], !streaming.isEmpty {
                        VStack(alignment: .leading, spacing: 6) {
                            AgentBadgePill(agentId: store.activeSession?.agentId)
                            Text(streaming)
                                .font(.system(size: 13.5))
                                .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                                .textSelection(.enabled)
                        }
                        .padding(12)
                        .background(QuorumTheme.surfaceElevated(scheme), in: RoundedRectangle(cornerRadius: 12))
                    }
                }
                .padding(18)
            }

            // Pinned Inline Approval Banner directly above composer
            if let approval = store.pendingApprovals.first {
                ApprovalActionBanner(approval: approval) { decision in
                    Task { await store.resolveApproval(approval, decision: decision) }
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 10)
            }

            Divider().opacity(0.35)
            composerBar
        }
    }

    private var modeStatusBar: some View {
        HStack(spacing: 10) {
            if let ws = store.workspaces.first(where: { $0.id == store.selectedWorkspaceId }) {
                Label(ws.name, systemImage: ws.kind == .worktree ? "arrow.triangle.branch" : "folder.fill")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                if ws.lock.held {
                    HStack(spacing: 4) {
                        Image(systemName: "lock.fill")
                            .font(.system(size: 10))
                        Text("Write Lock: \(QuorumTheme.agentDisplayName(ws.lock.holder?.agentId))")
                            .font(.system(size: 11, weight: .medium))
                    }
                    .foregroundStyle(QuorumTheme.severityColor(.yellow, scheme: scheme))
                    .padding(.horizontal, 8)
                    .padding(.vertical, 3)
                    .background(QuorumTheme.severityColor(.yellow, scheme: scheme).opacity(0.14), in: Capsule())
                }
            }

            if let ckpt = store.selectedTaskDetail?.latestCheckpointId {
                Label(String(ckpt.prefix(14)), systemImage: "flag.checkered")
                    .font(.system(size: 11, design: .monospaced))
                    .foregroundStyle(QuorumTheme.inkSecondary(scheme))
            }

            Spacer()

            if let task = store.activeTask {
                Button {
                    Task { await store.togglePauseActiveTask() }
                } label: {
                    Label(
                        task.state == .paused ? "Resume" : "Pause",
                        systemImage: task.state == .paused ? "play.fill" : "pause.fill"
                    )
                    .font(.system(size: 11.5, weight: .semibold))
                }
                .buttonStyle(.bordered)
                .controlSize(.small)
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
        .background(QuorumTheme.surfaceElevated(scheme).opacity(0.55))
    }

    private func pipelineStrip(doc: WorkflowDocument) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(Array(doc.definition.nodes.enumerated()), id: \.element.id) { idx, node in
                        let run = store.selectedTaskDetail?.nodes.first(where: { $0.nodeId == node.id })
                        let state = run?.state ?? .pending
                        let accent = nodeStateColor(state)
                        let isSelected = ui.inspectedPipelineNodeId == node.id

                        Button {
                            withAnimation(QuorumTheme.uiSpring(reduceMotion: reduceMotion)) {
                                ui.inspectedPipelineNodeId = isSelected ? nil : node.id
                            }
                        } label: {
                            HStack(spacing: 6) {
                                Circle()
                                    .fill(accent)
                                    .frame(width: 7, height: 7)
                                VStack(alignment: .leading, spacing: 1) {
                                    Text(node.displayTitle)
                                        .font(.system(size: 11.5, weight: .semibold))
                                        .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                                    if let iter = run?.iteration, let maxIter = run?.maxIterations {
                                        Text("Loop \(iter)/\(maxIter)")
                                            .font(.system(size: 10, design: .rounded))
                                            .monospacedDigit()
                                            .foregroundStyle(accent)
                                    }
                                }
                            }
                            .padding(.horizontal, 10)
                            .padding(.vertical, 6)
                            .background(
                                isSelected ? accent.opacity(0.14) : QuorumTheme.surfaceElevated(scheme),
                                in: RoundedRectangle(cornerRadius: 9)
                            )
                            .overlay(
                                RoundedRectangle(cornerRadius: 9)
                                    .stroke(accent.opacity(isSelected || state == .running || state == .waitingApproval ? 0.7 : 0.22), lineWidth: isSelected ? 1.3 : 1)
                            )
                        }
                        .buttonStyle(QuorumPressButtonStyle())

                        if idx < doc.definition.nodes.count - 1 {
                            Image(systemName: "arrow.right")
                                .font(.system(size: 10, weight: .semibold))
                                .foregroundStyle(QuorumTheme.inkTertiary(scheme))
                        }
                    }

                    Button {
                        ui.showPipelineEditor = true
                    } label: {
                        Label("Customize", systemImage: "slider.horizontal.3")
                            .font(.system(size: 11, weight: .medium))
                    }
                    .buttonStyle(.bordered)
                    .controlSize(.small)
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 10)
            }

            if let selectedId = ui.inspectedPipelineNodeId,
               let node = doc.definition.nodes.first(where: { $0.id == selectedId }) {
                let run = store.selectedTaskDetail?.nodes.first(where: { $0.nodeId == selectedId })
                HStack(spacing: 12) {
                    AgentBadgePill(agentId: run?.agentId ?? node.primaryAgentAlias, model: run?.model)
                    if let ckpt = run?.checkpointId {
                        Label(String(ckpt.prefix(14)), systemImage: "flag.checkered")
                            .font(.system(size: 11, design: .monospaced))
                            .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                    }
                    Text("Dependencies: \(node.needs.isEmpty ? "Entry" : node.needs.joined(separator: ", "))")
                        .font(.system(size: 11))
                        .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                    Spacer()
                    Button("Edit in DAG") {
                        ui.showPipelineEditor = true
                    }
                    .buttonStyle(.bordered)
                    .controlSize(.mini)
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 9)
                .transition(.opacity.combined(with: .move(edge: .top)))
            }
        }
    }

    private var currentMessages: [Message] {
        guard let sid = store.activeSession?.id else { return [] }
        return store.messagesBySession[sid] ?? []
    }

    private func messageBubble(_ msg: Message) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 8) {
                if msg.role == .user {
                    Label("You", systemImage: "person.circle.fill")
                        .font(.system(size: 11.5, weight: .semibold))
                        .foregroundStyle(QuorumTheme.accent(scheme))
                } else {
                    AgentBadgePill(agentId: store.activeSession?.agentId)
                }
                Text(msg.provenance.rawValue)
                    .font(.system(size: 10.5, design: .monospaced))
                    .foregroundStyle(QuorumTheme.inkTertiary(scheme))
                Spacer()
                Text(msg.createdAt.epochDate, style: .time)
                    .font(.system(size: 10.5))
                    .monospacedDigit()
                    .foregroundStyle(QuorumTheme.inkTertiary(scheme))
            }

            ForEach(Array(msg.parts.enumerated()), id: \.offset) { _, part in
                switch part {
                case .text(let text):
                    Text(text)
                        .font(.system(size: 13.5))
                        .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                        .textSelection(.enabled)
                case .reasoning(let thought):
                    Text(thought)
                        .font(.system(size: 12, design: .monospaced))
                        .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                        .padding(8)
                        .background(QuorumTheme.surfaceSubtle(scheme), in: RoundedRectangle(cornerRadius: 8))
                case let .toolCall(_, name, args):
                    Label("\(name)(\(args.prefix(80)))", systemImage: "wrench.and.screwdriver")
                        .font(.system(size: 11.5, design: .monospaced))
                        .foregroundStyle(QuorumTheme.accent(scheme))
                case let .toolResult(_, ok, content):
                    Label(content.prefix(120), systemImage: ok ? "checkmark.circle" : "xmark.circle")
                        .font(.system(size: 11.5, design: .monospaced))
                        .foregroundStyle(ok ? QuorumTheme.severityColor(.green, scheme: scheme) : QuorumTheme.severityColor(.red, scheme: scheme))
                case let .artifact(artifactId, kind):
                    Label("Artifact: \(kind.rawValue) (\(artifactId.prefix(10)))", systemImage: "doc.richtext")
                        .font(.system(size: 11.5, weight: .medium))
                        .foregroundStyle(QuorumTheme.accent(scheme))
                case .unknown(let raw):
                    Text("[\(raw)]")
                        .font(.system(size: 11.5, design: .monospaced))
                        .foregroundStyle(QuorumTheme.inkTertiary(scheme))
                }
            }
        }
        .padding(13)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            msg.role == .user ? QuorumTheme.accent(scheme).opacity(scheme == .dark ? 0.12 : 0.07) : QuorumTheme.surfaceElevated(scheme),
            in: RoundedRectangle(cornerRadius: 12)
        )
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(QuorumTheme.rimBorder(scheme), lineWidth: 0.75))
    }

    private var composerBar: some View {
        VStack(spacing: 8) {
            HStack(spacing: 8) {
                Picker("Target Agent", selection: $ui.selectedTargetAgent) {
                    ForEach(store.agents) { agent in
                        Text(agent.displayName).tag(agent.id)
                    }
                }
                .labelsHidden()
                .frame(width: 150)

                TextField("Send instruction, research question, or @agent steer…", text: $ui.composerText, axis: .vertical)
                    .textFieldStyle(.plain)
                    .font(.system(size: 13.5))
                    .lineLimit(1 ... 5)
                    .onSubmit { submitComposer() }

                Button(action: submitComposer) {
                    Image(systemName: "arrow.up.circle.fill")
                        .font(.system(size: 22))
                        .foregroundStyle(ui.composerText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                                         ? QuorumTheme.inkTertiary(scheme)
                                         : QuorumTheme.accent(scheme))
                }
                .buttonStyle(.plain)
                .disabled(ui.composerText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 10)
            .background(QuorumTheme.surfaceElevated(scheme), in: RoundedRectangle(cornerRadius: 12))
            .overlay(RoundedRectangle(cornerRadius: 12).stroke(QuorumTheme.rimBorder(scheme), lineWidth: 1))
        }
        .padding(14)
    }

    private func submitComposer() {
        let draft = ui.composerText
        ui.composerText = ""
        Task { await store.sendChatMessage(text: draft) }
    }

    // MARK: - Right Inspector

    private var rightInspector: some View {
        VStack(spacing: 0) {
            Picker("Inspector", selection: $ui.inspectorTab) {
                ForEach(InspectorTab.allCases) { tab in
                    Text(tab.rawValue).tag(tab)
                }
            }
            .pickerStyle(.segmented)
            .labelsHidden()
            .padding(12)

            Divider().opacity(0.35)

            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    switch ui.inspectorTab {
                    case .tasks:
                        inspectorTasksView
                    case .changes:
                        if let diff = store.activeDiff {
                            UnifiedDiffCard(diff: diff) { path in
                                ui.showToast("Requested revert for \(path)")
                            }
                        } else {
                            Text("No uncommitted workspace changes.")
                                .font(.system(size: 12.5))
                                .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                        }
                    case .terminal:
                        inspectorTerminalView
                    case .research:
                        inspectorResearchView
                    }
                }
                .padding(14)
            }
        }
        .background(QuorumTheme.surfaceElevated(scheme).opacity(0.4))
    }

    private var inspectorTasksView: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Execution Checklist")
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(QuorumTheme.inkPrimary(scheme))
            if let nodes = store.selectedTaskDetail?.nodes {
                ForEach(nodes) { node in
                    HStack(spacing: 8) {
                        Image(systemName: nodeStateIcon(node.state))
                            .font(.system(size: 12))
                            .foregroundStyle(nodeStateColor(node.state))
                        VStack(alignment: .leading, spacing: 2) {
                            Text(node.nodeId)
                                .font(.system(size: 12, weight: .semibold, design: .monospaced))
                                .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                            HStack(spacing: 6) {
                                if let agent = node.agentId {
                                    Text(QuorumTheme.agentDisplayName(agent))
                                        .font(.system(size: 11))
                                        .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                                }
                                if let maxIter = node.maxIterations {
                                    Text("iter \(node.iteration)/\(maxIter)")
                                        .font(.system(size: 10.5, design: .monospaced))
                                        .foregroundStyle(QuorumTheme.inkTertiary(scheme))
                                }
                            }
                        }
                        Spacer()
                        Text(node.state.rawValue)
                            .font(.system(size: 10.5, weight: .medium))
                            .foregroundStyle(nodeStateColor(node.state))
                    }
                    .padding(9)
                    .background(QuorumTheme.surfaceElevated(scheme), in: RoundedRectangle(cornerRadius: 9))
                    .overlay(RoundedRectangle(cornerRadius: 9).stroke(QuorumTheme.rimBorder(scheme), lineWidth: 0.75))
                }
            }
        }
    }

    private var inspectorTerminalView: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Label("Workspace PTY Stream", systemImage: "terminal")
                    .font(.system(size: 12.5, weight: .semibold))
                Spacer()
                Text("quorumd :47200")
                    .font(.system(size: 11, design: .monospaced))
                    .foregroundStyle(QuorumTheme.inkTertiary(scheme))
            }
            let logText = store.terminalScrollback.values.first ?? "$ quorumd serve\n[ok] HTTP/WS listening on 127.0.0.1:47200\n[ok] MCP Hub ready (stdio + bridge)\n[ok] Write lock acquired by codex (code_review_loop)\n$ npm run typecheck && npm test\n  waiting for approval apr_demo_1..."
            Text(logText)
                .font(.system(size: 11.5, design: .monospaced))
                .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                .textSelection(.enabled)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(10)
                .background(QuorumTheme.canvas(scheme), in: RoundedRectangle(cornerRadius: 8))
                .overlay(RoundedRectangle(cornerRadius: 8).stroke(QuorumTheme.rimBorder(scheme), lineWidth: 0.75))
        }
    }

    private var inspectorResearchView: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Research & GPU Experiments")
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(QuorumTheme.inkPrimary(scheme))
            Text("MCP research tools (`quorum_search_papers`, `quorum_run_experiment`) bind arXiv literature, SSH GPU runs, seeds, and commit SHAs into reproducible snapshots.")
                .font(.system(size: 12))
                .foregroundStyle(QuorumTheme.inkSecondary(scheme))
            VStack(alignment: .leading, spacing: 6) {
                Label("arXiv / Semantic Scholar MCP", systemImage: "book.closed")
                    .font(.system(size: 12, weight: .medium))
                Label("SSH / Remote GPU Runner", systemImage: "server.rack")
                    .font(.system(size: 12, weight: .medium))
                Label("Reproducible Commit + Seed Lock", systemImage: "checkmark.seal")
                    .font(.system(size: 12, weight: .medium))
            }
            .foregroundStyle(QuorumTheme.inkPrimary(scheme))
            .padding(10)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(QuorumTheme.surfaceElevated(scheme), in: RoundedRectangle(cornerRadius: 10))
            .overlay(RoundedRectangle(cornerRadius: 10).stroke(QuorumTheme.rimBorder(scheme), lineWidth: 0.75))
        }
    }

    private func nodeStateColor(_ state: NodeState) -> Color {
        switch state {
        case .succeeded: QuorumTheme.severityColor(.green, scheme: scheme)
        case .running: QuorumTheme.accent(scheme)
        case .waitingApproval, .paused: QuorumTheme.severityColor(.yellow, scheme: scheme)
        case .failed: QuorumTheme.severityColor(.red, scheme: scheme)
        default: QuorumTheme.inkTertiary(scheme)
        }
    }

    private func nodeStateIcon(_ state: NodeState) -> String {
        switch state {
        case .succeeded: "checkmark.circle.fill"
        case .running: "play.circle.fill"
        case .waitingApproval: "hand.raised.circle.fill"
        case .paused: "pause.circle.fill"
        case .failed: "xmark.circle.fill"
        default: "circle.dashed"
        }
    }
}
