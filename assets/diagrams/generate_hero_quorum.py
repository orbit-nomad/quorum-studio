# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = [
#     "matplotlib>=3.9",
#     "numpy>=2.0",
#     "pillow>=10.0",
# ]
# ///
"""Render sleek, compact Quorum Studio Hero Banners (EN/ZH × Light/Dark) in Python.

Matches the clean horizontal banner layout (orbital quorum emblem on left,
typography + 4 subtle feature pills on right) with refined editorial depth,
authentic macOS SF Pro / PingFang typography, and zero AI-SVG flatness.
"""

from dataclasses import dataclass
from math import cos, pi, sin
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib import font_manager
from matplotlib.patches import Circle, FancyBboxPatch
import numpy as np


OUT = Path(__file__).resolve().parent


@dataclass(frozen=True)
class Palette:
    name: str
    is_light: bool
    canvas_bg: str
    card_top: tuple
    card_bot: tuple
    glow_left: tuple
    glow_right: tuple
    border: str
    ink: str
    muted: str
    pill_bg: str
    pill_ink: str
    ring_inner: str
    chord: str
    core_bg: str
    core_dot: str
    sky: str
    cobalt: str
    violet: str
    emerald: str
    amber: str
    rose: str


LIGHT = Palette(
    name="light",
    is_light=True,
    canvas_bg="#FFFFFF",
    card_top=(249, 251, 254),
    card_bot=(238, 244, 252),
    glow_left=(59, 130, 246),
    glow_right=(124, 58, 237),
    border="#CBD5E1",
    ink="#0F172A",
    muted="#475569",
    pill_bg="#FFFFFF",
    pill_ink="#1E293B",
    ring_inner="#94A3B8",
    chord="#64748B",
    core_bg="#FFFFFF",
    core_dot="#0F172A",
    sky="#0284C7",
    cobalt="#2563EB",
    violet="#7C3AED",
    emerald="#059669",
    amber="#D97706",
    rose="#E11D48",
)

DARK = Palette(
    name="dark",
    is_light=False,
    canvas_bg="#0D1117",
    card_top=(13, 19, 32),
    card_bot=(19, 27, 45),
    glow_left=(56, 189, 248),
    glow_right=(139, 92, 246),
    border="#263550",
    ink="#F8FAFC",
    muted="#94A3B8",
    pill_bg="#162033",
    pill_ink="#E2E8F0",
    ring_inner="#64748B",
    chord="#94A3B8",
    core_bg="#0F172A",
    core_dot="#F8FAFC",
    sky="#38BDF8",
    cobalt="#60A5FA",
    violet="#A78BFA",
    emerald="#34D399",
    amber="#FBBF24",
    rose="#FB7185",
)


COPY = {
    "en": {
        "eyebrow": "APPLE 26 LIQUID GLASS  ·  SWIFT 6.2 + NODE 24",
        "title": "Quorum Studio",
        "subtitle": "Native macOS 26, iPhone & Apple Watch Multi-Agent Dev & Research Platform",
        "pills": ["DAG Orchestrator", "MCP Hub & Bridge", "CodexBar Quota HUD", "Tailscale & E2EE Relay"],
    },
    "zh": {
        "eyebrow": "APPLE 26 LIQUID GLASS  ·  SWIFT 6.2 + NODE 24",
        "title": "Quorum Studio",
        "subtitle": "基于 Apple 26 Liquid Glass 的原生 Mac / iPhone / Watch 多 Agent 工作台",
        "pills": ["DAG 编排流水线", "受控 MCP 桥接", "CodexBar 额度 HUD", "Tailscale & E2EE 同步"],
    },
}


def pick_font(lang: str) -> str:
    available = {f.name for f in font_manager.fontManager.ttflist}
    if lang == "zh":
        for name in ("PingFang SC", "Hiragino Sans GB", "Heiti TC", "STHeiti", "Arial Unicode MS"):
            if name in available:
                return name
        for path in ("/System/Library/Fonts/PingFang.ttc",):
            if Path(path).exists():
                font_manager.fontManager.addfont(path)
                return font_manager.FontProperties(fname=path).get_name()
    for name in ("Helvetica Neue", "Arial", "DejaVu Sans"):
        if name in available:
            return name
    return "DejaVu Sans"


def render_banner(lang: str, p: Palette):
    c = COPY[lang]
    font_name = pick_font(lang)
    plt.rcParams.update({
        "font.family": "sans-serif",
        "font.sans-serif": [font_name, "DejaVu Sans"],
    })

    W, H = 12.0, 3.2
    fig = plt.figure(figsize=(W, H), dpi=200, facecolor=p.canvas_bg)
    ax = fig.add_axes([0, 0, 1, 1])
    ax.set_xlim(0, 1200)
    ax.set_ylim(0, 320)
    ax.axis("off")

    # Smooth subtle editorial mesh backdrop (clipped to rounded banner rect)
    gx, gy = np.meshgrid(np.linspace(0, 1, 600), np.linspace(0, 1, 160))
    base = np.zeros((160, 600, 3), dtype=np.float32)
    for ch in range(3):
        base[:, :, ch] = p.card_top[ch] * (1 - gy) + p.card_bot[ch] * gy

    g1 = np.exp(-(((gx - 0.16) / 0.24) ** 2 + ((gy - 0.50) / 0.55) ** 2))
    g2 = np.exp(-(((gx - 0.88) / 0.26) ** 2 + ((gy - 0.82) / 0.48) ** 2))
    a1 = 0.085 if p.is_light else 0.16
    a2 = 0.065 if p.is_light else 0.12
    for ch in range(3):
        base[:, :, ch] = base[:, :, ch] * (1 - a1 * g1) + p.glow_left[ch] * (a1 * g1)
        base[:, :, ch] = base[:, :, ch] * (1 - a2 * g2) + p.glow_right[ch] * (a2 * g2)

    img = np.clip(np.rint(base), 0, 255).astype(np.uint8)
    clip_patch = FancyBboxPatch(
        (8, 8), 1184, 304,
        boxstyle="round,pad=0,rounding_size=24",
        facecolor="none", edgecolor=p.border, linewidth=1.4, zorder=10,
    )
    ax.add_patch(clip_patch)
    im = ax.imshow(img, extent=(8, 1192, 8, 312), origin="lower", aspect="auto", zorder=1)
    im.set_clip_path(clip_patch)

    # Subtle architectural micro-grid in background (very faint, precision feel)
    grid_alpha = 0.045 if p.is_light else 0.05
    for x in range(40, 1180, 40):
        line = ax.plot([x, x], [10, 310], color=p.muted, linewidth=0.5, alpha=grid_alpha, zorder=2)[0]
        line.set_clip_path(clip_patch)
    for y in range(40, 300, 40):
        line = ax.plot([10, 1190], [y, y], color=p.muted, linewidth=0.5, alpha=grid_alpha, zorder=2)[0]
        line.set_clip_path(clip_patch)

    # Subtle top accent hairline inside banner
    xs = np.linspace(32, 1168, 100)
    cols = [p.sky, p.cobalt, p.violet, p.emerald]
    for i in range(len(xs) - 1):
        t = i / (len(xs) - 2)
        seg = min(2, int(t * 3))
        u = t * 3 - seg
        c1 = matplotlib.colors.to_rgb(cols[seg])
        c2 = matplotlib.colors.to_rgb(cols[seg + 1])
        rgb = tuple(c1[k] * (1 - u) + c2[k] * u for k in range(3))
        ax.plot([xs[i], xs[i + 1]], [309.5, 309.5], color=rgb, linewidth=2.6, solid_capstyle="butt", zorder=11)

    # ================= LEFT: PRECISION ORBITAL QUORUM EMBLEM =================
    cx, cy = 166, 160
    r_out, r_in = 76, 48

    # Gradient outer orbit ring
    angles = np.linspace(0, 2 * pi, 240)
    ox, oy = cx + r_out * np.cos(angles), cy + r_out * np.sin(angles)
    for i in range(len(angles) - 1):
        t = i / (len(angles) - 2)
        c1 = matplotlib.colors.to_rgb(p.sky if t < 0.5 else p.violet)
        c2 = matplotlib.colors.to_rgb(p.violet if t < 0.5 else p.sky)
        u = (t * 2) if t < 0.5 else ((t - 0.5) * 2)
        rgb = tuple(c1[k] * (1 - u) + c2[k] * u for k in range(3))
        ax.plot([ox[i], ox[i + 1]], [oy[i], oy[i + 1]], color=rgb, linewidth=2.4, zorder=4)

    # Inner dashed reference orbit
    ax.add_patch(Circle((cx, cy), r_in, fill=False, edgecolor=p.ring_inner, linewidth=1.1, linestyle=(0, (4, 5)), alpha=0.45, zorder=3))

    # Hexagonal quorum chords
    node_angles = [90, 30, -30, -90, -150, 150]
    node_cols = [p.rose, p.amber, p.emerald, p.violet, p.cobalt, p.sky]
    pts = [(cx + r_out * cos(a * pi / 180), cy + r_out * sin(a * pi / 180)) for a in node_angles]

    for a, b in ((0, 2), (2, 4), (4, 0), (1, 3), (3, 5), (5, 1)):
        ax.plot([pts[a][0], pts[b][0]], [pts[a][1], pts[b][1]], color=p.chord, linewidth=1.0, alpha=0.22 if p.is_light else 0.25, zorder=3)

    # 6 Agent orbital nodes with crisp halo
    for (nx, ny), col in zip(pts, node_cols):
        ax.add_patch(Circle((nx, ny), 11.2, facecolor=p.core_bg, edgecolor="none", zorder=5))
        ax.add_patch(Circle((nx, ny), 8.2, facecolor=col, edgecolor="none", zorder=6))

    # Center quorum core
    ax.add_patch(Circle((cx, cy), 17.5, facecolor=p.core_bg, edgecolor=p.cobalt, linewidth=2.3, zorder=6))
    ax.add_patch(Circle((cx, cy), 5.8, facecolor=p.core_dot, edgecolor="none", zorder=7))

    # ================= RIGHT: EDITORIAL TYPOGRAPHY & 4 PILLS =================
    tx = 296
    ax.text(tx + 2, 244, c["eyebrow"], color=p.cobalt, fontsize=8.8, fontweight="bold", ha="left", va="center", zorder=6)
    ax.text(tx, 198, c["title"], color=p.ink, fontsize=36.0, fontweight="bold", ha="left", va="center", zorder=6)
    ax.text(tx + 2, 145, c["subtitle"], color=p.muted, fontsize=14.0 if lang == "en" else 13.6, ha="left", va="center", zorder=6)

    pill_cols = [p.sky, p.violet, p.emerald, p.amber]
    px = tx
    py = 82
    ph = 34
    for label, col in zip(c["pills"], pill_cols):
        # Measure width generously based on character width
        if lang == "en":
            pw = max(136, len(label) * 8.4 + 34)
        else:
            pw = max(142, sum(13.5 if ord(ch) > 127 else 7.6 for ch in label) + 34)
        ax.add_patch(FancyBboxPatch(
            (px, py), pw, ph,
            boxstyle="round,pad=0,rounding_size=17",
            facecolor=p.pill_bg, edgecolor=col, linewidth=1.1, alpha=0.96, zorder=6,
        ))
        # Tiny colored indicator dot on left of pill
        ax.add_patch(Circle((px + 15, py + ph / 2), 3.3, facecolor=col, edgecolor="none", zorder=7))
        ax.text(px + 25 + (pw - 32) / 2, py + ph / 2, label, color=p.pill_ink, fontsize=9.8, fontweight="bold", ha="center", va="center", zorder=7)
        px += pw + 14

    out_path = OUT / f"quorum-hero-{lang}-{p.name}.png"
    fig.savefig(out_path, dpi=200, facecolor=p.canvas_bg)
    plt.close(fig)
    print(f"Saved {out_path.name} ({out_path.stat().st_size:,} bytes)")


def main():
    for lang in ("en", "zh"):
        for pal in (LIGHT, DARK):
            render_banner(lang, pal)


if __name__ == "__main__":
    main()
