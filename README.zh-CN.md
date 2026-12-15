<div align="center">

<img src="docs/assets/quorum-banner.svg" alt="Quorum Studio — 原生 macOS 26 / iPhone / Apple Watch Liquid Glass 多 Agent 开发与科研平台" width="960" />

<br />

# Quorum Studio — 基于 Apple 26 Liquid Glass 的原生全端多 Agent 工作台

<p>
  <strong>在 Mac 桌前编排 · 像 CodexBar 一样掌控全平台 AI 额度 · 在 iPhone 审阅 Diff · 在 Apple Watch 抬腕审批</strong>
</p>

<p>
  <img src="https://img.shields.io/badge/分类-AI%20多%20Agent%20工作台-4F46E5?style=for-the-badge" alt="分类：AI 多 Agent 工作台" />
  <img src="https://img.shields.io/badge/Apple-macOS%2026%20%7C%20iOS%2026%20%7C%20watchOS%2026-0F172A?style=for-the-badge&logo=apple&logoColor=white" alt="Apple 26 Liquid Glass" />
  <img src="https://img.shields.io/badge/Swift-6.2%2B-F05138?style=for-the-badge&logo=swift&logoColor=white" alt="Swift 6.2+" />
  <img src="https://img.shields.io/badge/Node.js-24%20ESM-10B981?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node 24 ESM" />
  <img src="https://img.shields.io/badge/额度-CodexBar%20多AI查询%20(含Gemini)-F59E0B?style=for-the-badge" alt="CodexBar 多 AI 额度查询" />
  <img src="https://img.shields.io/badge/测试-167%20Node%20%2B%209%20Swift-0891B2?style=for-the-badge" alt="167 Node + 9 Swift 测试" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-475569?style=for-the-badge" alt="MIT License" /></a>
</p>

<p>
  <a href="README.md">English</a> &nbsp;|&nbsp; <strong>简体中文</strong>
</p>

<p>
  <a href="#-系统框架架构">系统架构</a> &bull;
  <a href="#-liquid-glass-界面预览">界面预览</a> &bull;
  <a href="#-核心特性一览">核心特性</a> &bull;
  <a href="#-苹果三端原生交互体验">三端协同</a> &bull;
  <a href="#-快速开始">快速开始</a> &bull;
  <a href="#-目录结构">目录结构</a> &bull;
  <a href="docs/architecture.md">技术架构</a> &bull;
  <a href="docs/design.md">设计规范</a>
</p>

</div>

---

**Quorum Studio** 是一款基于 **macOS 26 / iOS 26 / watchOS 26 官方 Liquid Glass**（`glassEffect()`、`GlassEffectContainer`、`glassEffectID`、`.buttonStyle(.glass / .glassProminent)` 与原生导航控件）打造的独立原生苹果全端多 Agent 开发与科研平台，由单一状态所有者的本地/远端控制平面守护进程 **`quorumd`** 与策略受控的 **`quorum-mcp`** 驱动。它不仅支持单 Agent 对话与 **Gemini、Claude Code、ChatGPT、Codex、DeepSeek Harness、Antigravity** 确定性编排流水线，还完整参考 [`steipete/CodexBar`](https://github.com/steipete/CodexBar) 实现了**多 AI 实时额度与配速查询引擎（含 Gemini Pro / Flash / Flash Lite OAuth 查询）**及私密跨端同步。

---

## 🏗️ 系统框架架构

下图展示了 Quorum Studio 端到端系统框架——使用 LaTeX/TikZ 结合定制矢量风格图标排版绘制（[`docs/diagrams/framework.tex`](docs/diagrams/framework.tex) · [`docs/assets/framework.pdf`](docs/assets/framework.pdf) · [`docs/assets/icons/`](docs/assets/icons/)）。

<div align="center">
  <img src="docs/assets/framework.png" alt="Quorum Studio 系统框架架构图（LaTeX/TikZ 绘制）" width="100%" />
</div>

<details>
<summary><strong>重新编译 LaTeX 系统框架图</strong></summary>

```bash
cd docs/diagrams
pdflatex -interaction=nonstopmode -output-directory=/tmp framework.tex
cp /tmp/framework.pdf ../assets/framework.pdf
gs -dSAFER -dBATCH -dNOPAUSE -sDEVICE=png16m -r300 \
   -dTextAlphaBits=4 -dGraphicsAlphaBits=4 \
   -sOutputFile=../assets/framework.png ../assets/framework.pdf
```

</details>

### 工作区调度模式与默认六 Agent 协作模板

<p align="center">
  <img src="docs/assets/six-agent-template.png" alt="Quorum Studio 工作区模式与默认六 Agent 流水线（LaTeX/TikZ 绘制）" width="960" /><br />
  <sub>由 LaTeX/TikZ 矢量排版绘制（源码：<a href="docs/diagrams/six-agent-template.tex">docs/diagrams/six-agent-template.tex</a>）· 声明式模板见 <a href="workflows/default-six-agent.yaml">workflows/default-six-agent.yaml</a></sub>
</p>

---

## ✨ Liquid Glass 界面预览

<p align="center">
  <img src="docs/assets/ui-showcase-liquid-glass.png" alt="Quorum Studio macOS 26 / iOS 26 / watchOS 26 Liquid Glass 原生界面示意图" width="960" /><br />
  <sub>macOS 26 主工作台（<code>NavigationSplitView</code> + 原生 <code>.inspector</code> + <code>GlassEffectContainer</code> 流水线条与底部多 AI 额度坞）· 刘海悬浮 HUD · iOS 26 <code>Pulse</code> 悬浮液态玻璃底栏与底部附属条 · watchOS 26 抬腕一键审批（<a href="docs/diagrams/generate_ui_showcase.py">Python 绘制源码</a>）</sub>
</p>

<p align="center">
  <img src="docs/assets/quota-codexbar-showcase.png" alt="Quorum Studio CodexBar 风格多 AI 额度菜单栏弹窗、刘海悬浮 HUD 与多厂商矩阵" width="960" /><br />
  <sub>macOS 26 菜单栏 Liquid Glass 弹窗（Gemini <code>Pro / Flash / Flash Lite</code> 24h 分层配额与配速刻度）· 展开态刘海 HUD（Claude <code>5h / Weekly / Opus</code> + 内联审批）· <code>GET /api/v1/quotas/providers</code> 多 AI 实时额度矩阵（<a href="docs/diagrams/generate_ui_showcase.py">Python 绘制源码</a>）</sub>
</p>

---

## 🧩 核心特性一览

<table>
  <tr>
    <td width="50%" valign="top">
      <h4>1. Apple 26 Liquid Glass 与原生跨端导航</h4>
      <ul>
        <li><strong>官方液态玻璃折射与动效</strong>：全面采用 <code>glassEffect(_:in:)</code>、<code>GlassEffectContainer</code>、<code>glassEffectID</code> 几何形变过渡、<code>.buttonStyle(.glass / .glassProminent)</code>、<code>scrollEdgeEffectStyle(.soft)</code> 与 <code>backgroundExtensionEffect()</code>，并内置降低透明度无障碍回退。</li>
        <li><strong>严格遵循 Apple HIG 原生控件</strong>：macOS 26 原生 <code>NavigationSplitView</code> + <code>.inspector</code> + <code>ToolbarSpacer</code> + <code>Settings</code> + CodexBar 风格 <code>MenuBarExtra</code>；iOS 26 新版 <code>Tab</code> 导航栏 + <code>.tabBarMinimizeBehavior(.onScrollDown)</code> + <code>.tabViewBottomAccessory</code>；watchOS 26 竖向分页液态玻璃审批。</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h4>2. CodexBar 风格多 AI 额度引擎（含 Gemini）</h4>
      <ul>
        <li><strong>零配置本地自动发现（<code>GET /api/v1/quotas/providers</code>）</strong>：完整参考 <a href="https://github.com/steipete/CodexBar"><code>steipete/CodexBar</code></a>，支持 <strong>Gemini</strong>（Google Code Assist OAuth：<code>Pro</code> / <code>Flash</code> / <code>Flash Lite</code> 24h 分桶、JWT 邮箱识别、订阅等级与令牌自动刷新）、<strong>Codex</strong>（5h + 7d + Credits）、<strong>Claude</strong>（5h + 周额度 + Opus/Sonnet + 额外消耗）、<strong>Antigravity</strong>、<strong>GitHub Copilot</strong>、<strong>Cursor</strong>、<strong>DeepSeek</strong>、<strong>OpenRouter</strong>、<strong>Kimi</strong>、<strong>MiniMax</strong>、<strong>Z.ai</strong>、LiteLLM 与 NewAPI。</li>
        <li><strong>配速预测与额度熔断</strong>：单 Canvas 渲染 CodexBar 风格进度条与配速刻线（<code>Headroom</code> / <code>On track</code> / <code>Ahead</code> / <code>Burning fast</code>），一键切换剩余百分比与已用百分比，支持同模型故障切换或 <code>pauseOnQuotaExhausted</code> 严格检查点暂停。</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h4>3. 单 Agent、串行共享工作区与并行 Worktree</h4>
      <ul>
        <li><strong>单 Agent 对话（<code>single</code>）</strong>：随时直连任意 AI，可选无挂载、只读导出快照或读写锁挂载工作区。</li>
        <li><strong>同任务多 AI 串行协作（<code>serial_shared</code>）</strong>：只读规划与交叉辩论并行提速；代码写入严格按 FIFO 独占写锁串行交接，并自动生成 Git Checkpoint。</li>
        <li><strong>多任务多 AI 并行编码（<code>parallel_worktree</code>）</strong>：同仓库自动派生独立 <code>git worktree</code> 车道，独立分支、PTY 终端与日志，支持一键 Merge 或 <code>gh pr create</code>。</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h4>4. 可视化自定义 DAG 与受控 MCP Hub</h4>
      <ul>
        <li><strong>删除干跑与自动重连</strong>：自由增删、重排或替换任意 AI 节点，删除前自动校验 DAG 连通性与上下游契约并预览建议重连边。</li>
        <li><strong>独立双质量闭环</strong>：有界 <code>maker_checker</code>（Codex ⇄ DeepSeek）与 <code>self_refine</code>（Antigravity 测试与审美）闭环，内置停滞检测。</li>
        <li><strong>受控 <code>quorum-mcp</code> 与桥接</strong>：任务作用域 HMAC 令牌驱动 Codex 编码、Diff、检查点、人工审批与 arXiv / SSH GPU 科研实验，可选兼容 <a href="https://github.com/smilingsand/transceiver"><code>transceiver</code></a> 的 HTTP 桥接。</li>
      </ul>
    </td>
  </tr>
</table>

---

## 🍎 苹果三端原生交互体验

| 平台 | 视觉与交互设计亮点 | 同步通道 |
| :--- | :--- | :--- |
| **macOS 26（`QuorumMac`）** | 原生 `NavigationSplitView` + `.inspector`（`Tasks` · `Quotas` · `Changes` · `Terminal` · `Research`）、`GlassEffectContainer` 流水线条与悬浮输入栏、CodexBar 风格 `MenuBarExtra` 液态玻璃弹窗、原生 `Settings` 设置场景、`⌘N` 新建面板、`⌘K` 命令面板，以及 **刘海屏 / 边缘悬浮 Liquid Glass HUD（`⌘⇧H`）**。 | 回环 `http://127.0.0.1:47200` + `quorum.v1` WS |
| **iOS 26（`QuorumPhone`）** | 新版 iOS 26 `Tab` 导航（`Pulse` · `Quotas` · `Sessions` · `Pipelines`），支持 `.tabBarMinimizeBehavior(.onScrollDown)` 自动折叠与悬浮液态玻璃 `.tabViewBottomAccessory`、触觉反馈审批卡片、独立多 AI 额度中心（含 Gemini Pro/Flash/Lite）、Diff 抽屉与 **灵动岛 Live Activities**。 | 局域网 Bonjour（`_quorum._tcp`）· **Tailscale** MagicDNS · **自托管 E2EE Relay** |
| **watchOS 26（`QuorumWatch`）** | 竖向分页 Liquid Glass `Allow` / `Deny` 抬腕决策、活跃流水线暂停/恢复与语音引导、2×3 圆形多 AI 额度液态玻璃网格（Gemini / Codex / Claude / Antigravity / DeepSeek / Copilot）与表盘 **Complications**。 | 经 iPhone `WatchConnectivity` + 直连指纹固定 HTTPS 回退 |

### macOS 常用快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| `⌘N` | 新建任务（单 Agent / 串行共享工作区 / 并行 Git Worktrees） |
| `⌘K` | 打开极速液态玻璃命令面板（切换模式、刷新多 AI 额度、开关 HUD 与编排器） |
| `⌘⇧H` | 切换顶部刘海 / 屏幕边缘悬浮 Liquid Glass 额度 HUD |
| `⌘⌥I` | 开关原生右侧 `.inspector` 检查器（`Tasks` · `Quotas` · `Changes` · `Terminal` · `Research`） |
| `⌘⇧P` | 暂停或恢复当前活跃的多 Agent 编排流 |
| `⌘R` | 立即刷新全部多 AI 额度（CodexBar 探针）、余额与会话状态 |

---

## 🚀 快速开始

### 环境要求
- **macOS 26+** 与 **Swift 6.2+**（Command Line Tools 或 Xcode 26+）
- **Node.js 24+**（`node -v` ≥ `24.0.0`）与 **Git 2.38+**
- 可选工具：`uv`、`gh`、`tailscale`、`codex`、`claude`、`gemini`、`agy`、`dsh`、`xcodegen`、`pdflatex` / `xelatex`

### 1. 克隆仓库并运行全栈验证套件
```bash
git clone https://github.com/orbit-nomad/quorum-studio.git
cd quorum-studio
npm install

# 一键运行 TypeScript 类型检查 + 167 项 Node 测试 + Swift 6 macOS 26 构建 + 9 项 Swift 端到端测试
./.quorum/verify.sh
```

### 2. 启动控制平面守护进程（`quorumd`）与可选服务
```bash
# 启动本地守护进程 http://127.0.0.1:47200（自动在 $QUORUM_HOME/local-token 生成令牌）
npm start

# 可选：运行自托管 E2EE Relay，供离家后的 iPhone / Apple Watch 连接
node core/src/main.ts relay

# 可选：启动 MCP stdio 服务或 transceiver 兼容 Streamable HTTP 桥接
npm run mcp
node mcp/src/main.ts --bridge --port 47210
```

### 3. 构建并启动 macOS 26 原生应用（主工作台 + 菜单栏弹窗 + 悬浮 HUD）
```bash
swift build --package-path apple
./apple/.build/debug/QuorumMac
```

### 4. 生成 iPhone & Apple Watch Xcode 26 工程
```bash
brew install xcodegen
cd apple && xcodegen generate
open QuorumStudio.xcodeproj
```

---

## 📂 目录结构

<details>
<summary><strong>点击展开完整目录树</strong></summary>

```text
quorum-studio/
├── README.md / README.zh-CN.md          # 中英文项目首页（默认英文）
├── proposal.md                          # 立项提案、可行性评估与已确认决策
├── docs/
│   ├── architecture.md                  # 线协议、DAG 状态机、MCP 与 E2EE 同步技术详设
│   ├── design.md                        # Apple 26 Liquid Glass HIG 与 CodexBar 额度视觉规范
│   ├── phase-0-plan-review.md           # Phase 0 规划审查记录
│   ├── deepseek-code-review.md          # DeepSeek Harness 独立安全与并发代码审查报告
│   ├── diagrams/                        # LaTeX/TikZ 源码（framework.tex、six-agent-template.tex）与 Python UI 渲染器
│   └── assets/                          # 编译后的 framework.pdf/png、自定义图标 icons/、高清界面示意图与 Banner
├── workflows/
│   ├── default-six-agent.yaml           # 默认六 Agent 研发闭环模板
│   └── research-experiment.yaml         # 科研文献检索 → GPU 实验 → 可复现报告模板
├── core/                                # @quorum/core (quorumd 守护进程 · Node 24 TypeScript)
│   ├── src/
│   │   ├── gateway/providers/           # CodexBar 风格多 AI 探针与配速引擎
│   │   └── ...                          # protocol / store / orchestrator / workspace / agents / tools / sync / api
│   └── test/                            # 167 项单元与集成测试 + 93 份跨端共享 Golden Wire Fixtures
├── mcp/                                 # @quorum/mcp (stdio MCP 服务与 transceiver 兼容 HTTP 桥接)
└── apple/                               # 原生 Swift 6 + SwiftUI 苹果三端应用（macOS 26 / iOS 26 / watchOS 26）
    ├── Package.swift / project.yml      # SwiftPM (macOS 26) 与 XcodeGen (macOS 26 / iOS 26 / watchOS 26)
    ├── Sources/QuorumKit/               # 共享协议 DTO、REST/WS 客户端、TLS 指纹固定、发现与 Keychain
    ├── Sources/QuorumUI/                # LiquidGlass.swift、CodexBarQuotaViews.swift、主题与组件
    ├── Sources/QuorumMac/               # macOS 26 主工作台（.inspector）、菜单栏弹窗、Settings、DAG 编辑器与 HUD
    ├── iOS/                             # iOS 26 伴侣端与灵动岛 Live Activities
    ├── watchOS/                         # watchOS 26 液态玻璃审批端与表盘复杂功能
    └── Tests/QuorumKitTests/            # Golden Fixture 跨语言解码 + 真实 quorumd ↔ Swift 端到端测试
```

</details>

---

## 🤝 多 Agent 协同研发团队

| Agent | 锁定模型 | 职责与产出 |
| :--- | :--- | :--- |
| **Antigravity (`agy`)** | `Gemini 4 Neon (High)` | macOS 26 / iOS 26 / watchOS 26 官方 Liquid Glass 前端、`QuorumKit` 协议与状态管理、`docs/design.md`、全链路端到端测试与中英文 README |
| **Codex** | `GPT-6.2 Sol (High)` | 后端控制平面（`core/`）、CodexBar 风格多 AI 额度后端、MCP Hub/Bridge（`mcp/`）与 Python 高清原生 UI 示意图绘制 |
| **Claude Code** | `Opus 5.5 (Med)` | 独立深度思考与系统架构详设（`docs/architecture.md`）、线协议与内置 YAML 工作流模板 |
| **DeepSeek Harness** | `DeepSeek-V4.1-Flash (High)` | 独立安全与并发代码审查（`docs/deepseek-code-review.md`）与 `.quorum/verify.sh` 验收脚本 |

## 致谢与参考项目

- [`steipete/CodexBar`](https://github.com/steipete/CodexBar) — 毛玻璃菜单栏卡片工艺、单 Canvas 配速刻线进度条，以及多 AI 额度查询体系。
- [`jazzenchen/agent-hud-open`](https://github.com/jazzenchen/agent-hud-open) — 刘海屏/边缘悬浮 HUD、色阶额度环、Burn Rate 与跨苹果三端审批交互参考。
- [`smilingsand/transceiver`](https://github.com/smilingsand/transceiver) — 双向 MCP 桥接与显式来源标记的 ChatGPT ↔ Codex 协作范式。
- [`stablyai/orca`](https://github.com/stablyai/orca) — 多 Agent 车队编排、Worktree 隔离与远端运行时设计参考。
- [`pingdotgg/t3code`](https://github.com/pingdotgg/t3code) — 桌面端与移动端统一控制平面交互参考。

## 开源协议

本项目基于 [MIT License](LICENSE) 开源。
