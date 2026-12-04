import Observation
import QuorumKit
import QuorumUI
import SwiftUI

@MainActor
@Observable
public final class AccountsSheetState {
    public var activeTab: Int = 0
    public var relayUrlDraft: String = ""
    public var pairingOffer: PairingOffer?
    public var showAddAccountForm: Bool = false
    public var newLabel: String = ""
    public var newProvider: Provider = .gemini
    public var newKind: AccountKind = .officialCli
    public var newProbeKind: BalanceProbeKind = .geminiOauth
    public var newBaseUrl: String = ""
    public var newModelsText: String = "gemini-3.1-pro, gemini-3.1-flash"
    public var newSecret: String = ""
    public var newPriority: Int64 = 10
    public var formMessage: String?
    public init() {}
}

public struct AccountsAndSyncSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.colorScheme) private var scheme
    @Bindable public var store: QuorumAppStore
    @Bindable public var sheetState: AccountsSheetState
    public let embeddedInSettings: Bool

    public init(
        store: QuorumAppStore,
        sheetState: AccountsSheetState = AccountsSheetState(),
        embeddedInSettings: Bool = false
    ) {
        self.store = store
        self.sheetState = sheetState
        self.embeddedInSettings = embeddedInSettings
    }

    public var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Multi-AI Quotas, Accounts & Sync")
                        .font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                    Text("CodexBar-style live provider telemetry (Gemini, Codex, Claude, Antigravity, DeepSeek, Copilot, OpenRouter) + private sync.")
                        .font(.system(size: 11.5))
                        .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                }
                Spacer()
                Picker("Section", selection: $sheetState.activeTab) {
                    Text("Multi-AI Quotas").tag(0)
                    Text("Accounts & Relays").tag(1)
                    Text("Tailscale & Sync").tag(2)
                }
                .pickerStyle(.segmented)
                .labelsHidden()
                .frame(width: 340)

                if !embeddedInSettings {
                    Button("Done") { dismiss() }
                        .buttonStyle(.glassProminent)
                }
            }
            .padding(16)

            Divider().opacity(0.32)

            switch sheetState.activeTab {
            case 0:
                multiAIQuotasPanel
            case 1:
                accountsPanel
            default:
                syncPanel
            }
        }
        .background(QuorumAmbientBackdrop())
        .onAppear {
            sheetState.relayUrlDraft = store.syncStatus?.settings.relayUrl ?? "wss://relay.your-domain.com/v1/link"
        }
    }

    // MARK: - Tab 0: CodexBar Multi-AI Quotas Dashboard (Including Gemini Pro/Flash/Lite)

    private var multiAIQuotasPanel: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                HStack(spacing: 10) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Live Provider Telemetry")
                            .font(.system(size: 14, weight: .semibold))
                            .foregroundStyle(QuorumTheme.inkPrimary(scheme))
                        Text("\(store.quotaOverview.items.count) AI providers monitored · Auto-discovers local CLI OAuth + configured Keychain relays.")
                            .font(.system(size: 11.5))
                            .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                    }
                    Spacer()
                    GlassEffectContainer(spacing: 8) {
                        HStack(spacing: 8) {
                            Button(store.quotaDisplayRemaining ? "Showing % Left" : "Showing % Used") {
                                store.quotaDisplayRemaining.toggle()
                            }
                            .buttonStyle(.glass)
                            .controlSize(.small)

                            Button {
                                Task { await store.refreshMultiAIQuotas() }
                            } label: {
                                Label(store.isRefreshingQuotas ? "Probing…" : "Refresh All", systemImage: "arrow.clockwise")
                            }
                            .buttonStyle(.glassProminent)
                            .controlSize(.small)
                            .disabled(store.isRefreshingQuotas)
                        }
                    }
                }
                .padding(14)
                .quorumGlassCard(.regular, cornerRadius: 16)

                if !store.quotaOverview.items.isEmpty {
                    CodexBarProviderSwitcher(
                        snapshots: store.quotaOverview.items,
                        selectedAccountId: $store.selectedQuotaAccountId,
                        showRemaining: store.quotaDisplayRemaining
                    )

                    if let selected = store.selectedQuotaSnapshot {
                        CodexBarQuotaCard(
                            snapshot: selected,
                            showRemaining: $store.quotaDisplayRemaining,
                            compact: false
                        ) {
                            Task { await store.refreshMultiAIQuotas() }
                        }
                    }

                    // All-Provider Grid
                    LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)], spacing: 12) {
                        ForEach(store.quotaOverview.items) { snap in
                            Button {
                                store.selectedQuotaAccountId = snap.accountId
                            } label: {
                                CodexBarQuotaCard(
                                    snapshot: snap,
                                    showRemaining: $store.quotaDisplayRemaining,
                                    compact: true
                                )
                            }
                            .buttonStyle(.plain)
                        }
                    }
                } else {
                    ContentUnavailableView(
                        "No Quota Telemetry Yet",
                        systemImage: "gauge.with.dots.needle.0percent",
                        description: Text("Sign into Gemini CLI, Codex, Claude Code, or add an API key to monitor quotas.")
                    )
                }
            }
            .padding(16)
        }
        .quorumScrollEdgeRefraction()
    }

    // MARK: - Tab 1: Accounts & API Relays

    private var accountsPanel: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                HStack {
                    Toggle("Strict Quota Pause (hard-pause workflow when any account exhausts)", isOn: $store.strictPauseOnQuotaExhausted)
                        .font(.system(size: 12.5, weight: .medium))
                    Spacer()
                    GlassEffectContainer(spacing: 8) {
                        HStack(spacing: 8) {
                            Button {
                                sheetState.showAddAccountForm.toggle()
                            } label: {
                                Label("Add Account / Relay", systemImage: "plus")
                            }
                            .buttonStyle(.glassProminent)
                            .controlSize(.small)

                            Button("Refresh Balances") {
                                Task { await store.refreshMultiAIQuotas(); await store.refreshAll() }
                            }
                            .buttonStyle(.glass)
                            .controlSize(.small)
                        }
                    }
                }
                .padding(13)
                .quorumGlassCard(.regular, cornerRadius: 14)

                if sheetState.showAddAccountForm {
                    VStack(alignment: .leading, spacing: 10) {
                        Text("Register Official Account, OAuth CLI, or API Relay (macOS Keychain)")
                            .font(.system(size: 12.5, weight: .semibold))
                        HStack(spacing: 8) {
                            TextField("Label (e.g. Gemini CLI Pro or OpenAI Relay #2)", text: $sheetState.newLabel)
                                .textFieldStyle(.roundedBorder)
                            Picker("Provider", selection: $sheetState.newProvider) {
                                Text("Gemini").tag(Provider.gemini)
                                Text("OpenAI / Codex").tag(Provider.openai)
                                Text("Anthropic / Claude").tag(Provider.anthropic)
                                Text("Antigravity").tag(Provider.antigravity)
                                Text("DeepSeek").tag(Provider.deepseek)
                                Text("GitHub Copilot").tag(Provider.copilot)
                                Text("OpenRouter").tag(Provider.openrouter)
                                Text("Cursor").tag(Provider.cursor)
                                Text("Kimi").tag(Provider.kimi)
                                Text("MiniMax").tag(Provider.minimax)
                                Text("Z.ai").tag(Provider.zai)
                                Text("Custom").tag(Provider.custom)
                            }
                            .frame(width: 150)
                            Picker("Kind", selection: $sheetState.newKind) {
                                Text("Official CLI").tag(AccountKind.officialCli)
                                Text("Official API").tag(AccountKind.officialApi)
                                Text("API Relay").tag(AccountKind.relay)
                            }
                            .frame(width: 130)
                        }
                        HStack(spacing: 8) {
                            Picker("Quota Probe", selection: $sheetState.newProbeKind) {
                                Text("Gemini OAuth (Code Assist)").tag(BalanceProbeKind.geminiOauth)
                                Text("Codex OAuth (ChatGPT Usage)").tag(BalanceProbeKind.codexOauth)
                                Text("Codex App Server").tag(BalanceProbeKind.codexAppServer)
                                Text("Claude OAuth Usage").tag(BalanceProbeKind.claudeOauth)
                                Text("Antigravity Local Probe").tag(BalanceProbeKind.antigravityLocal)
                                Text("GitHub Copilot API").tag(BalanceProbeKind.copilotApi)
                                Text("DeepSeek Balance").tag(BalanceProbeKind.deepseekBalance)
                                Text("OpenRouter Key").tag(BalanceProbeKind.openrouterKey)
                                Text("NewAPI / OneAPI User").tag(BalanceProbeKind.newapiUser)
                                Text("LiteLLM Key").tag(BalanceProbeKind.litellmKey)
                                Text("OpenAI Billing").tag(BalanceProbeKind.openaiBilling)
                                Text("Custom JSON").tag(BalanceProbeKind.customJson)
                                Text("None").tag(BalanceProbeKind.none)
                            }
                            .frame(width: 240)

                            TextField("Models (comma-separated)", text: $sheetState.newModelsText)
                                .textFieldStyle(.roundedBorder)
                                .font(.system(size: 12, design: .monospaced))
                        }
                        if sheetState.newKind == .relay {
                            TextField("Relay Base URL (https://.../v1)", text: $sheetState.newBaseUrl)
                                .textFieldStyle(.roundedBorder)
                                .font(.system(size: 12, design: .monospaced))
                        }
                        HStack(spacing: 8) {
                            SecureField("API Key / OAuth Token (optional for CLI · stored in Keychain)", text: $sheetState.newSecret)
                                .textFieldStyle(.roundedBorder)
                            Button("Save Account") {
                                Task { await addAccount() }
                            }
                            .buttonStyle(.glassProminent)
                            .disabled(sheetState.newLabel.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                        }
                        if let msg = sheetState.formMessage {
                            Text(msg)
                                .font(.system(size: 11.5))
                                .foregroundStyle(QuorumTheme.accent(scheme))
                        }
                    }
                    .padding(14)
                    .quorumGlassCard(.tinted(QuorumTheme.accent(scheme)), cornerRadius: 16)
                }

                ForEach(store.accounts) { account in
                    let quota = store.quotaOverview.items.first(where: { $0.accountId == account.id })
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            ProviderMarkBadge(provider: account.provider, isSelected: true, size: 28)
                            VStack(alignment: .leading, spacing: 2) {
                                HStack(spacing: 6) {
                                    Text(account.label)
                                        .font(.system(size: 13.5, weight: .semibold))
                                    Text(account.kind.rawValue)
                                        .font(.system(size: 10.5, design: .monospaced))
                                        .padding(.horizontal, 7)
                                        .padding(.vertical, 2)
                                        .background(QuorumTheme.surfaceSubtle(scheme), in: Capsule())
                                    Text(account.balanceProbe.kind.rawValue)
                                        .font(.system(size: 10.5, design: .monospaced))
                                        .foregroundStyle(QuorumTheme.providerColor(account.provider, scheme: scheme))
                                        .padding(.horizontal, 7)
                                        .padding(.vertical, 2)
                                        .background(QuorumTheme.providerColor(account.provider, scheme: scheme).opacity(0.14), in: Capsule())
                                }
                                Text("Models: \(account.models.joined(separator: ", ")) · Priority #\(account.priority)")
                                    .font(.system(size: 11.5))
                                    .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                                if let baseUrl = account.baseUrl {
                                    Text(baseUrl)
                                        .font(.system(size: 11, design: .monospaced))
                                        .foregroundStyle(QuorumTheme.inkTertiary(scheme))
                                }
                            }
                            Spacer()
                            if let quota {
                                QuotaRingGauge(snapshot: quota, size: 40, showRemaining: store.quotaDisplayRemaining)
                            }
                        }

                        if let quota {
                            HStack(spacing: 14) {
                                if let bal = quota.balance {
                                    Label("Balance: \(bal.formatted)", systemImage: "creditcard")
                                }
                                if let burn = quota.burnRate {
                                    Label("Burn: \(Int(burn.tokensPerMin)) tok/m", systemImage: "flame")
                                }
                                Label("Source: \(quota.sourceLabel ?? quota.primarySource.rawValue)", systemImage: "antenna.radiowaves.left.and.right")
                            }
                            .font(.system(size: 11.5))
                            .foregroundStyle(QuorumTheme.inkSecondary(scheme))

                            TokenSparklineBars(
                                values: [12, 18, 9, 24, 38, 42, 31, 48, 52, 44, 60, 55],
                                tint: QuorumTheme.providerColor(account.provider, scheme: scheme)
                            )
                        }
                    }
                    .padding(14)
                    .quorumGlassCard(.regular, cornerRadius: 16)
                }
            }
            .padding(16)
        }
        .quorumScrollEdgeRefraction()
    }

    // MARK: - Tab 2: Private Cross-Device Sync

    private var syncPanel: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                if let sync = store.syncStatus {
                    VStack(alignment: .leading, spacing: 10) {
                        Text("Remote Connectivity (LAN · Tailscale · Self-Hosted Relay)")
                            .font(.system(size: 14, weight: .semibold))
                        Text("Outside your local Wi-Fi, Quorum Studio connects directly over Tailscale MagicDNS or your self-hosted E2EE Relay (`quorumd relay`). Zero third-party cloud relays.")
                            .font(.system(size: 12))
                            .foregroundStyle(QuorumTheme.inkSecondary(scheme))

                        GlassEffectContainer(spacing: 10) {
                            HStack(spacing: 10) {
                                syncStatusBadge(title: "LAN Bonjour", active: sync.lan.advertising, detail: sync.lan.addresses.first ?? "port \(sync.lan.port)")
                                syncStatusBadge(title: "Tailscale", active: sync.tailscale.detected, detail: sync.tailscale.magicDnsName ?? "Not detected")
                                syncStatusBadge(title: "Self-Hosted Relay", active: sync.relay.connected, detail: sync.relay.roomId ?? "Disconnected")
                            }
                        }
                    }
                    .padding(15)
                    .quorumGlassCard(.regular, cornerRadius: 16)

                    VStack(alignment: .leading, spacing: 8) {
                        Text("Self-Hosted Relay URL")
                            .font(.system(size: 13, weight: .semibold))
                        HStack {
                            TextField("wss://relay.example.com/v1/link", text: $sheetState.relayUrlDraft)
                                .textFieldStyle(.roundedBorder)
                                .font(.system(size: 12, design: .monospaced))
                            Button("Save") {
                                Task {
                                    if let updated = try? await store.apiClient.updateSyncSettings(SyncSettingsPatch(relayEnabled: true, relayUrl: sheetState.relayUrlDraft)) {
                                        store.syncStatus = updated
                                    }
                                }
                            }
                            .buttonStyle(.glassProminent)
                        }
                        Text("TLS Cert SHA-256 Fingerprint: \(sync.certFingerprint.prefix(32))…")
                            .font(.system(size: 11, design: .monospaced))
                            .foregroundStyle(QuorumTheme.inkTertiary(scheme))
                    }
                    .padding(15)
                    .quorumGlassCard(.regular, cornerRadius: 16)

                    VStack(alignment: .leading, spacing: 10) {
                        HStack {
                            Text("Pair iPhone & Apple Watch")
                                .font(.system(size: 13.5, weight: .semibold))
                            Spacer()
                            Button("Generate Pairing Code") {
                                Task {
                                    if store.connectionState.isLive {
                                        sheetState.pairingOffer = try? await store.apiClient.createPairingOffer(scope: .full)
                                    } else {
                                        sheetState.pairingOffer = PairingOffer(
                                            code: "482917", scope: .full,
                                            expiresAt: Int64(Date().timeIntervalSince1970 * 1000) + 180_000,
                                            qrPayload: "quorum://pair?code=482917&fp=\(sync.certFingerprint.prefix(16))"
                                        )
                                    }
                                }
                            }
                            .buttonStyle(.glass)
                        }
                        if let offer = sheetState.pairingOffer {
                            HStack(spacing: 16) {
                                Text(offer.code)
                                    .font(.system(size: 26, weight: .bold, design: .monospaced))
                                    .foregroundStyle(QuorumTheme.accent(scheme))
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("Scope: \(offer.scope.rawValue) · Valid 3 min")
                                        .font(.system(size: 12, weight: .medium))
                                    Text(offer.qrPayload)
                                        .font(.system(size: 10.5, design: .monospaced))
                                        .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                                        .lineLimit(1)
                                }
                            }
                            .padding(12)
                            .background(QuorumTheme.surfaceSubtle(scheme).opacity(0.7), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                        }
                    }
                    .padding(15)
                    .quorumGlassCard(.regular, cornerRadius: 16)
                }
            }
            .padding(16)
        }
        .quorumScrollEdgeRefraction()
    }

    private func syncStatusBadge(title: String, active: Bool, detail: String) -> some View {
        let color = active ? QuorumTheme.severityColor(.green, scheme: scheme) : QuorumTheme.inkTertiary(scheme)
        return VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 5) {
                Circle()
                    .fill(color)
                    .frame(width: 7, height: 7)
                Text(title)
                    .font(.system(size: 12, weight: .semibold))
            }
            Text(detail)
                .font(.system(size: 10.5, design: .monospaced))
                .foregroundStyle(QuorumTheme.inkSecondary(scheme))
                .lineLimit(1)
        }
        .padding(10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .quorumGlassCard(active ? .tinted(color) : .clear, cornerRadius: 12)
    }

    private func addAccount() async {
        let models = sheetState.newModelsText
            .split(separator: ",")
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
        let dialect: ApiDialect? = switch sheetState.newProvider {
        case .anthropic: .anthropic
        case .google, .gemini, .vertexai: .gemini
        default: .openai
        }
        let cliTool: CliTool? = switch sheetState.newProvider {
        case .gemini, .google: .gemini
        case .anthropic: .claude
        case .antigravity: .agy
        case .deepseek: .deepseek
        default: .codex
        }
        let req = CreateAccountRequest(
            label: sheetState.newLabel.trimmingCharacters(in: .whitespacesAndNewlines),
            provider: sheetState.newProvider,
            kind: sheetState.newKind,
            dialect: sheetState.newKind == .officialCli ? nil : dialect,
            baseUrl: sheetState.newBaseUrl.isEmpty ? nil : sheetState.newBaseUrl,
            cliTool: sheetState.newKind == .officialCli ? cliTool : nil,
            models: models.isEmpty ? ["gpt-6.2-sol"] : models,
            priority: sheetState.newPriority,
            secret: sheetState.newSecret.isEmpty ? nil : sheetState.newSecret,
            balanceProbe: BalanceProbe(kind: sheetState.newProbeKind)
        )
        if store.connectionState.isLive {
            do {
                _ = try await store.apiClient.createAccount(req)
                await store.refreshMultiAIQuotas()
                await store.refreshAll()
                sheetState.formMessage = "Saved to daemon & macOS Keychain."
                sheetState.newLabel = ""
                sheetState.newSecret = ""
                sheetState.showAddAccountForm = false
            } catch {
                sheetState.formMessage = error.localizedDescription
            }
        } else {
            let now = Int64(Date().timeIntervalSince1970 * 1000)
            store.accounts.append(Account(
                id: "acct_local_\(UUID().uuidString.prefix(6))",
                label: req.label, provider: req.provider, kind: req.kind,
                dialect: req.dialect, baseUrl: req.baseUrl, cliTool: req.cliTool,
                models: req.models, priority: req.priority ?? 10, hasSecret: req.secret != nil,
                balanceProbe: req.balanceProbe ?? .init(),
                createdAt: now, updatedAt: now
            ))
            sheetState.newLabel = ""
            sheetState.newSecret = ""
            sheetState.showAddAccountForm = false
        }
    }
}
