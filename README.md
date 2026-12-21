<a id="top"></a>

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/quorum-hero-en-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/quorum-hero-en-light.png" />
  <img src="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/quorum-hero-en-light.png" alt="Quorum Studio — Native macOS 26, iPhone & Apple Watch Multi-Agent Dev & Research Platform" width="100%" />
</picture>

<br /><br />

<p>
  <strong>One Native Apple Liquid Glass Studio for Your Entire AI Quorum.</strong><br />
  <sub>Orchestrate on your Mac &middot; Monitor every AI quota like CodexBar &middot; Review diffs on your iPhone &middot; Approve tools on your wrist.</sub>
</p>

<p>
  <a href="https://github.com/orbit-nomad/quorum-studio/stargazers"><img src="https://img.shields.io/github/stars/orbit-nomad/quorum-studio?style=flat-square&logo=github&color=2563EB&labelColor=0F172A" alt="GitHub Stars" /></a>
  <img src="https://img.shields.io/badge/Apple-macOS%2026%20%7C%20iOS%2026%20%7C%20watchOS%2026-0F172A?style=flat-square&logo=apple&logoColor=white" alt="Apple 26 Liquid Glass" />
  <img src="https://img.shields.io/badge/Swift-6.2%2B-F05138?style=flat-square&logo=swift&logoColor=white&labelColor=0F172A" alt="Swift 6.2+" />
  <img src="https://img.shields.io/badge/Node.js-24%20ESM-10B981?style=flat-square&logo=nodedotjs&logoColor=white&labelColor=0F172A" alt="Node 24 ESM" />
  <img src="https://img.shields.io/badge/Quotas-CodexBar%20Multi--AI%20(Gemini%2B)-F59E0B?style=flat-square&labelColor=0F172A" alt="CodexBar Multi-AI Quotas" />
  <img src="https://img.shields.io/badge/Tests-167%20Node%20%2B%209%20Swift-0891B2?style=flat-square&labelColor=0F172A" alt="167 Node + 9 Swift Tests" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-64748B?style=flat-square&labelColor=0F172A" alt="MIT License" /></a>
</p>

<p>
  <strong>English</strong> &nbsp;&middot;&nbsp; <a href="README.zh-CN.md">简体中文</a>
</p>

<p>
  <a href="#why-quorum">Why Quorum</a> &bull;
  <a href="#showcase">Liquid Glass Showcase</a> &bull;
  <a href="#architecture">Architecture</a> &bull;
  <a href="#capabilities">Capabilities</a> &bull;
  <a href="#continuity">Apple Continuity</a> &bull;
  <a href="#quick-start">Quick Start</a> &bull;
  <a href="#structure">Structure</a>
</p>

<sub><em>Banners and all macOS / iOS / watchOS interface previews automatically follow your GitHub &amp; system Light / Dark theme.</em></sub>

</div>

<br />

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/divider-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/divider-light.svg" />
    <img src="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/divider-dark.svg" width="100%" alt="" />
  </picture>
</div>

<a id="why-quorum"></a>

## Why Quorum Studio?

**Quorum Studio** is a standalone native Apple multi-agent engineering &amp; scientific research platform (**macOS 26 · iOS 26 · watchOS 26**) built on Apple's official **Liquid Glass** SwiftUI APIs (`glassEffect()`, `GlassEffectContainer`, `glassEffectID`, `.buttonStyle(.glass / .glassProminent)`), powered by a single-owner control plane (`quorumd`) and a policy-gated MCP Hub (`quorum-mcp`).

| Dimension | Ad-Hoc CLI Tabs &amp; Web Chats | **Quorum Studio** |
| :--- | :--- | :--- |
| **Workspace Safety** | Agents overwrite each other's files silently | Strict FIFO write locks (`serial_shared`), isolated `git worktree` lanes (`parallel_worktree`), and automatic Git checkpoints |
| **Multi-AI Quota Awareness** | Hit silent rate limits mid-refactor | **CodexBar-style Multi-AI Quota Engine** (Gemini Pro/Flash/Lite OAuth, Codex, Claude, Antigravity, Copilot, DeepSeek &amp; more) with pace markers &amp; hard pause gates |
| **Pipeline Flexibility** | Rigid hardcoded agent chains | Visual &amp; declarative YAML **DAG** — swap, reorder, or safely delete any node with live dry-run edge rewiring |
| **Away-from-Desk Continuity** | Stuck waiting at your terminal | Native **iPhone 26** (`Pulse`, inline Diffs, Dynamic Island) &amp; **Apple Watch 26** wrist approvals over LAN, Tailscale, or self-hosted E2EE Relay |
| **Native Craft** | Heavy Electron wrappers | Pure **Swift 6.2 + Apple 26 Liquid Glass** with `NavigationSplitView`, native `.inspector`, `MenuBarExtra`, and Floating Notch HUD |

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/divider-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/divider-light.svg" />
    <img src="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/divider-dark.svg" width="100%" alt="" />
  </picture>
</div>

<a id="showcase"></a>

## Liquid Glass Interface Showcase

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/ui-showcase-liquid-glass-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/ui-showcase-liquid-glass-light.png" />
    <img src="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/ui-showcase-liquid-glass-dark.png" alt="Quorum Studio macOS 26, iOS 26 & watchOS 26 Liquid Glass Interface Showcase" width="960" />
  </picture>
  <br />
  <strong>Unified Desk-to-Wrist Continuity</strong><br />
  <sub>macOS 26 Workbench (<code>NavigationSplitView</code> + native <code>.inspector</code> + <code>GlassEffectContainer</code> pipeline &amp; quota dock) &middot; Floating Notch HUD &middot; iOS 26 <code>Pulse</code> with floating Liquid Glass Tab Bar &amp; Bottom Accessory &middot; watchOS 26 Wrist Approvals.</sub>
</p>

<br />

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/quota-codexbar-showcase-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/quota-codexbar-showcase-light.png" />
    <img src="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/quota-codexbar-showcase-dark.png" alt="Quorum Studio CodexBar-Style Multi-AI Quota Popover, Notch HUD & Provider Matrix" width="960" />
  </picture>
  <br />
  <strong>CodexBar-Style Multi-AI Quota Telemetry</strong><br />
  <sub><code>MenuBarExtra</code> Liquid Glass Popover (Gemini <code>Pro / Flash / Flash Lite</code> with pace markers) &middot; Expanded Floating Notch HUD (Claude <code>5h / Weekly / Opus</code> + inline tool approval) &middot; Unified Multi-AI Provider Matrix via <code>GET /api/v1/quotas/providers</code>.</sub>
</p>

<details>
<summary><strong>🌗 Preview Light &amp; Dark Appearance Side-by-Side</strong></summary>
<br />
<table>
  <tr>
    <th width="50%">☀️ Light Mode · Apple 26 Liquid Glass</th>
    <th width="50%">🌙 Dark Mode · Apple 26 Liquid Glass</th>
  </tr>
  <tr>
    <td><img src="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/ui-showcase-liquid-glass-light.png" alt="Quorum Studio Light Mode" width="100%" /></td>
    <td><img src="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/ui-showcase-liquid-glass-dark.png" alt="Quorum Studio Dark Mode" width="100%" /></td>
  </tr>
  <tr>
    <td><img src="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/quota-codexbar-showcase-light.png" alt="Quorum Quota Light Mode" width="100%" /></td>
    <td><img src="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/quota-codexbar-showcase-dark.png" alt="Quorum Quota Dark Mode" width="100%" /></td>
  </tr>
</table>
<sub><em>Rendered reproducibly at 2&times; Retina via <a href="https://github.com/orbit-nomad/quorum-studio/blob/assets/assets/diagrams/generate_ui_showcase.py">generate_ui_showcase.py</a>.</em></sub>
</details>

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/divider-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/divider-light.svg" />
    <img src="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/divider-dark.svg" width="100%" alt="" />
  </picture>
</div>

<a id="architecture"></a>

## Framework Architecture &amp; Six-Agent Pipeline

<div align="center">
  <img src="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/framework.png" alt="Quorum Studio Native Multi-Agent Dev & Research Framework" width="100%" />
</div>

<br />

<p align="center">
  <img src="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/six-agent-template.png" alt="Workspace Modes and Default Six-Agent Collaboration Pipeline" width="960" /><br />
  <sub>Declarative default workflow in <a href="workflows/default-six-agent.yaml">workflows/default-six-agent.yaml</a> &middot; Scientific experiment template in <a href="workflows/research-experiment.yaml">workflows/research-experiment.yaml</a></sub>
</p>

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/divider-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/divider-light.svg" />
    <img src="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/divider-dark.svg" width="100%" alt="" />
  </picture>
</div>

<a id="capabilities"></a>

## Core Capabilities

<table>
  <tr>
    <td width="50%" valign="top">
      <h4>1. Apple 26 Liquid Glass &amp; Native Navigation</h4>
      <ul>
        <li><strong>Official Liquid Glass APIs</strong>: Built on <code>glassEffect(_:in:)</code>, <code>GlassEffectContainer</code>, <code>glassEffectID</code> morphing, <code>.buttonStyle(.glass / .glassProminent)</code>, <code>scrollEdgeEffectStyle(.soft)</code>, and automatic Reduce Transparency fallbacks.</li>
        <li><strong>Platform-True HIG</strong>: macOS 26 <code>NavigationSplitView</code> + <code>.inspector</code> + <code>MenuBarExtra</code>; iOS 26 <code>Tab</code> bar with <code>.tabBarMinimizeBehavior(.onScrollDown)</code> &amp; <code>.tabViewBottomAccessory</code>; watchOS 26 vertical-page approvals.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h4>2. CodexBar-Style Multi-AI Quota Engine</h4>
      <ul>
        <li><strong>Zero-Config Discovery (<code>GET /api/v1/quotas/providers</code>)</strong>: Modeled on <a href="https://github.com/steipete/CodexBar"><code>steipete/CodexBar</code></a> — probes <strong>Gemini</strong> (Google Code Assist OAuth: <code>Pro / Flash / Flash Lite</code> 24h buckets &amp; token refresh), <strong>Codex</strong>, <strong>Claude</strong>, <strong>Antigravity</strong>, <strong>Copilot</strong>, <strong>Cursor</strong>, <strong>DeepSeek</strong>, <strong>OpenRouter</strong>, <strong>Kimi</strong>, <strong>MiniMax</strong>, <strong>Z.ai</strong>, LiteLLM, and NewAPI.</li>
        <li><strong>Pace Forecast &amp; Hard Guardrails</strong>: Single-Canvas progress bars with pace ticks (<code>Headroom / On track / Ahead / Burning fast</code>), <code>% left</code> vs <code>% used</code> toggle, and strict <code>pauseOnQuotaExhausted</code> Git checkpointing.</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h4>3. Three Workspace Scheduling Modes</h4>
      <ul>
        <li><strong>Single-Agent (<code>single</code>)</strong>: Direct chat with scratch, read-only exported snapshot, or write-locked mounts.</li>
        <li><strong>Serial Collaboration (<code>serial_shared</code>)</strong>: Parallel read-only planning &amp; cross-debate, followed by FIFO write-locked coding &amp; Git checkpoints.</li>
        <li><strong>Parallel Coding (<code>parallel_worktree</code>)</strong>: Isolated <code>git worktree</code> lanes with independent branches, PTY terminals, pause/resume, and merge / <code>gh pr create</code>.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h4>4. Customizable DAG &amp; Scoped MCP Hub</h4>
      <ul>
        <li><strong>Safe Node Deletion &amp; Live Rewiring</strong>: Rebind, reorder, or delete any AI node with live DAG validation and dry-run edge rewiring before mutating.</li>
        <li><strong>Dual Quality Loops &amp; Bridge</strong>: Bounded <code>maker_checker</code> (Codex &rlarr; DeepSeek) and <code>self_refine</code> (Antigravity Test &amp; Aesthetic) loops + HMAC-scoped <code>quorum-mcp</code> &amp; optional <a href="https://github.com/smilingsand/transceiver"><code>transceiver</code></a> HTTP bridge.</li>
      </ul>
    </td>
  </tr>
</table>

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/divider-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/divider-light.svg" />
    <img src="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/divider-dark.svg" width="100%" alt="" />
  </picture>
</div>

<a id="continuity"></a>

## Native Apple Continuity

| Platform | Experience &amp; Interaction Craft | Connectivity |
| :--- | :--- | :--- |
| **macOS 26 (`QuorumMac`)** | Native `NavigationSplitView` + `.inspector` (`Tasks · Quotas · Changes · Terminal · Research`), Liquid Glass `GlassEffectContainer` pipeline strip &amp; composer, CodexBar `MenuBarExtra` popover, `⌘N` launcher, `⌘K` Command Palette, and **Floating Notch / Edge HUD** (`⌘⇧H`). | Loopback `http://127.0.0.1:47200` + `quorum.v1` WS |
| **iOS 26 (`QuorumPhone`)** | Modern iOS 26 `Tab` navigation (`Pulse · Quotas · Sessions · Pipelines`) with `.tabBarMinimizeBehavior(.onScrollDown)` &amp; live `.tabViewBottomAccessory`, haptic approvals, full CodexBar Multi-AI Quotas hub, inline Diff detents, and **Dynamic Island Live Activities**. | LAN Bonjour (`_quorum._tcp`) &middot; **Tailscale** MagicDNS &middot; **Self-Hosted E2EE Relay** |
| **watchOS 26 (`QuorumWatch`)** | Vertical-page Liquid Glass `Allow` / `Deny` wrist controls, pipeline Pause/Resume + voice steer, 2&times;3 circular multi-AI Quota Glance grid (Gemini, Codex, Claude, Antigravity, DeepSeek, Copilot), and **Complications**. | `WatchConnectivity` via iPhone + direct pinned HTTPS fallback |

<details>
<summary><strong>⌨️ macOS Keyboard Shortcuts</strong></summary>
<br />

| Shortcut | Action |
| :--- | :--- |
| `⌘N` | Open New Task / Single-Agent Session launcher |
| `⌘K` | Open instant Liquid Glass Command Palette (switch modes, refresh quotas, toggle HUD or pipeline) |
| `⌘⇧H` | Toggle Floating Liquid Glass Notch / Edge-Docked Quota HUD |
| `⌘⌥I` | Toggle native right `.inspector` (`Tasks · Quotas · Changes · Terminal · Research`) |
| `⌘⇧P` | Pause or resume the active orchestration pipeline |
| `⌘R` | Refresh live Multi-AI quotas (CodexBar probes), balances, and session snapshots |

</details>

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/divider-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/divider-light.svg" />
    <img src="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/divider-dark.svg" width="100%" alt="" />
  </picture>
</div>

<a id="quick-start"></a>

## Quick Start

### Prerequisites
- **macOS 26+** with **Swift 6.2+** (Command Line Tools or Xcode 26+)
- **Node.js 24+** (`node -v` &ge; `24.0.0`) &amp; **Git 2.38+**
- Optional CLIs: `gh`, `tailscale`, `codex`, `claude`, `gemini`, `agy`, `dsh`, `xcodegen`

```bash
# 1. Clone, install & run full verification suite (TS typecheck + 167 Node tests + Swift 6 build + 9 Swift E2E tests)
git clone https://github.com/orbit-nomad/quorum-studio.git
cd quorum-studio
npm install
./.quorum/verify.sh

# 2. Launch control plane daemon (http://127.0.0.1:47200)
npm start

# 3. Build & run native macOS 26 Workbench + MenuBar Popover + Floating HUD
swift build --package-path apple
./apple/.build/debug/QuorumMac
```

<details>
<summary><strong>Optional Services: Self-Hosted E2EE Relay, MCP Bridge &amp; iOS/watchOS Xcode Project</strong></summary>

```bash
# Run your own self-hosted E2EE Relay for off-LAN iPhone & Apple Watch connectivity
node core/src/main.ts relay

# Start MCP stdio server or transceiver-compatible Streamable HTTP bridge
npm run mcp
node mcp/src/main.ts --bridge --port 47210

# Generate Xcode 26 project for iPhone & Apple Watch
brew install xcodegen
cd apple && xcodegen generate
open QuorumStudio.xcodeproj
```

</details>

<a id="structure"></a>

<details>
<summary><strong>📂 Repository Map &amp; Multi-Agent Team Credits</strong></summary>

```text
quorum-studio/
├── README.md / README.zh-CN.md          # Bilingual documentation (English default)
├── proposal.md                          # Vision, feasibility assessment & confirmed decisions
├── workflows/
│   ├── default-six-agent.yaml           # Customizable 6-agent software delivery template
│   └── research-experiment.yaml         # Literature → GPU experiment → reproducible report template
├── core/                                # @quorum/core (quorumd daemon · Node 24 TypeScript)
│   ├── src/
│   │   ├── gateway/providers/           # CodexBar-inspired probes (Gemini OAuth, Codex, Claude, Antigravity, Copilot, Cursor, DeepSeek, OpenRouter, Kimi, MiniMax, Z.ai)
│   │   └── ...                          # protocol, store, orchestrator, workspace, agents, tools, sync, api
│   └── test/                            # 167 unit/integration tests + 93 shared golden wire fixtures
├── mcp/                                 # @quorum/mcp (stdio MCP server & transceiver-compatible HTTP bridge)
└── apple/                               # Native Swift 6 + SwiftUI (macOS 26 / iOS 26 / watchOS 26)
    ├── Package.swift / project.yml      # SwiftPM (macOS 26) & XcodeGen (macOS 26 / iOS 26 / watchOS 26)
    ├── Sources/QuorumKit/               # Shared wire DTOs, REST/WS client, TLS pinning, Discovery, Keychain, Store
    ├── Sources/QuorumUI/                # LiquidGlass.swift, CodexBarQuotaViews.swift, Theme & Components
    ├── Sources/QuorumMac/               # macOS 26 Workbench (.inspector), MenuBarExtra, Settings, DAG Editor, Floating HUD
    ├── iOS/                             # iOS 26 Tab + tabViewBottomAccessory companion app & Live Activities
    ├── watchOS/                         # watchOS 26 Liquid Glass approval app & Complications
    └── Tests/QuorumKitTests/            # Golden fixture cross-decoding + live quorumd ↔ Swift E2E tests
```

#### Multi-Agent Engineering Team

| Agent | Pinned Model | Role &amp; Deliverables |
| :--- | :--- | :--- |
| **Antigravity (`agy`)** | `Gemini 4 Neon (High)` | Apple 26 Liquid Glass frontend (`QuorumUI` / `QuorumMac` / `iOS` / `watchOS`), `QuorumKit` store, live E2E verification &amp; bilingual READMEs |
| **Codex** | `GPT-6.2 Sol (High)` | Control plane (`core/`), CodexBar Multi-AI Quota Engine, MCP Hub/Bridge (`mcp/`), and Retina UI showcase renderer |
| **Claude Code** | `Opus 5.5 (Med)` | Independent systems architecture, wire contracts &amp; built-in YAML workflow templates |
| **DeepSeek Harness** | `DeepSeek-V4.1-Flash (High)` | Independent security &amp; concurrency audit &amp; `.quorum/verify.sh` verification suite |

#### Inspiration &amp; Credits
- [`steipete/CodexBar`](https://github.com/steipete/CodexBar) — Menu bar glass craft, pace-marker progress bars &amp; multi-AI quota probing.
- [`jazzenchen/agent-hud-open`](https://github.com/jazzenchen/agent-hud-open) — Notch/Edge HUD ergonomics, quota rings &amp; desk-to-wrist approval flow.
- [`smilingsand/transceiver`](https://github.com/smilingsand/transceiver) — Bidirectional MCP bridge &amp; provenance-tagged handoffs.
- [`stablyai/orca`](https://github.com/stablyai/orca) &amp; [`pingdotgg/t3code`](https://github.com/pingdotgg/t3code) — Multi-agent fleet orchestration, worktree isolation &amp; unified control planes.

</details>

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/divider-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/divider-light.svg" />
    <img src="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/divider-dark.svg" width="100%" alt="" />
  </picture>
</div>

<div align="center">
  <p>
    <sub>
      Part of the <strong>orbit-nomad Native Apple Liquid Glass Suite</strong> &nbsp;&middot;&nbsp;
      <a href="https://github.com/orbit-nomad/OmniSign">OmniSign</a> &nbsp;&bull;&nbsp;
      <strong>Quorum Studio</strong> &nbsp;&bull;&nbsp;
      <a href="https://github.com/orbit-nomad/research-hub">Research Hub</a>
    </sub>
  </p>
  <p>
    <sub>Released under the <a href="LICENSE">MIT License</a> &nbsp;&middot;&nbsp; <a href="#top">Back to Top &uarr;</a></sub>
  </p>
</div>
