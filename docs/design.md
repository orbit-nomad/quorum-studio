# Quorum Studio — Cross-Platform Design Specification (`docs/design.md`)

> **Author:** Antigravity (`Gemini 4 Neon High`)  
> **Scope:** Native macOS 26 · iOS 26 (iPhone) · watchOS 26 (Apple Watch)  
> **Material System:** Official **Apple Liquid Glass** (`glassEffect(_:in:)`, `GlassEffectContainer`, `glassEffectID`, `.buttonStyle(.glass / .glassProminent)`, `scrollEdgeEffectStyle(.soft)`, `backgroundExtensionEffect()`, and `NSGlassEffectView`) + **CodexBar** frosted multi-AI telemetry cards  
> **Surface Mode:** **Operate** (precision, scanability, calm authority, zero clutter — brand lives in optical Liquid Glass refraction, typography, quota pace markers, and fluid spring physics)

---

## 1. Design Provenance & Synthesized Skills

This specification synthesizes Apple's Human Interface Guidelines (HIG), top open-source multi-agent workbench references, and high-star SwiftUI & design-engineering agent skills into one cohesive system:

| Source / Skill | Key Principles Adopted in Quorum Studio |
| :--- | :--- |
| **[`jazzenchen/agent-hud-open`](https://github.com/jazzenchen/agent-hud-open)** | Notch-anchored HUD & edge-docked Simple Mode; color-coded breathing quota glow (`<70%` green, `70–90%` amber, `>=90%` crimson); progressive disclosure (Hover summary → Click burn rate & 24h bars); inline `Allow once / Always / Deny` permission banner; desk-to-phone-to-wrist continuity. |
| **[`stablyai/orca`](https://github.com/stablyai/orca)** | Multi-agent parallel workspace lanes, Git worktree badges, remote runtime health indicators, and keyboard-first task switching. |
| **[`pingdotgg/t3code`](https://github.com/pingdotgg/t3code)** | Clean conversation-first thread list, crisp inline diff review cards, and thumb-friendly mobile approval & continuation controls. |
| **`AvdLee/SwiftUI-Agent-Skill` (~3.7k★)** & **`twostraws/swiftui-agent-skill`** | Modern SwiftUI (`@Observable`, `ViewThatFits`, `containerRelativeFrame`, semantic Dynamic Type, stable identity in `ForEach`, lightweight view bodies, zero `UIScreen.main` hacks). |
| **`Wholiver/swiftui-design-skill`** & **`pbakaus/impeccable`** | Strict **Anti-AI-Slop** discipline: no generic unstyled Settings lists, no rainbow neon clutter, deliberate surface hierarchy, purposeful whitespace, and authentic native materials. |
| **`apple-design` (WWDC Fluid Interfaces)** & **`write-swift`** | Critically damped UI springs (`damping: 1.0`, `response: 0.32`), momentum-aware drag springs (`damping: 0.82`), interruptible window morphs, symmetric enter/exit paths, optical tracking, and Swift 6 MainActor-isolated UI state. |

---

## 2. Visual Identity & Aesthetic Direction

### Brand Mood: **"Precision Research Observatory"**
Quorum Studio should feel like a calm, tactile scientific instrument crafted by Apple — never a noisy cyberpunk dashboard. Most of the canvas stays quiet and high-contrast so that **agent state, code diffs, research evidence, and quota thresholds** pop immediately without eye strain during 8-hour sessions.

### 2.1 Semantic Color Tokens (`QuorumTheme`)

All colors adapt automatically to **Light Mode** and **Dark Mode** (with Dark Mode as the default observatory aesthetic on macOS, and true-black OLED backgrounds on watchOS).

| Token | Dark Mode (Hex / Material) | Light Mode (Hex / Material) | Semantic Role |
| :--- | :--- | :--- | :--- |
| `surface.canvas` | `#0E1116` | `#F6F7F9` | Primary workspace background |
| `surface.sidebar` | `.ultraThinMaterial` over `#131720` | `.ultraThinMaterial` over `#ECEFF4` | Translucent navigation & project rail |
| `surface.elevated` | `#161B24` + `1pt` `#FFFFFF14` top rim | `#FFFFFF` + `1pt` `#0F172A12` rim | Cards, approval sheets, diff containers |
| `surface.hudGlass` | `.regularMaterial` tinted `#0B0E14CC` | `.regularMaterial` tinted `#FFFFFFCC` | macOS Notch / Edge HUD capsule |
| `ink.primary` | `#F1F5F9` | `#0F172A` | Primary titles, body copy, code |
| `ink.secondary` | `#94A3B8` | `#475569` | Metadata, timestamps, git branches |
| `ink.tertiary` | `#64748B` | `#94A3B8` | Subtle dividers, inactive badges |
| `accent.quorum` | `#3B82F6` (Cobalt Pulse) | `#2563EB` | Primary interactive accent & active selection |
| `quota.healthy` | `#22C55E` (Emerald) | `#16A34A` | Usage `< 70%` / Active running / Passed |
| `quota.warning` | `#F59E0B` (Amber) | `#D97706` | Usage `70% – 89%` / Waiting approval / Review bounce |
| `quota.critical` | `#EF4444` (Crimson) | `#DC2626` | Usage `>= 90%` / Quota exhausted / Hard-paused |
| `agent.gemini` | `#38BDF8` (Sky) | `#0284C7` | Gemini planner badge |
| `agent.claude` | `#F97316` (Terracotta) | `#EA580C` | Claude Code planner badge |
| `agent.gpt` | `#10B981` (Mint) | `#059669` | ChatGPT reviewer & final acceptor badge |
| `agent.codex` | `#A78BFA` (Violet) | `#7C3AED` | Codex MCP coder badge |
| `agent.deepseek` | `#60A5FA` (Deep Blue) | `#2563EB` | DeepSeek Harness reviewer badge |
| `agent.antigravity` | `#F43F5E` (Neon Rose) | `#E11D48` | Antigravity tester & aesthetic polisher badge |

> **Accessibility & Contrast Rules**:
> - Text over translucent materials uses vibrancy and minimum **4.5:1** contrast (`>= 7:1` for primary code and approval actions).
> - Under `accessibilityReduceTransparency`, all `.ultraThinMaterial` / `.regularMaterial` surfaces collapse cleanly to solid `surface.elevated` with a crisp `1pt` hairline border.

### 2.2 Typography System (SF Pro + SF Mono)

Respect Dynamic Type across all three platforms; apply size-specific optical tracking:

| Role | Font | Size (macOS / iOS) | Weight | Tracking | Usage |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `display.title` | SF Pro Display | `22pt` / `24pt` | Semibold | `-0.02em` | Workspace header, onboarding hero |
| `section.heading` | SF Pro Text | `14pt` / `15pt` | Semibold | `-0.01em` | Panel headers, workflow node titles |
| `body.message` | SF Pro Text | `13.5pt` / `15pt` | Regular | `0` | Conversation bubbles, plans, review notes |
| `meta.label` | SF Pro Text | `11.5pt` / `12pt` | Medium | `+0.01em` | Branches, status chips, reset countdowns |
| `code.mono` | SF Mono | `12.5pt` / `13pt` | Regular | `0` | Diffs, terminal output, MCP tool payloads |
| `metric.tabular` | SF Pro Rounded | `13pt` / `14pt` | Semibold + `.monospacedDigit()` | `0` | Percentages, balances (`$14.82`), burn rate |

### 2.3 Spacing & Elevation Grid
- Base rhythm: **4pt** micro-step (`4 / 8 / 12 / 16 / 20 / 24`).
- Corner radii: **Concentric radii** (`outerRadius = innerRadius + padding`): Window/sheet `16pt`, Cards `12pt`, Buttons/Chips `8pt`, Pills/HUD Capsules `.capsule`.
- Minimum interactive targets: **`44×44pt`** on iOS, **`32×28pt`** on macOS toolbar/list controls, **`40pt` full-width pills** on watchOS.

---

## 3. Fluid Motion & Window Morphing Grammar

Every transition follows Apple's *Designing Fluid Interfaces* physics: **interruptible, velocity-preserving, symmetric entry/exit, zero arbitrary delays**.

| Interaction | SwiftUI Spring Curve | Behavior & Interruptibility |
| :--- | :--- | :--- |
| Standard UI state / panel toggle | `.spring(duration: 0.32, bounce: 0.0)` | Critically damped; zero overshoot on menus, tabs, or inspectors. |
| macOS Notch HUD expand / collapse | `.spring(duration: 0.36, bounce: 0.14)` | Expands downward symmetrically from the notch anchor; moving cursor off immediately reverses from live presentation frame. |
| Edge-docked Simple HUD drag & snap | `.interactiveSpring(response: 0.34, dampingFraction: 0.82)` | Tracks pointer 1:1 with grab offset; projects release velocity to snap cleanly to left, right, or top screen edge. |
| Workflow node handoff pulse | `.easeInOut(duration: 1.4).repeatForever(autoreverses: true)` | Subtle 1px halo breathe on the active node; immediately stops when `accessibilityReduceMotion` is enabled. |
| Approval sheet / inspector drawer | `.spring(duration: 0.30, bounce: 0.0)` | Slides in and dismisses along the **exact same edge**; never locks out background clicks for non-modal panels. |
| Reduced Motion fallback | `.easeOut(duration: 0.18)` | Replaces all spring/slide morphs with gentle opacity cross-fades; disables breathing glows and parallax. |

---

## 4. Platform-Specific Information Architecture & Interactions

### 4.1 macOS App — Main Workbench + Floating Quota HUD

The macOS app operates in **two seamlessly linked window modes** (user can run both simultaneously or toggle with `⌘⇧H`):

#### A. Main Workbench Window (`NavigationSplitView` + Adaptive Inspector)
1. **Left Rail (`240–280pt`, collapsible)**:
   - **Mode Switcher Segmented Control**: `Chat` (Single) · `Serial Flow` (Shared Workspace) · `Parallel` (Worktrees).
   - **Active Workspaces & Sessions**: Grouped by repository/project, showing git branch/worktree badge, agent color dot, and live status badge (`Running`, `1 Waiting`, `Paused: Quota`).
   - **Bottom Live Quota Dock** (inspired by `agent-hud-open`): Compact stacked quota bars & balances for all active providers (`Gemini`, `Claude`, `GPT`, `Codex`, `DeepSeek`, `Antigravity`), color-coded green/amber/red. Clicking any row opens the **Account Pool & Relay Drawer** (switch active account, inspect failover chain, edit relay endpoint, toggle strict pause-on-exhausted).
2. **Center Stage (Fluid Primary Canvas)**:
   - **Top Mode Bar**: Displays current execution mode pill (`Shared Workspace · Write Lock: Codex` or `Worktree: feature/backend`), Git checkpoint breadcrumb, and Pause/Resume / Emergency Stop controls.
   - **Interactive Pipeline Strip (Multi-Agent Modes)**: Compact horizontal/DAG flow bar showing all configured nodes (`Gemini + Claude → GPT Review → Codex ↔ DeepSeek → Antigravity → GPT Accept`) with live loop iteration counter (`Review Loop 1/3`). Clicking **"Customize Pipeline"** expands the **Visual Orchestration Editor** where users can add, reorder, edit prompts/models/effort, or **delete any agent** (with live DAG dependency validation & one-click edge rewiring).
   - **Conversation & Execution Stream**: Clean typographic stream distinguishing User prompts, Agent reasoning summaries, Structured Handoff Artifacts (Plan A/B comparison cards, Review Verdict badges), and **Pinned Inline Approval Banner** directly above the composer (`Allow Once` · `Allow for Workspace` · `Deny` with diff/command preview).
   - **Composer Bar**: Multi-line input with `@agent` targeting, workspace picker, research attachment dropzone (PDF/paper URL), and `⌘↵` send.
3. **Right Inspector (`320–420pt`, toggleable `⌘⌥I`)**:
   - Four crisp tabs: **Tasks** (live step checklist), **Changes** (unified syntax-highlighted Git diff + per-file revert), **Terminal** (embedded PTY stream per worktree), and **Research** (arXiv citations, GPU job metrics, experiment snapshots).

#### B. Floating Notch / Edge HUD (`NSPanel`, `.floating` level, `.canJoinAllSpaces`)
Inspired directly by `jazzenchen/agent-hud-open`:
- **Notch Mode (MacBook notch displays)**: Wraps flush around the hardware notch with an ultra-subtle breathing edge glow reflecting the highest-pressure quota segment.
  - **Idle**: Slim 24pt pill showing active agent dots + waiting-approval badge count.
  - **Hover**: Fluidly morphs open (`360×260pt` translucent glass) showing all agent quotas/balances, reset countdowns, burn rate toggle, and active sessions.
  - **Approval Interruption**: Automatically expands a focused approval strip (`Codex wants to run npm test` → `Deny` / `Allow once`) with one-click **"Jump to Session"** to focus the Main Workbench window.
- **Simple Edge Mode (External displays / user preference)**: Draggable vertical/horizontal translucent pill docked to any screen edge showing agent icons inside circular quota rings.

#### C. Global Keyboard Shortcuts
- `⌘K`: Command Palette (jump to any session, switch worktree, trigger workflow template, switch account).
- `⌘N`: New Task (choose Single / Serial Shared / Parallel Worktree).
- `⌘⇧H`: Toggle Floating Notch/Edge HUD visibility.
- `⌘⇧A`: Focus next pending Approval request (`⌘↵` Allow once, `⌘⌫` Deny).
- `⌘⇧P`: Pause / Resume active orchestration pipeline.

---

### 4.2 iPhone App (`iOS`) — Mobile Companion & Remote Command

Designed for **one-handed thumb ergonomics** when away from the Mac (connected via LAN Bonjour, Tailscale, or Self-Hosted Relay):

1. **Tab Bar (4 Direct, Specific Tabs)**:
   - **Pulse (Overview)**: Connection status chip (`MacBook Pro · Tailscale`), urgent **Waiting for Approval** action cards at the top, active multi-agent pipeline progress cards, and horizontal scrollable **Quota & Balance Rings**.
   - **Sessions**: Project-grouped threads across Single, Serial, and Parallel worktrees. Tapping opens the full streaming conversation + collapsible **Plan / Diff** sheet so you can review code changes and steer agents from anywhere.
   - **Pipelines**: View and trigger saved workflows, toggle nodes on/off, or pause/resume running tasks.
   - **Accounts**: Live balance & usage breakdown per official account / API relay, 24h token sparklines, failover order, and strict-pause toggle.
2. **Dynamic Island & Live Activities (`ActivityKit`)**:
   - Compact leading: active Agent glyph + status dot; trailing: loop progress (`4/6`).
   - Expanded Island: current pipeline stage (`Codex ↔ DeepSeek · Loop 1/3`), quota health bar, and quick jump to pending approval.
3. **Haptic Harmony**:
   - Approval requested: `.warning` notification haptic.
   - Approval committed (`Allow`): crisp `.light` impact on tap-down + `.success` on daemon ack.
   - Quota exhausted hard-pause: distinct `.error` triple-pulse so you notice immediately.

---

### 4.3 watchOS App (`Apple Watch`) — Glanceable Wrist Control

Built for **2-second glanceability** and zero-friction micro-decisions:

1. **Root Vertical Tab / Digital Crown Stack**:
   - **Approvals First**: If any agent is waiting for tool/write permission, the approval card takes screen 1 immediately with agent name, 2-line command/file summary, and large full-width **`Allow`** (green) & **`Deny`** (red) buttons.
   - **Active Pipelines**: Live node name, elapsed time, and `Pause` / `Resume` button + **Dictation / Voice Reply** to send a quick steering instruction back to the active session.
   - **Quota Glance**: Compact 2×3 grid of circular progress gauges showing each provider's remaining quota % or balance, colored green / amber / red.
2. **Watch Face Complications (`WidgetKit`)**:
   - Circular gauge showing highest-usage quota ring + waiting approval count badge.
   - Rectangular complication showing active pipeline step (e.g., `Quorum · Codex → DeepSeek · 1 wait`).

---

## 5. Empty, Loading, Error & Quota-Paused States

Great **Operate** UI proves its craft in edge states:
- **Daemon Disconnected**: Non-blocking top status banner showing last synced timestamp, auto-reconnect backoff countdown, and one-tap **Switch to Tailscale / Self-Hosted Relay** button (never wipes cached conversation/diff view).
- **Quota Exhausted (Strict Guardrail Mode)**: Clear amber/crimson **Pipeline Paused** card naming the exact exhausted agent & model (e.g., `Codex (GPT-6.2 Sol High) reached 100% session limit`), displaying the saved Git Checkpoint SHA, with actions: **`Switch to Next Account`** (when failover enabled) or **`Resume After Refill`**.
- **Node Deletion Validation**: Inline popover highlighting affected edges before deletion, showing live preview of proposed edge reconnection (`Claude Code → Codex` when deleting `ChatGPT Review`) with single-click confirm.

---

## 6. SwiftUI Component Architecture Checklist (`QuorumKit` + Targets)

To uphold `write-swift` & `AvdLee/SwiftUI-Agent-Skill` standards:
1. **Shared `QuorumKit` Swift Package** (`nonisolated` networking/DTOs + `@MainActor @Observable` `QuorumStore` view state) reused identically by macOS, iOS, and watchOS.
2. **Zero Business Logic in View Bodies**: Every SwiftUI view stays under ~150 lines by composing small semantic subviews (`QuotaRingGauge`, `PipelineNodePill`, `ApprovalActionBanner`, `UnifiedDiffCard`, `AgentAvatarBadge`).
3. **Strict Swift 6 Concurrency**: `defaultIsolation(MainActor.self)` on app UI targets; `URLSession` WebSocket + REST client cleanly decoupled in `QuorumClient` (`actor` / `Sendable` DTOs).
4. **Full Accessibility**: VoiceOver labels on every quota ring and node state, full keyboard focus rings on macOS, Dynamic Type scaling without clipped text (`ViewThatFits` for compact toolbars), and `accessibilityReduceMotion` / `accessibilityReduceTransparency` compliance.
