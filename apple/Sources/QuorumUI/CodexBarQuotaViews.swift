import QuorumKit
import SwiftUI

// MARK: - CodexBar-Inspired Single-Canvas Progress Bar with Pace Stripe & Warning Tick

/// Core Graphics Canvas progress bar inspired by `steipete/CodexBar`'s `UsageProgressBar`:
/// renders the capsule track, tinted fill, quota warning marker, and punch-out pace stripe
/// in a single GPU-friendly pass without SwiftUI compositing glitches on macOS 26 / iOS 26.
public struct CodexBarProgressBar: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.displayScale) private var displayScale

    public let percent: Double
    public let tint: Color
    public let pacePercent: Double?
    public let paceStatus: PaceStatus?
    public let warningMarkerPercent: Double?
    public let height: CGFloat
    public let accessibilityLabel: String

    public init(
        percent: Double,
        tint: Color,
        pacePercent: Double? = nil,
        paceStatus: PaceStatus? = nil,
        warningMarkerPercent: Double? = 85,
        height: CGFloat = 6,
        accessibilityLabel: String = "Quota usage"
    ) {
        self.percent = percent
        self.tint = tint
        self.pacePercent = pacePercent
        self.paceStatus = paceStatus
        self.warningMarkerPercent = warningMarkerPercent
        self.height = height
        self.accessibilityLabel = accessibilityLabel
    }

    private var clampedPercent: Double {
        min(100, max(0, percent))
    }

    public var body: some View {
        Canvas { context, size in
            let scale = max(displayScale, 1)
            let radius = size.height / 2
            let corner = CGSize(width: radius, height: radius)
            let rect = CGRect(origin: .zero, size: size)
            let trackPath = Path { p in p.addRoundedRect(in: rect, cornerSize: corner) }

            context.clip(to: trackPath)

            // Frosted translucent track
            let trackColor: Color = scheme == .dark
                ? Color.white.opacity(0.12)
                : Color(hex: 0x0F172A).opacity(0.10)
            context.fill(trackPath, with: .color(trackColor))

            // Capsule fill
            let fillWidth = size.width * clampedPercent / 100.0
            if fillWidth > 0.5 {
                let fillRect = CGRect(x: 0, y: 0, width: max(size.height, min(fillWidth, size.width)), height: size.height)
                let fillPath = Path { p in p.addRoundedRect(in: fillRect, cornerSize: corner) }
                context.fill(fillPath, with: .color(tint))
            }

            // Warning threshold notch (e.g. 85%)
            if let warn = warningMarkerPercent, warn > 0, warn < 100 {
                let x = size.width * warn / 100.0
                let punchWidth: CGFloat = 3
                let stripeWidth: CGFloat = 1 / scale > 0.75 ? 1 : 1
                let punchRect = CGRect(x: x - punchWidth / 2, y: 0, width: punchWidth, height: size.height)
                context.blendMode = .destinationOut
                context.fill(Path(punchRect), with: .color(.white.opacity(0.85)))
                context.blendMode = .normal
                let tickRect = CGRect(x: x - stripeWidth / 2, y: 0, width: stripeWidth, height: size.height)
                context.fill(
                    Path(tickRect),
                    with: .color((scheme == .dark ? Color.white : Color.black).opacity(0.32))
                )
            }

            // CodexBar-style punch-out pace stripe showing elapsed window benchmark
            if let pace = pacePercent {
                let clampedPace = min(100, max(0, pace))
                let x = size.width * clampedPace / 100.0
                let punchRect = CGRect(x: x - 2.5, y: 0, width: 5, height: size.height)
                context.blendMode = .destinationOut
                context.fill(Path(punchRect), with: .color(.white.opacity(0.92)))
                context.blendMode = .normal

                let stripeColor: Color = switch paceStatus {
                case .deficit, .ahead:
                    QuorumTheme.severityColor(.red, scheme: scheme)
                case .behind, .onTrack:
                    QuorumTheme.severityColor(.green, scheme: scheme)
                case .unknown, nil:
                    QuorumTheme.inkPrimary(scheme)
                }
                let centerRect = CGRect(x: x - 1, y: 0, width: 2, height: size.height)
                context.fill(Path(centerRect), with: .color(stripeColor))
            }
        }
        .frame(height: height)
        .accessibilityLabel(accessibilityLabel)
        .accessibilityValue("\(Int(clampedPercent.rounded())) percent")
    }
}

// MARK: - Provider Monogram Badge (CodexBar Curated Marks)

public struct ProviderMarkBadge: View {
    @Environment(\.colorScheme) private var scheme
    public let provider: Provider
    public let isSelected: Bool
    public let size: CGFloat

    public init(provider: Provider, isSelected: Bool = false, size: CGFloat = 24) {
        self.provider = provider
        self.isSelected = isSelected
        self.size = size
    }

    public var body: some View {
        let tint = QuorumTheme.providerColor(provider, scheme: scheme)
        ZStack {
            RoundedRectangle(cornerRadius: size * 0.30, style: .continuous)
                .fill(isSelected ? tint : tint.opacity(scheme == .dark ? 0.18 : 0.13))
            RoundedRectangle(cornerRadius: size * 0.30, style: .continuous)
                .strokeBorder(tint.opacity(isSelected ? 0.8 : 0.35), lineWidth: 0.75)
            Image(systemName: QuorumTheme.providerSymbol(provider))
                .font(.system(size: size * 0.48, weight: .semibold))
                .foregroundStyle(isSelected ? .white : tint)
        }
        .frame(width: size, height: size)
    }
}

// MARK: - CodexBar Multi-AI Liquid Glass Provider Switcher

/// Horizontal `GlassEffectContainer` provider switcher inspired by CodexBar's pill rail.
/// Adjacent provider pills organically refract and morph together with `glassEffectID`.
public struct CodexBarProviderSwitcher: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Namespace private var switcherNamespace

    public let snapshots: [QuotaSnapshot]
    @Binding public var selectedAccountId: String?
    public let showRemaining: Bool

    public init(
        snapshots: [QuotaSnapshot],
        selectedAccountId: Binding<String?>,
        showRemaining: Bool = true
    ) {
        self.snapshots = snapshots
        self._selectedAccountId = selectedAccountId
        self.showRemaining = showRemaining
    }

    public var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            GlassEffectContainer(spacing: 8) {
                HStack(spacing: 8) {
                    ForEach(snapshots) { snap in
                        let active = (selectedAccountId ?? snapshots.first?.accountId) == snap.accountId
                        let tint = QuorumTheme.providerColor(snap.provider, scheme: scheme)
                        let sevColor = QuorumTheme.severityColor(snap.severity, scheme: scheme)
                        let displayPct: Int? = {
                            guard let used = snap.usedPercent else { return nil }
                            return Int((showRemaining ? max(0, 100 - used) : used).rounded())
                        }()

                        Button {
                            withAnimation(QuorumTheme.liquidMorphSpring(reduceMotion: reduceMotion)) {
                                selectedAccountId = snap.accountId
                            }
                        } label: {
                            HStack(spacing: 6) {
                                ProviderMarkBadge(provider: snap.provider, isSelected: active, size: 20)
                                Text(snap.label)
                                    .font(.system(size: 12, weight: active ? .semibold : .medium))
                                    .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                                    .lineLimit(1)
                                if let displayPct {
                                    Text("\(displayPct)%")
                                        .font(.system(size: 11, weight: .semibold, design: .rounded))
                                        .monospacedDigit()
                                        .foregroundStyle(sevColor)
                                }
                                Circle()
                                    .fill(sevColor)
                                    .frame(width: 6, height: 6)
                            }
                            .padding(.horizontal, 10)
                            .padding(.vertical, 6)
                            .quorumGlass(
                                active ? .tinted(tint) : .regular,
                                in: Capsule(),
                                interactive: true
                            )
                            .glassEffectID(snap.accountId, in: switcherNamespace)
                            .glassEffectTransition(.matchedGeometry)
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("\(snap.label), \(displayPct.map { "\($0) percent \(showRemaining ? "left" : "used")" } ?? "no data")")
                    }
                }
                .padding(.vertical, 2)
            }
        }
    }
}

// MARK: - CodexBar Multi-Window Quota Card (Gemini Pro/Flash/Lite, Codex 5h/7d, Claude 5h/7d/Opus)

/// Rich multi-AI quota card modeled directly on `steipete/CodexBar`'s `UsageMenuCardView`
/// and elevated with Apple 26 Liquid Glass materials and native controls.
public struct CodexBarQuotaCard: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    public let snapshot: QuotaSnapshot
    @Binding public var showRemaining: Bool
    public let compact: Bool
    public let onRefresh: (() -> Void)?

    public init(
        snapshot: QuotaSnapshot,
        showRemaining: Binding<Bool>,
        compact: Bool = false,
        onRefresh: (() -> Void)? = nil
    ) {
        self.snapshot = snapshot
        self._showRemaining = showRemaining
        self.compact = compact
        self.onRefresh = onRefresh
    }

    public var body: some View {
        let providerTint = QuorumTheme.providerColor(snapshot.provider, scheme: scheme)
        let sevColor = QuorumTheme.severityColor(snapshot.severity, scheme: scheme)

        VStack(alignment: .leading, spacing: compact ? 10 : 12) {
            // Header: Provider Identity + Plan Badge + Used/Left Toggle
            HStack(alignment: .center, spacing: 10) {
                ProviderMarkBadge(provider: snapshot.provider, isSelected: true, size: compact ? 28 : 32)

                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 6) {
                        Text(snapshot.label)
                            .font(.system(size: compact ? 13.5 : 14.5, weight: .semibold))
                            .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                            .lineLimit(1)

                        if let plan = snapshot.identity?.plan, !plan.isEmpty {
                            Text(plan)
                                .font(.system(size: 10.5, weight: .semibold))
                                .foregroundStyle(providerTint)
                                .padding(.horizontal, 7)
                                .padding(.vertical, 2)
                                .background(providerTint.opacity(scheme == .dark ? 0.18 : 0.12), in: Capsule())
                        }
                    }

                    HStack(spacing: 6) {
                        if let email = snapshot.identity?.accountEmail, !email.isEmpty {
                            Text(email)
                                .font(.system(size: 11))
                                .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                                .lineLimit(1)
                        } else {
                            Text(QuorumTheme.providerDisplayName(snapshot.provider))
                                .font(.system(size: 11))
                                .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                        }

                        if let status = snapshot.providerStatus, status.indicator != .unknown {
                            HStack(spacing: 3) {
                                Circle()
                                    .fill(statusColor(status.indicator))
                                    .frame(width: 5.5, height: 5.5)
                                Text(status.indicator.rawValue.capitalized)
                                    .font(.system(size: 10.5, weight: .medium))
                                    .foregroundStyle(statusColor(status.indicator))
                            }
                        }
                    }
                }

                Spacer(minLength: 4)

                GlassEffectContainer(spacing: 6) {
                    HStack(spacing: 6) {
                        Button {
                            withAnimation(QuorumTheme.uiSpring(reduceMotion: reduceMotion)) {
                                showRemaining.toggle()
                            }
                        } label: {
                            Text(showRemaining ? "Left" : "Used")
                                .font(.system(size: 10.5, weight: .semibold))
                                .padding(.horizontal, 8)
                                .padding(.vertical, 4)
                        }
                        .buttonStyle(.glass)
                        .controlSize(.mini)
                        .help("Toggle between remaining % and used % (CodexBar style)")

                        if let onRefresh {
                            Button(action: onRefresh) {
                                Image(systemName: "arrow.clockwise")
                                    .font(.system(size: 10.5, weight: .semibold))
                            }
                            .buttonStyle(.glass)
                            .controlSize(.mini)
                            .help("Refresh provider quota")
                        }
                    }
                }
            }

            // Diagnostic error banner if probe reported an actionable issue (e.g. Gemini CLI not logged in)
            if let errorText = snapshot.error, !errorText.isEmpty {
                HStack(spacing: 8) {
                    Image(systemName: "exclamationmark.triangle.fill")
                        .font(.system(size: 11.5))
                        .foregroundStyle(QuorumTheme.severityColor(.yellow, scheme: scheme))
                    Text(errorText)
                        .font(.system(size: 11.5))
                        .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                        .fixedSize(horizontal: false, vertical: true)
                }
                .padding(9)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(
                    QuorumTheme.severityColor(.yellow, scheme: scheme).opacity(0.10),
                    in: RoundedRectangle(cornerRadius: 10, style: .continuous)
                )
            }

            // Multi-Window Progress Lanes (e.g. Gemini Pro / Flash / Flash Lite, Codex 5h / Weekly)
            if !snapshot.windows.isEmpty {
                VStack(alignment: .leading, spacing: compact ? 8 : 10) {
                    ForEach(snapshot.windows) { win in
                        windowLane(win, providerTint: providerTint)
                    }
                }
            } else if let used = snapshot.usedPercent {
                let displayValue = showRemaining ? max(0, 100 - used) : used
                VStack(alignment: .leading, spacing: 5) {
                    HStack {
                        Text("Overall Quota")
                            .font(.system(size: 12, weight: .semibold))
                            .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                        Spacer()
                        Text("\(Int(displayValue.rounded()))% \(showRemaining ? "left" : "used")")
                            .font(.system(size: 11.5, weight: .semibold, design: .rounded))
                            .monospacedDigit()
                            .foregroundStyle(sevColor)
                    }
                    CodexBarProgressBar(
                        percent: displayValue,
                        tint: sevColor,
                        height: compact ? 6 : 7,
                        accessibilityLabel: snapshot.label
                    )
                }
            }

            // Footer Metadata: Credits / Balance · Burn Rate · Source Tag
            HStack(spacing: 10) {
                if let balance = snapshot.balance {
                    Label(balance.formatted, systemImage: "creditcard")
                        .font(.system(size: 11, weight: .semibold, design: .rounded))
                        .monospacedDigit()
                        .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                } else if let credits = snapshot.credits {
                    if credits.unlimited == true {
                        Label("Unlimited", systemImage: "infinity")
                            .font(.system(size: 11, weight: .semibold))
                            .foregroundStyle(providerTint)
                    } else if let rem = credits.remaining {
                        Label(String(format: "%.1f %@", rem, credits.unit ?? "cr"), systemImage: "sparkles.rectangle.stack")
                            .font(.system(size: 11, weight: .semibold, design: .rounded))
                            .monospacedDigit()
                            .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                    }
                }

                if let burn = snapshot.burnRate, burn.tokensPerMin > 0 {
                    Label("\(Int(burn.tokensPerMin)) tok/m", systemImage: "flame")
                        .font(.system(size: 11, weight: .medium, design: .rounded))
                        .monospacedDigit()
                        .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                }

                Spacer(minLength: 4)

                Text(snapshot.sourceLabel ?? snapshot.primarySource.rawValue)
                    .font(.system(size: 10, weight: .medium, design: .monospaced))
                    .foregroundStyle(QuorumTheme.inkTertiary(scheme))
                    .padding(.horizontal, 6)
                    .padding(.vertical, 2)
                    .background(QuorumTheme.rimBorder(scheme).opacity(0.6), in: Capsule())
            }
        }
        .padding(compact ? 12 : 15)
        .quorumGlassCard(
            snapshot.exhausted ? .tinted(QuorumTheme.severityColor(.red, scheme: scheme)) : .regular,
            cornerRadius: compact ? 16 : 18
        )
    }

    private func windowLane(_ win: QuotaWindow, providerTint: Color) -> some View {
        let displayedPercent = showRemaining ? win.remainingPercent : win.usedPercent
        let barPace: Double? = win.pacePercent.map { showRemaining ? max(0, 100 - $0) : $0 }
        let barColor: Color = if win.usedPercent >= 90 {
            QuorumTheme.severityColor(.red, scheme: scheme)
        } else if win.usedPercent >= 70 {
            QuorumTheme.severityColor(.yellow, scheme: scheme)
        } else {
            providerTint
        }

        return VStack(alignment: .leading, spacing: 4) {
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Text(win.displayTitle)
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(QuorumTheme.inkPrimary(scheme))

                if let modelId = win.modelId, !compact {
                    Text(modelId)
                        .font(.system(size: 10, design: .monospaced))
                        .foregroundStyle(QuorumTheme.inkTertiary(scheme))
                        .lineLimit(1)
                }

                Spacer(minLength: 4)

                Text("\(Int(displayedPercent.rounded()))% \(showRemaining ? "left" : "used")")
                    .font(.system(size: 11.5, weight: .semibold, design: .rounded))
                    .monospacedDigit()
                    .foregroundStyle(barColor)
            }

            CodexBarProgressBar(
                percent: displayedPercent,
                tint: barColor,
                pacePercent: barPace,
                paceStatus: win.paceStatus,
                warningMarkerPercent: showRemaining ? 15 : 85,
                height: compact ? 5.5 : 6.5,
                accessibilityLabel: "\(snapshot.label) \(win.displayTitle)"
            )

            HStack(spacing: 8) {
                if let resetText = formattedReset(win) {
                    Text(resetText)
                        .font(.system(size: 10.5))
                        .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                }
                Spacer(minLength: 4)
                if let paceText = paceLabel(win) {
                    Text(paceText)
                        .font(.system(size: 10.5, weight: .medium))
                        .foregroundStyle(paceColor(win.paceStatus))
                }
            }
        }
    }

    private func formattedReset(_ win: QuotaWindow) -> String? {
        if let desc = win.resetDescription, !desc.isEmpty {
            return desc
        }
        guard let resetAt = win.resetAt else { return nil }
        let remainingSec = max(0, Int(resetAt / 1000) - Int(Date().timeIntervalSince1970))
        if remainingSec <= 60 { return "Resets soon" }
        let days = remainingSec / 86_400
        let hours = (remainingSec % 86_400) / 3_600
        let mins = (remainingSec % 3_600) / 60
        if days > 0 { return "Resets in \(days)d \(hours)h" }
        if hours > 0 { return "Resets in \(hours)h \(mins)m" }
        return "Resets in \(mins)m"
    }

    private func paceLabel(_ win: QuotaWindow) -> String? {
        guard let status = win.paceStatus else { return nil }
        switch status {
        case .behind: return "Pace: Headroom"
        case .onTrack: return "Pace: On track"
        case .ahead: return "Pace: Ahead"
        case .deficit: return "Pace: Burning fast"
        case .unknown: return nil
        }
    }

    private func paceColor(_ status: PaceStatus?) -> Color {
        switch status {
        case .behind, .onTrack: QuorumTheme.severityColor(.green, scheme: scheme)
        case .ahead: QuorumTheme.severityColor(.yellow, scheme: scheme)
        case .deficit: QuorumTheme.severityColor(.red, scheme: scheme)
        case .unknown, nil: QuorumTheme.inkSecondary(scheme)
        }
    }

    private func statusColor(_ indicator: ProviderHealthStatus.Indicator) -> Color {
        switch indicator {
        case .operational: QuorumTheme.severityColor(.green, scheme: scheme)
        case .degraded: QuorumTheme.severityColor(.yellow, scheme: scheme)
        case .outage: QuorumTheme.severityColor(.red, scheme: scheme)
        case .unknown: QuorumTheme.inkTertiary(scheme)
        }
    }
}
