import AppKit
import Observation
import QuorumKit
import QuorumUI
import SwiftUI

@MainActor
@Observable
final class QuorumMacRuntime {
    let store = QuorumAppStore()
    let daemonManager = DaemonManager()
    var hudController: NotchPanelController?

    func bootstrap() async {
        if hudController == nil {
            let controller = NotchPanelController(store: store) {
                NSApplication.shared.activate(ignoringOtherApps: true)
            }
            hudController = controller
            controller.show()
        }
        await daemonManager.ensureStarted()
        await store.connect()
    }

    func toggleHUD() {
        hudController?.toggle()
    }
}

@main
struct QuorumMacApp: App {
    private let runtime = QuorumMacRuntime()

    var body: some Scene {
        WindowGroup("Quorum Studio", id: "workbench") {
            MainWorkbenchView(store: runtime.store, onToggleHUD: { runtime.toggleHUD() })
                .frame(minWidth: 1080, minHeight: 680)
                .task {
                    await runtime.bootstrap()
                }
        }
        .defaultSize(width: 1320, height: 840)
        .commands {
            CommandMenu("Quorum") {
                Button("Toggle Floating HUD") { runtime.toggleHUD() }
                    .keyboardShortcut("h", modifiers: [.command, .shift])
                Button("Pause / Resume Active Pipeline") {
                    Task { await runtime.store.togglePauseActiveTask() }
                }
                .keyboardShortcut("p", modifiers: [.command, .shift])
                Divider()
                Button("Refresh Quotas & Sessions") {
                    Task { await runtime.store.refreshAll() }
                }
                .keyboardShortcut("r", modifiers: .command)
            }
        }

        MenuBarExtra {
            VStack(alignment: .leading, spacing: 8) {
                Text("Quorum Studio")
                    .font(.headline)
                Text(runtime.store.connectionState.label)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                Divider()
                ForEach(runtime.store.quotaOverview.items.prefix(4)) { snap in
                    HStack {
                        Text(snap.label)
                        Spacer()
                        Text(snap.balance?.formatted ?? "\(Int((snap.usedPercent ?? 0).rounded()))%")
                            .monospacedDigit()
                    }
                    .font(.caption)
                }
                Divider()
                Button("Toggle Floating HUD (⌘⇧H)") { runtime.toggleHUD() }
                Button("Open Workbench") {
                    NSApplication.shared.activate(ignoringOtherApps: true)
                }
                Button("Quit Quorum Studio") {
                    runtime.daemonManager.stopIfManaged()
                    NSApplication.shared.terminate(nil)
                }
            }
            .padding(10)
            .frame(width: 240)
        } label: {
            Label("Quorum", systemImage: runtime.store.pendingApprovals.isEmpty ? "point.3.connected.trianglepath.dotted" : "hand.raised.fill")
        }
        .menuBarExtraStyle(.window)
    }
}
