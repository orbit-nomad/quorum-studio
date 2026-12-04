import SwiftUI

#if os(macOS)
import AppKit
#endif

// MARK: - Apple Liquid Glass Material Abstraction (macOS 26 / iOS 26 / watchOS 26)

/// Semantic Apple Liquid Glass surface variants built directly on SwiftUI's official
/// `Glass`, `glassEffect(_:in:)`, and `GlassEffectContainer` APIs.
public enum QuorumGlassTone: Sendable {
    /// Standard translucent Liquid Glass with system refraction and specular rim.
    case regular
    /// Clear, ultra-luminous Liquid Glass for floating pills over rich visual layers.
    case clear
    /// Semantic tinted Liquid Glass (e.g. approval warning, active agent, quota alert).
    case tinted(Color)
}

public struct QuorumGlassModifier<S: Shape>: ViewModifier {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency

    public let tone: QuorumGlassTone
    public let shape: S
    public let interactive: Bool

    public init(tone: QuorumGlassTone, shape: S, interactive: Bool) {
        self.tone = tone
        self.shape = shape
        self.interactive = interactive
    }

    public func body(content: Content) -> some View {
        if reduceTransparency {
            content
                .background(fallbackFill, in: shape)
                .overlay(shape.stroke(QuorumTheme.rimBorder(scheme), lineWidth: 1))
        } else {
            content
                .glassEffect(resolvedGlass, in: shape)
        }
    }

    private var resolvedGlass: Glass {
        let base: Glass = switch tone {
        case .regular:
            .regular
        case .clear:
            .clear
        case .tinted(let color):
            .regular.tint(color.opacity(scheme == .dark ? 0.24 : 0.16))
        }
        return interactive ? base.interactive() : base
    }

    private var fallbackFill: Color {
        switch tone {
        case .regular, .clear:
            QuorumTheme.surfaceElevated(scheme)
        case .tinted(let color):
            color.opacity(scheme == .dark ? 0.22 : 0.14)
        }
    }
}

public extension View {
    /// Applies Apple's official macOS 26 / iOS 26 Liquid Glass (`glassEffect(_:in:)`)
    /// with automatic `accessibilityReduceTransparency` fallback.
    func quorumGlass<S: Shape>(
        _ tone: QuorumGlassTone = .regular,
        in shape: S = Capsule(),
        interactive: Bool = false
    ) -> some View {
        modifier(QuorumGlassModifier(tone: tone, shape: shape, interactive: interactive))
    }

    /// Applies Apple's official Liquid Glass in a continuous rounded rectangle container.
    func quorumGlassCard(
        _ tone: QuorumGlassTone = .regular,
        cornerRadius: CGFloat = 16,
        interactive: Bool = false
    ) -> some View {
        modifier(
            QuorumGlassModifier(
                tone: tone,
                shape: RoundedRectangle(cornerRadius: cornerRadius, style: .continuous),
                interactive: interactive
            )
        )
    }

    /// Applies soft scroll-edge refraction underneath floating toolbars and glass chrome.
    func quorumScrollEdgeRefraction() -> some View {
        scrollEdgeEffectStyle(.soft, for: .all)
    }
}

// MARK: - Liquid Glass Refraction Backdrop (Gives Real-Time Glass Depth Without Noise)

/// Subtle atmospheric canvas gradient behind content so macOS 26 / iOS 26 Liquid Glass
/// sidebars, floating HUDs, composer docks, and toolbars refract live chromatic depth.
public struct QuorumAmbientBackdrop: View {
    @Environment(\.colorScheme) private var scheme
    public let accent: Color?

    public init(accent: Color? = nil) {
        self.accent = accent
    }

    public var body: some View {
        let primaryGlow = (accent ?? QuorumTheme.accent(scheme))
        ZStack {
            QuorumTheme.canvas(scheme)

            RadialGradient(
                colors: [
                    primaryGlow.opacity(scheme == .dark ? 0.16 : 0.10),
                    Color.clear
                ],
                center: .topLeading,
                startRadius: 24,
                endRadius: 560
            )

            RadialGradient(
                colors: [
                    QuorumTheme.providerColor(.gemini, scheme: scheme).opacity(scheme == .dark ? 0.13 : 0.08),
                    Color.clear
                ],
                center: .bottomTrailing,
                startRadius: 20,
                endRadius: 520
            )
        }
        .ignoresSafeArea()
        .backgroundExtensionEffect()
    }
}

// MARK: - CodexBar-Style Frosted Header & AppKit NSGlassEffectView Bridge (macOS 26)

#if os(macOS)
/// Native macOS 26 `NSGlassEffectView` host for floating AppKit surfaces (such as the
/// Notch & Edge Quota HUD `NSPanel`) so AppKit chrome matches SwiftUI Liquid Glass refraction.
public struct MacLiquidGlassBackdrop: NSViewRepresentable {
    public let style: NSGlassEffectView.Style
    public let cornerRadius: CGFloat
    public let tintColor: NSColor?

    public init(
        style: NSGlassEffectView.Style = .regular,
        cornerRadius: CGFloat = 18,
        tintColor: NSColor? = nil
    ) {
        self.style = style
        self.cornerRadius = cornerRadius
        self.tintColor = tintColor
    }

    public func makeNSView(context: Context) -> NSGlassEffectView {
        let view = NSGlassEffectView()
        configure(view)
        return view
    }

    public func updateNSView(_ nsView: NSGlassEffectView, context: Context) {
        configure(nsView)
    }

    private func configure(_ view: NSGlassEffectView) {
        view.style = style
        view.cornerRadius = cornerRadius
        view.tintColor = tintColor
    }
}

/// CodexBar-inspired translucent `NSVisualEffectView` for scrolled header frost on macOS windows.
public struct CodexBarFrostedHeaderMaterial: NSViewRepresentable {
    public init() {}

    public func makeNSView(context: Context) -> NSVisualEffectView {
        let view = NSVisualEffectView()
        configure(view)
        return view
    }

    public func updateNSView(_ nsView: NSVisualEffectView, context: Context) {
        configure(nsView)
    }

    private func configure(_ view: NSVisualEffectView) {
        view.material = .headerView
        view.blendingMode = .withinWindow
        view.state = .followsWindowActiveState
    }
}
#endif
