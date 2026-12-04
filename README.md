<p align="center">
  <img src="docs/assets/quorum-banner.svg" alt="Quorum Studio — Native macOS, iPhone & Apple Watch Multi-Agent Dev & Research Platform" width="920">
</p>

<h3 align="center">One native studio for your AI quorum.</h3>
<p align="center">
  Orchestrate on your Mac · Review diffs on your iPhone · Approve tools on your wrist.
</p>

<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a> · <a href="proposal.md">Proposal</a> · <a href="docs/architecture.md">Architecture Spec</a> · <a href="docs/design.md">Apple Design System</a> · <a href="workflows/default-six-agent.yaml">Workflows</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Swift-6.2%2B-F05138?style=flat-square&logo=swift&logoColor=white" alt="Swift 6">
  <img src="https://img.shields.io/badge/Node.js-24%20ESM-339933?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node 24">
  <img src="https://img.shields.io/badge/Apple-macOS%20%7C%20iOS%20%7C%20watchOS-0F172A?style=flat-square&logo=apple&logoColor=white" alt="Apple Platforms">
  <img src="https://img.shields.io/badge/MCP-Hub%20%2B%20Transceiver%20Bridge-7C3AED?style=flat-square" alt="MCP Hub">
  <img src="https://img.shields.io/badge/Sync-LAN%20%7C%20Tailscale%20%7C%20E2EE%20Relay-059669?style=flat-square" alt="Private Sync">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-3B82F6?style=flat-square" alt="MIT License"></a>
</p>

---

**Quorum Studio** is a standalone native Apple multi-agent development and scientific research platform (`macOS` · `iPhone` · `Apple Watch`) driven by a single-owner local/remote control plane (`quorumd`) and a policy-gated MCP Hub (`quorum-mcp`). Run single-agent chats or compose **Gemini, Claude Code, ChatGPT, Codex, DeepSeek Harness, and Antigravity** into deterministic pipelines with live balances, 3-layer quota HUD rings, and private off-LAN sync.

## System Architecture

<p align="center">
  <img src="docs/assets/architecture.png" alt="Quorum Studio System Architecture (LaTeX/TikZ)" width="960"><br>
  <sub>Typeset with LaTeX/TikZ (<a href="docs/diagrams/architecture.tex">docs/diagrams/architecture.tex</a>) · Shared wire protocol verified by 92 golden fixtures across TypeScript and Swift 6</sub>
</p>

## Workspace Modes & Default Six-Agent Pipeline

<p align="center">
  <img src="docs/assets/six-agent-template.png" alt="Workspace Modes and Default Six-Agent Collaboration Pipeline (LaTeX/TikZ)" width="960"><br>
  <sub>Typeset with LaTeX/TikZ (<a href="docs/diagrams/six-agent-template.tex">docs/diagrams/six-agent-template.tex</a>) · Defined declaratively in <a href="workflows/default-six-agent.yaml">workflows/default-six-agent.yaml</a></sub>
</p>

---

## Core Capabilities

<table>
  <tr>
    <td width="50%" valign="top">
      <h4>1. Single, Serial Shared & Parallel Worktrees</h4>
      <ul>
        <li><strong>Single-Agent Chat (<code>single</code>)</strong>: Chat with any model using scratch, read-only exported snapshot, or read-write lock mounts.</li>
        <li><strong>Serial Collaboration (<code>serial_shared</code>)</strong>: Parallel read-only planning & cross-debate, followed by strictly serialized code writes guarded by a FIFO write lock and automatic Git checkpoints.</li>
        <li><strong>Parallel Coding (<code>parallel_worktree</code>)</strong>: Automatic isolated <code>git worktree</code> lanes with independent branches, PTY terminals, pause/resume, and merge / <code>gh pr create</code>.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h4>2. Customizable DAG & Safe Node Deletion</h4>
      <ul>
        <li><strong>Role-Decoupled Models</strong>: Rebind, reorder, disable, or delete any AI node in the visual orchestration editor.</li>
        <li><strong>Live Dry-Run Rewiring</strong>: Deleting a node validates the full DAG, computes transitive input rebinds, and previews suggested edge rewiring before mutating.</li>
        <li><strong>Dual Quality Loops</strong>: Bounded <code>maker_checker</code> (Codex ⇄ DeepSeek) and <code>self_refine</code> (Antigravity Test & Aesthetic) loops with stagnation detection.</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h4>3. MCP Hub & Optional Transceiver Bridge</h4>
      <ul>
        <li><strong>Controlled <code>quorum-mcp --stdio</code></strong>: Task-scoped HMAC tokens drive <code>codex app-server</code>, Git diff inspection, checkpoints, approvals, arXiv/Semantic Scholar paper search, and local/SSH GPU runs.</li>
        <li><strong>Optional HTTP Bridge (<code>--bridge</code>)</strong>: Inspired by <a href="https://github.com/smilingsand/transceiver"><code>smilingsand/transceiver</code></a>, supporting <code>|from_quorum|:</code> / <code>|from_chatgpt|:</code> provenance tags under per-workspace write policy.</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h4>4. Multi-Account, API Relays & Live Quota HUD</h4>
      <ul>
        <li><strong>Official CLI + API + Relays</strong>: Mix official subscriptions and OpenAI / Anthropic / Gemini-compatible relays; all secrets encrypted in <strong>macOS Keychain</strong>.</li>
        <li><strong>Exact-Model Failover or Hard Pause</strong>: Seamlessly fail over to the next same-model account—or enable <code>pauseOnQuotaExhausted: true</code> to checkpoint and freeze the pipeline with zero silent downgrades.</li>
        <li><strong>3-Layer Quota HUD</strong>: Emerald (<code>&lt;70%</code>), amber (<code>70–89%</code>), crimson (<code>≥90%</code>) rings, balances, reset timers, and burn rate inspired by <a href="https://github.com/jazzenchen/agent-hud-open"><code>agent-hud-open</code></a>.</li>
      </ul>
    </td>
  </tr>
</table>

## Native Apple Continuity (Desk → Pocket → Wrist)

| Platform | Experience & Interaction Craft | Connectivity |
| :--- | :--- | :--- |
| **macOS (`QuorumMac`)** | 3-column adaptive SwiftUI workbench, Visual DAG Editor, New Task/Session launcher (`⌘N`), instant `⌘K` Command Palette, unified diff & per-file revert, plus AppKit **Notch Mode & Edge-Docked Simple HUD** (`⌘⇧H`) with breathing quota glow and hover hysteresis. | Loopback `http://127.0.0.1:47200` + `quorum.v1` WS |
| **iPhone (`QuorumPhone`)** | One-handed **Pulse** overview, urgent approval cards with haptic feedback, project-grouped Sessions with inline Diff sheet, **Dynamic Island Live Activities**, and live account/relay balance rings. | LAN Bonjour (`_quorum._tcp`) · **Tailscale** MagicDNS · **Self-Hosted E2EE Relay** |
| **Apple Watch (`QuorumWatch`)** | Approvals-first full-width `Allow` / `Deny` wrist controls, active pipeline Pause/Resume + voice steering reply, 2×3 circular Quota Glance grid, and watch face **Complications**. | `WatchConnectivity` via iPhone + direct pinned HTTPS fallback |

### macOS Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `⌘N` | Open New Task / Single-Agent Session launcher |
| `⌘K` | Open instant Command Palette (switch modes, sessions, worktrees, or HUD) |
| `⌘⇧H` | Toggle floating Notch / Edge-Docked Quota HUD |
| `⌘⌥I` | Toggle right Inspector (`Tasks` · `Changes` · `Terminal` · `Research`) |
| `⌘⇧P` | Pause or resume the active orchestration pipeline |
| `⌘R` | Refresh live quotas, balances, and session snapshots |

---

## Quick Start

### Prerequisites
- **macOS 14+** with **Swift 6.2+** (Command Line Tools or Xcode 16+)
- **Node.js 24+** (`node -v` ≥ `24.0.0`) & **Git 2.38+**
- Optional: `gh`, `tailscale`, `codex`, `claude`, `agy`, `dsh`, `xcodegen`, `xelatex`

### 1. Clone, Install & Run Full Verification Suite
```bash
git clone https://github.com/orbit-nomad/quorum-studio.git
cd quorum-studio
npm install

# TypeScript typecheck + full Node suite + Swift 6 macOS build + Swift golden-fixture & live E2E tests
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

### 3. Build & Run Native macOS App (Workbench + Floating Notch/Edge HUD)
```bash
swift build --package-path apple
./apple/.build/debug/QuorumMac
```

### 4. Generate Xcode Project for iPhone & Apple Watch
```bash
brew install xcodegen
cd apple && xcodegen generate
open QuorumStudio.xcodeproj
```

### 5. Rebuild LaTeX/TikZ Diagrams (Optional)
```bash
for name in architecture six-agent-template; do
  xelatex -output-directory=/tmp "docs/diagrams/$name.tex"
  gs -dSAFER -dBATCH -dNOPAUSE -sDEVICE=png16m -r300 -dTextAlphaBits=4 -dGraphicsAlphaBits=4 \
     -sOutputFile="docs/assets/$name.png" "/tmp/$name.pdf"
done
```

---

## Repository Map

```text
quorum-studio/
├── README.md / README.zh-CN.md          # Bilingual project showcase
├── proposal.md                          # Vision, feasibility assessment & confirmed decisions
├── docs/
│   ├── architecture.md                  # Normative wire protocol, DAG engine, MCP & E2EE sync spec
│   ├── design.md                        # Apple HIG, fluid physics & high-star SwiftUI skill synthesis
│   ├── phase-0-plan-review.md           # Phase 0 architectural review record
│   ├── deepseek-code-review.md          # Independent DeepSeek Harness security & concurrency audit
│   ├── diagrams/                        # LaTeX/TikZ sources (architecture.tex, six-agent-template.tex)
│   └── assets/                          # Rendered 300-DPI PNG figures & geometric SVG banner
├── workflows/
│   ├── default-six-agent.yaml           # Customizable 6-agent software delivery template
│   └── research-experiment.yaml         # Literature → GPU experiment → reproducible report template
├── core/                                # @quorum/core (quorumd daemon · Node 24 TypeScript)
│   ├── src/                             # protocol, store, orchestrator, workspace, agents, gateway, tools, sync, api
│   └── test/                            # Unit/integration suites + 92 shared golden wire fixtures
├── mcp/                                 # @quorum/mcp (stdio MCP server & transceiver-compatible HTTP bridge)
└── apple/                               # Native Swift 6 + SwiftUI Apple clients
    ├── Package.swift / project.yml      # SwiftPM (macOS) & XcodeGen (macOS / iOS / watchOS / Widgets)
    ├── Sources/QuorumKit/               # Shared wire DTOs, REST/WS client, TLS pinning, Discovery, Keychain, Store
    ├── Sources/QuorumUI/                # Adaptive semantic theme tokens & fluid SwiftUI components
    ├── Sources/QuorumMac/               # macOS Workbench, New Task Sheet, DAG Editor, Accounts/Sync, Notch/Edge HUD
    ├── iOS/                             # iPhone companion app & Dynamic Island Live Activities
    ├── watchOS/                         # Apple Watch approval app & Complications
    └── Tests/QuorumKitTests/            # Golden fixture cross-decoding + live quorumd ↔ Swift E2E tests
```

---

## Multi-Agent Engineering Team

Quorum Studio was designed, engineered, audited, and polished by a four-agent team with pinned models and an enforced hard quota guardrail:

| Agent | Pinned Model | Role & Deliverables |
| :--- | :--- | :--- |
| **Antigravity (`agy`)** | `Gemini 4 Neon (High)` | Co-planning, `docs/design.md`, native macOS / iOS / watchOS SwiftUI frontend, LaTeX/TikZ figures, live E2E verification, aesthetic polish & bilingual READMEs |
| **Claude Code** | `Opus 5.5 (Med)` | Independent systems architecture (`docs/architecture.md`), wire contracts & built-in YAML workflow templates |
| **Codex** | `GPT-6.2 Sol (High)` | Plan review, backend control plane (`core/`) & MCP Hub/Bridge (`mcp/`), audit fixes, and backend performance/reliability hardening |
| **DeepSeek Harness** | `DeepSeek-V4.1-Flash (High)` | Independent security & concurrency audit (`docs/deepseek-code-review.md`) & `.quorum/verify.sh` verification script |

## Inspiration & Credits

- [`jazzenchen/agent-hud-open`](https://github.com/jazzenchen/agent-hud-open) — Notch/Edge HUD ergonomics, quota rings, burn rates, and desk-to-wrist approval flow.
- [`smilingsand/transceiver`](https://github.com/smilingsand/transceiver) (fork of `mark9804/transceiver`) — Bidirectional MCP bridge & provenance-tagged ChatGPT ↔ Codex handoff.
- [`stablyai/orca`](https://github.com/stablyai/orca) — Multi-agent fleet orchestration, Git worktree isolation, and remote runtimes.
- [`pingdotgg/t3code`](https://github.com/pingdotgg/t3code) — Unified desktop & mobile control plane for coding agents.

## License

Released under the [MIT License](LICENSE).
