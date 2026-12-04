import Observation
import QuorumKit
import QuorumUI
import SwiftUI

public enum InspectorTab: String, CaseIterable, Identifiable {
    case tasks = "Tasks"
    case quotas = "Quotas"
    case changes = "Changes"
    case terminal = "Terminal"
    case research = "Research"
    public var id: String { rawValue }

    public var symbol: String {
        switch self {
        case .tasks: "checklist"
        case .quotas: "gauge.with.dots.needle.67percent"
        case .changes: "doc.badge.gearshape"
        case .terminal: "terminal"
        case .research: "book.closed"
        }
    }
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
    public var searchQuery: String = ""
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

/// Primary macOS 26 workbench built on native `NavigationSplitView`, `.inspector(isPresented:)`,
/// `.searchable`, `ToolbarSpacer`, `GlassEffectContainer`, and Apple Liquid Glass materials.
public struct MainWorkbenchView: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Namespace private var pipelineNamespace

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
                .navigationSplitViewColumnWidth(min: 256, ideal: 282, max: 326)
        } detail: {
            centerStage
                .frame(minWidth: 520, maxWidth: .infinity, maxHeight: .infinity)
                .background(QuorumAmbientBackdrop())
        }
        .inspector(isPresented: $ui.showInspector) {
            rightInspector
                .inspectorColumnWidth(min: 312, ideal: 364, max: 460)
        }
        .searchable(text: $ui.searchQuery, placement: .toolbar, prompt: "Filter sessions, pipelines, or providers…")
        .toolbar {
            ToolbarItem(placement: .navigation) {
                Picker("Execution Mode", selection: $store.selectedMode) {
                    Text("Single").tag(WorkflowMode.single)
                    Text("Serial").tag(WorkflowMode.serialShared)
                    Text("Parallel").tag(WorkflowMode.parallelWorktree)
                }
                .pickerStyle(.segmented)
                .frame(width: 224)
            }

            ToolbarSpacer(.flexible)

            ToolbarItemGroup(placement: .primaryAction) {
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
                    Label("Quotas & Accounts", systemImage: "gauge.with.dots.needle.67percent")
                }
                .help("Multi-AI Quotas (CodexBar), Accounts & Sync")

                Button(action: onToggleHUD) {
                    Label("Floating HUD", systemImage: "macwindow.on.rectangle")
                }
                .help("Toggle Notch / Edge Quota HUD (⌘⇧H)")
            }

            ToolbarSpacer(.fixed)

            ToolbarItem(placement: .primaryAction) {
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
            .frame(width: 580, height: 440)
        }
        .sheet(isPresented: $ui.showPipelineEditor) {
            PipelineEditorView(store: store)
                .frame(minWidth: 780, minHeight: 560)
        }
        .sheet(isPresented: $ui.showAccountsSheet) {
            AccountsAndSyncSheet(store: store)
                .frame(minWidth: 820, minHeight: 620)
        }
        .sheet(isPresented: $ui.showCommandPalette) {
            CommandPaletteView(
                store: store,
                onOpenPipeline: { ui.showPipelineEditor = true },
                onOpenAccounts: { ui.showAccountsSheet = true },
                onToggleHUD: onToggleHUD
            )
            .frame(width: 540, height: 400)
        }
        .overlay(alignment: .bottom) {
            if let toast = ui.toastMessage {
                QuorumToastPill(message: toast)
                    .padding(.bottom, 86)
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

    // MARK: - Left Sidebar (Native macOS 26 Liquid Glass Sidebar + CodexBar Live Quota Dock)

    private var leftRail: some View {
        VStack(spacing: 0) {
            // Daemon Connection Status Pill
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
                    Task {
                        await store.connect()
                        await store.refreshMultiAIQuotas()
                    }
                } label: {
                    Image(systemName: "arrow.clockwise")
                        .font(.system(size: 11, weight: .semibold))
                }
                .buttonStyle(.glass)
                .controlSize(.mini)
                .help("Reconnect & Refresh Multi-AI Quotas")
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 10)

            // Native Sidebar List
            List {
                if store.selectedMode == .single {
                    Section("Single-Agent Sessions") {
                        ForEach(filteredSessions) { session in
                            let selected = store.selectedSessionId == session.id
                            Button {
                                store.selectedSessionId = session.id
                            } label: {
                                VStack(alignment: .leading, spacing: 5) {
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
                                .padding(.vertical, 4)
                                .padding(.horizontal, 4)
                                .background(
                                    selected ? QuorumTheme.accent(scheme).opacity(0.12) : .clear,
                                    in: RoundedRectangle(cornerRadius: 10, style: .continuous)
                                )
                            }
                            .buttonStyle(.plain)
                        }
                    }
                } else {
                    Section(store.selectedMode == .serialShared ? "Serial · Shared Workspace" : "Parallel · Git Worktrees") {
                        ForEach(filteredTasks) { task in
                            let selected = store.selectedTaskId == task.id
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
                                .padding(.vertical, 5)
                                .padding(.horizontal, 4)
                                .background(
                                    selected ? QuorumTheme.accent(scheme).opacity(0.12) : .clear,
                                    in: RoundedRectangle(cornerRadius: 10, style: .continuous)
                                )
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }

                Section("Workspaces") {
                    ForEach(store.workspaces) { ws in
                        HStack(spacing: 7) {
                            Image(systemName: ws.kind == .worktree ? "arrow.triangle.branch" : "folder")
                                .font(.system(size: 11.5))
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
            .quorumScrollEdgeRefraction()

            // Floating Liquid Glass Multi-AI Quota Dock (CodexBar-Inspired)
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 6) {
                    Label("Multi-AI Quotas", systemImage: "gauge.with.dots.needle.67percent")
                        .font(.system(size: 11.5, weight: .semibold))
                        .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                    Spacer()
                    Button(store.quotaDisplayRemaining ? "Left" : "Used") {
                        withAnimation(QuorumTheme.uiSpring(reduceMotion: reduceMotion)) {
                            store.quotaDisplayRemaining.toggle()
                        }
                    }
                    .font(.system(size: 10, weight: .semibold))
                    .buttonStyle(.glass)
                    .controlSize(.mini)

                    Button {
                        ui.inspectorTab = .quotas
                        ui.showInspector = true
                    } label: {
                        Image(systemName: "arrow.up.right.square")
                            .font(.system(size: 10.5))
                    }
                    .buttonStyle(.glass)
                    .controlSize(.mini)
                    .help("Open Multi-AI Quota Inspector")
                }

                ForEach(store.quotaOverview.items.prefix(5)) { snap in
                    Button {
                        store.selectedQuotaAccountId = snap.accountId
                        ui.inspectorTab = .quotas
                        withAnimation(QuorumTheme.uiSpring(reduceMotion: reduceMotion)) {
                            ui.showInspector = true
                        }
                    } label: {
                        QuotaBarRow(
                            snapshot: snap,
                            showBurnRate: ui.showBurnRatesInDock,
                            showRemaining: store.quotaDisplayRemaining
                        )
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(12)
            .quorumGlassCard(.regular, cornerRadius: 16)
            .padding(10)
        }
    }

    private var filteredTasks: [TaskSummary] {
        let modeMatches = store.tasks.filter { $0.mode == store.selectedMode }
        let base = modeMatches.isEmpty ? store.tasks : modeMatches
        let q = ui.searchQuery.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !q.isEmpty else { return base }
        return base.filter { $0.title.localizedCaseInsensitiveContains(q) || $0.workflowId.localizedCaseInsensitiveContains(q) }
    }

    private var filteredSessions: [SessionSummary] {
        let q = ui.searchQuery.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !q.isEmpty else { return store.sessions }
        return store.sessions.filter { $0.title.localizedCaseInsensitiveContains(q) || $0.agentId.localizedCaseInsensitiveContains(q) }
    }

    // MARK: - Center Stage (Content Behind Floating Liquid Glass Chrome)

    private var centerStage: some View {
        ZStack(alignment: .bottom) {
            VStack(spacing: 0) {
                modeStatusBar

                if store.selectedMode != .single, let doc = store.activeWorkflowDoc {
                    pipelineStrip(doc: doc)
                }

                if let alert = store.activeQuotaPauseAlert {
                    QuotaPausedCard(alert: alert) {
                        store.activeQuotaPauseAlert = nil
                        Task { await store.togglePauseActiveTask() }
                    }
                    .padding(.horizontal, 16)
                    .padding(.top, 10)
                }

                // Conversation & Execution Stream
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 14) {
                        if let task = store.activeTask, store.selectedMode != .single {
                            HStack(alignment: .center, spacing: 10) {
                                VStack(alignment: .leading, spacing: 3) {
                                    Text(task.title)
                                        .font(.system(size: 18, weight: .semibold))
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
                            .padding(14)
                            .background(QuorumTheme.surfaceElevated(scheme).opacity(0.85), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                        }
                    }
                    .padding(.horizontal, 20)
                    .padding(.top, 16)
                    .padding(.bottom, store.pendingApprovals.isEmpty ? 96 : 210)
                }
                .quorumScrollEdgeRefraction()
            }

            // Floating Liquid Glass Bottom Dock (Approval Banner + Composer)
            VStack(spacing: 10) {
                if let approval = store.pendingApprovals.first {
                    ApprovalActionBanner(approval: approval) { decision in
                        Task { await store.resolveApproval(approval, decision: decision) }
                    }
                }
                composerBar
            }
            .padding(.horizontal, 18)
            .padding(.bottom, 16)
        }
    }

    private var modeStatusBar: some View {
        GlassEffectContainer(spacing: 10) {
            HStack(spacing: 10) {
                if let ws = store.workspaces.first(where: { $0.id == store.selectedWorkspaceId }) {
                    Label(ws.name, systemImage: ws.kind == .worktree ? "arrow.triangle.branch" : "folder.fill")
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                        .padding(.horizontal, 10)
                        .padding(.vertical, 5)
                        .quorumGlass(.regular, in: Capsule())

                    if ws.lock.held {
                        let yellow = QuorumTheme.severityColor(.yellow, scheme: scheme)
                        HStack(spacing: 4) {
                            Image(systemName: "lock.fill")
                                .font(.system(size: 10))
                            Text("Write Lock: \(QuorumTheme.agentDisplayName(ws.lock.holder?.agentId))")
                                .font(.system(size: 11, weight: .semibold))
                        }
                        .foregroundStyle(yellow)
                        .padding(.horizontal, 10)
                        .padding(.vertical, 5)
                        .quorumGlass(.tinted(yellow), in: Capsule())
                    }
                }

                if let ckpt = store.selectedTaskDetail?.latestCheckpointId {
                    Label(String(ckpt.prefix(14)), systemImage: "flag.checkered")
                        .font(.system(size: 11, design: .monospaced))
                        .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                        .padding(.horizontal, 9)
                        .padding(.vertical, 5)
                        .quorumGlass(.clear, in: Capsule())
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
                    .buttonStyle(.glass)
                    .controlSize(.small)
                }
            }
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 10)
    }

    private func pipelineStrip(doc: WorkflowDocument) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            ScrollView(.horizontal, showsIndicators: false) {
                GlassEffectContainer(spacing: 8) {
                    HStack(spacing: 8) {
                        ForEach(Array(doc.definition.nodes.enumerated()), id: \.element.id) { idx, node in
                            let run = store.selectedTaskDetail?.nodes.first(where: { $0.nodeId == node.id })
                            let state = run?.state ?? .pending
                            let accent = nodeStateColor(state)
                            let isSelected = ui.inspectedPipelineNodeId == node.id

                            Button {
                                withAnimation(QuorumTheme.liquidMorphSpring(reduceMotion: reduceMotion)) {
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
                                .padding(.horizontal, 11)
                                .padding(.vertical, 7)
                                .quorumGlass(
                                    (isSelected || state == .running || state == .waitingApproval) ? .tinted(accent) : .regular,
                                    in: RoundedRectangle(cornerRadius: 12, style: .continuous),
                                    interactive: true
                                )
                                .glassEffectID(node.id, in: pipelineNamespace)
                                .glassEffectTransition(.matchedGeometry)
                            }
                            .buttonStyle(.plain)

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
                        .buttonStyle(.glass)
                        .controlSize(.small)
                    }
                    .padding(.horizontal, 18)
                    .padding(.vertical, 4)
                }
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
                    .buttonStyle(.glass)
                    .controlSize(.mini)
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 9)
                .quorumGlassCard(.regular, cornerRadius: 14)
                .padding(.horizontal, 18)
                .transition(.opacity.combined(with: .move(edge: .top)))
            }
        }
        .padding(.bottom, 4)
    }

    private var currentMessages: [Message] {
        guard let sid = store.activeSession?.id else { return [] }
        return store.messagesBySession[sid] ?? []
    }

    private func messageBubble(_ msg: Message) -> some View {
        VStack(alignment: .leading, spacing: 7) {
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
                        .lineSpacing(3)
                        .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                        .textSelection(.enabled)
                case .reasoning(let thought):
                    Text(thought)
                        .font(.system(size: 12, design: .monospaced))
                        .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                        .padding(9)
                        .background(QuorumTheme.surfaceSubtle(scheme).opacity(0.75), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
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
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            msg.role == .user
                ? QuorumTheme.accent(scheme).opacity(scheme == .dark ? 0.14 : 0.08)
                : QuorumTheme.surfaceElevated(scheme).opacity(scheme == .dark ? 0.82 : 0.92),
            in: RoundedRectangle(cornerRadius: 14, style: .continuous)
        )
        .overlay(
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .stroke(QuorumTheme.rimBorder(scheme), lineWidth: 0.75)
        )
    }

    private var composerBar: some View {
        GlassEffectContainer(spacing: 10) {
            HStack(spacing: 10) {
                Picker("Target Agent", selection: $ui.selectedTargetAgent) {
                    ForEach(store.agents) { agent in
                        Text(agent.displayName).tag(agent.id)
                    }
                }
                .labelsHidden()
                .frame(width: 144)

                TextField("Send instruction, research question, or @agent steer…", text: $ui.composerText, axis: .vertical)
                    .textFieldStyle(.plain)
                    .font(.system(size: 13.5))
                    .lineLimit(1 ... 5)
                    .onSubmit { submitComposer() }

                Button(action: submitComposer) {
                    Image(systemName: "arrow.up")
                        .font(.system(size: 13, weight: .bold))
                        .frame(width: 24, height: 24)
                }
                .buttonStyle(.glassProminent)
                .clipShape(Circle())
                .disabled(ui.composerText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
            .quorumGlassCard(.regular, cornerRadius: 18)
        }
    }

    private func submitComposer() {
        let draft = ui.composerText
        ui.composerText = ""
        Task { await store.sendChatMessage(text: draft) }
    }

    // MARK: - Native Right Inspector (.inspector)

    private var rightInspector: some View {
        VStack(spacing: 0) {
            Picker("Inspector", selection: $ui.inspectorTab) {
                ForEach(InspectorTab.allCases) { tab in
                    Label(tab.rawValue, systemImage: tab.symbol)
                        .labelStyle(.titleOnly)
                        .tag(tab)
                }
            }
            .pickerStyle(.segmented)
            .labelsHidden()
            .padding(12)

            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    switch ui.inspectorTab {
                    case .tasks:
                        inspectorTasksView
                    case .quotas:
                        inspectorQuotasView
                    case .changes:
                        if let diff = store.activeDiff {
                            UnifiedDiffCard(diff: diff) { path in
                                ui.showToast("Requested revert for \(path)")
                            }
                        } else {
                            ContentUnavailableView("Clean Workspace", systemImage: "checkmark.circle", description: Text("No uncommitted workspace changes."))
                        }
                    case .terminal:
                        inspectorTerminalView
                    case .research:
                        inspectorResearchView
                    }
                }
                .padding(14)
            }
            .quorumScrollEdgeRefraction()
        }
    }

    private var inspectorQuotasView: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("Multi-AI Quotas")
                    .font(.system(size: 13.5, weight: .semibold))
                    .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                Spacer()
                Button {
                    Task { await store.refreshMultiAIQuotas() }
                } label: {
                    Label("Refresh", systemImage: "arrow.clockwise")
                        .font(.system(size: 11, weight: .medium))
                }
                .buttonStyle(.glass)
                .controlSize(.mini)
                .disabled(store.isRefreshingQuotas)
            }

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

                VStack(alignment: .leading, spacing: 6) {
                    Text("All Discovered Providers")
                        .font(.system(size: 11.5, weight: .semibold))
                        .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                    ForEach(store.quotaOverview.items) { snap in
                        Button {
                            withAnimation(QuorumTheme.liquidMorphSpring(reduceMotion: reduceMotion)) {
                                store.selectedQuotaAccountId = snap.accountId
                            }
                        } label: {
                            QuotaBarRow(snapshot: snap, showRemaining: store.quotaDisplayRemaining)
                                .padding(8)
                                .background(
                                    (store.selectedQuotaAccountId == snap.accountId
                                     ? QuorumTheme.providerColor(snap.provider, scheme: scheme).opacity(0.12)
                                     : QuorumTheme.surfaceElevated(scheme).opacity(0.6)),
                                    in: RoundedRectangle(cornerRadius: 10, style: .continuous)
                                )
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
        }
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
                    .padding(10)
                    .background(QuorumTheme.surfaceElevated(scheme).opacity(0.75), in: RoundedRectangle(cornerRadius: 11, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 11, style: .continuous).stroke(QuorumTheme.rimBorder(scheme), lineWidth: 0.75))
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
            let logText = store.terminalScrollback.values.first ?? "$ quorumd serve\n[ok] HTTP/WS listening on 127.0.0.1:47200\n[ok] CodexBar Multi-AI Quota Probes ready (Gemini · Codex · Claude · Antigravity · DeepSeek · Copilot)\n[ok] Write lock acquired by codex (code_review_loop)\n$ npm run typecheck && npm test\n  waiting for approval apr_demo_1..."
            Text(logText)
                .font(.system(size: 11.5, design: .monospaced))
                .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                .textSelection(.enabled)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(10)
                .background(QuorumTheme.canvas(scheme).opacity(0.85), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).stroke(QuorumTheme.rimBorder(scheme), lineWidth: 0.75))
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
            VStack(alignment: .leading, spacing: 7) {
                Label("arXiv / Semantic Scholar MCP", systemImage: "book.closed")
                    .font(.system(size: 12, weight: .medium))
                Label("SSH / Remote GPU Runner", systemImage: "server.rack")
                    .font(.system(size: 12, weight: .medium))
                Label("Reproducible Commit + Seed Lock", systemImage: "checkmark.seal")
                    .font(.system(size: 12, weight: .medium))
            }
            .foregroundStyle(QuorumTheme.inkPrimary(scheme))
            .padding(12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .quorumGlassCard(.regular, cornerRadius: 14)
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
        case .running: "bolt.circle.fill"
        case .waitingApproval: "hand.raised.circle.fill"
        case .paused: "pause.circle.fill"
        case .failed: "xmark.octagon.fill"
        default: "circle"
        }
    }
}
