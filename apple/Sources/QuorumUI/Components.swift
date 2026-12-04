import QuorumKit
import SwiftUI

// MARK: - Circular Quota Ring Gauge (Supports Percentage or Agent Symbol for Edge HUD)

public struct QuotaRingGauge: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    public let snapshot: QuotaSnapshot
    public let size: CGFloat
    public let lineWidth: CGFloat
    public let centerSymbol: String?

    public init(
        snapshot: QuotaSnapshot,
        size: CGFloat = 34,
        lineWidth: CGFloat = 3.5,
        centerSymbol: String? = nil
    ) {
        self.snapshot = snapshot
        self.size = size
        self.lineWidth = lineWidth
        self.centerSymbol = centerSymbol
    }

    public var body: some View {
        let ratio = min(max((snapshot.usedPercent ?? 0) / 100.0, 0), 1)
        let color = QuorumTheme.severityColor(snapshot.severity, scheme: scheme)
        ZStack {
            Circle()
                .stroke(color.opacity(0.18), lineWidth: lineWidth)
            Circle()
                .trim(from: 0, to: ratio)
                .stroke(color, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
                .rotationEffect(.degrees(-90))
                .animation(QuorumTheme.uiSpring(reduceMotion: reduceMotion), value: ratio)
            if let centerSymbol {
                Image(systemName: centerSymbol)
                    .font(.system(size: max(10, size * 0.34), weight: .semibold))
                    .foregroundStyle(QuorumTheme.inkPrimary(scheme))
            } else if let pct = snapshot.usedPercent {
                Text("\(Int(pct.rounded()))")
                    .font(.system(size: max(9, size * 0.28), weight: .semibold, design: .rounded))
                    .monospacedDigit()
                    .foregroundStyle(QuorumTheme.inkPrimary(scheme))
            } else {
                Text("—")
                    .font(.system(size: max(9, size * 0.28), weight: .medium, design: .rounded))
                    .foregroundStyle(QuorumTheme.inkSecondary(scheme))
            }
        }
        .frame(width: size, height: size)
        .accessibilityLabel("\(snapshot.label), \(Int((snapshot.usedPercent ?? 0).rounded())) percent used")
    }
}

// MARK: - Horizontal Quota Row (Sidebar, HUD & Accounts)

public struct QuotaBarRow: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    public let snapshot: QuotaSnapshot
    public let showBurnRate: Bool

    public init(snapshot: QuotaSnapshot, showBurnRate: Bool = false) {
        self.snapshot = snapshot
        self.showBurnRate = showBurnRate
    }

    public var body: some View {
        let color = QuorumTheme.severityColor(snapshot.severity, scheme: scheme)
        let pct = min(max(snapshot.usedPercent ?? 0, 0), 100)
        VStack(alignment: .leading, spacing: 5) {
            HStack(spacing: 6) {
                Circle()
                    .fill(color)
                    .frame(width: 7, height: 7)
                Text(snapshot.label)
                    .font(.system(size: 12, weight: .medium))
                    .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                    .lineLimit(1)
                Spacer(minLength: 4)
                if showBurnRate, let burn = snapshot.burnRate {
                    Text("\(Int(burn.tokensPerMin)) tok/m")
                        .font(.system(size: 11, weight: .semibold, design: .rounded))
                        .monospacedDigit()
                        .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                } else if let balance = snapshot.balance {
                    Text(balance.formatted)
                        .font(.system(size: 11.5, weight: .semibold, design: .rounded))
                        .monospacedDigit()
                        .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                } else {
                    Text("\(Int(pct.rounded()))%")
                        .font(.system(size: 11.5, weight: .semibold, design: .rounded))
                        .monospacedDigit()
                        .foregroundStyle(color)
                }
            }
            GeometryReader { proxy in
                ZStack(alignment: .leading) {
                    Capsule()
                        .fill(QuorumTheme.rimBorder(scheme))
                    Capsule()
                        .fill(color)
                        .frame(width: max(4, proxy.size.width * (pct / 100.0)))
                        .animation(QuorumTheme.uiSpring(reduceMotion: reduceMotion), value: pct)
                }
            }
            .frame(height: 4)
        }
        .padding(.vertical, 2)
    }
}

// MARK: - Agent Badge Pill

public struct AgentBadgePill: View {
    @Environment(\.colorScheme) private var scheme
    public let agentId: String?
    public let model: String?

    public init(agentId: String?, model: String? = nil) {
        self.agentId = agentId
        self.model = model
    }

    public var body: some View {
        let tint = QuorumTheme.agentColor(agentId, scheme: scheme)
        HStack(spacing: 5) {
            Image(systemName: QuorumTheme.agentSymbol(agentId))
                .font(.system(size: 10.5, weight: .semibold))
                .foregroundStyle(tint)
            Text(QuorumTheme.agentDisplayName(agentId))
                .font(.system(size: 11.5, weight: .semibold))
                .foregroundStyle(QuorumTheme.inkPrimary(scheme))
            if let model, !model.isEmpty {
                Text(model)
                    .font(.system(size: 10.5, weight: .regular, design: .monospaced))
                    .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                    .lineLimit(1)
            }
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 4)
        .background(tint.opacity(scheme == .dark ? 0.14 : 0.10), in: Capsule())
        .overlay(Capsule().stroke(tint.opacity(0.28), lineWidth: 0.75))
    }
}

// MARK: - HUD Status Chip

public struct HudStatusChip: View {
    @Environment(\.colorScheme) private var scheme
    public let status: HudStatus

    public init(status: HudStatus) {
        self.status = status
    }

    public var body: some View {
        let (label, color, icon): (String, Color, String) = switch status {
        case .working: ("Working", QuorumTheme.severityColor(.green, scheme: scheme), "bolt.fill")
        case .waitingApproval: ("Waiting", QuorumTheme.severityColor(.yellow, scheme: scheme), "hand.raised.fill")
        case .paused: ("Paused", QuorumTheme.inkSecondary(scheme), "pause.fill")
        case .quotaAlert: ("Quota Paused", QuorumTheme.severityColor(.red, scheme: scheme), "exclamationmark.triangle.fill")
        case .completed: ("Done", QuorumTheme.severityColor(.green, scheme: scheme), "checkmark.circle.fill")
        case .failed: ("Failed", QuorumTheme.severityColor(.red, scheme: scheme), "xmark.octagon.fill")
        case .idle, .unknown: ("Idle", QuorumTheme.inkTertiary(scheme), "circle")
        }
        HStack(spacing: 4) {
            Image(systemName: icon)
                .font(.system(size: 9.5, weight: .semibold))
            Text(label)
                .font(.system(size: 11, weight: .semibold))
        }
        .foregroundStyle(color)
        .padding(.horizontal, 7)
        .padding(.vertical, 3)
        .background(color.opacity(0.14), in: Capsule())
    }
}

// MARK: - Inline Approval Banner

public struct ApprovalActionBanner: View {
    @Environment(\.colorScheme) private var scheme
    public let approval: Approval
    public let compact: Bool
    public let onDecision: (ApprovalDecision) -> Void

    public init(approval: Approval, compact: Bool = false, onDecision: @escaping (ApprovalDecision) -> Void) {
        self.approval = approval
        self.compact = compact
        self.onDecision = onDecision
    }

    public var body: some View {
        let warningColor = QuorumTheme.severityColor(approval.risk == .high ? .red : .yellow, scheme: scheme)
        VStack(alignment: .leading, spacing: compact ? 8 : 10) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Image(systemName: "hand.raised.fill")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(warningColor)
                Text(approval.title)
                    .font(.system(size: compact ? 12.5 : 13.5, weight: .semibold))
                    .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                    .lineLimit(1)
                Spacer()
                if let agent = approval.agentId {
                    AgentBadgePill(agentId: agent)
                }
            }
            Text(approval.summary)
                .font(.system(size: compact ? 11.5 : 12.5))
                .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                .lineLimit(compact ? 2 : 3)
            if let cmd = approval.command, !compact {
                Text(cmd)
                    .font(.system(size: 11.5, design: .monospaced))
                    .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                    .padding(.horizontal, 9)
                    .padding(.vertical, 6)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(QuorumTheme.surfaceSubtle(scheme), in: RoundedRectangle(cornerRadius: 8))
            }
            HStack(spacing: 8) {
                Button(role: .destructive) {
                    onDecision(.deny)
                } label: {
                    Label("Deny", systemImage: "xmark")
                        .font(.system(size: 12, weight: .semibold))
                        .frame(maxWidth: compact ? .infinity : nil)
                }
                .buttonStyle(.bordered)
                .tint(QuorumTheme.severityColor(.red, scheme: scheme))

                Spacer(minLength: 4)

                if approval.allowAlways && !compact {
                    Button {
                        onDecision(.alwaysAllow)
                    } label: {
                        Text("Allow for Workspace")
                            .font(.system(size: 12, weight: .medium))
                    }
                    .buttonStyle(.bordered)
                }

                Button {
                    onDecision(.allowOnce)
                } label: {
                    Label("Allow Once", systemImage: "checkmark")
                        .font(.system(size: 12, weight: .semibold))
                        .frame(maxWidth: compact ? .infinity : nil)
                }
                .buttonStyle(.borderedProminent)
                .tint(QuorumTheme.severityColor(.green, scheme: scheme))
            }
        }
        .padding(compact ? 10 : 14)
        .background(QuorumTheme.surfaceElevated(scheme), in: RoundedRectangle(cornerRadius: 12))
        .overlay(
            RoundedRectangle(cornerRadius: 12)
                .stroke(warningColor.opacity(0.48), lineWidth: 1)
        )
    }
}

// MARK: - Quota Exhausted Hard-Pause Card

public struct QuotaPausedCard: View {
    @Environment(\.colorScheme) private var scheme
    public let alert: QuotaExhaustedPayload
    public let onResume: () -> Void

    public init(alert: QuotaExhaustedPayload, onResume: @escaping () -> Void) {
        self.alert = alert
        self.onResume = onResume
    }

    public var body: some View {
        let red = QuorumTheme.severityColor(.red, scheme: scheme)
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 8) {
                Image(systemName: "pause.octagon.fill")
                    .foregroundStyle(red)
                Text("Pipeline Hard-Paused — Quota Exhausted")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                Spacer()
                if let model = alert.model {
                    Text(model)
                        .font(.system(size: 11, design: .monospaced))
                        .foregroundStyle(red)
                }
            }
            Text(alert.message)
                .font(.system(size: 12))
                .foregroundStyle(QuorumTheme.inkSecondary(scheme))
            HStack {
                if let ckpt = alert.checkpointIds.first {
                    Label("Checkpoint \(ckpt.prefix(12))", systemImage: "flag.checkered")
                        .font(.system(size: 11, design: .monospaced))
                        .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                }
                Spacer()
                Button("Resume After Refill", action: onResume)
                    .buttonStyle(.borderedProminent)
                    .tint(red)
                    .controlSize(.small)
            }
        }
        .padding(12)
        .background(red.opacity(0.08), in: RoundedRectangle(cornerRadius: 12))
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(red.opacity(0.4), lineWidth: 1))
    }
}

// MARK: - Unified Diff Preview Card (with Optional Per-File Revert)

public struct UnifiedDiffCard: View {
    @Environment(\.colorScheme) private var scheme
    public let diff: WorkspaceDiff
    public let onRevertFile: ((String) -> Void)?

    public init(diff: WorkspaceDiff, onRevertFile: ((String) -> Void)? = nil) {
        self.diff = diff
        self.onRevertFile = onRevertFile
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Changes vs \(diff.base.prefix(7))")
                    .font(.system(size: 12.5, weight: .semibold))
                    .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                Spacer()
                HStack(spacing: 8) {
                    Text("+\(diff.stats.insertions)")
                        .foregroundStyle(QuorumTheme.severityColor(.green, scheme: scheme))
                    Text("-\(diff.stats.deletions)")
                        .foregroundStyle(QuorumTheme.severityColor(.red, scheme: scheme))
                }
                .font(.system(size: 12, weight: .semibold, design: .monospaced))
                .monospacedDigit()
            }

            ForEach(diff.files) { file in
                HStack(spacing: 8) {
                    Image(systemName: file.status == .added ? "plus.square.fill" : (file.status == .deleted ? "minus.square.fill" : "pencil.circle.fill"))
                        .font(.system(size: 11))
                        .foregroundStyle(file.status == .added ? QuorumTheme.severityColor(.green, scheme: scheme) : QuorumTheme.accent(scheme))
                    Text(file.path)
                        .font(.system(size: 11.5, design: .monospaced))
                        .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                        .lineLimit(1)
                        .truncationMode(.middle)
                    Spacer()
                    Text("+\(file.insertions) -\(file.deletions)")
                        .font(.system(size: 11, design: .monospaced))
                        .monospacedDigit()
                        .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                    if let onRevertFile {
                        Button {
                            onRevertFile(file.path)
                        } label: {
                            Image(systemName: "arrow.uturn.backward")
                                .font(.system(size: 10.5, weight: .semibold))
                                .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                        }
                        .buttonStyle(QuorumPressButtonStyle())
                        .help("Revert \(file.path)")
                    }
                }
            }

            if let patch = diff.patch, !patch.isEmpty {
                ScrollView(.horizontal, showsIndicators: true) {
                    VStack(alignment: .leading, spacing: 2) {
                        ForEach(Array(patch.components(separatedBy: "\n").enumerated()), id: \.offset) { _, line in
                            Text(line.isEmpty ? " " : line)
                                .font(.system(size: 11, design: .monospaced))
                                .foregroundStyle(diffLineColor(line))
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .padding(.horizontal, 6)
                                .padding(.vertical, 1)
                                .background(diffLineBg(line))
                        }
                    }
                }
                .padding(.vertical, 6)
                .background(QuorumTheme.canvas(scheme), in: RoundedRectangle(cornerRadius: 8))
                .overlay(RoundedRectangle(cornerRadius: 8).stroke(QuorumTheme.rimBorder(scheme), lineWidth: 0.75))
            }
        }
    }

    private func diffLineColor(_ line: String) -> Color {
        if line.hasPrefix("+") { return QuorumTheme.severityColor(.green, scheme: scheme) }
        if line.hasPrefix("-") { return QuorumTheme.severityColor(.red, scheme: scheme) }
        if line.hasPrefix("@@") { return QuorumTheme.accent(scheme) }
        return QuorumTheme.inkSecondary(scheme)
    }

    private func diffLineBg(_ line: String) -> Color {
        if line.hasPrefix("+") { return QuorumTheme.severityColor(.green, scheme: scheme).opacity(0.08) }
        if line.hasPrefix("-") { return QuorumTheme.severityColor(.red, scheme: scheme).opacity(0.08) }
        return .clear
    }
}

// MARK: - 24h Token Sparkline Bars

public struct TokenSparklineBars: View {
    @Environment(\.colorScheme) private var scheme
    public let values: [Double]
    public let tint: Color

    public init(values: [Double], tint: Color) {
        self.values = values
        self.tint = tint
    }

    public var body: some View {
        let peak = max(values.max() ?? 1, 1)
        HStack(alignment: .bottom, spacing: 3) {
            ForEach(Array(values.enumerated()), id: \.offset) { _, val in
                RoundedRectangle(cornerRadius: 2)
                    .fill(tint.opacity(0.32 + 0.68 * (val / peak)))
                    .frame(maxWidth: .infinity, minHeight: 3, maxHeight: max(3, CGFloat(val / peak) * 26))
            }
        }
        .frame(height: 28, alignment: .bottom)
    }
}

// MARK: - Non-Blocking Floating Feedback Toast (Sonner / Apple Style)

public struct QuorumToastPill: View {
    @Environment(\.colorScheme) private var scheme
    public let message: String
    public let icon: String

    public init(message: String, icon: String = "checkmark.circle.fill") {
        self.message = message
        self.icon = icon
    }

    public var body: some View {
        HStack(spacing: 8) {
            Image(systemName: icon)
                .font(.system(size: 12, weight: .semibold))
                .foregroundStyle(QuorumTheme.accent(scheme))
            Text(message)
                .font(.system(size: 12, weight: .medium))
                .foregroundStyle(QuorumTheme.inkPrimary(scheme))
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 8)
        .background(.regularMaterial, in: Capsule())
        .overlay(Capsule().stroke(QuorumTheme.rimBorder(scheme), lineWidth: 1))
        .shadow(color: Color.black.opacity(0.18), radius: 12, y: 4)
    }
}
