<a id="top"></a>

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/quorum-banner-zh-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/quorum-banner-zh-light.svg" />
  <img src="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/quorum-banner-zh-dark.svg" alt="Quorum Studio — 基于 Apple 26 Liquid Glass 的原生 Mac / iPhone / Watch 多 Agent 工作台" width="960" />
</picture>

<br /><br />

<p>
  <strong>基于 Apple 26 Liquid Glass 的原生全端多 Agent 开发与科研工作台</strong><br />
  <sub>在 Mac 桌前编排 &middot; 像 CodexBar 一样掌控全平台 AI 额度 &middot; 在 iPhone 审阅 Diff &middot; 在 Apple Watch 抬腕审批</sub>
</p>

<p>
  <a href="https://github.com/orbit-nomad/quorum-studio/stargazers"><img src="https://img.shields.io/github/stars/orbit-nomad/quorum-studio?style=flat-square&logo=github&color=2563EB&labelColor=0F172A" alt="GitHub Stars" /></a>
  <img src="https://img.shields.io/badge/Apple-macOS%2026%20%7C%20iOS%2026%20%7C%20watchOS%2026-0F172A?style=flat-square&logo=apple&logoColor=white" alt="Apple 26 Liquid Glass" />
  <img src="https://img.shields.io/badge/Swift-6.2%2B-F05138?style=flat-square&logo=swift&logoColor=white&labelColor=0F172A" alt="Swift 6.2+" />
  <img src="https://img.shields.io/badge/Node.js-24%20ESM-10B981?style=flat-square&logo=nodedotjs&logoColor=white&labelColor=0F172A" alt="Node 24 ESM" />
  <img src="https://img.shields.io/badge/额度-CodexBar%20多AI查询%20(含Gemini)-F59E0B?style=flat-square&labelColor=0F172A" alt="CodexBar 多 AI 额度查询" />
  <img src="https://img.shields.io/badge/测试-167%20Node%20%2B%209%20Swift-0891B2?style=flat-square&labelColor=0F172A" alt="167 Node + 9 Swift 测试" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-64748B?style=flat-square&labelColor=0F172A" alt="MIT License" /></a>
</p>

<p>
  <a href="README.md">English</a> &nbsp;&middot;&nbsp; <strong>简体中文</strong>
</p>

<p>
  <a href="#why-quorum">为何选择</a> &bull;
  <a href="#showcase">界面预览</a> &bull;
  <a href="#architecture">系统架构</a> &bull;
  <a href="#capabilities">核心特性</a> &bull;
  <a href="#continuity">三端协同</a> &bull;
  <a href="#quick-start">快速开始</a> &bull;
  <a href="#structure">目录结构</a>
</p>

<sub><em>横幅与全部 macOS / iOS / watchOS 界面预览均支持随 GitHub 与系统浅色 / 深色外观自动切换。</em></sub>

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

## 为何选择 Quorum Studio？

**Quorum Studio** 是一款基于 **macOS 26 / iOS 26 / watchOS 26 官方 Liquid Glass**（`glassEffect()`、`GlassEffectContainer`、`glassEffectID`、`.buttonStyle(.glass / .glassProminent)`）打造的独立原生苹果全端多 Agent 研发与科研平台，由单一状态所有者的控制平面守护进程 **`quorumd`** 与策略受控的 **`quorum-mcp`** 共同驱动。

| 对比维度 | 零散终端标签页 &amp; 网页对话框 | **Quorum Studio** |
| :--- | :--- | :--- |
| **工作区写入安全** | 多个 Agent 并发改代码极易互相覆盖 | FIFO 独占写锁（`serial_shared`）、自动隔离 `git worktree` 车道（`parallel_worktree`）与 Git 检查点 |
| **多 AI 实时额度感知** | 写到一半突然触发限流被迫中断 | **CodexBar 风格多 AI 额度引擎**（含 Gemini Pro/Flash/Lite OAuth、Codex、Claude、Antigravity、Copilot、DeepSeek 等）与耗尽自动暂停 |
| **编排流灵活度** | 流程写死、难以增删或替换模型 | 可视化 + YAML 声明式 **DAG**，增删或替换任意 AI 节点前自动校验连通性并干跑重连 |
| **离桌跨端协同** | 离开电脑便无法审批工具或看进度 | 原生 **iPhone 26**（`Pulse`、Diff 抽屉、灵动岛）与 **Apple Watch 26** 抬腕审批，支持局域网、Tailscale 与自托管 E2EE Relay |
| **原生苹果工艺** | 笨重的 Electron 套壳应用 | 纯 **Swift 6.2 + Apple 26 Liquid Glass**，原生 `NavigationSplitView`、`.inspector`、`MenuBarExtra` 与刘海悬浮 HUD |

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/divider-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/divider-light.svg" />
    <img src="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/divider-dark.svg" width="100%" alt="" />
  </picture>
</div>

<a id="showcase"></a>

## Liquid Glass 界面预览

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/ui-showcase-liquid-glass-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/ui-showcase-liquid-glass-light.png" />
    <img src="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/ui-showcase-liquid-glass-dark.png" alt="Quorum Studio macOS 26 / iOS 26 / watchOS 26 Liquid Glass 原生界面示意图" width="960" />
  </picture>
  <br />
  <strong>从 Mac 桌前到腕间的三端原生协同</strong><br />
  <sub>macOS 26 主工作台（<code>NavigationSplitView</code> + 原生 <code>.inspector</code> + <code>GlassEffectContainer</code> 流水线条与底部多 AI 额度坞）&middot; 刘海悬浮 HUD &middot; iOS 26 <code>Pulse</code> 悬浮液态玻璃底栏与底部附属条 &middot; watchOS 26 抬腕一键审批。</sub>
</p>

<br />

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/quota-codexbar-showcase-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/quota-codexbar-showcase-light.png" />
    <img src="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/quota-codexbar-showcase-dark.png" alt="Quorum Studio CodexBar 风格多 AI 额度菜单栏弹窗、刘海悬浮 HUD 与多厂商矩阵" width="960" />
  </picture>
  <br />
  <strong>CodexBar 风格多 AI 实时额度中心</strong><br />
  <sub>macOS 26 菜单栏 Liquid Glass 弹窗（Gemini <code>Pro / Flash / Flash Lite</code> 24h 分层配额与配速刻度）&middot; 展开态刘海 HUD（Claude <code>5h / Weekly / Opus</code> + 内联工具审批）&middot; <code>GET /api/v1/quotas/providers</code> 多 AI 额度矩阵。</sub>
</p>

<details>
<summary><strong>🌗 对比预览浅色与深色双风格界面</strong></summary>
<br />
<table>
  <tr>
    <th width="50%">☀️ 浅色模式 · Apple 26 Liquid Glass</th>
    <th width="50%">🌙 深色模式 · Apple 26 Liquid Glass</th>
  </tr>
  <tr>
    <td><img src="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/ui-showcase-liquid-glass-light.png" alt="Quorum Studio 浅色模式" width="100%" /></td>
    <td><img src="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/ui-showcase-liquid-glass-dark.png" alt="Quorum Studio 深色模式" width="100%" /></td>
  </tr>
  <tr>
    <td><img src="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/quota-codexbar-showcase-light.png" alt="多 AI 额度浅色模式" width="100%" /></td>
    <td><img src="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/quota-codexbar-showcase-dark.png" alt="多 AI 额度深色模式" width="100%" /></td>
  </tr>
</table>
<sub><em>由 <a href="https://github.com/orbit-nomad/quorum-studio/blob/assets/assets/diagrams/generate_ui_showcase.py">generate_ui_showcase.py</a> 2&times; Retina 可复现渲染。</em></sub>
</details>

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/divider-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/divider-light.svg" />
    <img src="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/divider-dark.svg" width="100%" alt="" />
  </picture>
</div>

<a id="architecture"></a>

## 系统框架架构与六 Agent 协作流

<div align="center">
  <img src="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/framework.png" alt="Quorum Studio 系统框架架构图" width="100%" />
</div>

<br />

<p align="center">
  <img src="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/six-agent-template.png" alt="Quorum Studio 工作区模式与默认六 Agent 流水线" width="960" /><br />
  <sub>默认软件交付模板 <a href="workflows/default-six-agent.yaml">workflows/default-six-agent.yaml</a> &middot; 科研实验闭环模板 <a href="workflows/research-experiment.yaml">workflows/research-experiment.yaml</a></sub>
</p>

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/divider-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/divider-light.svg" />
    <img src="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/divider-dark.svg" width="100%" alt="" />
  </picture>
</div>

<a id="capabilities"></a>

## 核心特性一览

<table>
  <tr>
    <td width="50%" valign="top">
      <h4>1. Apple 26 Liquid Glass 与原生跨端导航</h4>
      <ul>
        <li><strong>官方液态玻璃折射与动效</strong>：全面采用 <code>glassEffect(_:in:)</code>、<code>GlassEffectContainer</code>、<code>glassEffectID</code> 几何形变、<code>.buttonStyle(.glass / .glassProminent)</code> 与降低透明度无障碍回退。</li>
        <li><strong>严格遵循 Apple HIG 原生控件</strong>：macOS 26 <code>NavigationSplitView</code> + <code>.inspector</code> + <code>MenuBarExtra</code>；iOS 26 新版 <code>Tab</code> 栏 + <code>.tabBarMinimizeBehavior(.onScrollDown)</code> + <code>.tabViewBottomAccessory</code>；watchOS 26 竖向分页审批。</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h4>2. CodexBar 风格多 AI 额度引擎（含 Gemini）</h4>
      <ul>
        <li><strong>零配置自动发现（<code>GET /api/v1/quotas/providers</code>）</strong>：参考 <a href="https://github.com/steipete/CodexBar"><code>steipete/CodexBar</code></a>，支持 <strong>Gemini</strong>（Google Code Assist OAuth：<code>Pro / Flash / Flash Lite</code> 24h 分桶与令牌刷新）、<strong>Codex</strong>、<strong>Claude</strong>、<strong>Antigravity</strong>、<strong>Copilot</strong>、<strong>Cursor</strong>、<strong>DeepSeek</strong>、<strong>OpenRouter</strong>、<strong>Kimi</strong>、<strong>MiniMax</strong>、<strong>Z.ai</strong>、LiteLLM 与 NewAPI。</li>
        <li><strong>配速预测与额度熔断</strong>：单 Canvas 配速刻线进度条（<code>Headroom / On track / Ahead / Burning fast</code>），支持剩余/已用口径一键切换与 <code>pauseOnQuotaExhausted</code> 严格检查点暂停。</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h4>3. 三种工作区调度模式</h4>
      <ul>
        <li><strong>单 Agent 对话（<code>single</code>）</strong>：直连任意 AI，可选无挂载、只读导出快照或读写锁挂载工作区。</li>
        <li><strong>同任务串行协作（<code>serial_shared</code>）</strong>：只读规划与交叉辩论并行提速，代码写入按 FIFO 独占写锁串行交接并自动生成 Git 检查点。</li>
        <li><strong>多任务并行编码（<code>parallel_worktree</code>）</strong>：同仓库自动派生独立 <code>git worktree</code> 车道，独立分支与 PTY 终端，支持一键 Merge 或 <code>gh pr create</code>。</li>
      </ul>
    </td>
    <td width="50%" valign="top">
      <h4>4. 可视化自定义 DAG 与受控 MCP Hub</h4>
      <ul>
        <li><strong>删除干跑与自动重连</strong>：自由增删、重排或替换任意 AI 节点，变更前自动校验连通性与上下游契约并预览建议重连边。</li>
        <li><strong>双质量闭环与受控桥接</strong>：有界 <code>maker_checker</code>（Codex &rlarr; DeepSeek）与 <code>self_refine</code>（Antigravity 测试与审美）闭环，搭配 HMAC 作用域 <code>quorum-mcp</code> 与可选 <a href="https://github.com/smilingsand/transceiver"><code>transceiver</code></a> 兼容桥接。</li>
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

## 苹果三端原生协同体验

| 平台 | 视觉与交互设计亮点 | 同步通道 |
| :--- | :--- | :--- |
| **macOS 26（`QuorumMac`）** | 原生 `NavigationSplitView` + `.inspector`（`Tasks · Quotas · Changes · Terminal · Research`）、`GlassEffectContainer` 流水线条与输入栏、CodexBar `MenuBarExtra` 弹窗、`⌘N` 新建面板、`⌘K` 命令面板及 **刘海 / 边缘悬浮 HUD（`⌘⇧H`）**。 | 回环 `http://127.0.0.1:47200` + `quorum.v1` WS |
| **iOS 26（`QuorumPhone`）** | 新版 iOS 26 `Tab` 导航（`Pulse · Quotas · Sessions · Pipelines`），支持 `.tabBarMinimizeBehavior(.onScrollDown)` 自动折叠与 `.tabViewBottomAccessory`、触觉反馈审批、多 AI 额度中心、Diff 抽屉与 **灵动岛 Live Activities**。 | 局域网 Bonjour（`_quorum._tcp`）&middot; **Tailscale** MagicDNS &middot; **自托管 E2EE Relay** |
| **watchOS 26（`QuorumWatch`）** | 竖向分页 Liquid Glass `Allow` / `Deny` 抬腕审批、活跃流水线暂停/恢复与语音引导、2&times;3 圆形多 AI 额度液态玻璃网格（Gemini / Codex / Claude / Antigravity / DeepSeek / Copilot）与表盘 **Complications**。 | 经 iPhone `WatchConnectivity` + 直连指纹固定 HTTPS 回退 |

<details>
<summary><strong>⌨️ macOS 常用快捷键一览</strong></summary>
<br />

| 快捷键 | 功能 |
| :--- | :--- |
| `⌘N` | 新建任务（单 Agent / 串行共享工作区 / 并行 Git Worktrees） |
| `⌘K` | 打开极速液态玻璃命令面板（切换模式、刷新多 AI 额度、开关 HUD 与编排器） |
| `⌘⇧H` | 切换顶部刘海 / 屏幕边缘悬浮 Liquid Glass 额度 HUD |
| `⌘⌥I` | 开关原生右侧 `.inspector` 检查器（`Tasks · Quotas · Changes · Terminal · Research`） |
| `⌘⇧P` | 暂停或恢复当前活跃的多 Agent 编排流 |
| `⌘R` | 立即刷新全部多 AI 额度（CodexBar 探针）、余额与会话状态 |

</details>

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/divider-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/divider-light.svg" />
    <img src="https://raw.githubusercontent.com/orbit-nomad/quorum-studio/assets/assets/divider-dark.svg" width="100%" alt="" />
  </picture>
</div>

<a id="quick-start"></a>

## 快速开始

### 环境要求
- **macOS 26+** 与 **Swift 6.2+**（Command Line Tools 或 Xcode 26+）
- **Node.js 24+**（`node -v` &ge; `24.0.0`）与 **Git 2.38+**
- 可选工具：`gh`、`tailscale`、`codex`、`claude`、`gemini`、`agy`、`dsh`、`xcodegen`

```bash
# 1. 克隆仓库、安装依赖并运行全栈验证套件（TS 检查 + 167 项 Node 测试 + Swift 6 构建 + 9 项 Swift 端到端测试）
git clone https://github.com/orbit-nomad/quorum-studio.git
cd quorum-studio
npm install
./.quorum/verify.sh

# 2. 启动控制平面守护进程（http://127.0.0.1:47200）
npm start

# 3. 构建并启动 macOS 26 原生应用（主工作台 + 菜单栏弹窗 + 悬浮 HUD）
swift build --package-path apple
./apple/.build/debug/QuorumMac
```

<details>
<summary><strong>可选服务：自托管 E2EE Relay、MCP 桥接与 iPhone / Watch Xcode 工程</strong></summary>

```bash
# 运行自托管 E2EE Relay，供离家后的 iPhone / Apple Watch 连接
node core/src/main.ts relay

# 启动 MCP stdio 服务或 transceiver 兼容 Streamable HTTP 桥接
npm run mcp
node mcp/src/main.ts --bridge --port 47210

# 生成 iPhone & Apple Watch Xcode 26 工程
brew install xcodegen
cd apple && xcodegen generate
open QuorumStudio.xcodeproj
```

</details>

<a id="structure"></a>

<details>
<summary><strong>📂 目录结构、多 Agent 研发团队与致谢</strong></summary>

```text
quorum-studio/
├── README.md / README.zh-CN.md          # 中英文项目首页（默认英文）
├── proposal.md                          # 立项提案、可行性评估与已确认决策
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

#### 多 Agent 协同研发团队

| Agent | 锁定模型 | 职责与产出 |
| :--- | :--- | :--- |
| **Antigravity (`agy`)** | `Gemini 4 Neon (High)` | macOS 26 / iOS 26 / watchOS 26 官方 Liquid Glass 前端、`QuorumKit` 协议与状态管理、端到端验证与中英文 README |
| **Codex** | `GPT-6.2 Sol (High)` | 后端控制平面（`core/`）、CodexBar 多 AI 额度引擎、MCP Hub/Bridge（`mcp/`）与高清原生 UI 示意图绘制 |
| **Claude Code** | `Opus 5.5 (Med)` | 独立深度思考与系统架构详设、线协议与内置 YAML 工作流模板 |
| **DeepSeek Harness** | `DeepSeek-V4.1-Flash (High)` | 独立安全与并发代码审查与 `.quorum/verify.sh` 验收脚本 |

#### 致谢与参考项目
- [`steipete/CodexBar`](https://github.com/steipete/CodexBar) — 毛玻璃菜单栏卡片工艺、单 Canvas 配速刻线进度条与多 AI 额度探测体系。
- [`jazzenchen/agent-hud-open`](https://github.com/jazzenchen/agent-hud-open) — 刘海屏/边缘悬浮 HUD、色阶额度环与跨苹果三端审批交互。
- [`smilingsand/transceiver`](https://github.com/smilingsand/transceiver) — 双向 MCP 桥接与显式来源标记协作范式。
- [`stablyai/orca`](https://github.com/stablyai/orca) &amp; [`pingdotgg/t3code`](https://github.com/pingdotgg/t3code) — 多 Agent 车队编排、Worktree 隔离与统一控制平面设计。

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
      属于 <strong>orbit-nomad Apple Liquid Glass 原生生态套件</strong> &nbsp;&middot;&nbsp;
      <a href="https://github.com/orbit-nomad/OmniSign">OmniSign</a> &nbsp;&bull;&nbsp;
      <strong>Quorum Studio</strong> &nbsp;&bull;&nbsp;
      <a href="https://github.com/orbit-nomad/research-hub">Research Hub</a>
    </sub>
  </p>
  <p>
    <sub>基于 <a href="LICENSE">MIT License</a> 开源发布 &nbsp;&middot;&nbsp; <a href="#top">返回顶部 &uarr;</a></sub>
  </p>
</div>
