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
    public var hoveredAccountId: String?
    public var collapseTask: Task<Void, Never>?
    public init() {}
}

public struct FloatingHUDView: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency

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

        Group {
            if isVerticalEdge {
                simpleEdgeRail(glowColor: glowColor)
            } else {
                notchAndExpandedCard(glowColor: glowColor)
            }
        }
        .background {
            if reduceTransparency {
                RoundedRectangle(cornerRadius: hudState.isExpanded ? 18 : 16)
                    .fill(QuorumTheme.surfaceElevated(scheme))
            } else {
                RoundedRectangle(cornerRadius: hudState.isExpanded ? 18 : 16)
                    .fill(.regularMaterial)
            }
        }
        .overlay(
            RoundedRectangle(cornerRadius: hudState.isExpanded ? 18 : 16)
                .stroke(glowColor.opacity(hudState.breathePhase ? 0.85 : 0.35), lineWidth: hudState.isExpanded ? 1.2 : 1.5)
        )
        .onHover { hovering in
            hudState.collapseTask?.cancel()
            if hovering && !hudState.isExpanded {
                setExpanded(true)
            } else if !hovering && hudState.isExpanded && store.pendingApprovals.isEmpty {
                // 260ms grace hysteresis prevents accidental flicker-collapse
                hudState.collapseTask = Task {
                    try? await Task.sleep(for: .milliseconds(260))
                    guard !Task.isCancelled else { return }
                    setExpanded(false)
                }
            }
        }
        .onAppear {
            guard !reduceMotion else { return }
            withAnimation(.easeInOut(duration: 1.6).repeatForever(autoreverses: true)) {
                hudState.breathePhase = true
            }
        }
        .onChange(of: store.pendingApprovals.count) { _, newCount in
            if newCount > 0 && !hudState.isExpanded {
                setExpanded(true)
            }
        }
    }

    // MARK: - Simple Edge Mode (agent-hud-open inspired vertical quota rings)

    private func simpleEdgeRail(glowColor: Color) -> some View {
        VStack(spacing: 10) {
            ForEach(store.quotaOverview.items.prefix(4)) { snap in
                Button {
                    setExpanded(true)
                } label: {
                    QuotaRingGauge(
                        snapshot: snap,
                        size: 34,
                        lineWidth: 3.2,
                        centerSymbol: symbolForProvider(snap.provider)
                    )
                }
                .buttonStyle(QuorumPressButtonStyle())
                .help("\(snap.label): \(Int((snap.usedPercent ?? 0).rounded()))%")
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

    // MARK: - Notch Mode + Expanded Control Card

    private func notchAndExpandedCard(glowColor: Color) -> some View {
        let waitingCount = store.pendingApprovals.count
        return VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) {
                HStack(spacing: 5) {
                    ForEach(store.quotaOverview.items.prefix(4)) { snap in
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
                        .padding(.horizontal, 6)
                        .padding(.vertical, 2)
                        .background(QuorumTheme.severityColor(.yellow, scheme: scheme).opacity(0.16), in: Capsule())
                } else if let maxPct = store.quotaOverview.overall.maxUsedPercent {
                    Text("\(Int(maxPct.rounded()))%")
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
                .buttonStyle(QuorumPressButtonStyle())
            }
            .padding(.horizontal, 12)
            .padding(.top, hudState.isExpanded ? 10 : 0)
            .frame(height: hudState.isExpanded ? nil : 36)

            if hudState.isExpanded {
                Divider().opacity(0.3)

                if let approval = store.pendingApprovals.first {
                    ApprovalActionBanner(approval: approval, compact: true) { decision in
                        Task { await store.resolveApproval(approval, decision: decision) }
                    }
                    .padding(.horizontal, 10)
                }

                VStack(alignment: .leading, spacing: 6) {
                    HStack {
                        Text(hudState.showBurnRate ? "Burn Rate" : "Quotas & Balances")
                            .font(.system(size: 11, weight: .semibold))
                            .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                        Spacer()
                        Button(hudState.showBurnRate ? "Show %" : "Burn Rate") {
                            withAnimation(QuorumTheme.uiSpring(reduceMotion: reduceMotion)) {
                                hudState.showBurnRate.toggle()
                            }
                        }
                        .font(.system(size: 10.5, weight: .medium))
                        .buttonStyle(QuorumPressButtonStyle())
                        .foregroundStyle(QuorumTheme.accent(scheme))
                    }

                    ForEach(store.quotaOverview.items) { snap in
                        QuotaBarRow(snapshot: snap, showBurnRate: hudState.showBurnRate)
                    }

                    TokenSparklineBars(
                        values: [14, 22, 18, 30, 42, 36, 51, 48, 62, 54, 46, 58],
                        tint: glowColor
                    )
                    .padding(.top, 2)
                }
                .padding(.horizontal, 12)

                HStack(spacing: 8) {
                    Button {
                        onCyclePlacement()
                    } label: {
                        Label(placementMode().rawValue, systemImage: "rectangle.inset.topleft.filled")
                            .font(.system(size: 11, weight: .medium))
                    }
                    .buttonStyle(.bordered)
                    .controlSize(.small)

                    Spacer()

                    Button {
                        onJumpToWorkbench()
                    } label: {
                        Label("Return to Session", systemImage: "arrow.up.forward.app")
                            .font(.system(size: 11, weight: .semibold))
                    }
                    .buttonStyle(.borderedProminent)
                    .controlSize(.small)
                }
                .padding(.horizontal, 12)
                .padding(.bottom, 12)
            }
        }
    }

    private func symbolForProvider(_ provider: Provider) -> String {
        switch provider {
        case .openai: "chevron.left.forwardslash.chevron.right"
        case .anthropic: "brain.head.profile"
        case .google: "sparkles"
        case .deepseek: "magnifyingglass.circle"
        default: "cpu"
        }
    }

    private func setExpanded(_ next: Bool) {
        withAnimation(QuorumTheme.hudMorphSpring(reduceMotion: reduceMotion)) {
            hudState.isExpanded = next
        }
        onToggleExpansion(next)
    }
}
