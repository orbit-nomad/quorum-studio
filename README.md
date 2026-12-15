<div align="center">

<img src="docs/assets/quorum-banner.svg" alt="Quorum Studio — Native macOS 26, iPhone & Apple Watch Multi-Agent Dev & Research Platform" width="960" />

<br />

# Quorum Studio — One Native Liquid Glass Studio for Your AI Quorum

<p>
  <strong>Orchestrate on your Mac · Monitor every AI quota like CodexBar · Review diffs on your iPhone · Approve tools on your wrist.</strong>
</p>

<p>
  <img src="https://img.shields.io/badge/Category-AI%20Multi--Agent-4F46E5?style=for-the-badge" alt="Category: AI Multi-Agent" />
  <img src="https://img.shields.io/badge/Apple-macOS%2026%20%7C%20iOS%2026%20%7C%20watchOS%2026-0F172A?style=for-the-badge&logo=apple&logoColor=white" alt="Apple 26 Liquid Glass" />
  <img src="https://img.shields.io/badge/Swift-6.2%2B-F05138?style=for-the-badge&logo=swift&logoColor=white" alt="Swift 6.2+" />
  <img src="https://img.shields.io/badge/Node.js-24%20ESM-10B981?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node 24 ESM" />
  <img src="https://img.shields.io/badge/Quotas-CodexBar%20Multi--AI%20(Gemini%2B)-F59E0B?style=for-the-badge" alt="CodexBar Multi-AI Quotas" />
  <img src="https://img.shields.io/badge/Tests-167%20Node%20%2B%209%20Swift-0891B2?style=for-the-badge" alt="167 Node + 9 Swift Tests" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-475569?style=for-the-badge" alt="MIT License" /></a>
</p>

<p>
  <strong>English</strong> &nbsp;|&nbsp; <a href="README.zh-CN.md">简体中文</a>
</p>

<p>
  <a href="#-framework-architecture">Framework</a> &bull;
  <a href="#-liquid-glass-interface-showcase">Showcase</a> &bull;
  <a href="#-core-capabilities">Features</a> &bull;
  <a href="#-native-apple-continuity">Continuity</a> &bull;
  <a href="#-quick-start">Quick Start</a> &bull;
  <a href="#-repository-map">Structure</a> &bull;
  <a href="docs/architecture.md">Arch Spec</a> &bull;
  <a href="docs/design.md">Design Spec</a>
</p>

</div>

---

**Quorum Studio** is a standalone native Apple multi-agent development and scientific research platform (**macOS 26** · **iOS 26** · **watchOS 26**) crafted with Apple's official **Liquid Glass** (`glassEffect()`, `GlassEffectContainer`, `glassEffectID`, `.buttonStyle(.glass / .glassProminent)`, and native system navigation controls), driven by a single-owner local/remote control plane (`quorumd`) and a policy-gated MCP Hub (`quorum-mcp`). Run single-agent chats or compose **Gemini, Claude Code, ChatGPT, Codex, DeepSeek Harness, and Antigravity** into deterministic pipelines with **CodexBar-style multi-AI quota telemetry** (including first-class Gemini Pro / Flash / Flash Lite OAuth probing) and private off-LAN sync.

---

## 🏗️ Framework Architecture

The diagram below depicts Quorum Studio's complete end-to-end architecture — typeset in LaTeX/TikZ with custom academic flat-vector icons ([`docs/diagrams/framework.tex`](docs/diagrams/framework.tex) · [`docs/assets/framework.pdf`](docs/assets/framework.pdf) · [`docs/assets/icons/`](docs/assets/icons/)).

<div align="center">
  <img src="docs/assets/framework.png" alt="Quorum Studio Native Multi-Agent Dev & Research Framework (LaTeX/TikZ)" width="100%" />
</div>

<details>
<summary><strong>Recompile the LaTeX Framework &amp; Workflow Diagrams</strong></summary>

```bash
cd docs/diagrams
pdflatex -interaction=nonstopmode -output-directory=/tmp framework.tex
cp /tmp/framework.pdf ../assets/framework.pdf
gs -dSAFER -dBATCH -dNOPAUSE -sDEVICE=png16m -r300 \
   -dTextAlphaBits=4 -dGraphicsAlphaBits=4 \
   -sOutputFile=../assets/framework.png ../assets/framework.pdf
```

</details>

### Workspace Modes & Default Six-Agent Pipeline

<p align="center">
  <img src="docs/assets/six-agent-template.png" alt="Workspace Modes and Default Six-Agent Collaboration Pipeline (LaTeX/TikZ)" width="960" /><br />
  <sub>Typeset with LaTeX/TikZ (<a href="docs/diagrams/six-agent-template.tex">docs/diagrams/six-agent-template.tex</a>) · Defined declaratively in <a href="workflows/default-six-agent.yaml">workflows/default-six-agent.yaml</a></sub>
</p>

---

## ✨ Liquid Glass Interface Showcase

<p align="center">
  <img src="docs/assets/ui-showcase-liquid-glass.png" alt="Quorum Studio macOS 26, iOS 26 & watchOS 26 Liquid Glass Interface Showcase" width="960" /><br />
  <sub>macOS 26 Workbench (<code>NavigationSplitView</code> + native <code>.inspector</code> + <code>GlassEffectContainer</code> pipeline &amp; quota dock) · Floating Notch HUD · iOS 26 <code>Pulse</code> with floating Liquid Glass Tab Bar &amp; Bottom Accessory · watchOS 26 Wrist Approvals (<a href="docs/diagrams/generate_ui_showcase.py">Python source</a>)</sub>
</p>

<p align="center">
  <img src="docs/assets/quota-codexbar-showcase.png" alt="Quorum Studio CodexBar-Style Multi-AI Quota Popover, Notch HUD & Provider Matrix" width="960" /><br />
  <sub>MenuBarExtra Liquid Glass Popover (Gemini <code>Pro / Flash / Flash Lite</code> with pace markers) · Expanded Floating Notch HUD (Claude <code>5h / Weekly / Opus</code> + inline approval) · Unified Multi-AI Provider Matrix via <code>GET /api/v1/quotas/providers</code> (<a href="docs/diagrams/generate_ui_showcase.py">Python source</a>)</sub>
</p>

---

## 🧩 Core Capabilities

<table>
  <tr>
    <td width="50%" valign="top">
      <h4>1. Apple 26 Liquid Glass &amp; Native Navigation</h4>
      <ul>
        <li><strong>Official Liquid Glass APIs</strong>: Built directly on <code>glassEffect(_:in:)</code>, <code>GlassEffectContainer</code>, <code>glassEffectID</code> matched-geometry morphing, <code>.buttonStyle(.glass / .glassProminent)</code>, <code>scrollEdgeEffectStyle(.soft)</code>, and <code>backgroundExtensionEffect()</code> with automatic Reduce Transparency fallbacks.</li>
        <li><strong>Native Cross-Platform HIG</strong>: macOS 26 <code>NavigationSplitView</code> + native <code>.inspector</code> + <code>ToolbarSpacer</code> + <code>Settings</code> + CodexBar-style <code>MenuBarExtra</code>; iOS 26 modern <code>Tab</code> bar with <code>.tabBarMinimizeBehavior(.onScrollDown)</code> &amp; <code>.tabViewBottomAccessory</code>; watchOS 26 vertical-page Liquid Glass approvals.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h4>2. CodexBar-Style Multi-AI Quota Engine (Incl. Gemini)</h4>
      <ul>
        <li><strong>Zero-Config Auto-Discovery (<code>GET /api/v1/quotas/providers</code>)</strong>: Modeled directly on <a href="https://github.com/steipete/CodexBar"><code>steipete/CodexBar</code></a> — probes <strong>Gemini</strong> (Google Code Assist OAuth: <code>Pro</code> / <code>Flash</code> / <code>Flash Lite</code> 24h buckets, JWT email, tier &amp; token refresh), <strong>Codex</strong> (5h + 7d + credits), <strong>Claude</strong> (5h + Weekly + Opus/Sonnet + extra spend), <strong>Antigravity</strong>, <strong>GitHub Copilot</strong>, <strong>Cursor</strong>, <strong>DeepSeek</strong>, <strong>OpenRouter</strong>, <strong>Kimi</strong>, <strong>MiniMax</strong>, <strong>Z.ai</strong>, LiteLLM, and NewAPI.</li>
        <li><strong>Pace Forecast &amp; Hard Guardrails</strong>: Canvas-rendered CodexBar progress bars with punch-out pace markers (<code>Headroom</code> / <code>On track</code> / <code>Ahead</code> / <code>Burning fast</code>), <code>% left</code> vs <code>% used</code> toggle, exact-model failover, or strict <code>pauseOnQuotaExhausted</code> Git checkpointing.</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h4>3. Single, Serial Shared &amp; Parallel Worktrees</h4>
      <ul>
        <li><strong>Single-Agent Chat (<code>single</code>)</strong>: Chat with any model using scratch, read-only exported snapshot, or read-write lock mounts.</li>
        <li><strong>Serial Collaboration (<code>serial_shared</code>)</strong>: Parallel read-only planning &amp; cross-debate, followed by strictly serialized code writes guarded by a FIFO write lock and automatic Git checkpoints.</li>
        <li><strong>Parallel Coding (<code>parallel_worktree</code>)</strong>: Automatic isolated <code>git worktree</code> lanes with independent branches, PTY terminals, pause/resume, and merge / <code>gh pr create</code>.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h4>4. Customizable DAG &amp; Controlled MCP Hub</h4>
      <ul>
        <li><strong>Safe Node Deletion &amp; Live Rewiring</strong>: Rebind, reorder, or delete any AI node with live DAG dependency validation and dry-run edge rewiring before mutating.</li>
        <li><strong>Dual Quality Loops</strong>: Bounded <code>maker_checker</code> (Codex ⇄ DeepSeek) and <code>self_refine</code> (Antigravity Test &amp; Aesthetic) loops with stagnation detection.</li>
        <li><strong>Scoped <code>quorum-mcp</code> &amp; Bridge</strong>: Task-scoped HMAC MCP tools for Codex coding, diffs, checkpoints, approvals, arXiv/GPU research, plus optional <a href="https://github.com/smilingsand/transceiver"><code>transceiver</code></a>-compatible HTTP bridge.</li>
      </ul>
    </td>
  </tr>
</table>

---

## 🍎 Native Apple Continuity

| Platform | Experience & Interaction Craft | Connectivity |
| :--- | :--- | :--- |
| **macOS 26 (`QuorumMac`)** | Native `NavigationSplitView` + `.inspector` (`Tasks` · `Quotas` · `Changes` · `Terminal` · `Research`), Liquid Glass `GlassEffectContainer` pipeline strip & composer, CodexBar-style `MenuBarExtra` popover, `Settings` scene, `⌘N` launcher, `⌘K` Command Palette, plus **Floating Liquid Glass Notch & Edge-Docked HUD** (`⌘⇧H`). | Loopback `http://127.0.0.1:47200` + `quorum.v1` WS |
| **iOS 26 (`QuorumPhone`)** | Modern iOS 26 `Tab` navigation (`Pulse` · `Quotas` · `Sessions` · `Pipelines`) with `.tabBarMinimizeBehavior(.onScrollDown)` & live Liquid Glass `.tabViewBottomAccessory`, haptic approval banners, full CodexBar Multi-AI Quotas hub (incl. Gemini Pro/Flash/Lite), inline Diff detents, and **Dynamic Island Live Activities**. | LAN Bonjour (`_quorum._tcp`) · **Tailscale** MagicDNS · **Self-Hosted E2EE Relay** |
| **watchOS 26 (`QuorumWatch`)** | Vertical-page Liquid Glass `Allow` / `Deny` wrist controls, active pipeline Pause/Resume + voice steer, 2×3 circular multi-AI Quota Glance glass grid (Gemini, Codex, Claude, Antigravity, DeepSeek, Copilot), and **Complications**. | `WatchConnectivity` via iPhone + direct pinned HTTPS fallback |

### macOS Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `⌘N` | Open New Task / Single-Agent Session launcher |
| `⌘K` | Open instant Liquid Glass Command Palette (switch modes, refresh quotas, open HUD or pipeline) |
| `⌘⇧H` | Toggle Floating Liquid Glass Notch / Edge-Docked Quota HUD |
| `⌘⌥I` | Toggle native right `.inspector` (`Tasks` · `Quotas` · `Changes` · `Terminal` · `Research`) |
| `⌘⇧P` | Pause or resume the active orchestration pipeline |
| `⌘R` | Refresh live Multi-AI quotas (CodexBar probes), balances, and session snapshots |

---

## 🚀 Quick Start

### Prerequisites
- **macOS 26+** with **Swift 6.2+** (Command Line Tools or Xcode 26+)
- **Node.js 24+** (`node -v` ≥ `24.0.0`) & **Git 2.38+**
- Optional: `uv` (for Python UI showcase regeneration), `gh`, `tailscale`, `codex`, `claude`, `gemini`, `agy`, `dsh`, `xcodegen`, `pdflatex` / `xelatex`

### 1. Clone, Install & Run Full Verification Suite
```bash
git clone https://github.com/orbit-nomad/quorum-studio.git
cd quorum-studio
npm install

# TypeScript typecheck + 167 Node tests (incl. 21 CodexBar multi-AI quota tests) + Swift 6 macOS 26 build + 9 Swift tests
./.quorum/verify.sh
```

### 2. Launch Control Plane (`quorumd`) & Optional Services
```bash
# Local daemon on http://127.0.0.1:47200 (loopback token written to $QUORUM_HOME/local-token)
npm start

# Optional: run your own self-hosted E2EE Relay for off-LAN iPhone & Watch connectivity
node core/src/main.ts relay

# Optional: start MCP stdio server or transceiver-compatible Streamable HTTP bridge
npm run mcp
node mcp/src/main.ts --bridge --port 47210
```

### 3. Build & Run Native macOS 26 App (Workbench + MenuBar Popover + Floating HUD)
```bash
swift build --package-path apple
./apple/.build/debug/QuorumMac
```

### 4. Generate Xcode 26 Project for iPhone & Apple Watch
```bash
brew install xcodegen
cd apple && xcodegen generate
open QuorumStudio.xcodeproj
```

---

## 📂 Repository Map

<details>
<summary><strong>Expand full repository layout</strong></summary>

```text
quorum-studio/
├── README.md / README.zh-CN.md          # Bilingual documentation (English default)
├── proposal.md                          # Vision, feasibility assessment & confirmed decisions
├── docs/
│   ├── architecture.md                  # Normative wire protocol, DAG engine, MCP & E2EE sync spec
│   ├── design.md                        # Apple 26 Liquid Glass HIG & CodexBar telemetry design spec
│   ├── phase-0-plan-review.md           # Phase 0 architectural review record
│   ├── deepseek-code-review.md          # Independent DeepSeek Harness security & concurrency audit
│   ├── diagrams/                        # LaTeX/TikZ sources (framework.tex, six-agent-template.tex) & Python UI renderer
│   └── assets/                          # Compiled framework.pdf/png, custom icons/, Retina Liquid Glass showcases & banner
├── workflows/
│   ├── default-six-agent.yaml           # Customizable 6-agent software delivery template
│   └── research-experiment.yaml         # Literature → GPU experiment → reproducible report template
├── core/                                # @quorum/core (quorumd daemon · Node 24 TypeScript)
│   ├── src/
│   │   ├── gateway/providers/           # CodexBar-inspired probes (Gemini OAuth, Codex, Claude, Antigravity, Copilot, Cursor, DeepSeek, OpenRouter, Kimi, MiniMax, Z.ai) + pace engine
│   │   └── ...                          # protocol, store, orchestrator, workspace, agents, tools, sync, api
│   └── test/                            # 167 unit/integration tests + 93 shared golden wire fixtures
├── mcp/                                 # @quorum/mcp (stdio MCP server & transceiver-compatible HTTP bridge)
└── apple/                               # Native Swift 6 + SwiftUI (macOS 26 / iOS 26 / watchOS 26)
    ├── Package.swift / project.yml      # SwiftPM (macOS 26) & XcodeGen (macOS 26 / iOS 26 / watchOS 26)
    ├── Sources/QuorumKit/               # Shared wire DTOs (incl. CodexBar quota models), REST/WS client, TLS pinning, Discovery, Keychain, Store
    ├── Sources/QuorumUI/                # LiquidGlass.swift (glassEffect/GlassEffectContainer), CodexBarQuotaViews.swift, Theme & Components
    ├── Sources/QuorumMac/               # macOS 26 Workbench (.inspector), MenuBarExtra Popover, Settings, DAG Editor, Floating Liquid Glass HUD
    ├── iOS/                             # iOS 26 Tab + tabBarMinimizeBehavior + tabViewBottomAccessory companion app & Live Activities
    ├── watchOS/                         # watchOS 26 Liquid Glass approval app & Complications
    └── Tests/QuorumKitTests/            # Golden fixture cross-decoding (incl. enriched Gemini snapshot) + live quorumd ↔ Swift E2E tests
```

</details>

---

## 🤝 Multi-Agent Engineering Team

| Agent | Pinned Model | Role & Deliverables |
| :--- | :--- | :--- |
| **Antigravity (`agy`)** | `Gemini 4 Neon (High)` | Apple 26 Liquid Glass frontend (`QuorumUI` / `QuorumMac` / `iOS` / `watchOS`), `QuorumKit` models & store, `docs/design.md`, live E2E verification, aesthetic polish & bilingual READMEs |
| **Codex** | `GPT-6.2 Sol (High)` | Backend control plane (`core/`), CodexBar-style Multi-AI Quota Engine (`core/src/gateway/providers/`), MCP Hub/Bridge (`mcp/`), and Python Retina UI showcase renderer (`docs/diagrams/generate_ui_showcase.py`) |
| **Claude Code** | `Opus 5.5 (Med)` | Independent systems architecture (`docs/architecture.md`), wire contracts & built-in YAML workflow templates |
| **DeepSeek Harness** | `DeepSeek-V4.1-Flash (High)` | Independent security & concurrency audit (`docs/deepseek-code-review.md`) & `.quorum/verify.sh` verification script |

## Inspiration & Credits

- [`steipete/CodexBar`](https://github.com/steipete/CodexBar) — Frosted/glass menu bar craft, single-Canvas pace-marker progress bars, and multi-AI quota probing architecture.
- [`jazzenchen/agent-hud-open`](https://github.com/jazzenchen/agent-hud-open) — Notch/Edge HUD ergonomics, quota rings, burn rates, and desk-to-wrist approval flow.
- [`smilingsand/transceiver`](https://github.com/smilingsand/transceiver) — Bidirectional MCP bridge & provenance-tagged ChatGPT ↔ Codex handoff.
- [`stablyai/orca`](https://github.com/stablyai/orca) — Multi-agent fleet orchestration, Git worktree isolation, and remote runtimes.
- [`pingdotgg/t3code`](https://github.com/pingdotgg/t3code) — Unified desktop & mobile control plane for coding agents.

## License

Released under the [MIT License](LICENSE).
