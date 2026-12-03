# Quorum Studio — Multi-Agent Development & Research Platform Proposal

> **Repository:** [`orbit-nomad/quorum-studio`](https://github.com/orbit-nomad/quorum-studio)  
> **Target Platforms:** Native macOS · iOS (iPhone) · watchOS (Apple Watch)  
> **Document Version:** v1.0 (Initial Architecture & Execution Proposal)  
> **Status:** Draft for Review

---

## 1. 项目愿景与定位 (Project Vision)

**Quorum Studio** 是一款面向开发者与科研工作者的**跨端独立原生 App（macOS / iPhone / watchOS）**，将多 AI 代理编排、单/多工作区代码与科研执行、多账号与中转站网关、实时额度 HUD 监控、以及移动端轻量审批融合在一个统一工作台中。

### 核心设计哲学
1. **角色不绑定模型（Role-Decoupled Orchestration）**：任何思考、规划、审查、编码、测试、验收节点都可以自由绑定、替换、重排或删除对应的 AI Agent。
2. **同任务共享工作区，多任务隔离工作区（Deterministic Workspace Isolation）**：
   - **单 Agent 对话**：自由选择任意 Agent，按需挂载或脱离工作区（常规对话、论文研读、科研推导、代码辅助）。
   - **同一任务 · 多 AI 串行协作**：共享同一工作区（同一代码树 / Git 分支 / 上下文），只读规划阶段可并行辩论，代码写入严格串行交接并加写锁与 Git 检查点。
   - **不同任务 · 多 AI 并行编码**：同仓库自动派生独立 `git worktree`，跨仓库使用独立项目目录，终端、运行环境、日志与分支完全隔离，可独立暂停、恢复、合并或发起 PR。
3. **两类质量反馈闭环独立（Dual Quality Loops）**：
   - **开发与审查闭环**：`Codex` 主力实现 ↔ `DeepSeek Harness` 辅助编码与独立审查（发现问题直接打回 Codex 修改）。
   - **测试与审美闭环**：`Antigravity (agy)` 自主运行测试、评估功能与视觉交互审美，未通过时自行修改优化并重测，直至达标。
4. **桌边与离桌无缝衔接（Desk-to-Wrist Continuity）**：macOS 承担主工作台与刘海/边缘悬浮 HUD，iPhone 承担对话续写、Diff/Plan 审查与实时状态追踪，Apple Watch 承担轻量通知、余额一瞥与一键工具权限审批（Allow / Deny）。

---

## 2. 核心架构可行性评估 (Feasibility Assessment)

针对规划图中的 **“Gemini + Claude Code 双核规划 → GPT Chat 审查裁决 → MCP 插件直控 Codex 写代码 ↔ DeepSeek Harness 辅助编码与审查 → Antigravity 测试与审美闭环 → ChatGPT 最终验收”** 方案，结论为：**整体高度可行，工程上完全可落地**；但在协议选型、写权限安全、账号额度采集和跨端架构四个维度存在关键边界，需前置明确设计方案：

| 评估维度 | 可行性 | 关键分析与参考依据 | 推荐落地策略 |
| :--- | :---: | :--- | :--- |
| **1. MCP 插件直控 Codex 写代码** | **高（成熟）** | `codex app-server` 原生提供结构化任务启动、流式事件、干预与停止能力；参考 [`smilingsand/transceiver`](https://github.com/smilingsand/transceiver)（fork 自 `mark9804/transceiver`），已验证通过本地 MCP Server + OpenAI Secure MCP Tunnel 从 ChatGPT 反向驱动 Codex，并在 Bridge Lab 中扩展了受控写能力。 | 由 Quorum Orchestrator 内置 **Quorum MCP Hub** 统一暴露受控工具集，调用 `codex app-server` 执行写操作；强制引入 **Workspace Write Lock + Git Checkpoint + 权限审批拦截**，避免失控覆盖。 |
| **2. Gemini（非 Antigravity）与 GPT Chat（非 Codex）接入** | **高（需区分通道）** | 若仅依赖网页自动化（Web Transport），虽可复用 ChatGPT/Gemini 网页订阅，但易受前端改版、风控或验证码影响；而通过官方 CLI（如 `gemini` CLI、`claude` CLI）与 API/中转站则极为稳定。 | 采用 **双通道适配器架构**：<br>① **主通道（稳定首选）**：官方 CLI / OAuth / 官方 API / 中转站 API，支持结构化输出、断线续传与精准编排；<br>② **可选扩展通道（Transceiver 模式）**：参考 `smilingsand/transceiver`，提供可选的本地 `127.0.0.1` MCP Bridge + Secure Tunnel 插件，供希望在 ChatGPT Web 端直接介入的用户启用（严禁任何绕过风控/验证码机制）。 |
| **3. 多账号登录、中转站与额度耗尽自动切换** | **中高（分层实现）** | 中转站（One-API / New-API / LiteLLM 等 OpenAI/Anthropic 兼容端点）支持标准余额接口与毫秒级切换；官方订阅账号（Claude / Codex / Gemini 等）并非全部提供公开精确余额 API，但参考 [`jazzenchen/agent-hud-open`](https://github.com/jazzenchen/agent-hud-open) 可通过 CLI 状态、本地会话日志、HTTP `x-ratelimit-*` 响应头与重置周期实现高可靠监测。 | 构建 **三层混合额度引擎**：<br>① 官方/中转站实时余额接口（精确）；<br>② 实时限流头与 `429 / Quota Exhausted` 信号捕获（触发自动切换或全局暂停）；<br>③ 本地 Token 账本与滚动窗口估算（提供 Burn Rate 与兜底进度条）。凭据统一加密存入 **macOS Keychain**，多账号采用独立 Profile 隔离。 |
| **4. macOS + iPhone + watchOS 独立原生 App** | **高（需端云/端边分离）** | iOS 与 watchOS 无法在本地直接拉起 CLI Agent、PTY 终端或 `git worktree`。参考 [`stablyai/orca`](https://github.com/stablyai/orca)、[`pingdotgg/t3code`](https://github.com/pingdotgg/t3code) 与 [`jazzenchen/agent-hud-open`](https://github.com/jazzenchen/agent-hud-open)，正确范式是 **“常驻本地/远端控制平面守护进程 + 原生多端客户端”**。 | macOS 内嵌并管理 **`quorumd` 守护进程**（也支持部署在远端 Linux/GPU 服务器），三端原生 SwiftUI App 通过 **局域网 Bonjour / Tailscale / 加密 Relay** 实时同步状态、会话流与审批事件。 |
| **5. 复杂多 Agent 闭环防死循环与上下文漂移** | **中（需强治理）** | 6 个 Agent 串行+双闭环如果仅靠自由对话传话，极易出现上下文膨胀、审查意见反复摇摆、Codex↔DeepSeek 或 Antigravity 陷入无限修复循环。 | 编排层采用 **确定性 DAG 状态机 + 结构化 Handoff 契约（Plan / Spec / ReviewVerdict / PatchDiff / TestReport）**，每个闭环强制配置 **最大迭代上限（如默认 3 轮）** 与 **人类介入闸门（Human-in-the-Loop Gate）**。 |

---

## 3. 系统总体架构 (System Architecture)

```mermaid
flowchart TD
    subgraph Clients["原生跨端独立 App (Swift 6 + SwiftUI)"]
        MAC["macOS App\n主工作台 · 编排画布 · 终端/Diff · 刘海/边缘 HUD"]
        IOS["iPhone App\n移动对话 · 任务管理 · Plan/Diff 审查 · Live Activities"]
        WATCH["watchOS App\n轻量监控 · 额度表盘 · 一键 Allow/Deny 审批"]
    end

    subgraph Core["Quorum Orchestrator (quorumd 守护进程 & MCP Hub)"]
        ORCH["编排引擎 & DAG 状态机\n自定义工作流 · 依赖校验 · 检查点 · 迭代上限"]
        MCP["Quorum MCP Hub & Bridge\n双向 MCP 路由 · Transceiver 兼容桥接 · 工具权限网关"]
        WS["工作区调度器\nShared Workspace 写锁 · Git Worktree 池 · PTY 终端"]
        GW["统一账号与模型网关\n官方账号 · API 中转站 · 多账号池 · 余额/额度追踪 · 自动故障转移"]
    end

    subgraph Agents["可插拔 Agent 适配器层 (可自定义 / 替换 / 删除)"]
        A1["Gemini\n(CLI / API)"]
        A2["Claude Code\n(CLI / API)"]
        A3["ChatGPT / GPT Chat\n(API / Transceiver Bridge)"]
        A4["Codex\n(app-server / MCP)"]
        A5["DeepSeek Harness\n(CLI / API)"]
        A6["Antigravity (agy)\n(CLI / Browser & Test)"]
    end

    subgraph Infra["共享科研与开发基础设施"]
        RES["MCP 工具与科研资源\nGit · 终端 · 浏览器 · 论文检索(arXiv) · GPU/SSH 实验 · 数据集"]
        STORE["持久化与安全层\nSQLite (会话/日志/账本) · macOS Keychain (凭据) · Git Checkpoints"]
    end

    MAC <-->|"本地 IPC / WebSocket"| ORCH
    IOS <-->|"LAN / Tailscale / 加密 Relay"| ORCH
    WATCH <-->|"WatchConnectivity / Relay"| IOS
    WATCH -.->|"直连审批回执"| ORCH

    ORCH <--> MCP
    ORCH <--> WS
    ORCH <--> GW
    MCP <--> Agents
    GW <--> Agents
    WS <--> RES
    ORCH <--> STORE
```

---

## 4. 核心功能设计 (Core Features)

### 4.1 对话与自定义编排中心（Conversation & Custom Orchestration）

1. **可视化与声明式工作流编排**：
   - 支持注册、启用、禁用、替换、**删除任意 Agent 节点**，并支持自定义每个节点的**职责提示词、绑定模型、思考强度（Reasoning Effort）、工具白名单、最大重试轮次**。
   - **删除节点依赖验证**：删除某个节点（例如移除 DeepSeek 审查或 ChatGPT 最终验收）时，系统自动校验上下游依赖（DAG 连通性、输入输出契约），提示重连上游输出到下游输入，防止流程断裂。
   - 工作流可保存为可复用模板（如“默认六 Agent 全流程”“双 Agent 极速编码”“科研论文复现与实验流水线”），以 JSON/YAML 格式存储于工作区或用户配置目录。

2. **默认六 Agent 协作模板（可删除 · 可替换 · 可重排）**：

```mermaid
flowchart TD
    START(["用户提交任务需求"]) --> P1["Gemini\n独立思考与规划 · Plan A"]
    START --> P2["Claude Code\n独立思考与规划 · Plan B"]
    P1 --> DEBATE["交叉辩论 · 方案修订"]
    P2 --> DEBATE
    DEBATE --> REVIEW["ChatGPT (GPT Chat)\n方案审查 · 裁决 · 输出开发规范"]

    subgraph Loop1["代码开发与审查闭环 (同一工作区 · 顺序写入)"]
        direction LR
        CODEX["Codex (MCP 驱动)\n主力代码实现 · 问题修复"] -->|"提交代码 + Diff"| DS["DeepSeek Harness\n辅助编码 · 独立代码审查"]
        DS -.->|"发现问题 · 打回修改\n(带结构化 Issue 列表)"| CODEX
    end

    REVIEW -->|"签发 Spec + Git Checkpoint"| CODEX

    subgraph Loop2["Antigravity (agy) 自主测试与审美优化闭环"]
        direction LR
        AGY_TEST["运行测试与多维评估\n功能 · 审美 · 交互体验"] -.->|"未通过"| AGY_FIX["Antigravity 自行修改优化\n修复测试/视觉/交互缺陷"]
        AGY_FIX -->|"修改后重测"| AGY_TEST
    end

    DS -->|"审查通过"| AGY_TEST
    AGY_TEST -->|"测试与体验验收通过"| FINAL["ChatGPT · 最终验收\n汇总代码、测试报告与科研/开发交付物"]
```

3. **三种工作区与任务执行模式**：
   - **Mode A · 单 Agent 对话**：用户直连任意已配置的 Agent，可选挂载本地目录（只读/读写）或纯对话，适用于日常问答、论文精读、公式推导与快速脚本编写。
   - **Mode B · 同一任务多 AI 串行协作**：所有参与节点共享同一个 `Shared Workspace`。规划/辩论阶段以只读快照并行提速；进入编码与修复阶段后，系统按编排顺序转移**工作区写锁（Write Lock）**，每次交接自动创建内部 Git Checkpoint，支持随时回滚到任意 Agent 修改前的状态。
   - **Mode C · 不同任务多 AI 并行编码**：同项目多任务自动创建独立 `git worktree`（如 `feature/frontend`、`feature/backend`、`feature/algorithm`）；跨项目直接绑定独立仓库路径。每个并行任务拥有独立的 PTY 终端、环境变量、分支与执行日志，可单独暂停、恢复，完成后一键 Diff 合并或发起 Pull Request。

### 4.2 统一账号网关、中转站与自动切换（Account Gateway & Failover）

- **双模式接入**：
  - **官方账号模式**：支持各家官方 CLI 登录态 / OAuth 订阅凭据，多账号间通过隔离的配置上下文切换。
  - **API 中转站模式**：支持任意 OpenAI-Compatible / Anthropic-Compatible / Gemini-Compatible 中转站，可配置自定义 `Base URL`、`API Key`、模型别名映射（Model Alias）及自定义余额查询端点。
- **多账号池与合规自动切换（Failover Pool）**：
  - 每个 Provider 可配置多个账号并设定优先级（权重 / 轮询 / 顺序耗尽切换）。
  - 当监测到 `429 Rate Limit`、`402 Insufficient Balance`、`Quota Exhausted` 或剩余额度低于用户设定阈值时，网关自动将**后续请求**平滑切换至下一个健康账号，并保留当前会话上下文无缝续写。
  - 支持**严格模式开关**：如用户开启“额度耗尽即暂停”（例如本次项目研发阶段的硬性规则），则不自动切号，直接冻结流水线并向 macOS / iPhone / watchOS 发送高优通知。
- **安全与隐私**：所有 API Key 与 OAuth Token 仅保存在本机 **macOS Keychain**，不落盘明文、不上传第三方服务器。

### 4.3 实时余额与额度 HUD（Live Quota & Session HUD）

深度参考 [`jazzenchen/agent-hud-open`](https://github.com/jazzenchen/agent-hud-open) 的设计理念与信息架构：
- **统一监控维度**：
  - 各 Agent / 各账号的**实时余额（美元/人民币）**、**周期额度使用百分比（5h / 周 / 月窗口）**、**距离重置倒计时**、**近 24 小时 Token 消耗趋势**与**当前消耗速率（Burn Rate）**。
  - 各活跃会话状态一目了然：`Working（执行中）`、`Waiting for Approval（等待审批）`、`Paused / Quota Alert（暂停/额度告警）`、`Completed（已完成）`。
- **多形态呈现**：
  - **macOS Notch / 边缘悬浮 HUD**：呼吸灯颜色按最高消耗额度动态变化（`<70%` 绿色、`70%~90%` 琥珀黄、`>90%` 警示红）；悬停展开多账号额度、余额与待审批列表；点击任意条目直接跳回对应会话或当场点选 `Allow once / Always allow / Deny`。
  - **iPhone 伴侣端**：主页卡片总览全部账号余额与等待审批项；支持 **Live Activities / 灵动岛** 实时展示当前编排流进度与节点状态。
  - **watchOS 表端**：表盘复杂功能（Complication）显示活跃任务数与额度状态环；收到工具审批或阶段确认时震动提醒，抬腕一键 `Allow / Deny` 或语音回复指令。

### 4.4 科研工作流专属增强（Research Capabilities）

区别于纯编码工具，面向科研场景内置专属 MCP 资源模板：
- **文献与知识库 MCP**：arXiv / Semantic Scholar 检索、本地 PDF 论文解析与引用整理，辅助 Gemini 与 Claude Code 联合撰写实验设计方案。
- **远端算力与实验管理**：通过 SSH / 远端 Runtime 挂载 GPU 服务器（参考 `stablyai/orca` 远端运行思路），执行训练/评测脚本并流式回传指标日志与结果图表。
- **可复现实验快照**：每次实验自动绑定代码 Git Commit、超参数配置、随机种子与评测摘要，方便 ChatGPT 在最终验收阶段生成结构化实验报告。

---

## 5. 前端设计体系与 `design.md` 规划 (Frontend Design Plan)

在进入编码阶段前，将由 **Antigravity（Gemini 4 Neon High）** 专项调研并整合高星前端与 Apple 生态设计 Skill，输出完整的 [`docs/design.md`](file:///Users/xiaohu/orca/projects/quorum-studio/docs/design.md) 作为三端 UI 实现的唯一设计规范（Single Source of Truth）。

### 参考产品与开源标杆
1. **[`jazzenchen/agent-hud-open`](https://github.com/jazzenchen/agent-hud-open)**：Notch 悬浮交互、屏幕边缘停靠 Simple Mode、色阶呼吸光环、渐进式信息披露（Hover 摘要 → Click 详情）、单页会话/Diff/任务三栏工作台、iPhone 与 Apple Watch 交互范式。
2. **[`stablyai/orca`](https://github.com/stablyai/orca)**：多 Agent 并行卡片视图、Git Worktree 切换体验、桌面端与移动端协同及远端运行时状态可视化。
3. **[`pingdotgg/t3code`](https://github.com/pingdotgg/t3code)**：丝滑的对话线程切换、Diff 审阅交互、移动端远程操控与审批流体验。

### 拟综合的高星 GitHub & 本地设计 Skills
- **`AvdLee/SwiftUI-Agent-Skill`**（~3.7k★）：现代 SwiftUI 架构、状态与身份一致性、性能与 Instruments 优化规范。
- **`twostraws/swiftui-agent-skill`**（`swiftui-pro`）：现代 SwiftUI 布局适配（`ViewThatFits`、容器相对尺寸）、无障碍与 Apple 平台最佳实践。
- **`Wholiver/swiftui-design-skill`** & **`vermont42/iOS-Design-Agent-Skill`**：Anti-AI-Slop 原生苹果美学准则、层次深度、材质与排版韵律。
- **`pbakaus/impeccable`** & **`nextlevelbuilder/ui-ux-pro-max-skill`**：系统化设计令牌（Design Tokens）、配色体系、动效规范与反模板化审查。
- **本地已集成高阶 Skills**：`apple-design`（物理弹簧动效、可中断手势、半透明材质、光学字号）、`write-swift`（Swift 6 严格并发与现代范式）、`animate` / `choreograph` / `emil-design-eng`（微交互、窗口过渡与打断处理）。

### 三端交互与窗口动态变化要点（将细化至 `design.md`）
- **macOS**：支持 **完整工作台（三栏自适应）↔ 精简悬浮栏 ↔ 刘海 Notch HUD / 边缘胶囊** 丝滑弹簧形变过渡；支持多窗口独立分屏、命令面板（`⌘K`）、全键盘无鼠标导航、实时 Diff 审阅与终端抽屉。
- **iPhone**：针对单手操作的底部审批栏与手势切换（左滑快速审阅变更、下拉刷新状态），集成 Dynamic Island / Live Activities 与触觉反馈（Haptics）。
- **watchOS**：极简高对比度信息密度（每屏 ≤ 3 项关键信息），Digital Crown 流畅浏览状态与消息，一键触控确认高风险操作。

---

## 6. 技术栈与项目目录规划 (Tech Stack & Repository Layout)

### 6.1 推荐技术栈（已结合目标机实测工具链定稿）
- **Apple 三端原生客户端（macOS / iOS / watchOS）**：**Swift 6 + SwiftUI**（macOS 结合 AppKit 控制无边框 `NSPanel` / Notch 吸附与多屏几何动画），共享 `QuorumKit` Swift Package（协议客户端、状态模型、设计令牌、Keychain 封装）。
- **本地/远端核心引擎（`quorumd`）与 MCP 桥接层（`quorum-mcp`）**：**统一 TypeScript（Node.js ≥ 24 ESM，原生 Type Stripping + 内置 `node:sqlite` + `ws` + `yaml` + `zod` + `@modelcontextprotocol/sdk`）**
  - 单一 npm workspaces monorepo（`core/` + `mcp/`），零编译打包步骤，直接运行且内置 `node:test` 测试框架；`quorumd` 作为唯一状态所有者统一管理 SQLite、工作区写锁、Git Worktree/检查点、Codex `app-server` / CLI / HTTP 适配器、多账号与中转站网关及 3 层额度引擎；`quorum-mcp` 作为无状态 MCP 协议与 `transceiver` 兼容桥接适配层。

### 6.2 文件组织原则与目录结构
遵循**“命名直观贴合功能、按模块高内聚、避免过度碎片化”**原则（详细模块职责见 [`docs/architecture.md`](file:///Users/xiaohu/orca/projects/quorum-studio/docs/architecture.md)）：

```text
quorum-studio/
├── README.md                       # 精美英文首页（由 Antigravity / Gemini 4 Neon High 编写）
├── README.zh-CN.md                 # 精美中文首页（由 Antigravity / Gemini 4 Neon High 编写）
├── proposal.md                     # 本项目立项提案与技术方案
├── package.json                    # 根 npm workspaces 配置 (core, mcp)
├── tsconfig.json                   # 统一严格 TypeScript 类型检查配置
├── docs/
│   ├── design.md                   # 三端 UI/UX 与动效设计规范（融合高星 Skills）
│   └── architecture.md             # 协议契约、DAG 状态机、MCP 与安全模型详设
├── core/                           # 后端核心引擎 quorumd (Node 24 TypeScript)
│   ├── src/
│   │   ├── main.ts & config.ts     # 守护进程入口、配置与子命令 (serve / relay / doctor)
│   │   ├── protocol/               # 统一 REST/WS/Artifact/MCP 线协议与 Zod 校验
│   │   ├── api/                    # HTTP/HTTPS 路由与 WebSocket 事件广播中心
│   │   ├── store/                  # SQLite 持久化、迁移与事务型 Outbox
│   │   ├── orchestrator/           # DAG 校验、节点删除重连、双闭环与状态机调度
│   │   ├── workspace/              # Shared Workspace 写锁、Git Worktree 池、检查点、终端
│   │   ├── agents/                 # Codex app-server / CLI / HTTP LLM / Bridge 适配器
│   │   ├── gateway/                # 多账号与中转站网关、macOS Keychain、3 层额度引擎
│   │   ├── tools/                  # 受控工具路由与科研工具 (arXiv / 实验运行)
│   │   └── sync/                   # 设备配对、TLS、Bonjour/Tailscale 发现、自托管 Relay
│   └── test/                       # 单元测试与跨端共享 Golden Wire Fixtures
├── mcp/                            # MCP Hub 与 Transceiver 兼容桥接插件 (Node 24 TypeScript)
│   └── src/                        # main.ts / server.ts / tools.ts / bridge.ts / daemon-client.ts
├── apple/                          # 原生 Apple 三端应用 (Swift 6 + SwiftUI)
│   ├── Package.swift               # QuorumKit + QuorumUI + 可直接构建运行的 QuorumMac
│   ├── project.yml                 # XcodeGen 清单 (macOS / iOS / watchOS / Widgets)
│   ├── Sources/
│   │   ├── QuorumKit/              # 三端共享层：Wire DTOs、REST/WS 客户端、发现/配对、状态库
│   │   ├── QuorumUI/               # 三端共享设计令牌与基础组件
│   │   └── QuorumMac/              # macOS 主工作台、编排画布、终端/Diff、Notch/边缘 HUD
│   ├── iOS/                        # iPhone 伴侣端、对话与审批、Live Activities
│   ├── watchOS/                    # Apple Watch 监控、一键审批、表盘复杂功能
│   └── Tests/QuorumKitTests/       # 解码共享 Golden Wire Fixtures 的契约测试
└── workflows/                      # 内置可编辑工作流模板 (YAML)
    ├── default-six-agent.yaml      # 默认六 Agent 研发闭环模板
    └── research-experiment.yaml    # 科研文献与实验复现模板
```

---

## 7. 项目实施的多 Agent 分工与模型治理 (Project Delivery Team)

本项目本身的研发过程将严格采用**多 Agent 协同模式**，在 GitHub 仓库 [`orbit-nomad/quorum-studio`](https://github.com/orbit-nomad/quorum-studio) 中通过规范 Git 分支与提交历史推进。

### 7.1 固定 Agent 角色与模型锁定表

| Agent | 锁定模型（严禁擅自降级/替换） | 核心职责 | 交付产物 |
| :--- | :--- | :--- | :--- |
| **Antigravity (`agy`)** | **Gemini 4 Neon (High)** | 1. 共同负责思考与架构规划<br>2. 参与规划方案审查<br>3. 调研高星 Skill 编写 `docs/design.md`<br>4. **负责全部前端开发（macOS / iOS / watchOS）**、窗口动效、审美与交互体验<br>5. **负责最终运行测试、审美把关并自主修复问题**<br>6. **负责精美中英文 `README.md` / `README.zh-CN.md`** | `proposal.md`、`docs/design.md`、`apple/` 三端代码、端到端测试报告、中英文 README |
| **Claude Code** | **Opus 5.5 (Med)** | 1. 独立进行深度思考与系统架构规划（与 Antigravity 互补辩论）<br>2. 关键协议设计、边界条件推演与复杂状态机规范定义 | `docs/architecture.md`、核心接口契约与状态机设计方案 |
| **Codex** | **GPT-6.2 Sol (High)** | 1. 审查最终规划方案与工程可行性<br>2. **负责全部后端引擎开发（`core/` 与 `mcp/`）**<br>3. 根据 DeepSeek Harness 的审查意见进行代码重构与缺陷修复 | `core/`（Rust `quorumd`）、`mcp/`（MCP Hub 与控制器）、后端单元测试 |
| **DeepSeek Harness** | **DeepSeek-V4.1-Flash (High)** | 1. 辅助编码（工具脚本、适配器补齐、测试用例生成）<br>2. **独立代码审查（逻辑漏洞、并发安全、边界条件）**，若发现问题直接退回 Codex 修改 | 辅助模块代码、结构化 Code Review 报告与回归验证记录 |

### 7.2 严格额度熔断与 Git 协作规则
1. **单点额度耗尽即全局暂停（Hard Quota Guardrail）**：
   - 在项目实施过程中，**一旦上述任意一个 Agent 的模型额度耗尽，立即暂停整个工作进程**。
   - 暂停时必须：保存当前未提交变更至 WIP Git Commit 或 Checkpoint、在任务状态文档中写明暂停节点与消耗情况、通知用户等待额度恢复，**绝不允许擅自切换低配模型或跳过对应角色步骤**。
2. **Git 规范**：
   - 主仓库地址：`https://github.com/orbit-nomad/quorum-studio`。
   - 规划与文档期在 `main` 或 `docs/*` 提交；编码期按模块使用独立分支与 Worktree（例如 `feat/core-daemon`、`feat/mcp-bridge`、`feat/apple-ui`），通过审查与测试后合并至 `main`。
   - 提交信息遵循 Conventional Commits（`feat:` / `fix:` / `docs:` / `refactor:` / `test:`）。

---

## 8. 分阶段实施路线图 (Phased Roadmap)

| 阶段 | 核心目标 | 参与 Agent | 里程碑验收标准 |
| :--- | :--- | :--- | :--- |
| **Phase 0 · 立项与架构定稿** | 确认 `proposal.md`；Antigravity 与 Claude Code 完成详细架构与接口契约；Antigravity 综合高星 Skill 产出 `docs/design.md`；Codex 与 Antigravity 联合审查定稿。 | Antigravity + Claude Code + Codex | `proposal.md`、`docs/architecture.md`、`docs/design.md` 全部通过审查并提交 Git。 |
| **Phase 1 · 后端核心与 MCP Hub** | Codex 实现 `quorumd`（DAG 编排器、Shared Workspace 写锁、Git Worktree 池、多账号与中转站网关、额度监测）与 `mcp/`（Codex 控制器 + Transceiver 兼容桥接）；DeepSeek 辅助编写适配器并执行独立代码审查，打回问题至 Codex 修复。 | Codex + DeepSeek Harness | 守护进程可独立运行；单 Agent / 串行 Shared / 并行 Worktree 三种模式及多账号切换通过集成测试。 |
| **Phase 2 · macOS 原生主工作台与 HUD** | Antigravity 基于 `docs/design.md` 构建 Swift 6 / SwiftUI macOS App：对话与编排画布、多工作区管理、实时 Diff/终端面板、Notch & 边缘悬浮余额 HUD。 | Antigravity（+ DeepSeek 辅助审查） | macOS App 编译运行流畅，窗口形变与悬浮 HUD 交互丝滑，完整串联后端编排流。 |
| **Phase 3 · iPhone 与 watchOS 伴侣端** | Antigravity 构建 iOS App（对话、Plan/Diff 审查、余额总览、Live Activities）与 watchOS App（Complications、一键 Allow/Deny 审批），打通局域网与远端加密同步。 | Antigravity + Codex（同步协议联调） | iPhone / Watch 可实时接收审批、查看余额并操控 macOS 上运行的 Agent 会话。 |
| **Phase 4 · 全链路测试、审美打磨与双语 README** | Antigravity 运行端到端测试、全面把关三端视觉与交互细节并自主修复瑕疵；撰写高质量中英文 `README.md` 与 `README.zh-CN.md`（配架构图、交互展示与快速上手指南）。 | Antigravity（最终验收与发布） | 全测试通过、零明显 UI/交互瑕疵、仓库首页达到开源精品水准并推送至 `orbit-nomad/quorum-studio`。 |

---

## 9. 已确认决策记录 (Confirmed Decisions)

以下 3 项架构与工程决策已由项目发起人正式确认，作为后续 Phase 0–4 的刚性约束：

1. **Git 远程仓库关联（已确认）**：本地工作区关联至 `https://github.com/orbit-nomad/quorum-studio.git`，并以规范的 Git 分支与提交历史推进研发。
2. **GPT Chat / Gemini 默认接入优先级（已确认）**：采用双通道适配器策略——默认主通道优先走**官方 CLI / OAuth / 官方 API / 中转站**以确保高稳定、低风控与结构化编排；同时保留 [`smilingsand/transceiver`](https://github.com/smilingsand/transceiver) 风格的 **ChatGPT Web 反向 MCP 桥接**作为可选插件供按需启用。
3. **跨端远程通信方式（已确认）**：局域网内通过 Bonjour + 加密 WebSocket 直连；**离开局域网后，首选 Tailscale（私有 Mesh VPN）与自托管 Relay（Self-Hosted Relay）**，不依赖第三方托管中转，确保科研数据、代码与凭据的最高隐私控制权。
