import Observation
import QuorumKit
import QuorumUI
import SwiftUI

@MainActor
@Observable
public final class FloatingHUDState {
    public var isExpanded: Bool = false
    public var showBurnRate: Bool = false
    public var breathePhase: Bool = false
    public var collapseTask: Task<Void, Never>?
    public init() {}
}

/// Floating macOS 26 Liquid Glass HUD (`Notch` pill ↔ `Left/Right Edge` rail ↔ Expanded Multi-AI Quota & Approval Card)
/// powered by Apple's official `GlassEffectContainer`, `glassEffect(_:in:)`, and `glassEffectID(_:in:)`.
public struct FloatingHUDView: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Namespace private var hudNamespace

    @Bindable public var store: QuorumAppStore
    public let hudState: FloatingHUDState
    public let placementMode: () -> HUDPlacementMode
    public let onToggleExpansion: (Bool) -> Void
    public let onCyclePlacement: () -> Void
    public let onJumpToWorkbench: () -> Void

    public init(
        store: QuorumAppStore,
        hudState: FloatingHUDState = FloatingHUDState(),
        placementMode: @escaping () -> HUDPlacementMode,
        onToggleExpansion: @escaping (Bool) -> Void,
        onCyclePlacement: @escaping () -> Void,
        onJumpToWorkbench: @escaping () -> Void
    ) {
        self.store = store
        self.hudState = hudState
        self.placementMode = placementMode
        self.onToggleExpansion = onToggleExpansion
        self.onCyclePlacement = onCyclePlacement
        self.onJumpToWorkbench = onJumpToWorkbench
    }

    public var body: some View {
        let glowColor = QuorumTheme.severityColor(store.overallSeverity, scheme: scheme)
        let isVerticalEdge = (placementMode() != .notch) && !hudState.isExpanded

        GlassEffectContainer(spacing: 12) {
            Group {
                if isVerticalEdge {
                    simpleEdgeRail(glowColor: glowColor)
                        .quorumGlass(.regular, in: Capsule(), interactive: true)
                        .glassEffectID("quorum-hud-surface", in: hudNamespace)
                        .glassEffectTransition(.matchedGeometry)
                } else {
                    notchAndExpandedCard(glowColor: glowColor)
                        .quorumGlassCard(
                            store.pendingApprovals.isEmpty ? .regular : .tinted(QuorumTheme.severityColor(.yellow, scheme: scheme)),
                            cornerRadius: hudState.isExpanded ? 22 : 19,
                            interactive: !hudState.isExpanded
                        )
                        .glassEffectID("quorum-hud-surface", in: hudNamespace)
                        .glassEffectTransition(.matchedGeometry)
                }
            }
            .overlay {
                if isVerticalEdge {
                    Capsule()
                        .stroke(glowColor.opacity(hudState.breathePhase ? 0.65 : 0.25), lineWidth: 1.2)
                } else {
                    RoundedRectangle(cornerRadius: hudState.isExpanded ? 22 : 19, style: .continuous)
                        .stroke(glowColor.opacity(hudState.breathePhase ? 0.65 : 0.24), lineWidth: hudState.isExpanded ? 1.0 : 1.3)
                }
            }
        }
        .padding(4)
        .onHover { hovering in
            hudState.collapseTask?.cancel()
            if hovering && !hudState.isExpanded {
                setExpanded(true)
            } else if !hovering && hudState.isExpanded && store.pendingApprovals.isEmpty {
                hudState.collapseTask = Task {
                    try? await Task.sleep(for: .milliseconds(280))
                    guard !Task.isCancelled else { return }
                    setExpanded(false)
                }
            }
        }
        .onAppear {
            guard !reduceMotion else { return }
            withAnimation(.easeInOut(duration: 1.8).repeatForever(autoreverses: true)) {
                hudState.breathePhase = true
            }
        }
        .onChange(of: store.pendingApprovals.count) { _, newCount in
            if newCount > 0 && !hudState.isExpanded {
                setExpanded(true)
            }
        }
    }

    // MARK: - Vertical Edge Rail (Liquid Glass Capsule with Multi-AI Rings)

    private func simpleEdgeRail(glowColor: Color) -> some View {
        VStack(spacing: 10) {
            ForEach(store.quotaOverview.items.prefix(4)) { snap in
                Button {
                    store.selectedQuotaAccountId = snap.accountId
                    setExpanded(true)
                } label: {
                    QuotaRingGauge(
                        snapshot: snap,
                        size: 36,
                        lineWidth: 3.2,
                        centerSymbol: QuorumTheme.providerSymbol(snap.provider),
                        showRemaining: store.quotaDisplayRemaining
                    )
                }
                .buttonStyle(QuorumPressButtonStyle())
                .help("\(snap.label): \(Int((snap.remainingPercent ?? 0).rounded()))% left")
            }

            if !store.pendingApprovals.isEmpty {
                Circle()
                    .fill(QuorumTheme.severityColor(.yellow, scheme: scheme))
                    .frame(width: 24, height: 24)
                    .overlay(
                        Text("\(store.pendingApprovals.count)")
                            .font(.system(size: 11, weight: .bold, design: .rounded))
                            .foregroundStyle(.black)
                    )
            }
        }
        .padding(.vertical, 12)
        .padding(.horizontal, 10)
    }

    // MARK: - Notch Pill & Expanded CodexBar Multi-AI Liquid Glass Card

    private func notchAndExpandedCard(glowColor: Color) -> some View {
        let waitingCount = store.pendingApprovals.count
        return VStack(alignment: .leading, spacing: 10) {
            // Top Notch Pill Bar
            HStack(spacing: 10) {
                HStack(spacing: 5) {
                    ForEach(store.quotaOverview.items.prefix(5)) { snap in
                        Circle()
                            .fill(QuorumTheme.severityColor(snap.severity, scheme: scheme))
                            .frame(width: 7, height: 7)
                    }
                }
                Text("Quorum")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(QuorumTheme.inkPrimary(scheme))

                Spacer(minLength: 4)

                if waitingCount > 0 {
                    Text("\(waitingCount) wait")
                        .font(.system(size: 10.5, weight: .semibold, design: .rounded))
                        .foregroundStyle(QuorumTheme.severityColor(.yellow, scheme: scheme))
                        .padding(.horizontal, 7)
                        .padding(.vertical, 2)
                        .background(QuorumTheme.severityColor(.yellow, scheme: scheme).opacity(0.18), in: Capsule())
                } else if let maxPct = store.quotaOverview.overall.maxUsedPercent {
                    let value = store.quotaDisplayRemaining ? max(0, 100 - maxPct) : maxPct
                    Text("\(Int(value.rounded()))% \(store.quotaDisplayRemaining ? "left" : "used")")
                        .font(.system(size: 11, weight: .semibold, design: .rounded))
                        .monospacedDigit()
                        .foregroundStyle(glowColor)
                }

                Button {
                    setExpanded(!hudState.isExpanded)
                } label: {
                    Image(systemName: hudState.isExpanded ? "chevron.up" : "chevron.down")
                        .font(.system(size: 10, weight: .semibold))
                        .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                }
                .buttonStyle(.plain)
            }
            .padding(.horizontal, 14)
            .padding(.top, hudState.isExpanded ? 11 : 0)
            .frame(height: hudState.isExpanded ? nil : 34)

            if hudState.isExpanded {
                Divider().opacity(0.28)

                ScrollView {
                    VStack(alignment: .leading, spacing: 10) {
                        if let approval = store.pendingApprovals.first {
                            ApprovalActionBanner(approval: approval, compact: true) { decision in
                                Task { await store.resolveApproval(approval, decision: decision) }
                            }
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
                                    compact: true
                                ) {
                                    Task { await store.refreshMultiAIQuotas() }
                                }
                            }
                        }
                    }
                    .padding(.horizontal, 12)
                }
                .quorumScrollEdgeRefraction()

                GlassEffectContainer(spacing: 8) {
                    HStack(spacing: 8) {
                        Button {
                            onCyclePlacement()
                        } label: {
                            Label(placementMode().rawValue, systemImage: "rectangle.inset.topleft.filled")
                                .font(.system(size: 11, weight: .medium))
                        }
                        .buttonStyle(.glass)
                        .controlSize(.small)

                        Spacer()

                        Button {
                            onJumpToWorkbench()
                        } label: {
                            Label("Workbench", systemImage: "arrow.up.forward.app")
                                .font(.system(size: 11, weight: .semibold))
                        }
                        .buttonStyle(.glassProminent)
                        .controlSize(.small)
                    }
                }
                .padding(.horizontal, 12)
                .padding(.bottom, 12)
            }
        }
    }

    private func setExpanded(_ next: Bool) {
        withAnimation(QuorumTheme.hudMorphSpring(reduceMotion: reduceMotion)) {
            hudState.isExpanded = next
        }
        onToggleExpansion(next)
    }
}
