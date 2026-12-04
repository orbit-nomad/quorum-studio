<p align="center">
  <img src="docs/assets/quorum-banner.svg" alt="Quorum Studio — 原生 macOS / iPhone / Apple Watch 多 Agent 开发与科研平台" width="920">
</p>

<h3 align="center">专为多 Agent 开发与科研打造的原生苹果全端工作台</h3>
<p align="center">
  在 Mac 桌前编排 · 在 iPhone 随时审阅 Diff · 在 Apple Watch 抬腕一键审批
</p>

<p align="center">
  <a href="README.md">English</a> · <strong>简体中文</strong> · <a href="proposal.md">立项提案</a> · <a href="docs/architecture.md">技术架构</a> · <a href="docs/design.md">设计规范</a> · <a href="workflows/default-six-agent.yaml">工作流模板</a>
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

**Quorum Studio** 是一款独立原生跨端 App（`macOS` · `iPhone` · `Apple Watch`），由单一状态所有者的本地/远端控制平面守护进程 **`quorumd`** 与策略受控的 **`quorum-mcp`** 驱动。它既支持单 Agent 自由对话，也支持将 **Gemini、Claude Code、ChatGPT (GPT Chat)、Codex、DeepSeek Harness、Antigravity** 编排进确定性开发与科研流水线，同时提供多账号与 API 中转站无缝切换、三层实时额度 HUD 以及基于 **Tailscale / 自托管 E2EE Relay** 的私密跨端同步。

## 系统架构（System Architecture）

<p align="center">
  <img src="docs/assets/architecture.png" alt="Quorum Studio 系统架构图（LaTeX/TikZ 绘制）" width="960"><br>
  <sub>由 LaTeX/TikZ 矢量排版绘制（源码：<a href="docs/diagrams/architecture.tex">docs/diagrams/architecture.tex</a>）· 92 份跨语言 Golden Wire Fixtures 保障 TypeScript 与 Swift 6 协议严格一致</sub>
</p>

## 工作区调度模式与默认六 Agent 协作模板

<p align="center">
  <img src="docs/assets/six-agent-template.png" alt="Quorum Studio 工作区模式与默认六 Agent 流水线（LaTeX/TikZ 绘制）" width="960"><br>
  <sub>由 LaTeX/TikZ 矢量排版绘制（源码：<a href="docs/diagrams/six-agent-template.tex">docs/diagrams/six-agent-template.tex</a>）· 声明式模板见 <a href="workflows/default-six-agent.yaml">workflows/default-six-agent.yaml</a></sub>
</p>

---

## 核心特性一览

<table>
  <tr>
    <td width="50%" valign="top">
      <h4>1. 单 Agent、串行共享工作区与并行 Worktree</h4>
      <ul>
        <li><strong>单 Agent 对话（<code>single</code>）</strong>：随时直连任意 AI，可选无挂载、只读导出快照或读写锁挂载工作区。</li>
        <li><strong>同任务多 AI 串行协作（<code>serial_shared</code>）</strong>：只读规划与交叉辩论并行提速；代码写入严格按 FIFO 独占写锁串行交接，并自动生成 Git Checkpoint。</li>
        <li><strong>多任务多 AI 并行编码（<code>parallel_worktree</code>）</strong>：同仓库自动派生独立 <code>git worktree</code> 车道，独立分支、PTY 终端与日志，支持一键 Merge 或 <code>gh pr create</code>。</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h4>2. 可视化自定义编排 & 删除节点依赖校验</h4>
      <ul>
        <li><strong>角色不绑定模型</strong>：在编排中心自由增删、重排或替换任意 AI 节点、模型与思考强度。</li>
        <li><strong>删除干跑与自动重连</strong>：删除任意 AI 节点前自动校验 DAG 连通性与上下游输入契约，给出建议重连边预览。</li>
        <li><strong>独立双质量闭环</strong>：有界 <code>maker_checker</code>（Codex ⇄ DeepSeek）与 <code>self_refine</code>（Antigravity 测试与审美）闭环，内置防死循环停滞检测。</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h4>3. MCP Hub 与 Transceiver 兼容桥接</h4>
      <ul>
        <li><strong>受控 <code>quorum-mcp --stdio</code></strong>：基于任务作用域 HMAC 令牌直控 <code>codex app-server</code> 编码、Diff 审查、检查点、人工审批，以及 arXiv / Semantic Scholar 检索与本地/SSH GPU 实验。</li>
        <li><strong>可选 HTTP 桥接（<code>--bridge</code>）</strong>：借鉴 <a href="https://github.com/smilingsand/transceiver"><code>smilingsand/transceiver</code></a>，支持 <code>|from_quorum|:</code> / <code>|from_chatgpt|:</code> 来源标记与单工作区写权限策略。</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h4>4. 多账号、中转站网关 & 三层余额 HUD</h4>
      <ul>
        <li><strong>官方账号 + API 中转站</strong>：同时接入官方 CLI / API 与 OpenAI / Anthropic / Gemini 兼容中转站，所有凭据仅加密存放于 <strong>macOS Keychain</strong>。</li>
        <li><strong>同模型自动切换 / 额度硬熔断</strong>：支持同模型优先池自动切号，或开启 <code>pauseOnQuotaExhausted: true</code> 在任意节点耗尽时保存检查点并全局暂停，绝不私自降级模型。</li>
        <li><strong>三层实时额度 HUD</strong>：借鉴 <a href="https://github.com/jazzenchen/agent-hud-open"><code>agent-hud-open</code></a>，绿（<code>&lt;70%</code>）/ 琥珀黄（<code>70–89%</code>）/ 警示红（<code>≥90%</code>）色阶环呈现余额、周期重置与 Burn Rate。</li>
      </ul>
    </td>
  </tr>
</table>

## 苹果三端原生交互体验

| 平台 | 视觉与交互设计亮点 | 同步通道 |
| :--- | :--- | :--- |
| **macOS（`QuorumMac`）** | 自适应三栏 SwiftUI 主工作台、可视化 DAG 编排器、新建任务/会话面板（`⌘N`）、无延迟 `⌘K` 命令面板、支持单文件 Revert 的统一 Diff 检查器，以及 AppKit 原生 **刘海屏 Notch 模式 + 屏幕边缘 Simple 竖排环 HUD（`⌘⇧H`）**（带 260ms 悬停防抖与色阶呼吸光环）。 | 回环 `http://127.0.0.1:47200` + `quorum.v1` WS |
| **iPhone（`QuorumPhone`）** | 单手人体工学 **Pulse** 总览、触觉反馈审批卡片、带内联 Diff 审阅的会话流、**灵动岛 Live Activities** 与账号/中转站余额总览环。 | 局域网 Bonjour（`_quorum._tcp`）· **Tailscale** MagicDNS · **自托管 E2EE Relay** |
| **Apple Watch（`QuorumWatch`）** | 审批优先的全宽 `Allow` / `Deny` 抬腕决策、活跃流水线暂停/恢复与语音引导回复、2×3 圆形额度环网格与表盘 **Complications**。 | 经 iPhone `WatchConnectivity` + 直连指纹固定 HTTPS 回退 |

### macOS 常用快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| `⌘N` | 新建任务（单 Agent / 串行共享工作区 / 并行 Git Worktrees） |
| `⌘K` | 打开极速命令面板（无拖沓动效，快速切换模式、会话与面板） |
| `⌘⇧H` | 切换顶部刘海 / 屏幕边缘悬浮额度 HUD |
| `⌘⌥I` | 开关右侧检查器（`Tasks` · `Changes` · `Terminal` · `Research`） |
| `⌘⇧P` | 暂停或恢复当前活跃的多 Agent 编排流 |
| `⌘R` | 立即刷新全部账号余额、额度与会话状态 |

---

## 快速开始

### 环境要求
- **macOS 14+** 与 **Swift 6.2+**（Command Line Tools 或 Xcode 16+）
- **Node.js 24+**（`node -v` ≥ `24.0.0`）与 **Git 2.38+**
- 可选工具：`gh`、`tailscale`、`codex`、`claude`、`agy`、`dsh`、`xcodegen`、`xelatex`

### 1. 克隆仓库并运行全栈验证套件
```bash
git clone https://github.com/orbit-nomad/quorum-studio.git
cd quorum-studio
npm install

# 一键运行 TypeScript 类型检查 + 全量 Node 测试 + Swift 6 macOS 构建 + 跨语言 Golden Fixture 与真实守护进程端到端测试
./.quorum/verify.sh
```

### 2. 启动控制平面守护进程（`quorumd`）与可选服务
```bash
# 启动本地守护进程 http://127.0.0.1:47200（自动在 $QUORUM_HOME/local-token 生成令牌）
npm start

# 可选：在自有服务器运行自托管 E2EE Relay，供离家后的 iPhone / Apple Watch 连接
node core/src/main.ts relay

# 可选：启动 MCP stdio 服务或 transceiver 兼容 Streamable HTTP 桥接
npm run mcp
node mcp/src/main.ts --bridge --port 47210
```

### 3. 构建并启动 macOS 原生应用（主工作台 + 悬浮刘海/边缘 HUD）
```bash
swift build --package-path apple
./apple/.build/debug/QuorumMac
```

### 4. 生成 iPhone & Apple Watch Xcode 工程
```bash
brew install xcodegen
cd apple && xcodegen generate
open QuorumStudio.xcodeproj
```

### 5. 重新编译 LaTeX/TikZ 架构图与模板图（可选）
```bash
for name in architecture six-agent-template; do
  xelatex -output-directory=/tmp "docs/diagrams/$name.tex"
  gs -dSAFER -dBATCH -dNOPAUSE -sDEVICE=png16m -r300 -dTextAlphaBits=4 -dGraphicsAlphaBits=4 \
     -sOutputFile="docs/assets/$name.png" "/tmp/$name.pdf"
done
```

---

## 目录结构

```text
quorum-studio/
├── README.md / README.zh-CN.md          # 精美中英文项目首页
├── proposal.md                          # 立项提案、可行性评估与已确认决策
├── docs/
│   ├── architecture.md                  # 线协议、DAG 状态机、MCP 与 E2EE 同步技术详设
│   ├── design.md                        # 融合高星 SwiftUI / Apple 设计 Skills 的三端规范
│   ├── phase-0-plan-review.md           # Phase 0 规划审查记录
│   ├── deepseek-code-review.md          # DeepSeek Harness 独立安全与并发代码审查报告
│   ├── diagrams/                        # LaTeX/TikZ 矢量源码（architecture.tex, six-agent-template.tex）
│   └── assets/                          # 编译产出的 300-DPI PNG 高清图与几何 SVG Banner
├── workflows/
│   ├── default-six-agent.yaml           # 默认六 Agent 研发闭环模板
│   └── research-experiment.yaml         # 科研文献检索 → GPU 实验 → 可复现报告模板
├── core/                                # @quorum/core (quorumd 守护进程 · Node 24 TypeScript)
│   ├── src/                             # protocol / store / orchestrator / workspace / agents / gateway / tools / sync / api
│   └── test/                            # 单元与集成测试 + 92 份跨端共享 Golden Wire Fixtures
├── mcp/                                 # @quorum/mcp (stdio MCP 服务与 transceiver 兼容 HTTP 桥接)
└── apple/                               # 原生 Swift 6 + SwiftUI 苹果三端应用
    ├── Package.swift / project.yml      # SwiftPM (macOS) 与 XcodeGen (macOS / iOS / watchOS / Widgets)
    ├── Sources/QuorumKit/               # 共享协议 DTO、REST/WS 客户端、TLS 指纹固定、发现与 Keychain
    ├── Sources/QuorumUI/                # 自适应语义设计令牌与流畅弹簧动效组件
    ├── Sources/QuorumMac/               # macOS 主工作台、新建任务面板、DAG 编辑器、账号/同步面板、刘海/边缘 HUD
    ├── iOS/                             # iPhone 伴侣端与灵动岛 Live Activities
    ├── watchOS/                         # Apple Watch 审批端与表盘复杂功能
    └── Tests/QuorumKitTests/            # Golden Fixture 跨语言解码 + 真实 quorumd ↔ Swift 端到端测试
```

---

## 多 Agent 协同研发团队

**Quorum Studio** 全程由四套锁定模型的 AI Agent 协同规划、开发、审查与优化，并严格执行“单点额度耗尽即创建 Git Checkpoint 并全局暂停”原则：

| Agent | 锁定模型 | 职责与产出 |
| :--- | :--- | :--- |
| **Antigravity (`agy`)** | `Gemini 4 Neon (High)` | 联合思考规划、`docs/design.md`、macOS / iOS / watchOS 原生前端与交互优化、LaTeX/TikZ 架构/模板图、全链路端到端测试与中英文 README |
| **Claude Code** | `Opus 5.5 (Med)` | 独立深度思考与系统架构详设（`docs/architecture.md`）、线协议与内置 YAML 工作流模板 |
| **Codex** | `GPT-6.2 Sol (High)` | 规划方案审查、后端核心引擎（`core/`）与 MCP Hub/Bridge（`mcp/`）、审查问题修复及后端深度优化 |
| **DeepSeek Harness** | `DeepSeek-V4.1-Flash (High)` | 独立安全与并发代码审查（`docs/deepseek-code-review.md`）与 `.quorum/verify.sh` 验收脚本 |

## 致谢与参考项目

- [`jazzenchen/agent-hud-open`](https://github.com/jazzenchen/agent-hud-open) — 刘海屏/边缘悬浮 HUD、色阶额度环、Burn Rate 与跨苹果三端审批交互参考。
- [`smilingsand/transceiver`](https://github.com/smilingsand/transceiver)（fork 自 `mark9804/transceiver`）— 双向 MCP 桥接与显式来源标记的 ChatGPT ↔ Codex 协作范式。
- [`stablyai/orca`](https://github.com/stablyai/orca) — 多 Agent 车队编排、Worktree 隔离与远端运行时设计参考。
- [`pingdotgg/t3code`](https://github.com/pingdotgg/t3code) — 桌面端与移动端统一控制平面交互参考。

## 开源协议

本项目基于 [MIT License](LICENSE) 开源。
