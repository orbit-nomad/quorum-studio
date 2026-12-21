# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = [
#     "matplotlib>=3.9",
#     "numpy>=2.0",
#     "pillow>=10.0",
# ]
# ///
"""Render Quorum Studio multi-panel systems Hero Teasers (EN/ZH × Light/Dark) in Python."""

from dataclasses import dataclass
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib import font_manager
from matplotlib.patches import FancyBboxPatch
import numpy as np


OUT = Path(__file__).resolve().parent


@dataclass(frozen=True)
class Palette:
    name: str
    is_light: bool
    fig_bg: str
    panel_bg: str
    card_bg: str
    border: str
    grid: str
    ink: str
    muted: str
    subtle: str
    cobalt: str
    violet: str
    emerald: str
    crimson: str
    amber: str
    sky: str
    eyebrow_bg: str
    eyebrow_fg: str
    halo: str
    track: str


LIGHT = Palette(
    name="light",
    is_light=True,
    fig_bg="#FAFBFE",
    panel_bg="#FFFFFF",
    card_bg="#F3F6FB",
    border="#CBD5E1",
    grid="#E2E8F0",
    ink="#0F172A",
    muted="#475569",
    subtle="#64748B",
    cobalt="#2563EB",
    violet="#7C3AED",
    emerald="#059669",
    crimson="#E11D48",
    amber="#D97706",
    sky="#0284C7",
    eyebrow_bg="#0F172A",
    eyebrow_fg="#F8FAFC",
    halo="#FFFFFF",
    track="#E2E8F0",
)

DARK = Palette(
    name="dark",
    is_light=False,
    fig_bg="#0B1120",
    panel_bg="#111A2E",
    card_bg="#16223A",
    border="#263550",
    grid="#1E2C47",
    ink="#F1F5F9",
    muted="#94A3B8",
    subtle="#64748B",
    cobalt="#60A5FA",
    violet="#A78BFA",
    emerald="#34D399",
    crimson="#FB7185",
    amber="#FBBF24",
    sky="#38BDF8",
    eyebrow_bg="#1E3A8A",
    eyebrow_fg="#E0F2FE",
    halo="#0B1120",
    track="#1E293B",
)


STRINGS = {
    "en": {
        "eyebrow": "APPLE 26 LIQUID GLASS · SWIFT 6.2 + NODE 24",
        "meta_tag": "167 NODE + 9 SWIFT TESTS · 93 GOLDEN WIRE FIXTURES",
        "title": "Quorum Studio",
        "subtitle": "Native macOS 26, iPhone & Apple Watch Multi-Agent Engineering and Scientific Research Platform",
        "spec_label": "Single-Owner Control Plane  ·  Zero Silent Downgrades",
        "spec_line1": "quorumd (:47200)  ·  quorum-mcp  ·  Self-Hosted E2EE Relay",
        "spec_line2": "Modes:  Single  |  Serial (FIFO Write Lock)  |  Parallel (Git Worktrees)",
        "pa_title": "(a) CodexBar Multi-AI Quota & Pace Telemetry",
        "pa_x": "Remaining Window Quota (%)",
        "pa_pace_note": "| = Elapsed Pace Tick",
        "pa_warn": "Pace: Ahead",
        "pb_title": "(b) Deterministic 6-Agent DAG & Quality Loops",
        "pb_caption": "Safe dry-run node deletion · Auto Git checkpoints · Bounded retries",
        "pc_title": "(c) Native Apple Continuity & Transport Matrix",
        "pc_platforms": [
            ("macOS 26 Studio", "NavigationSplitView + .inspector + Notch HUD", "Loopback WS", ":47200"),
            ("iOS 26 Companion", "Pulse Tab + Diff Detents + Dynamic Island", "Bonjour / Tailscale", "TLS Pinned"),
            ("watchOS 26 Wrist", "Liquid Glass Approvals + 2×3 Quota Glance", "WatchConn / E2EE", "Ed25519"),
        ],
        "stages": [
            ("1 · Official Liquid Glass", "glassEffect() + Reduce Transp."),
            ("2 · CodexBar 12+ Quotas", "Gemini Pro/Flash/Lite OAuth"),
            ("3 · Scoped quorum-mcp", "HMAC Gates + Transceiver"),
            ("4 · Desk-to-Wrist Sync", "Bonjour · Tailscale · E2EE"),
        ],
    },
    "zh": {
        "eyebrow": "APPLE 26 LIQUID GLASS · SWIFT 6.2 + NODE 24",
        "meta_tag": "167 NODE + 9 SWIFT 测试 · 93 份跨端线协议基线",
        "title": "Quorum Studio",
        "subtitle": "原生 macOS 26、iPhone 与 Apple Watch 全端多 Agent 研发与科研协同平台",
        "spec_label": "单一状态控制平面  ·  零静默模型降级",
        "spec_line1": "quorumd (:47200)  ·  quorum-mcp  ·  自托管 E2EE 中继",
        "spec_line2": "模式：单 Agent  |  串行共享（FIFO 写锁）  |  并行 Git Worktree",
        "pa_title": "(a) CodexBar 风格多 AI 实时额度与配速遥测",
        "pa_x": "当前窗口剩余额度 (%)",
        "pa_pace_note": "| = 窗口已逝配速刻线",
        "pa_warn": "配速超前",
        "pb_title": "(b) 确定性六 Agent 编排 DAG 与有界质量闭环",
        "pb_caption": "节点删除干跑重连 · 自动 Git 检查点 · 有界循环防停滞",
        "pc_title": "(c) 苹果三端原生连续性与加密传输矩阵",
        "pc_platforms": [
            ("macOS 26 主工作台", "NavigationSplitView + .inspector + 刘海 HUD", "本地回环 WS", ":47200"),
            ("iOS 26 伴侣端", "Pulse 悬浮底栏 + Diff 抽屉 + 灵动岛", "Bonjour / Tailscale", "TLS 固定"),
            ("watchOS 26 腕端", "液态玻璃一键审批 + 2×3 额度表盘", "WatchConn / E2EE", "Ed25519"),
        ],
        "stages": [
            ("1 · 官方 Liquid Glass", "glassEffect() 与无障碍回退"),
            ("2 · CodexBar 12+ 额度", "含 Gemini Pro/Flash/Lite"),
            ("3 · 受控 quorum-mcp", "HMAC 审批与桥接协议"),
            ("4 · 桌前到腕间同步", "Bonjour · Tailscale · E2EE"),
        ],
    },
}


def pick_font(lang: str) -> str:
    available = {f.name for f in font_manager.fontManager.ttflist}
    if lang == "zh":
        for name in ("PingFang SC", "Hiragino Sans GB", "Heiti TC", "STHeiti", "Arial Unicode MS"):
            if name in available:
                return name
        for path in ("/System/Library/Fonts/PingFang.ttc", "/System/Library/Fonts/STHeiti Medium.ttc"):
            if Path(path).exists():
                font_manager.fontManager.addfont(path)
                return font_manager.FontProperties(fname=path).get_name()
    for name in ("Helvetica Neue", "Arial", "DejaVu Sans"):
        if name in available:
            return name
    return "DejaVu Sans"


def render(lang: str, p: Palette):
    s = STRINGS[lang]
    font_name = pick_font(lang)
    plt.rcParams.update({
        "font.family": "sans-serif",
        "font.sans-serif": [font_name, "DejaVu Sans"],
        "mathtext.fontset": "stixsans",
        "axes.unicode_minus": False,
    })

    fig = plt.figure(figsize=(14.0, 5.45), dpi=200, facecolor=p.fig_bg)
    bg = fig.add_axes([0, 0, 1, 1], zorder=-10)
    bg.set_xlim(0, 1)
    bg.set_ylim(0, 1)
    bg.axis("off")

    # Outer editorial border
    bg.add_patch(FancyBboxPatch(
        (0.008, 0.015), 0.984, 0.970,
        boxstyle="round,pad=0.0,rounding_size=0.022",
        facecolor=p.fig_bg, edgecolor=p.border, linewidth=1.25,
    ))

    # Top accent ribbon (sky -> cobalt -> violet -> emerald)
    xs = np.linspace(0.024, 0.976, 120)
    cols = [p.sky, p.violet, p.emerald]
    for i in range(len(xs) - 1):
        t = i / (len(xs) - 2)
        c1 = matplotlib.colors.to_rgb(cols[0] if t < 0.5 else cols[1])
        c2 = matplotlib.colors.to_rgb(cols[1] if t < 0.5 else cols[2])
        u = (t * 2) if t < 0.5 else ((t - 0.5) * 2)
        rgb = tuple(c1[k] * (1 - u) + c2[k] * u for k in range(3))
        bg.plot([xs[i], xs[i + 1]], [0.982, 0.982], color=rgb, linewidth=3.4, solid_capstyle="butt")

    # ================= MASTHEAD =================
    eyebrow_w = 0.285
    bg.add_patch(FancyBboxPatch(
        (0.032, 0.905), eyebrow_w, 0.044,
        boxstyle="round,pad=0.0,rounding_size=0.010",
        facecolor=p.eyebrow_bg, edgecolor="none",
    ))
    bg.text(0.032 + eyebrow_w / 2, 0.927, s["eyebrow"], color=p.eyebrow_fg, fontsize=7.9, fontweight="bold", ha="center", va="center")
    bg.text(0.032 + eyebrow_w + 0.014, 0.927, s["meta_tag"], color=p.subtle, fontsize=7.9, fontweight="bold", ha="left", va="center")

    bg.text(0.032, 0.853, s["title"], color=p.ink, fontsize=23.5, fontweight="bold", ha="left", va="center")
    bg.text(0.033, 0.793, s["subtitle"], color=p.muted, fontsize=10.3 if lang == "en" else 10.1, ha="left", va="center")

    # Right Control-Plane Spec Card
    bg.add_patch(FancyBboxPatch(
        (0.628, 0.775), 0.340, 0.172,
        boxstyle="round,pad=0.0,rounding_size=0.014",
        facecolor=p.card_bg, edgecolor=p.border, linewidth=0.95,
    ))
    bg.text(0.798, 0.916, s["spec_label"], color=p.cobalt, fontsize=8.0, fontweight="bold", ha="center", va="center")
    bg.text(0.798, 0.856, s["spec_line1"], color=p.ink, fontsize=8.7, fontweight="bold", ha="center", va="center", family="monospace" if lang == "en" else font_name)
    bg.text(0.798, 0.804, s["spec_line2"], color=p.muted, fontsize=7.8, ha="center", va="center")

    bg.plot([0.032, 0.968], [0.746, 0.746], color=p.grid, linewidth=1.0)

    # ================= PANEL BACKDROPS =================
    for x0, y0, w, h in [(0.026, 0.140, 0.300, 0.585), (0.350, 0.140, 0.300, 0.585), (0.674, 0.140, 0.300, 0.585)]:
        bg.add_patch(FancyBboxPatch(
            (x0, y0), w, h,
            boxstyle="round,pad=0.0,rounding_size=0.014",
            facecolor=p.panel_bg, edgecolor=p.border, linewidth=0.85,
        ))

    # ================= PANEL (a): CODEXBAR MULTI-AI QUOTA & PACE =================
    ax1 = fig.add_axes([0.105, 0.215, 0.205, 0.435])
    ax1.set_facecolor(p.panel_bg)
    ax1.spines["top"].set_visible(False)
    ax1.spines["right"].set_visible(False)
    ax1.spines["left"].set_color(p.border)
    ax1.spines["bottom"].set_color(p.border)
    ax1.tick_params(colors=p.muted, labelsize=8.0, width=0.8, length=3.0)
    ax1.grid(True, axis="x", linestyle="--", linewidth=0.55, color=p.grid, alpha=0.85)
    ax1.set_axisbelow(True)

    rows = [
        ("Gemini Flash", 89, 58, p.violet),
        ("Gemini Pro", 76, 58, p.violet),
        ("Copilot Pro", 69, 52, p.sky),
        ("Codex (5h)", 64, 52, p.emerald),
        ("Antigravity", 58, 50, p.crimson),
        ("Claude (5h)", 22, 46, p.amber),
    ]
    y_pos = np.arange(len(rows))[::-1]
    # Background tracks
    ax1.barh(y_pos, [100] * len(rows), height=0.52, color=p.track, alpha=0.75, edgecolor="none")
    for idx_r, (label, pct, pace, col) in enumerate(rows):
        y = y_pos[idx_r]
        ax1.barh(y, pct, height=0.52, color=col, alpha=0.90, edgecolor="none")
        # Pace marker tick with halo
        ax1.plot([pace, pace], [y - 0.32, y + 0.32], color=p.halo, linewidth=2.6, zorder=5)
        ax1.plot([pace, pace], [y - 0.30, y + 0.30], color=p.ink, linewidth=1.3, zorder=6)
        ax1.text(102.5, y, f"{pct}%", color=col, fontsize=7.8, fontweight="bold", va="center", ha="left")

    ax1.annotate(
        s["pa_warn"],
        xy=(46, y_pos[-1]),
        xytext=(58, y_pos[-1] + 0.15),
        fontsize=7.2, fontweight="bold", color=p.amber, va="center",
        bbox=dict(boxstyle="round,pad=0.20", facecolor=p.panel_bg, edgecolor=p.amber, linewidth=0.7),
        arrowprops=dict(arrowstyle="->", color=p.amber, lw=1.0),
    )

    ax1.set_yticks(y_pos)
    ax1.set_yticklabels([r[0] for r in rows], fontsize=7.9, color=p.ink, fontweight="bold")
    ax1.set_xlim(0, 118)
    ax1.set_xticks([0, 25, 50, 75, 100])
    ax1.set_xlabel(s["pa_x"], color=p.muted, fontsize=8.1, labelpad=4)
    ax1.set_title(s["pa_title"], color=p.ink, fontsize=9.4, fontweight="bold", loc="left", pad=12, x=-0.38)
    ax1.text(0.99, 1.03, s["pa_pace_note"], transform=ax1.transAxes, color=p.subtle, fontsize=6.8, ha="right", va="bottom")

    # ================= PANEL (b): 6-AGENT DAG & QUALITY LOOPS =================
    ax2 = fig.add_axes([0.360, 0.165, 0.280, 0.545])
    ax2.set_facecolor(p.panel_bg)
    ax2.set_xlim(0, 10)
    ax2.set_ylim(0, 10)
    ax2.axis("off")
    ax2.text(0.0, 9.76, s["pb_title"], color=p.ink, fontsize=9.4, fontweight="bold", ha="left", va="top")

    def dag_node(cx, cy, w, h, title, sub, col):
        ax2.add_patch(FancyBboxPatch(
            (cx - w / 2, cy - h / 2), w, h,
            boxstyle="round,pad=0.0,rounding_size=0.35",
            facecolor=p.card_bg, edgecolor=col, linewidth=1.25, zorder=3,
        ))
        ax2.add_patch(FancyBboxPatch(
            (cx - w / 2 + 0.12, cy - h / 2 + 0.14), 0.14, h - 0.28,
            boxstyle="round,pad=0.0,rounding_size=0.07",
            facecolor=col, edgecolor="none", zorder=4,
        ))
        ax2.text(cx - w / 2 + 0.42, cy + 0.20, title, color=p.ink, fontsize=7.6, fontweight="bold", ha="left", va="center", zorder=5)
        ax2.text(cx - w / 2 + 0.42, cy - 0.28, sub, color=p.muted, fontsize=6.6, ha="left", va="center", zorder=5)

    def arrow(x1, y1, x2, y2, col, rad=0.0, ls="-"):
        ax2.annotate(
            "", xy=(x2, y2), xytext=(x1, y1),
            arrowprops=dict(arrowstyle="->", color=col, lw=1.25, ls=ls, connectionstyle=f"arc3,rad={rad}"),
            zorder=2,
        )

    # Row 1: Parallel read-only planners
    dag_node(2.45, 8.05, 4.3, 1.32, "Gemini · Plan A", "Read-only snapshot", p.violet)
    dag_node(7.55, 8.05, 4.3, 1.32, "Claude · Plan B", "Independent spec", p.amber)

    # Row 2: Debate & Arbitration
    dag_node(5.00, 5.90, 5.6, 1.25, r"Cross-Debate $\to$ GPT Arbitrate", "Consensus PlanSet + Verdict", p.sky)
    arrow(2.45, 7.36, 4.10, 6.55, p.violet)
    arrow(7.55, 7.36, 5.90, 6.55, p.amber)

    # Row 3: Maker-Checker loop (Codex <-> DeepSeek)
    dag_node(2.35, 3.65, 4.1, 1.35, "Codex · Code", "FIFO Write Lock", p.emerald)
    dag_node(7.65, 3.65, 4.1, 1.35, "DeepSeek · Audit", "Security & Spec", p.cobalt)
    arrow(4.15, 5.25, 2.55, 4.35, p.sky)
    arrow(4.42, 3.88, 5.58, 3.88, p.emerald)
    arrow(5.58, 3.42, 4.42, 3.42, p.cobalt, ls="--")
    ax2.text(
        5.00, 4.42, r"Loop $\leq$3", color=p.amber, fontsize=6.6, fontweight="bold",
        ha="center", va="center",
        bbox=dict(boxstyle="round,pad=0.14", facecolor=p.panel_bg, edgecolor=p.amber, linewidth=0.6),
    )

    # Row 4: Antigravity Polish -> Final Accept
    dag_node(2.85, 1.48, 4.9, 1.25, "Antigravity · Polish", "Self-refine ≤3 (UX/Tests)", p.crimson)
    dag_node(7.90, 1.48, 3.5, 1.25, "Accept", "Git Checkpoint", p.emerald)
    arrow(2.45, 2.95, 2.45, 2.13, p.emerald)
    arrow(5.32, 1.48, 6.13, 1.48, p.crimson)

    ax2.text(5.00, 0.22, s["pb_caption"], color=p.subtle, fontsize=6.9, ha="center", va="center")

    # ================= PANEL (c): CONTINUITY & TRANSPORT MATRIX =================
    ax3 = fig.add_axes([0.684, 0.165, 0.280, 0.545])
    ax3.set_facecolor(p.panel_bg)
    ax3.set_xlim(0, 10)
    ax3.set_ylim(0, 10)
    ax3.axis("off")
    ax3.text(0.0, 9.76, s["pc_title"], color=p.ink, fontsize=9.4, fontweight="bold", ha="left", va="top")

    plat_cols = [p.cobalt, p.violet, p.emerald]
    ys = [7.40, 4.65, 1.90]
    for (pname, pdesc, transport, badge), col, cy in zip(s["pc_platforms"], plat_cols, ys):
        ax3.add_patch(FancyBboxPatch(
            (0.15, cy - 1.05), 9.70, 2.18,
            boxstyle="round,pad=0.0,rounding_size=0.38",
            facecolor=p.card_bg, edgecolor=p.border, linewidth=0.95,
        ))
        ax3.add_patch(FancyBboxPatch(
            (0.28, cy - 0.85), 0.18, 1.78,
            boxstyle="round,pad=0.0,rounding_size=0.09",
            facecolor=col, edgecolor="none",
        ))
        ax3.text(0.72, cy + 0.52, pname, color=p.ink, fontsize=8.4, fontweight="bold", ha="left", va="center")
        ax3.text(0.72, cy - 0.08, pdesc, color=p.muted, fontsize=6.8, ha="left", va="center")
        # Transport & Security chips
        ax3.text(
            0.72, cy - 0.66, transport,
            color=col, fontsize=6.9, fontweight="bold", ha="left", va="center",
            bbox=dict(boxstyle="round,pad=0.22", facecolor=p.panel_bg, edgecolor=col, linewidth=0.7),
        )
        ax3.text(
            9.55, cy + 0.52, badge,
            color=p.ink, fontsize=6.9, fontweight="bold", ha="right", va="center",
            bbox=dict(boxstyle="round,pad=0.22", facecolor=p.panel_bg, edgecolor=p.border, linewidth=0.7),
        )

    # Vertical sync connectors between platforms
    ax3.annotate("", xy=(5.0, 5.75), xytext=(5.0, 6.32), arrowprops=dict(arrowstyle="<->", color=p.subtle, lw=1.1))
    ax3.annotate("", xy=(5.0, 3.00), xytext=(5.0, 3.57), arrowprops=dict(arrowstyle="<->", color=p.subtle, lw=1.1))

    # ================= BOTTOM 4-PILLAR STRIP =================
    stage_colors = [p.sky, p.violet, p.emerald, p.amber]
    strip_w, gap, start_x = 0.214, 0.030, 0.026
    for idx_s, ((t_s, sub_s), col) in enumerate(zip(s["stages"], stage_colors)):
        sx = start_x + idx_s * (strip_w + gap)
        bg.add_patch(FancyBboxPatch(
            (sx, 0.038), strip_w, 0.078,
            boxstyle="round,pad=0.0,rounding_size=0.012",
            facecolor=p.card_bg, edgecolor=p.border, linewidth=0.85,
        ))
        bg.add_patch(FancyBboxPatch(
            (sx + 0.004, 0.048), 0.0045, 0.058,
            boxstyle="round,pad=0.0,rounding_size=0.002",
            facecolor=col, edgecolor="none",
        ))
        bg.text(sx + 0.016, 0.091, t_s, color=p.ink, fontsize=8.3, fontweight="bold", ha="left", va="center")
        bg.text(sx + 0.016, 0.059, sub_s, color=col, fontsize=7.6, fontweight="bold", ha="left", va="center")
        if idx_s < 3:
            ax_arr_x = sx + strip_w + 0.005
            bg.annotate("", xy=(ax_arr_x + gap - 0.010, 0.077), xytext=(ax_arr_x, 0.077),
                        arrowprops=dict(arrowstyle="->", color=p.subtle, lw=1.3))

    out_path = OUT / f"quorum-hero-{lang}-{p.name}.png"
    fig.savefig(out_path, dpi=200, facecolor=p.fig_bg)
    plt.close(fig)
    print(f"Saved {out_path.name} ({out_path.stat().st_size:,} bytes)")


def main():
    for lang in ("en", "zh"):
        for pal in (LIGHT, DARK):
            render(lang, pal)


if __name__ == "__main__":
    main()
