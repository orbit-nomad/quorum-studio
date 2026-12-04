import QuorumKit
import SwiftUI

public enum QuorumTheme {
    // MARK: - Adaptive Semantic Palette ("Precision Research Observatory")

    public static func canvas(_ scheme: ColorScheme) -> Color {
        scheme == .dark ? Color(hex: 0x0C1017) : Color(hex: 0xF5F7FA)
    }

    public static func surfaceElevated(_ scheme: ColorScheme) -> Color {
        scheme == .dark ? Color(hex: 0x151B26) : Color(hex: 0xFFFFFF)
    }

    public static func surfaceSubtle(_ scheme: ColorScheme) -> Color {
        scheme == .dark ? Color(hex: 0x1B2332) : Color(hex: 0xECEFF5)
    }

    public static func surfaceHover(_ scheme: ColorScheme) -> Color {
        scheme == .dark ? Color.white.opacity(0.055) : Color(hex: 0x0F172A).opacity(0.045)
    }

    public static func rimBorder(_ scheme: ColorScheme) -> Color {
        scheme == .dark ? Color.white.opacity(0.095) : Color(hex: 0x0F172A).opacity(0.09)
    }

    public static func inkPrimary(_ scheme: ColorScheme) -> Color {
        scheme == .dark ? Color(hex: 0xF3F6FA) : Color(hex: 0x0F172A)
    }

    public static func inkSecondary(_ scheme: ColorScheme) -> Color {
        scheme == .dark ? Color(hex: 0x94A3B8) : Color(hex: 0x475569)
    }

    public static func inkTertiary(_ scheme: ColorScheme) -> Color {
        scheme == .dark ? Color(hex: 0x64748B) : Color(hex: 0x94A3B8)
    }

    public static func accent(_ scheme: ColorScheme) -> Color {
        scheme == .dark ? Color(hex: 0x3B82F6) : Color(hex: 0x2563EB)
    }

    // MARK: - Quota Severity Colors

    public static func severityColor(_ severity: Severity, scheme: ColorScheme = .dark) -> Color {
        switch severity {
        case .green: scheme == .dark ? Color(hex: 0x22C55E) : Color(hex: 0x16A34A)
        case .yellow: scheme == .dark ? Color(hex: 0xF59E0B) : Color(hex: 0xD97706)
        case .red: scheme == .dark ? Color(hex: 0xEF4444) : Color(hex: 0xDC2626)
        case .gray, .unknown: scheme == .dark ? Color(hex: 0x64748B) : Color(hex: 0x94A3B8)
        }
    }

    // MARK: - Agent Identity Colors & Symbols

    public static func agentColor(_ agentId: String?, scheme: ColorScheme = .dark) -> Color {
        switch agentId?.lowercased() {
        case "gemini": scheme == .dark ? Color(hex: 0x38BDF8) : Color(hex: 0x0284C7)
        case "claude": scheme == .dark ? Color(hex: 0xF97316) : Color(hex: 0xEA580C)
        case "chatgpt", "gpt": scheme == .dark ? Color(hex: 0x10B981) : Color(hex: 0x059669)
        case "codex": scheme == .dark ? Color(hex: 0xA78BFA) : Color(hex: 0x7C3AED)
        case "deepseek": scheme == .dark ? Color(hex: 0x60A5FA) : Color(hex: 0x2563EB)
        case "agy", "antigravity": scheme == .dark ? Color(hex: 0xF43F5E) : Color(hex: 0xE11D48)
        default: accent(scheme)
        }
    }

    public static func agentSymbol(_ agentId: String?) -> String {
        switch agentId?.lowercased() {
        case "gemini": "sparkles"
        case "claude": "brain.head.profile"
        case "chatgpt", "gpt": "checkmark.seal"
        case "codex": "chevron.left.forwardslash.chevron.right"
        case "deepseek": "magnifyingglass.circle"
        case "agy", "antigravity": "wand.and.stars"
        default: "cpu"
        }
    }

    public static func agentDisplayName(_ agentId: String?) -> String {
        switch agentId?.lowercased() {
        case "gemini": "Gemini"
        case "claude": "Claude Code"
        case "chatgpt", "gpt": "GPT Chat"
        case "codex": "Codex"
        case "deepseek": "DeepSeek"
        case "agy", "antigravity": "Antigravity"
        case let other?: other.capitalized
        case nil: "Agent"
        }
    }

    // MARK: - Fluid Motion Curves (WWDC Fluid Interfaces & Emil Design Eng)

    /// Critically damped UI transition (zero overshoot, snappy under 300ms).
    public static func uiSpring(reduceMotion: Bool) -> Animation {
        reduceMotion ? .easeOut(duration: 0.14) : .spring(duration: 0.26, bounce: 0.0)
    }

    /// Subtle momentum morph for Notch/Edge HUD expansion.
    public static func hudMorphSpring(reduceMotion: Bool) -> Animation {
        reduceMotion ? .easeOut(duration: 0.16) : .spring(duration: 0.34, bounce: 0.12)
    }

    /// Interactive drag/snap spring for screen-edge repositioning.
    public static func dragSnapSpring(reduceMotion: Bool) -> Animation {
        reduceMotion ? .easeOut(duration: 0.16) : .interactiveSpring(response: 0.32, dampingFraction: 0.84)
    }

    /// Instant tactile press response (120ms ease-out).
    public static let pressAnimation: Animation = .easeOut(duration: 0.12)
}

/// Instant pointer-down tactile feedback (`scale(0.97)`) following Apple & Emil Design Eng craft rules.
public struct QuorumPressButtonStyle: ButtonStyle {
    public let scale: CGFloat

    public init(scale: CGFloat = 0.97) {
        self.scale = scale
    }

    public func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? scale : 1.0)
            .opacity(configuration.isPressed ? 0.92 : 1.0)
            .animation(QuorumTheme.pressAnimation, value: configuration.isPressed)
    }
}

public extension Color {
    init(hex: UInt32, opacity: Double = 1.0) {
        let r = Double((hex >> 16) & 0xFF) / 255.0
        let g = Double((hex >> 8) & 0xFF) / 255.0
        let b = Double(hex & 0xFF) / 255.0
        self.init(.sRGB, red: r, green: g, blue: b, opacity: opacity)
    }
}
