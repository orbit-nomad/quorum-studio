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
    public var newProvider: Provider = .openai
    public var newKind: AccountKind = .relay
    public var newBaseUrl: String = ""
    public var newModelsText: String = "gpt-6.2-sol"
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

    public init(store: QuorumAppStore, sheetState: AccountsSheetState = AccountsSheetState()) {
        self.store = store
        self.sheetState = sheetState
    }

    public var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text("Accounts, Quotas & Cross-Device Sync")
                    .font(.system(size: 16, weight: .semibold))
                Spacer()
                Picker("Section", selection: $sheetState.activeTab) {
                    Text("Accounts & Relays").tag(0)
                    Text("Tailscale & Relay Sync").tag(1)
                }
                .pickerStyle(.segmented)
                .labelsHidden()
                .frame(width: 300)
                Button("Done") { dismiss() }
                    .buttonStyle(.borderedProminent)
            }
            .padding(16)

            Divider().opacity(0.4)

            if sheetState.activeTab == 0 {
                accountsPanel
            } else {
                syncPanel
            }
        }
        .background(QuorumTheme.canvas(scheme))
        .onAppear {
            sheetState.relayUrlDraft = store.syncStatus?.settings.relayUrl ?? "wss://relay.your-domain.com/v1/link"
        }
    }

    private var accountsPanel: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                HStack {
                    Toggle("Strict Quota Pause (pause workflow when any account exhausts)", isOn: $store.strictPauseOnQuotaExhausted)
                        .font(.system(size: 12.5, weight: .medium))
                    Spacer()
                    Button {
                        sheetState.showAddAccountForm.toggle()
                    } label: {
                        Label("Add Account / Relay", systemImage: "plus")
                    }
                    .buttonStyle(.borderedProminent)
                    .controlSize(.small)

                    Button("Refresh Balances") {
                        Task { try? await store.apiClient.refreshQuotas(); await store.refreshAll() }
                    }
                    .buttonStyle(.bordered)
                    .controlSize(.small)
                }
                .padding(12)
                .background(QuorumTheme.surfaceElevated(scheme), in: RoundedRectangle(cornerRadius: 10))

                if sheetState.showAddAccountForm {
                    VStack(alignment: .leading, spacing: 10) {
                        Text("Register Official Account or API Relay (Stored in macOS Keychain)")
                            .font(.system(size: 12.5, weight: .semibold))
                        HStack(spacing: 8) {
                            TextField("Label (e.g. OpenAI Relay #2)", text: $sheetState.newLabel)
                                .textFieldStyle(.roundedBorder)
                            Picker("Provider", selection: $sheetState.newProvider) {
                                Text("OpenAI").tag(Provider.openai)
                                Text("Anthropic").tag(Provider.anthropic)
                                Text("Google").tag(Provider.google)
                                Text("DeepSeek").tag(Provider.deepseek)
                                Text("Custom").tag(Provider.custom)
                            }
                            .frame(width: 130)
                            Picker("Kind", selection: $sheetState.newKind) {
                                Text("API Relay").tag(AccountKind.relay)
                                Text("Official API").tag(AccountKind.officialApi)
                                Text("Official CLI").tag(AccountKind.officialCli)
                            }
                            .frame(width: 130)
                        }
                        HStack(spacing: 8) {
                            TextField("Models (comma-separated, e.g. gpt-6.2-sol)", text: $sheetState.newModelsText)
                                .textFieldStyle(.roundedBorder)
                                .font(.system(size: 12, design: .monospaced))
                            if sheetState.newKind == .relay {
                                TextField("Relay Base URL (https://.../v1)", text: $sheetState.newBaseUrl)
                                    .textFieldStyle(.roundedBorder)
                                    .font(.system(size: 12, design: .monospaced))
                            }
                        }
                        HStack(spacing: 8) {
                            SecureField("API Key / Secret (write-only → Keychain)", text: $sheetState.newSecret)
                                .textFieldStyle(.roundedBorder)
                            Button("Save Account") {
                                Task { await addAccount() }
                            }
                            .buttonStyle(.borderedProminent)
                            .disabled(sheetState.newLabel.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                        }
                        if let msg = sheetState.formMessage {
                            Text(msg)
                                .font(.system(size: 11.5))
                                .foregroundStyle(QuorumTheme.accent(scheme))
                        }
                    }
                    .padding(12)
                    .background(QuorumTheme.surfaceElevated(scheme), in: RoundedRectangle(cornerRadius: 12))
                    .overlay(RoundedRectangle(cornerRadius: 12).stroke(QuorumTheme.accent(scheme).opacity(0.4), lineWidth: 1))
                }

                ForEach(store.accounts) { account in
                    let quota = store.quotaOverview.items.first(where: { $0.accountId == account.id })
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                HStack(spacing: 6) {
                                    Text(account.label)
                                        .font(.system(size: 13.5, weight: .semibold))
                                    Text(account.kind.rawValue)
                                        .font(.system(size: 10.5, design: .monospaced))
                                        .padding(.horizontal, 6)
                                        .padding(.vertical, 2)
                                        .background(QuorumTheme.surfaceSubtle(scheme), in: Capsule())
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
                                QuotaRingGauge(snapshot: quota, size: 38)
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
                                Label("Source: \(quota.primarySource.rawValue)", systemImage: "antenna.radiowaves.left.and.right")
                            }
                            .font(.system(size: 11.5))
                            .foregroundStyle(QuorumTheme.inkSecondary(scheme))

                            TokenSparklineBars(
                                values: [12, 18, 9, 24, 38, 42, 31, 48, 52, 44, 60, 55],
                                tint: QuorumTheme.severityColor(quota.severity, scheme: scheme)
                            )
                        }
                    }
                    .padding(14)
                    .background(QuorumTheme.surfaceElevated(scheme), in: RoundedRectangle(cornerRadius: 12))
                    .overlay(RoundedRectangle(cornerRadius: 12).stroke(QuorumTheme.rimBorder(scheme), lineWidth: 0.75))
                }
            }
            .padding(16)
        }
    }

    private var syncPanel: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                if let sync = store.syncStatus {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("Remote Connectivity (LAN · Tailscale · Self-Hosted Relay)")
                            .font(.system(size: 14, weight: .semibold))
                        Text("Outside your local Wi-Fi, Quorum Studio connects directly over Tailscale MagicDNS or your self-hosted E2EE Relay (`quorumd relay`). Zero third-party cloud relays.")
                            .font(.system(size: 12))
                            .foregroundStyle(QuorumTheme.inkSecondary(scheme))

                        HStack(spacing: 12) {
                            syncStatusBadge(title: "LAN Bonjour", active: sync.lan.advertising, detail: sync.lan.addresses.first ?? "port \(sync.lan.port)")
                            syncStatusBadge(title: "Tailscale", active: sync.tailscale.detected, detail: sync.tailscale.magicDnsName ?? "Not detected")
                            syncStatusBadge(title: "Self-Hosted Relay", active: sync.relay.connected, detail: sync.relay.roomId ?? "Disconnected")
                        }
                    }
                    .padding(14)
                    .background(QuorumTheme.surfaceElevated(scheme), in: RoundedRectangle(cornerRadius: 12))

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
                            .buttonStyle(.borderedProminent)
                        }
                        Text("TLS Cert SHA-256 Fingerprint: \(sync.certFingerprint.prefix(32))…")
                            .font(.system(size: 11, design: .monospaced))
                            .foregroundStyle(QuorumTheme.inkTertiary(scheme))
                    }
                    .padding(14)
                    .background(QuorumTheme.surfaceElevated(scheme), in: RoundedRectangle(cornerRadius: 12))

                    VStack(alignment: .leading, spacing: 8) {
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
                            .buttonStyle(.bordered)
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
                            .padding(10)
                            .background(QuorumTheme.surfaceSubtle(scheme), in: RoundedRectangle(cornerRadius: 10))
                        }
                    }
                    .padding(14)
                    .background(QuorumTheme.surfaceElevated(scheme), in: RoundedRectangle(cornerRadius: 12))
                }
            }
            .padding(16)
        }
    }

    private func syncStatusBadge(title: String, active: Bool, detail: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 5) {
                Circle()
                    .fill(active ? QuorumTheme.severityColor(.green, scheme: scheme) : QuorumTheme.inkTertiary(scheme))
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
        .background(QuorumTheme.surfaceSubtle(scheme), in: RoundedRectangle(cornerRadius: 9))
    }

    private func addAccount() async {
        let models = sheetState.newModelsText
            .split(separator: ",")
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
        let dialect: ApiDialect? = switch sheetState.newProvider {
        case .anthropic: .anthropic
        case .google: .gemini
        default: .openai
        }
        let req = CreateAccountRequest(
            label: sheetState.newLabel.trimmingCharacters(in: .whitespacesAndNewlines),
            provider: sheetState.newProvider,
            kind: sheetState.newKind,
            dialect: sheetState.newKind == .officialCli ? nil : dialect,
            baseUrl: sheetState.newBaseUrl.isEmpty ? nil : sheetState.newBaseUrl,
            models: models.isEmpty ? ["gpt-6.2-sol"] : models,
            priority: sheetState.newPriority,
            secret: sheetState.newSecret.isEmpty ? nil : sheetState.newSecret
        )
        if store.connectionState.isLive {
            do {
                _ = try await store.apiClient.createAccount(req)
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
                dialect: req.dialect, baseUrl: req.baseUrl, models: req.models,
                priority: req.priority ?? 10, hasSecret: req.secret != nil,
                createdAt: now, updatedAt: now
            ))
            sheetState.newLabel = ""
            sheetState.newSecret = ""
            sheetState.showAddAccountForm = false
        }
    }
}
