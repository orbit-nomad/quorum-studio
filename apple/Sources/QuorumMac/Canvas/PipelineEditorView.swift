import Observation
import QuorumKit
import QuorumUI
import SwiftUI

@MainActor
@Observable
public final class PipelineEditorState {
    public var selectedNodeId: String?
    public init() {}
}

public struct PipelineEditorView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.colorScheme) private var scheme
    @Bindable public var store: QuorumAppStore
    @Bindable public var editorState: PipelineEditorState

    public init(store: QuorumAppStore, editorState: PipelineEditorState = PipelineEditorState()) {
        self.store = store
        self.editorState = editorState
    }

    public var body: some View {
        VStack(spacing: 0) {
            // Header
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Custom Agent Orchestration Center")
                        .font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                    Text("Reorder, customize role/model bindings, or delete any AI node with live DAG dependency validation.")
                        .font(.system(size: 12))
                        .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                }
                Spacer()
                Button("Done") { dismiss() }
                    .buttonStyle(.borderedProminent)
            }
            .padding(16)

            Divider().opacity(0.4)

            if let doc = store.activeWorkflowDoc {
                HSplitView {
                    // Node List & Topology
                    List(doc.definition.nodes, selection: $editorState.selectedNodeId) { node in
                        HStack(spacing: 10) {
                            Image(systemName: QuorumTheme.agentSymbol(node.primaryAgentAlias))
                                .foregroundStyle(QuorumTheme.agentColor(node.primaryAgentAlias, scheme: scheme))
                                .frame(width: 20)
                            VStack(alignment: .leading, spacing: 3) {
                                Text(node.displayTitle)
                                    .font(.system(size: 13, weight: .semibold))
                                HStack(spacing: 6) {
                                    Text(node.id)
                                        .font(.system(size: 11, design: .monospaced))
                                        .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                                    if !node.needs.isEmpty {
                                        Text("← \(node.needs.joined(separator: ", "))")
                                            .font(.system(size: 10.5, design: .monospaced))
                                            .foregroundStyle(QuorumTheme.inkTertiary(scheme))
                                            .lineLimit(1)
                                    }
                                }
                            }
                            Spacer()
                            Button(role: .destructive) {
                                editorState.selectedNodeId = node.id
                                Task { await store.previewDeleteWorkflowNode(nodeId: node.id) }
                            } label: {
                                Image(systemName: "trash")
                                    .font(.system(size: 12))
                            }
                            .buttonStyle(.plain)
                            .foregroundStyle(QuorumTheme.severityColor(.red, scheme: scheme))
                            .help("Preview deleting this node and rewiring dependencies")
                        }
                        .padding(.vertical, 4)
                    }
                    .frame(minWidth: 320)

                    // Right Details + Deletion Preview
                    ScrollView {
                        VStack(alignment: .leading, spacing: 14) {
                            if let plan = store.activeDeletionPlan {
                                deletionPreviewCard(plan)
                            }

                            VStack(alignment: .leading, spacing: 8) {
                                Text("Agent Role Bindings")
                                    .font(.system(size: 13.5, weight: .semibold))
                                ForEach(Array(doc.definition.agents.keys.sorted()), id: \.self) { alias in
                                    if let binding = doc.definition.agents[alias] {
                                        HStack {
                                            AgentBadgePill(agentId: alias, model: binding.model)
                                            Spacer()
                                            Text("effort: \(binding.reasoningEffort?.rawValue ?? "default")")
                                                .font(.system(size: 11, design: .monospaced))
                                                .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                                        }
                                        .padding(8)
                                        .background(QuorumTheme.surfaceElevated(scheme), in: RoundedRectangle(cornerRadius: 8))
                                    }
                                }
                            }

                            VStack(alignment: .leading, spacing: 6) {
                                Text("Guardrail Policy")
                                    .font(.system(size: 13.5, weight: .semibold))
                                Toggle("Hard-pause all work when any Agent exhausts quota", isOn: $store.strictPauseOnQuotaExhausted)
                                    .font(.system(size: 12.5))
                                Text("When enabled, Quorum creates a Git checkpoint and pauses the pipeline instead of silently downgrading models.")
                                    .font(.system(size: 11.5))
                                    .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                            }
                            .padding(12)
                            .background(QuorumTheme.surfaceElevated(scheme), in: RoundedRectangle(cornerRadius: 10))
                        }
                        .padding(16)
                    }
                    .frame(minWidth: 360)
                }
            }
        }
        .background(QuorumTheme.canvas(scheme))
    }

    private func deletionPreviewCard(_ plan: NodeDeletionPlan) -> some View {
        let valid = plan.validation.valid
        let tint = QuorumTheme.severityColor(valid ? .yellow : .red, scheme: scheme)
        return VStack(alignment: .leading, spacing: 10) {
            HStack {
                Image(systemName: valid ? "arrow.triangle.branch" : "exclamationmark.triangle.fill")
                    .foregroundStyle(tint)
                Text("Delete Node Preview: `\(plan.nodeId)`")
                    .font(.system(size: 13.5, weight: .semibold))
                Spacer()
                Text(valid ? "DAG Valid After Rewire" : "Dependency Conflict")
                    .font(.system(size: 11, weight: .semibold))
                    .foregroundStyle(tint)
            }

            if !plan.removedEdges.isEmpty {
                Text("Removed edges: " + plan.removedEdges.map { "\($0.from)→\($0.to)" }.joined(separator: ", "))
                    .font(.system(size: 11.5, design: .monospaced))
                    .foregroundStyle(QuorumTheme.inkSecondary(scheme))
            }
            if !plan.suggestedEdges.isEmpty {
                Text("Auto-rewired edges: " + plan.suggestedEdges.map { "\($0.from)→\($0.to)" }.joined(separator: ", "))
                    .font(.system(size: 11.5, design: .monospaced))
                    .foregroundStyle(QuorumTheme.severityColor(.green, scheme: scheme))
            }

            HStack {
                Button("Cancel") {
                    store.activeDeletionPlan = nil
                }
                .buttonStyle(.bordered)
                Spacer()
                Button("Confirm Delete & Rewire", role: .destructive) {
                    Task { await store.confirmDeleteWorkflowNode(nodeId: plan.nodeId) }
                }
                .buttonStyle(.borderedProminent)
                .tint(tint)
                .disabled(!valid)
            }
        }
        .padding(12)
        .background(tint.opacity(0.08), in: RoundedRectangle(cornerRadius: 12))
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(tint.opacity(0.45), lineWidth: 1))
    }
}
