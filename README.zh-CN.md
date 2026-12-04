<p align="center">
  <img src="docs/assets/quorum-banner.svg" alt="Quorum Studio — 原生 macOS / iPhone / Apple Watch 多 Agent 开发与科研平台" width="900">
</p>

<p align="center">
  <strong>专为多 Agent 开发与科研打造的原生苹果全端工作台。</strong><br>
  在 Mac 桌前编排 · 在 iPhone 随时审阅 · 在 Apple Watch 抬腕审批。
</p>

<p align="center">
  <a href="README.md">English</a> · <strong>简体中文</strong> · <a href="proposal.md">立项提案</a> · <a href="docs/architecture.md">技术架构</a> · <a href="docs/design.md">设计规范</a> · <a href="workflows/default-six-agent.yaml">工作流模板</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Swift-6.2%2B-F05138?style=flat-square&logo=swift&logoColor=white" alt="Swift 6">
  <img src="https://img.shields.io/badge/Node.js-24%20ESM-339933?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node 24">
  <img src="https://img.shields.io/badge/Platforms-macOS%20%7C%20iOS%20%7C%20watchOS-0F172A?style=flat-square&logo=apple&logoColor=white" alt="Apple Platforms">
  <img src="https://img.shields.io/badge/Protocol-MCP%20%2B%20WS%20v1-3B82F6?style=flat-square" alt="MCP + WS">
  <img src="https://img.shields.io/badge/Tests-134%20Node%20%2B%208%20Swift%20通过-22C55E?style=flat-square" alt="Tests Passing">
</p>

---

**Quorum Studio** 是一款独立原生跨端 App（`macOS` · `iPhone` · `Apple Watch`），由本地/远端控制平面守护进程 **`quorumd`** 与 **`quorum-mcp`** 统一驱动。它既支持单 Agent 自由对话，也支持将 **Gemini、Claude Code、ChatGPT (GPT Chat)、Codex、DeepSeek Harness、Antigravity** 编排进确定性多 Agent 研发与科研流水线，同时提供多账号与中转站自动切换、实时余额与额度 HUD 以及端到端加密的跨端协同体验。

## 核心特性

- **三种任务与工作区调度模式，彻底告别冲突**
  - **单 Agent 对话（`single`）**：随时直连任意 AI，按需选择无挂载、只读快照或读写工作区（日常对话、论文精读、代码辅助）。
  - **同一任务 · 多 AI 串行协作（`serial_shared`）**：共享同一代码树与 Git 分支；只读规划与交叉辩论并行提速，进入代码写入后严格移交独占写锁并自动创建 Git Checkpoint，随时可回滚。
  - **不同任务 · 多 AI 并行编码（`parallel_worktree`）**：同仓库自动派生独立 `git worktree` 与独立分支、终端和日志，各车道互不干扰，支持独立暂停、恢复、合并或发起 Pull Request。
- **可视化自定义编排中心 & 删除节点依赖校验**
  - **角色不绑定模型**：每个节点的职责提示词、模型、思考强度、重试轮次均可自由修改、重排或直接删除。
  - 删除任意 AI 节点前自动执行 **DAG 干跑校验（Dry-Run）**，给出下游输入重绑定与边重连预览，防止流水线断裂。
- **MCP Hub 与 `transceiver` 风格双向桥接**
  - 受控 MCP 服务（`quorum-mcp --stdio`）基于任务作用域短期令牌直控 `codex app-server` 编码、查看 Git Diff、创建检查点、请求人工审批，并内置科研工具（arXiv / Semantic Scholar 文献检索、本地与 SSH GPU 实验运行）。
  - 可选 Streamable HTTP 桥接（`quorum-mcp --bridge`）借鉴 [`smilingsand/transceiver`](https://github.com/smilingsand/transceiver)，支持带显式来源标记（`|from_quorum|:`、`|from_chatgpt|:`）与单工作区写权限策略的 ChatGPT 双向协作。
- **多账号、中转站网关 & 三层实时余额 HUD**
  - 同时兼容官方 CLI 订阅账号、官方 API 与 OpenAI / Anthropic / Gemini 兼容 API 中转站，全部密钥加密保存于 **macOS Keychain**。
  - 支持同模型优先池**顺序无缝切换**；也可开启**硬熔断模式（`pauseOnQuotaExhausted: true`）**——任意 Agent 额度耗尽即刻保存 Git Checkpoint 并暂停流水线，绝不私自降级模型。
  - 借鉴 [`jazzenchen/agent-hud-open`](https://github.com/jazzenchen/agent-hud-open)，以绿（`<70%`）/ 琥珀黄（`70–89%`）/ 警示红（`≥90%`）色阶呼吸环呈现余额、周期额度、重置倒计时与 Burn Rate。
- **macOS · iPhone · watchOS 原生协同（隐私优先）**
  - **macOS**：SwiftUI 三栏主工作台、DAG 编排编辑器、`⌘K` 命令面板，以及 AppKit 原生**刘海屏 / 屏幕边缘悬浮 HUD（`⌘⇧H`）**。
  - **iPhone**：单手友好的 Pulse 总览、带内联 Diff 的会话流、**灵动岛 Live Activities** 与触觉审批卡片。
  - **Apple Watch**：审批优先的 `Allow / Deny` 一键表端决策、语音指令引导与表盘复杂功能（Complications）。
  - **私密远端连接**：局域网内通过 Bonjour（`_quorum._tcp`）自动发现；**离开局域网后首选 Tailscale 与自托管 E2EE Relay（`quorumd relay`）**，零第三方托管中转。

---

## 系统架构

```mermaid
flowchart TD
    subgraph Clients["原生苹果三端独立 App (Swift 6 + SwiftUI)"]
        MAC["macOS App\n主工作台 · DAG 编排 · 刘海/边缘 HUD"]
        IOS["iPhone App\nPulse 总览 · 会话/Diff · 灵动岛"]
        WATCH["watchOS App\n抬腕一键审批 · 额度环 · 表盘复杂功能"]
    end

    subgraph Daemon["Quorum 控制平面守护进程 (quorumd · Node 24 TypeScript)"]
        ORCH["DAG 编排器与双质量闭环\n共享工作区写锁 · 并行 Git Worktree · 检查点"]
        GW["多账号与中转站网关 · 3 层额度引擎\n官方 CLI · 中转站 · Keychain · 自动切换 / 硬熔断"]
        SYNC["私密跨端同步层\nLAN Bonjour · Tailscale · 自托管 E2EE Relay"]
        TOOLS["策略工具与科研基础设施\n人工审批 · arXiv/S2 检索 · 本地/SSH GPU 实验"]
    end

    subgraph MCP["Quorum MCP Hub (quorum-mcp)"]
        STDIO["MCP stdio 服务\n任务级作用域令牌"]
        BRIDGE["可选 Transceiver 桥接\n127.0.0.1 Streamable HTTP"]
    end

    MAC <-->|"回环 HTTP / WS :47200"| ORCH
    IOS <-->|"LAN / Tailscale / 自托管 Relay"| SYNC
    WATCH <-->|"WatchConnectivity / HTTPS"| IOS
    SYNC <--> ORCH
    ORCH <--> GW
    ORCH <--> TOOLS
    STDIO <--> TOOLS
    BRIDGE <--> TOOLS
```

---

## 默认六 Agent 协作模板

内置于 [`workflows/default-six-agent.yaml`](workflows/default-six-agent.yaml)（另附科研专用模板 [`workflows/research-experiment.yaml`](workflows/research-experiment.yaml)），所有节点均可自定义、替换或删除：

```mermaid
flowchart LR
    U(["用户提交需求"]) --> G["Gemini\n独立规划 · Plan A"]
    U --> C["Claude Code\n独立规划 · Plan B"]
    G --> D["交叉辩论\n方案修订"]
    C --> D
    D --> R["GPT Chat\n方案审查 · 开发规范"]
    R --> L1["Codex (MCP 写代码) ⇄ DeepSeek Harness (审查)\n有界开发与审查闭环"]
    L1 --> L2["Antigravity (agy)\n自主测试 · 审美与交互优化闭环"]
    L2 --> F["GPT Chat\n最终验收与交付"]
```

---

## 快速开始

### 环境要求
- **macOS 14+** 与 **Swift 6.2+**（Command Line Tools 或 Xcode 16+）
- **Node.js 24+**（`node -v` ≥ `24.0.0`）
- **Git 2.38+**（按需安装 `gh`、`tailscale`、`codex`、`claude`、`agy`、`dsh`）

### 1. 安装依赖并运行全量验证套件
```bash
git clone https://github.com/orbit-nomad/quorum-studio.git
cd quorum-studio
npm install

# 一键运行全栈验证（TypeScript 类型检查、134 项 Node 测试、Swift 构建与 8 项 Swift 端到端测试）
./.quorum/verify.sh
```

### 2. 启动守护进程（`quorumd`）与可选自托管 Relay / MCP 桥接
```bash
# 启动本地守护进程 http://127.0.0.1:47200（自动在 $QUORUM_HOME/local-token 生成令牌）
npm start

# 可选：在自有服务器启动自托管 E2EE Relay，供离家后的 iPhone / Watch 连接
node core/src/main.ts relay

# 可选：启动 MCP stdio 服务或 transceiver 兼容 Streamable HTTP 桥接
npm run mcp
node mcp/src/main.ts --bridge --port 47210
```

### 3. 构建并启动 macOS 原生应用（主工作台 + 刘海/边缘 HUD）
```bash
swift build --package-path apple
./apple/.build/debug/QuorumMac
```
> 常用快捷键：**`⌘⇧H`** 切换悬浮刘海/边缘额度 HUD · **`⌘K`** 打开命令面板 · **`⌘⌥I`** 开关右侧检查器 · **`⌘⇧P`** 暂停/恢复当前编排流。

### 4. 生成 iPhone & Apple Watch Xcode 工程
```bash
brew install xcodegen
cd apple && xcodegen generate
open QuorumStudio.xcodeproj
```

---

## 目录结构

```text
quorum-studio/
├── README.md / README.zh-CN.md     # 中英文项目首页
├── proposal.md                     # 立项提案、可行性评估与已确认决策
├── docs/
│   ├── architecture.md             # 线协议、DAG 状态机、MCP 与 E2EE 同步技术详设
│   ├── design.md                   # 融合高星 SwiftUI/Apple Skills 的三端设计规范
│   ├── phase-0-plan-review.md      # Phase 0 规划审查记录
│   └── deepseek-code-review.md     # DeepSeek Harness 独立代码审查报告（全部 Critical/Major 已修复）
├── workflows/
│   ├── default-six-agent.yaml      # 默认六 Agent 研发闭环模板
│   └── research-experiment.yaml    # 科研文献检索 → GPU 实验 → 可复现报告模板
├── core/                           # @quorum/core (quorumd 守护进程 · Node 24 TypeScript)
│   ├── src/                        # protocol / store / orchestrator / workspace / agents / gateway / tools / sync / api
│   └── test/                       # 134 项单测与集成测试 + 92 份跨端共享 Golden Wire Fixtures
├── mcp/                            # @quorum/mcp (quorum-mcp stdio 服务与 transceiver 兼容桥接)
└── apple/                          # 原生 Swift 6 + SwiftUI 苹果三端应用
    ├── Package.swift / project.yml # SwiftPM (macOS) 与 XcodeGen (macOS / iOS / watchOS / Widgets)
    ├── Sources/QuorumKit/          # 共享协议 DTO、REST/WS 客户端、TLS 指纹固定、发现与 Keychain
    ├── Sources/QuorumUI/           # 共享语义设计令牌与流畅弹簧动效组件
    ├── Sources/QuorumMac/          # macOS 主工作台、DAG 编辑器、账号/同步面板、AppKit 刘海 HUD
    ├── iOS/                        # iPhone 伴侣端与灵动岛 Live Activities
    ├── watchOS/                    # Apple Watch 审批端与表盘复杂功能
    └── Tests/QuorumKitTests/       # Golden Fixture 跨语言解码 + 真实 quorumd ↔ Swift 端到端集成测试
```

---

## 本项目的多 Agent 协同研发分工

**Quorum Studio** 本身即由四套锁定模型的 AI Agent 协同完成，并在开发全程严格执行“单点额度耗尽即全局暂停并创建 Git Checkpoint”机制：

| Agent | 锁定模型 | 承担职责 |
| :--- | :--- | :--- |
| **Antigravity (`agy`)** | `Gemini 4 Neon (High)` | 联合思考规划、`docs/design.md` 设计规范、macOS / iOS / watchOS 原生前端、全链路端到端测试、审美把关与中英文 README |
| **Claude Code** | `Opus 5.5 (Med)` | 独立深度思考与系统架构详设（`docs/architecture.md`）、线协议与默认 YAML 工作流模板 |
| **Codex** | `GPT-6.2 Sol (High)` | 规划方案审查、完整后端核心引擎（`core/`）与 MCP Hub/Bridge（`mcp/`）实现，以及全部审查问题修复与回归测试 |
| **DeepSeek Harness** | `DeepSeek-V4.1-Flash (High)` | 独立安全与并发代码审查（`docs/deepseek-code-review.md`）及 `.quorum/verify.sh` 验收脚本编写 |

## 致谢与参考项目

- [`jazzenchen/agent-hud-open`](https://github.com/jazzenchen/agent-hud-open) — 刘海屏/边缘悬浮 HUD、色阶额度环、Burn Rate 与跨苹果三端审批交互灵感。
- [`smilingsand/transceiver`](https://github.com/smilingsand/transceiver)（fork 自 `mark9804/transceiver`）— 双向 MCP 桥接与显式来源标记的 ChatGPT ↔ Codex 协作范式。
- [`stablyai/orca`](https://github.com/stablyai/orca) — 多 Agent 车队编排、Worktree 隔离与远端运行时设计参考。
- [`pingdotgg/t3code`](https://github.com/pingdotgg/t3code) — 桌面端与移动端统一控制平面交互参考。
