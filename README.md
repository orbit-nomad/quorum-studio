<p align="center">
  <img src="docs/assets/quorum-banner.svg" alt="Quorum Studio — Native macOS, iPhone & Apple Watch Multi-Agent Dev & Research Platform" width="900">
</p>

<p align="center">
  <strong>One native studio for your AI quorum.</strong><br>
  On your Mac. On your iPhone. On your wrist.
</p>

<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a> · <a href="proposal.md">Proposal</a> · <a href="docs/architecture.md">Architecture</a> · <a href="docs/design.md">Design System</a> · <a href="workflows/default-six-agent.yaml">Workflow Templates</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Swift-6.2%2B-F05138?style=flat-square&logo=swift&logoColor=white" alt="Swift 6">
  <img src="https://img.shields.io/badge/Node.js-24%20ESM-339933?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node 24">
  <img src="https://img.shields.io/badge/Platforms-macOS%20%7C%20iOS%20%7C%20watchOS-0F172A?style=flat-square&logo=apple&logoColor=white" alt="Apple Platforms">
  <img src="https://img.shields.io/badge/Protocol-MCP%20%2B%20WS%20v1-3B82F6?style=flat-square" alt="MCP + WS">
  <img src="https://img.shields.io/badge/Tests-134%20Node%20%2B%208%20Swift%20Passing-22C55E?style=flat-square" alt="Tests Passing">
</p>

---

**Quorum Studio** is a standalone native Apple multi-agent development and research platform (`macOS` · `iPhone` · `Apple Watch`) backed by a unified local/remote daemon (`quorumd`) and an MCP Hub (`quorum-mcp`). Orchestrate Gemini, Claude Code, ChatGPT, Codex, DeepSeek Harness, and Antigravity in deterministic pipelines—or chat with any single model—while monitoring live balances, quotas, diffs, and tool approvals from your notch, phone, or watch.

## Highlights

- **Single & Multi-Agent Modes, Zero Workspace Chaos**
  - **Single-Agent Chat**: Talk directly to any configured agent with optional read-only, read-write, or scratch workspace mounting.
  - **Same Task · Multi-AI Serial Collaboration (`serial_shared`)**: Parallel read-only planning & cross-debate, followed by strictly serialized code writes protected by an exclusive workspace write-lock and automatic Git checkpoints.
  - **Different Tasks · Multi-AI Parallel Coding (`parallel_worktree`)**: Each parallel task/lane receives its own isolated `git worktree`, branch, terminal, and logs—pause, resume, diff, merge, or open a PR independently.
- **Customizable Agent DAG & Safe Node Deletion**
  - Roles are never hard-wired to a single model. Rebind, reorder, disable, or delete any AI node.
  - Deleting a node runs a **DAG dry-run validator** that computes transitive input rebinds and suggested edge rewiring before mutating your workflow.
- **MCP Hub & Optional `transceiver`-Style Bridge**
  - Policy-controlled MCP server (`quorum-mcp --stdio`) drives `codex app-server`, Git diff inspection, checkpoints, approvals, arXiv/Semantic Scholar paper search, and local/SSH GPU experiments.
  - Optional Streamable HTTP bridge (`quorum-mcp --bridge`) inspired by [`smilingsand/transceiver`](https://github.com/smilingsand/transceiver) supports provenance-tagged (`|from_quorum|:`, `|from_chatgpt|:`) ChatGPT collaboration under per-workspace write policy.
- **Multi-Account, API Relays & 3-Layer Quota HUD**
  - Mix official CLI accounts (`codex`, `claude`, `agy`, `gemini`, `deepseek`), official APIs, and OpenAI/Anthropic/Gemini-compatible API relays with secrets stored in **macOS Keychain**.
  - **Sequential exact-model failover** on exhaustion—or flip on the **Hard Quota Guardrail (`pauseOnQuotaExhausted: true`)** to checkpoint and freeze the pipeline immediately with zero silent model downgrades.
  - Color-coded live balance & quota rings (`<70%` emerald, `70–89%` amber, `≥90%` crimson), reset countdowns, and burn-rate tracking inspired by [`jazzenchen/agent-hud-open`](https://github.com/jazzenchen/agent-hud-open).
- **Native Desk-to-Wrist Continuity (Private by Default)**
  - **macOS**: Three-column SwiftUI workbench, Visual Pipeline Editor, `⌘K` Command Palette, and an AppKit floating **Notch / Edge HUD** (`⌘⇧H`).
  - **iPhone**: One-handed Pulse overview, Sessions with inline Diff viewer, Dynamic Island **Live Activities**, and haptic approval cards.
  - **Apple Watch**: Approvals-first `Allow / Deny` wrist controls, voice steering replies, and watch face **Complications**.
  - **Private Remote Sync**: LAN Bonjour (`_quorum._tcp`) at home; **Tailscale** MagicDNS and your own **Self-Hosted E2EE Relay** (`quorumd relay`) off-LAN.

---

## System Architecture

```mermaid
flowchart TD
    subgraph Clients["Native Apple Clients (Swift 6 + SwiftUI)"]
        MAC["macOS App\nWorkbench · DAG Editor · Notch/Edge HUD"]
        IOS["iPhone App\nPulse · Sessions · Diffs · Live Activities"]
        WATCH["watchOS App\n1-Tap Allow/Deny · Quota Glance · Complications"]
    end

    subgraph Daemon["Quorum Control Plane (quorumd · Node 24 TypeScript)"]
        ORCH["DAG Orchestrator & Dual Feedback Loops\nSerial Write Lock · Parallel Worktrees · Git Checkpoints"]
        GW["Account Pool & 3-Layer Quota Engine\nOfficial CLI · API Relays · Keychain · Failover / Hard Pause"]
        SYNC["Private Sync Layer\nLAN Bonjour · Tailscale · Self-Hosted E2EE Relay"]
        TOOLS["Policy-Gated Tools & Research\nApprovals · arXiv / S2 · Local & SSH GPU Runner"]
    end

    subgraph MCP["Quorum MCP Hub (quorum-mcp)"]
        STDIO["MCP stdio Server\nTask-Scoped Tokens"]
        BRIDGE["Optional Transceiver Bridge\n127.0.0.1 Streamable HTTP"]
    end

    MAC <-->|"Loopback HTTP / WS :47200"| ORCH
    IOS <-->|"LAN / Tailscale / E2EE Relay"| SYNC
    WATCH <-->|"WatchConnectivity / HTTPS"| IOS
    SYNC <--> ORCH
    ORCH <--> GW
    ORCH <--> TOOLS
    STDIO <--> TOOLS
    BRIDGE <--> TOOLS
```

---

## Default Six-Agent Collaboration Template

Shipped in [`workflows/default-six-agent.yaml`](workflows/default-six-agent.yaml) alongside the scientific [`workflows/research-experiment.yaml`](workflows/research-experiment.yaml). Every node is customizable, replaceable, or deletable:

```mermaid
flowchart LR
    U(["Task Brief"]) --> G["Gemini\nPlan A (Read)"]
    U --> C["Claude Code\nPlan B (Read)"]
    G --> D["Cross-Debate\nPlan Revision"]
    C --> D
    D --> R["GPT Chat\nPlan Review & Spec"]
    R --> L1["Codex (MCP Write) ⇄ DeepSeek Harness (Review)\nBounded Code & Review Loop"]
    L1 --> L2["Antigravity (agy)\nAutonomous Test & Aesthetic Polish Loop"]
    L2 --> F["GPT Chat\nFinal Acceptance"]
```

---

## Quick Start

### Prerequisites
- **macOS 14+** with **Swift 6.2+** (Command Line Tools or Xcode 16+)
- **Node.js 24+** (`node -v` ≥ `24.0.0`)
- **Git 2.38+** (and optional `gh`, `tailscale`, `codex`, `claude`, `agy`, `dsh`)

### 1. Install Dependencies & Run Verification Suite
```bash
git clone https://github.com/orbit-nomad/quorum-studio.git
cd quorum-studio
npm install

# Run full cross-language verification (TypeScript, 134 Node tests, Swift build & 8 Swift E2E tests)
./.quorum/verify.sh
```

### 2. Start the Daemon (`quorumd`) & Optional Relay / MCP Bridge
```bash
# Start local daemon on http://127.0.0.1:47200 (writes token to $QUORUM_HOME/local-token)
npm start

# Optional: start self-hosted E2EE relay for off-LAN iPhone / Watch access
node core/src/main.ts relay

# Optional: run MCP stdio server or transceiver-compatible Streamable HTTP bridge
npm run mcp
node mcp/src/main.ts --bridge --port 47210
```

### 3. Build & Launch Native macOS App (Main Workbench + Notch/Edge HUD)
```bash
swift build --package-path apple
./apple/.build/debug/QuorumMac
```
> Press **`⌘⇧H`** to toggle the floating Notch / Edge Quota HUD, **`⌘K`** for the Command Palette, and **`⌘⌥I`** to toggle the right inspector.

### 4. Build iPhone & Apple Watch Targets (Xcode)
```bash
brew install xcodegen
cd apple && xcodegen generate
open QuorumStudio.xcodeproj
```

---

## Repository Structure

```text
quorum-studio/
├── README.md / README.zh-CN.md     # Bilingual project showcase
├── proposal.md                     # Product vision, feasibility & confirmed decisions
├── docs/
│   ├── architecture.md             # Normative wire protocol, DAG engine, MCP & E2EE sync spec
│   ├── design.md                   # Cross-platform Apple HIG & fluid motion design system
│   ├── phase-0-plan-review.md      # Phase 0 architectural & engineering review record
│   └── deepseek-code-review.md     # Independent DeepSeek Harness audit report (all Critical/Major fixed)
├── workflows/
│   ├── default-six-agent.yaml      # Customizable 6-agent delivery pipeline
│   └── research-experiment.yaml    # Literature → GPU experiment → reproducible report workflow
├── core/                           # @quorum/core (quorumd daemon — Node 24 TypeScript)
│   ├── src/                        # protocol, store, orchestrator, workspace, agents, gateway, tools, sync, api
│   └── test/                       # 134 unit/integration tests + 92 shared golden wire fixtures
├── mcp/                            # @quorum/mcp (quorum-mcp stdio server & transceiver-compatible bridge)
└── apple/                          # Native Swift 6 + SwiftUI Apple clients
    ├── Package.swift / project.yml # SwiftPM (macOS) & XcodeGen (macOS / iOS / watchOS / Widgets)
    ├── Sources/QuorumKit/          # Shared wire DTOs, REST/WS client, TLS pinning, Discovery, Keychain, Store
    ├── Sources/QuorumUI/           # Shared semantic theme tokens & fluid SwiftUI components
    ├── Sources/QuorumMac/          # macOS Workbench, DAG Editor, Accounts/Sync Sheet, AppKit Notch HUD
    ├── iOS/                        # iPhone companion app & Dynamic Island Live Activities
    ├── watchOS/                    # Apple Watch app & Complications
    └── Tests/QuorumKitTests/       # Golden fixture cross-decoding + live quorumd ↔ Swift E2E tests
```

---

## How Quorum Studio Was Built (Multi-Agent Dogfooding)

Quorum Studio itself was designed, built, audited, and verified by a coordinated four-agent team with strict pinned models and a hard quota guardrail:

| Agent | Pinned Model | Responsibilities |
| :--- | :--- | :--- |
| **Antigravity (`agy`)** | `Gemini 4 Neon (High)` | Co-planning, `docs/design.md`, native macOS / iOS / watchOS SwiftUI frontend, live E2E verification, aesthetic gatekeeping & bilingual READMEs |
| **Claude Code** | `Opus 5.5 (Med)` | Independent systems architecture (`docs/architecture.md`), wire contracts & built-in YAML workflow templates |
| **Codex** | `GPT-6.2 Sol (High)` | Plan review, complete backend daemon (`core/`) & MCP Hub/Bridge (`mcp/`), plus resolving all review findings with regression tests |
| **DeepSeek Harness** | `DeepSeek-V4.1-Flash (High)` | Independent security & concurrency code review (`docs/deepseek-code-review.md`) & `.quorum/verify.sh` auxiliary verification script |

## Inspiration & References

- [`jazzenchen/agent-hud-open`](https://github.com/jazzenchen/agent-hud-open) — Notch/edge HUD, color-coded quota rings, burn rates, and desk-to-wrist approval UX.
- [`smilingsand/transceiver`](https://github.com/smilingsand/transceiver) (fork of `mark9804/transceiver`) — Bidirectional MCP bridge & provenance-tagged ChatGPT ↔ Codex handoff.
- [`stablyai/orca`](https://github.com/stablyai/orca) — Multi-agent fleet orchestration, worktrees, and remote runtimes.
- [`pingdotgg/t3code`](https://github.com/pingdotgg/t3code) — Unified desktop & mobile control plane for coding agents.
