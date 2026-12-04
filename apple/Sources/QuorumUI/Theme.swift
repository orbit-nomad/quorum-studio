import QuorumKit
import SwiftUI

public enum QuorumTheme {
    // MARK: - Adaptive Semantic Palette ("Apple 26 Liquid Glass Observatory")

    public static func canvas(_ scheme: ColorScheme) -> Color {
        scheme == .dark ? Color(hex: 0x0A0E15) : Color(hex: 0xF3F6FB)
    }

    public static func surfaceElevated(_ scheme: ColorScheme) -> Color {
        scheme == .dark ? Color(hex: 0x141B27) : Color(hex: 0xFFFFFF)
    }

    public static func surfaceSubtle(_ scheme: ColorScheme) -> Color {
        scheme == .dark ? Color(hex: 0x1B2433) : Color(hex: 0xEAEFF7)
    }

    public static func surfaceHover(_ scheme: ColorScheme) -> Color {
        scheme == .dark ? Color.white.opacity(0.06) : Color(hex: 0x0F172A).opacity(0.045)
    }

    public static func rimBorder(_ scheme: ColorScheme) -> Color {
        scheme == .dark ? Color.white.opacity(0.11) : Color(hex: 0x0F172A).opacity(0.09)
    }

    public static func inkPrimary(_ scheme: ColorScheme) -> Color {
        scheme == .dark ? Color(hex: 0xF5F8FC) : Color(hex: 0x0F172A)
    }

    public static func inkSecondary(_ scheme: ColorScheme) -> Color {
        scheme == .dark ? Color(hex: 0x99A9BF) : Color(hex: 0x475569)
    }

    public static func inkTertiary(_ scheme: ColorScheme) -> Color {
        scheme == .dark ? Color(hex: 0x6B7C93) : Color(hex: 0x8A99AE)
    }

    public static func accent(_ scheme: ColorScheme) -> Color {
        scheme == .dark ? Color(hex: 0x4C8DFF) : Color(hex: 0x2563EB)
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

    // MARK: - CodexBar-Inspired Provider Branding (Colors, Symbols & Monograms)

    public static func providerColor(_ provider: Provider, scheme: ColorScheme = .dark) -> Color {
        switch provider {
        case .gemini, .google, .vertexai:
            scheme == .dark ? Color(hex: 0x9B87F5) : Color(hex: 0x6D4AFF)
        case .openai:
            scheme == .dark ? Color(hex: 0x34D399) : Color(hex: 0x059669)
        case .anthropic:
            scheme == .dark ? Color(hex: 0xF28B50) : Color(hex: 0xD9652B)
        case .antigravity:
            scheme == .dark ? Color(hex: 0xFB7185) : Color(hex: 0xE11D48)
        case .deepseek:
            scheme == .dark ? Color(hex: 0x60A5FA) : Color(hex: 0x2563EB)
        case .copilot:
            scheme == .dark ? Color(hex: 0x38BDF8) : Color(hex: 0x0284C7)
        case .openrouter:
            scheme == .dark ? Color(hex: 0x818CF8) : Color(hex: 0x4F46E5)
        case .cursor:
            scheme == .dark ? Color(hex: 0x2DD4BF) : Color(hex: 0x0D9488)
        case .kimi:
            scheme == .dark ? Color(hex: 0xA78BFA) : Color(hex: 0x7C3AED)
        case .minimax:
            scheme == .dark ? Color(hex: 0xF472B6) : Color(hex: 0xDB2777)
        case .zai:
            scheme == .dark ? Color(hex: 0xFBBF24) : Color(hex: 0xD97706)
        case .ollama:
            scheme == .dark ? Color(hex: 0xCBD5E1) : Color(hex: 0x475569)
        case .custom, .unknown:
            accent(scheme)
        }
    }

    public static func providerSymbol(_ provider: Provider) -> String {
        switch provider {
        case .gemini, .google, .vertexai: "sparkles"
        case .openai: "chevron.left.forwardslash.chevron.right"
        case .anthropic: "brain.head.profile"
        case .antigravity: "wand.and.stars"
        case .deepseek: "magnifyingglass.circle"
        case .copilot: "airplane"
        case .openrouter: "point.3.connected.trianglepath.dotted"
        case .cursor: "cursorarrow.rays"
        case .kimi: "moon.stars"
        case .minimax: "waveform.circle"
        case .zai: "bolt.circle"
        case .ollama: "desktopcomputer"
        case .custom, .unknown: "cpu"
        }
    }

    public static func providerMonogram(_ provider: Provider) -> String {
        switch provider {
        case .gemini, .google: "GE"
        case .vertexai: "VX"
        case .openai: "CX"
        case .anthropic: "CL"
        case .antigravity: "AG"
        case .deepseek: "DS"
        case .copilot: "CP"
        case .openrouter: "OR"
        case .cursor: "CU"
        case .kimi: "KM"
        case .minimax: "MX"
        case .zai: "ZA"
        case .ollama: "OL"
        case .custom, .unknown: "AI"
        }
    }

    public static func providerDisplayName(_ provider: Provider) -> String {
        switch provider {
        case .gemini: "Gemini"
        case .google: "Google Gemini"
        case .vertexai: "Vertex AI"
        case .openai: "Codex / OpenAI"
        case .anthropic: "Claude"
        case .antigravity: "Antigravity"
        case .deepseek: "DeepSeek"
        case .copilot: "GitHub Copilot"
        case .openrouter: "OpenRouter"
        case .cursor: "Cursor"
        case .kimi: "Kimi"
        case .minimax: "MiniMax"
        case .zai: "Z.ai"
        case .ollama: "Ollama"
        case .custom, .unknown: "Custom Relay"
        }
    }

    // MARK: - Agent Identity Colors & Symbols

    public static func agentColor(_ agentId: String?, scheme: ColorScheme = .dark) -> Color {
        switch agentId?.lowercased() {
        case "gemini": providerColor(.gemini, scheme: scheme)
        case "claude": providerColor(.anthropic, scheme: scheme)
        case "chatgpt", "gpt": providerColor(.openai, scheme: scheme)
        case "codex": scheme == .dark ? Color(hex: 0xA78BFA) : Color(hex: 0x7C3AED)
        case "deepseek": providerColor(.deepseek, scheme: scheme)
        case "agy", "antigravity": providerColor(.antigravity, scheme: scheme)
        case "copilot": providerColor(.copilot, scheme: scheme)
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
        case "copilot": "airplane"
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
        case "copilot": "Copilot"
        case let other?: other.capitalized
        case nil: "Agent"
        }
    }

    // MARK: - Apple Liquid Glass & Fluid Motion Curves

    /// Critically damped UI transition (zero overshoot, snappy under 300ms).
    public static func uiSpring(reduceMotion: Bool) -> Animation {
        reduceMotion ? .easeOut(duration: 0.14) : .spring(duration: 0.26, bounce: 0.0)
    }

    /// Liquid Glass morph transition for GlassEffectContainer matched-geometry switches.
    public static func liquidMorphSpring(reduceMotion: Bool) -> Animation {
        reduceMotion ? .easeOut(duration: 0.16) : .spring(duration: 0.34, bounce: 0.14)
    }

    /// Subtle momentum morph for Notch/Edge HUD expansion.
    public static func hudMorphSpring(reduceMotion: Bool) -> Animation {
        reduceMotion ? .easeOut(duration: 0.16) : .spring(duration: 0.36, bounce: 0.12)
    }

    /// Interactive drag/snap spring for screen-edge repositioning.
    public static func dragSnapSpring(reduceMotion: Bool) -> Animation {
        reduceMotion ? .easeOut(duration: 0.16) : .interactiveSpring(response: 0.32, dampingFraction: 0.84)
    }

    /// Instant tactile press response (120ms ease-out).
    public static let pressAnimation: Animation = .easeOut(duration: 0.12)
}

/// Instant pointer-down tactile feedback (`scale(0.97)`) following Apple HIG craft rules.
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
