import QuorumKit
import SwiftUI

public enum QuorumTheme {
    // MARK: - Adaptive Semantic Palette

    public static func canvas(_ scheme: ColorScheme) -> Color {
        scheme == .dark ? Color(hex: 0x0E1116) : Color(hex: 0xF6F7F9)
    }

    public static func surfaceElevated(_ scheme: ColorScheme) -> Color {
        scheme == .dark ? Color(hex: 0x161B24) : Color(hex: 0xFFFFFF)
    }

    public static func surfaceSubtle(_ scheme: ColorScheme) -> Color {
        scheme == .dark ? Color(hex: 0x1C2330) : Color(hex: 0xEEF1F6)
    }

    public static func rimBorder(_ scheme: ColorScheme) -> Color {
        scheme == .dark ? Color.white.opacity(0.09) : Color(hex: 0x0F172A).opacity(0.09)
    }

    public static func inkPrimary(_ scheme: ColorScheme) -> Color {
        scheme == .dark ? Color(hex: 0xF1F5F9) : Color(hex: 0x0F172A)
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

    // MARK: - Agent Identity Colors & Icons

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

    // MARK: - Fluid Springs (WWDC Fluid Interfaces)

    public static func uiSpring(reduceMotion: Bool) -> Animation {
        reduceMotion ? .easeOut(duration: 0.16) : .spring(duration: 0.32, bounce: 0.0)
    }

    public static func hudMorphSpring(reduceMotion: Bool) -> Animation {
        reduceMotion ? .easeOut(duration: 0.18) : .spring(duration: 0.36, bounce: 0.14)
    }

    public static func dragSnapSpring(reduceMotion: Bool) -> Animation {
        reduceMotion ? .easeOut(duration: 0.18) : .interactiveSpring(response: 0.34, dampingFraction: 0.82)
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
