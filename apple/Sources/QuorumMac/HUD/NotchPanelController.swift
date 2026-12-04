import AppKit
import QuorumKit
import QuorumUI
import SwiftUI

public enum HUDPlacementMode: String, CaseIterable, Sendable {
    case notch = "Notch"
    case leftEdge = "Left Edge"
    case rightEdge = "Right Edge"
}

@MainActor
public final class NotchPanelController {
    private var panel: NSPanel?
    public private(set) var isVisible: Bool = false
    public var placementMode: HUDPlacementMode = .notch {
        didSet { reposition(expanded: false) }
    }

    private let store: QuorumAppStore
    private let onJumpToWorkbench: () -> Void

    public init(store: QuorumAppStore, onJumpToWorkbench: @escaping () -> Void) {
        self.store = store
        self.onJumpToWorkbench = onJumpToWorkbench
    }

    public func toggle() {
        if isVisible {
            hide()
        } else {
            show()
        }
    }

    public func show() {
        if panel == nil {
            createPanel()
        }
        reposition(expanded: false)
        panel?.orderFrontRegardless()
        isVisible = true
    }

    public func hide() {
        panel?.orderOut(nil)
        isVisible = false
    }

    public func reposition(expanded: Bool) {
        guard let panel, let screen = NSScreen.main ?? NSScreen.screens.first else { return }
        let frame = screen.frame
        let visible = screen.visibleFrame
        let targetSize: NSSize
        let origin: NSPoint

        switch placementMode {
        case .notch:
            targetSize = expanded ? NSSize(width: 404, height: 396) : NSSize(width: 268, height: 38)
            origin = NSPoint(
                x: frame.midX - targetSize.width / 2,
                y: frame.maxY - targetSize.height - 6
            )
        case .leftEdge:
            targetSize = expanded ? NSSize(width: 388, height: 408) : NSSize(width: 64, height: 244)
            origin = NSPoint(
                x: visible.minX + 8,
                y: visible.midY - targetSize.height / 2
            )
        case .rightEdge:
            targetSize = expanded ? NSSize(width: 388, height: 408) : NSSize(width: 64, height: 244)
            origin = NSPoint(
                x: visible.maxX - targetSize.width - 8,
                y: visible.midY - targetSize.height / 2
            )
        }

        NSAnimationContext.runAnimationGroup { ctx in
            ctx.duration = 0.28
            ctx.timingFunction = CAMediaTimingFunction(name: .easeOut)
            panel.animator().setFrame(NSRect(origin: origin, size: targetSize), display: true)
        }
    }

    private func createPanel() {
        let initialRect = NSRect(x: 400, y: 800, width: 268, height: 38)
        let panel = NSPanel(
            contentRect: initialRect,
            styleMask: [.borderless, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.level = .statusBar
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary]
        panel.hasShadow = true
        panel.isMovableByWindowBackground = true

        let rootView = FloatingHUDView(
            store: store,
            placementMode: { [weak self] in self?.placementMode ?? .notch },
            onToggleExpansion: { [weak self] expanded in
                self?.reposition(expanded: expanded)
            },
            onCyclePlacement: { [weak self] in
                guard let self else { return }
                let all = HUDPlacementMode.allCases
                if let idx = all.firstIndex(of: self.placementMode) {
                    self.placementMode = all[(idx + 1) % all.count]
                }
            },
            onJumpToWorkbench: onJumpToWorkbench
        )
        let hostingView = NSHostingView(rootView: rootView)
        hostingView.wantsLayer = true
        hostingView.layer?.backgroundColor = NSColor.clear.cgColor
        panel.contentView = hostingView
        self.panel = panel
    }
}
