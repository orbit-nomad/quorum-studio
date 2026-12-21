"""Render Quorum Studio's documentation illustrations in Dark & Light modes on macOS.

Run from the assets worktree:
    uv run --with pillow --with numpy python3 assets/diagrams/generate_ui_showcase.py

Layout coordinates are in points. All materials, icons and system text are
drawn directly at 2×, with no external assets or network access.
"""

from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image, ImageColor, ImageDraw, ImageFilter, ImageFont


SCALE = 2
_PARENT = Path(__file__).resolve().parents[1]
ASSETS = _PARENT if _PARENT.name == "assets" else _PARENT / "assets"
FONTS = Path("/System/Library/Fonts")


@dataclass(frozen=True)
class Theme:
    name: str
    is_light: bool
    ink: str
    muted: str
    faint: str
    green: str
    violet: str
    amber: str
    rose: str
    blue: str
    red: str
    copilot: str
    openrouter: str
    pace_good: str
    pace_text_good: str
    track_bg: str
    pace_casing: str
    seg_active_tint: str
    seg_active_alpha: float
    approval_tint: str
    approval_alpha: float
    code_bg: str
    deny_text: str
    prominent_text: str
    codex_chip_text: str
    notch_panel_tint: str
    notch_panel_alpha: float
    menubar_tint: str
    menubar_alpha: float
    menubar_rim: float
    sidebar_tint: str
    sidebar_alpha: float
    sidebar_sel: str
    workbench_tint: str
    workbench_alpha: float
    msg_bg: str
    msg_border: str
    divider: str
    phone_rim_tint: str
    phone_outer: str
    phone_outer_stroke: str
    phone_bezel: str
    phone_accessory_tint: str
    phone_accessory_alpha: float
    phone_tab_tint: str
    phone_tab_alpha: float
    phone_tab_active_text: str
    phone_home_bar: str
    popover_bar_tint: str
    popover_arrow: str
    popover_tint: str
    popover_alpha: float
    hud_top_tint: str
    hud_panel_tint: str
    hud_panel_alpha: float
    matrix_tint: str
    matrix_alpha: float
    send_tint: str


DARK = Theme(
    name="dark",
    is_light=False,
    ink="#F5F8FC",
    muted="#99A9BF",
    faint="#8190A5",
    green="#34D399",
    violet="#9B87F5",
    amber="#F6B54E",
    rose="#FB7185",
    blue="#60A5FA",
    red="#FF737A",
    copilot="#38BDF8",
    openrouter="#818CF8",
    pace_good="#BBF7D0",
    pace_text_good="#8CDDB6",
    track_bg="#303A4D",
    pace_casing="#17202B",
    seg_active_tint="#C3CCE2",
    seg_active_alpha=0.17,
    approval_tint="#956021",
    approval_alpha=0.20,
    code_bg="#15191F",
    deny_text="#FFD5D9",
    prominent_text="#F5F8FC",
    codex_chip_text="#A3EBCD",
    notch_panel_tint="#131923",
    notch_panel_alpha=0.43,
    menubar_tint="#263144",
    menubar_alpha=0.29,
    menubar_rim=0.09,
    sidebar_tint="#273752",
    sidebar_alpha=0.20,
    sidebar_sel="#293C56",
    workbench_tint="#0A0E15",
    workbench_alpha=0.60,
    msg_bg="#1A2331",
    msg_border="#293549",
    divider="#283242",
    phone_rim_tint="#5C626C",
    phone_outer="#171C23",
    phone_outer_stroke="#808994",
    phone_bezel="#07090D",
    phone_accessory_tint="#394C6A",
    phone_accessory_alpha=0.26,
    phone_tab_tint="#374661",
    phone_tab_alpha=0.22,
    phone_tab_active_text="#9CC8FF",
    phone_home_bar="#D6DCE5",
    popover_bar_tint="#414D67",
    popover_arrow="#3B4358",
    popover_tint="#111823",
    popover_alpha=0.51,
    hud_top_tint="#121A25",
    hud_panel_tint="#111820",
    hud_panel_alpha=0.46,
    matrix_tint="#151D2E",
    matrix_alpha=0.34,
    send_tint="#327AF4",
)

LIGHT = Theme(
    name="light",
    is_light=True,
    ink="#111A29",
    muted="#4E5F78",
    faint="#6C7D96",
    green="#0D9468",
    violet="#6D4AFF",
    amber="#C27200",
    rose="#E11D48",
    blue="#1668E8",
    red="#DC2626",
    copilot="#0284C7",
    openrouter="#4F46E5",
    pace_good="#0E8A5E",
    pace_text_good="#0E7C55",
    track_bg="#D4DFEE",
    pace_casing="#F4F8FD",
    seg_active_tint="#FFFFFF",
    seg_active_alpha=0.88,
    approval_tint="#FEF3C7",
    approval_alpha=0.72,
    code_bg="#EDF2F9",
    deny_text="#B91C1C",
    prominent_text="#FFFFFF",
    codex_chip_text="#065F46",
    notch_panel_tint="#F4F8FD",
    notch_panel_alpha=0.84,
    menubar_tint="#EEF4FB",
    menubar_alpha=0.74,
    menubar_rim=0.45,
    sidebar_tint="#F7FAFE",
    sidebar_alpha=0.68,
    sidebar_sel="#DCEAFE",
    workbench_tint="#E6EEF8",
    workbench_alpha=0.78,
    msg_bg="#FFFFFF",
    msg_border="#D4DFEE",
    divider="#CFDCEB",
    phone_rim_tint="#CFD5DE",
    phone_outer="#D4D9E1",
    phone_outer_stroke="#A8B1BE",
    phone_bezel="#141820",
    phone_accessory_tint="#FFFFFF",
    phone_accessory_alpha=0.78,
    phone_tab_tint="#FFFFFF",
    phone_tab_alpha=0.82,
    phone_tab_active_text="#1668E8",
    phone_home_bar="#334155",
    popover_bar_tint="#F4F8FD",
    popover_arrow="#E6EEF8",
    popover_tint="#F7FAFE",
    popover_alpha=0.84,
    hud_top_tint="#F1F6FC",
    hud_panel_tint="#F7FAFE",
    hud_panel_alpha=0.84,
    matrix_tint="#FFFFFF",
    matrix_alpha=0.78,
    send_tint="#1668E8",
)

T: Theme = DARK


def providers(theme: Theme):
    return {
        "CX": ("Codex", theme.green, 64),
        "GE": ("Gemini", theme.violet, 76),
        "CL": ("Claude", theme.amber, 22),
        "AG": ("Antigravity", theme.rose, 58),
        "DS": ("DeepSeek", theme.blue, 100),
        "CP": ("GitHub Copilot", theme.copilot, 69),
        "OR": ("OpenRouter", theme.openrouter, 100),
    }


def px(value):
    return round(value * SCALE)


def pixels(values):
    return tuple(map(px, values))


def rgb(color):
    return ImageColor.getrgb(color)


@lru_cache
def font(size, weight="Regular", family="SFNS"):
    face = ImageFont.truetype(str(FONTS / f"{family}.ttf"), px(size))
    if weight != "Regular" and family != "SFNSMono":
        face.set_variation_by_name(weight)
    return face


@lru_cache(maxsize=256)
def rounded_mask(width, height, radius, *, stroke=False):
    sampling = 3
    mask = Image.new("L", (width * sampling, height * sampling))
    bounds = (0, 0, mask.width - 1, mask.height - 1)
    draw = ImageDraw.Draw(mask)
    if stroke:
        draw.rounded_rectangle(bounds, radius * sampling, outline=255, width=sampling)
    else:
        draw.rounded_rectangle(bounds, radius * sampling, fill=255)
    return mask.resize((width, height), Image.Resampling.LANCZOS)


def draw_liquid_glass_panel(
    canvas, box, radius, blur_radius=26, tint=None, tint_alpha=0.14,
    rim_alpha=0.22, shadow=True, is_light=False, prominent=False,
):
    """Composite backdrop refraction, a soft lift and a specular inner rim."""
    left, top, right, bottom = pixels(box)
    width, height = right - left, bottom - top
    blur = px(blur_radius)
    pad = blur * 2
    sample_box = (max(0, left - pad), max(0, top - pad),
                  min(canvas.width, right + pad), min(canvas.height, bottom + pad))
    sample = canvas.crop(sample_box)
    sample_x, sample_y = left - sample_box[0], top - sample_box[1]
    material = sample.filter(ImageFilter.GaussianBlur(blur)).crop(
        (sample_x, sample_y, sample_x + width, sample_y + height)
    )
    if is_light:
        if tint is None:
            material = Image.blend(material, Image.new("RGB", material.size, "#FFFFFF"), 0.56)
        elif prominent:
            material = Image.blend(material, Image.new("RGB", material.size, tint), 0.88)
        else:
            # First lift with frosted white, then apply subtle tint
            r, g, b = rgb(tint) if isinstance(tint, str) else tint
            is_neutral = max(r, g, b) > 220 and min(r, g, b) > 205
            if is_neutral:
                material = Image.blend(material, Image.new("RGB", material.size, tint), tint_alpha)
            else:
                material = Image.blend(material, Image.new("RGB", material.size, "#FFFFFF"), 0.60)
                material = Image.blend(material, Image.new("RGB", material.size, tint), min(0.24, tint_alpha * 1.1))
    else:
        if tint:
            material = Image.blend(material, Image.new("RGB", material.size, tint), tint_alpha)

    vertical = np.linspace(0, 1, height, dtype=np.float32)[:, None, None]
    sheen_top = 0.09 if is_light else 0.058
    sheen = sheen_top * np.exp(-vertical * 5) + 0.012 * vertical**5
    refracted = np.asarray(material, dtype=np.float32)
    material = Image.fromarray(
        np.clip(refracted * (1 - sheen) + 255 * sheen, 0, 255).astype(np.uint8)
    )
    mask = rounded_mask(width, height, px(radius))

    if shadow:
        shadow_specs = ((14, 7, 30), (4, 2, 22)) if is_light else ((15, 8, 93), (4, 2, 72))
        shadow_rgb = (24, 39, 64) if is_light else (0, 0, 0)
        for spread, offset, opacity in shadow_specs:
            margin = px(spread * 3)
            shade = Image.new("L", (width + 2 * margin, height + 2 * margin))
            shade.paste(mask.point(lambda level: level * opacity // 255), (margin, margin))
            shade = shade.filter(ImageFilter.GaussianBlur(px(spread)))
            canvas.paste(shadow_rgb, (left - margin, top - margin + px(offset),
                                      right + margin, bottom + margin + px(offset)), shade)

    rim = rounded_mask(width, height, px(radius), stroke=True)
    if is_light:
        # Subtle dark slate outer hairline + crisp white top specular
        slate_rim = Image.fromarray((np.asarray(rim) * 0.14).astype(np.uint8))
        material.paste((20, 35, 58), (0, 0, width, height), slate_rim)
        top_light = min(0.95, rim_alpha * 3.2) * (1 - vertical[:, :, 0])**2.2
        white_rim = Image.fromarray((np.asarray(rim) * top_light).astype(np.uint8))
        material.paste((255, 255, 255), (0, 0, width, height), white_rim)
    else:
        light = rim_alpha * (0.37 + 0.63 * (1 - vertical[:, :, 0])**2)
        rim = Image.fromarray((np.asarray(rim) * light).astype(np.uint8))
        material.paste((255, 255, 255), (0, 0, width, height), rim)
    canvas.paste(material, (left, top), mask)


def wallpaper(width, height, *, window=False, is_light=False):
    x = np.linspace(0, 1, px(width), dtype=np.float32)[None, :]
    y = np.linspace(0, 1, px(height), dtype=np.float32)[:, None]
    if is_light:
        if window:
            base = (237, 243, 250)
            lights = (
                (0.16, 0.08, 0.52, 0.40, (14, 10, 5)),
                (0.88, 0.85, 0.45, 0.50, (8, 5, 14)),
            )
        else:
            base = (204, 219, 238)
            lights = (
                (0.18, 0.10, 0.44, 0.55, (36, 26, 20)),
                (0.84, 0.34, 0.38, 0.60, (18, 30, 26)),
                (0.55, 0.96, 0.50, 0.42, (28, 18, 32)),
            )
    else:
        if window:
            base = (13, 18, 28)
            lights = (
                (0.15, 0.07, 0.50, 0.35, (12, 19, 31)),
                (0.94, 0.85, 0.40, 0.51, (9, 9, 19)),
            )
        else:
            base = (9, 13, 25)
            lights = (
                (0.17, 0.07, 0.38, 0.51, (29, 34, 63)),
                (0.87, 0.37, 0.34, 0.65, (14, 39, 50)),
                (0.56, 1.09, 0.46, 0.39, (20, 12, 41)),
            )
    field = np.empty((px(height), px(width), 3), dtype=np.float32)
    field[:] = base
    for cx, cy, sx, sy, color in lights:
        glow = np.exp(-(((x - cx) / sx)**2 + ((y - cy) / sy)**2))
        field += glow[:, :, None] * color
    return Image.fromarray(np.clip(np.rint(field), 0, 255).astype(np.uint8))


class Scene:
    def __init__(self, canvas, theme: Theme):
        self.canvas = canvas
        self.theme = theme
        self.draw = ImageDraw.Draw(canvas)

    def measure(self, value, size, weight="Regular", family="SFNS"):
        left, _, right, _ = self.draw.textbbox((0, 0), value, font=font(size, weight, family))
        return (right - left) / SCALE

    def text(self, x, y, value, size, color=None, *, weight="Regular",
             family="SFNS", align="l", limit=None, truncate=False):
        if color is None:
            color = self.theme.ink
        face = font(size, weight, family)
        if limit is not None and self.measure(value, size, weight, family) > limit:
            if not truncate:
                raise ValueError(f"{value!r} exceeds its {limit:.1f} pt slot")
            stem = value
            while stem and self.measure(stem + "…", size, weight, family) > limit:
                stem = stem[:-1]
            if stem and not value[len(stem)].isspace() and " " in stem:
                stem = stem.rsplit(maxsplit=1)[0]
            value = stem.rstrip() + "…"
        anchor = align + "m"
        position = pixels((x, y))
        left, top, right, bottom = self.draw.textbbox(position, value, font=face, anchor=anchor)
        if left < 0 or top < 0 or right > self.canvas.width or bottom > self.canvas.height:
            raise ValueError(f"{value!r} falls outside the canvas")
        self.draw.text(position, value, fill=color, font=face, anchor=anchor)

    def paragraph(self, x, y, value, size, width, leading):
        line = ""
        for word in value.split():
            candidate = f"{line} {word}".strip()
            if line and self.measure(candidate, size) > width:
                self.text(x, y, line, size, limit=width)
                y += leading
                line = word
            else:
                line = candidate
        self.text(x, y, line, size, limit=width)

    def rect(self, box, radius, fill, outline=None, width=1):
        self.draw.rounded_rectangle(pixels(box), px(radius), fill=fill,
                                    outline=outline, width=px(width))

    def dot(self, x, y, radius, color):
        self.draw.ellipse(pixels((x - radius, y - radius, x + radius, y + radius)), fill=color)

    def line(self, points, color, width=1):
        self.draw.line([pixels(point) for point in points], fill=color, width=max(1, px(width)),
                       joint="curve")

    def panel(self, box, radius, *, force_dark=False, **material):
        draw_liquid_glass_panel(
            self.canvas, box, radius,
            is_light=(False if force_dark else self.theme.is_light),
            **material,
        )

    def icon(self, name, x, y, size=14, color=None):
        """Draw simple native-style symbols on a normalized 16 pt grid."""
        if color is None:
            color = self.theme.ink

        def point(u, v):
            return x + (u - 8) * size / 16, y + (v - 8) * size / 16

        def path(*points):
            self.line([point(*coordinate) for coordinate in points], color, size / 13)

        def box(a, b, c, d, r=1.8, fill=None):
            self.rect((*point(a, b), *point(c, d)), r * size / 16,
                      fill, None if fill else color, size / 14)

        def arc(bounds, start, end):
            a, b, c, d = bounds
            self.draw.arc(pixels((*point(a, b), *point(c, d))), start, end, fill=color,
                          width=max(1, px(size / 13)))

        if name == "search":
            arc((1, 1, 11, 11), 0, 360)
            path((9, 9), (14, 14))
        elif name == "plus":
            path((3, 8), (13, 8))
            path((8, 3), (8, 13))
        elif name == "pipeline":
            path((3, 12), (8, 3), (13, 12), (3, 12))
            for u, v in ((3, 12), (8, 3), (13, 12)):
                self.dot(*point(u, v), size / 9, color)
        elif name == "gauge":
            arc((1, 3, 15, 17), 194, 346)
            path((8, 10), (11, 6))
            self.dot(*point(8, 10), size / 10, color)
        elif name == "hud":
            box(1, 3, 14, 11)
            box(5, 9, 16, 14, 2, color)
        elif name == "inspector":
            box(1, 2, 15, 14)
            path((10, 2), (10, 14))
            path((12, 5), (13, 5))
            path((12, 8), (13, 8))
        elif name == "wifi":
            for inset, base in ((0, 18), (3, 15), (5, 12)):
                arc((inset - 1, 2 + inset, 17 - inset, base), 226, 314)
            self.dot(*point(8, 12.5), size / 11, color)
        elif name == "controls":
            box(1, 2, 15, 7, 2.5)
            box(1, 9, 15, 14, 2.5)
            self.dot(*point(5, 4.5), size / 10, color)
            self.dot(*point(11, 11.5), size / 10, color)
        elif name == "refresh":
            arc((2, 2, 14, 14), 20, 322)
            path((13, 2), (13, 6), (9, 6))
        elif name == "power":
            arc((2, 2, 14, 15), 300, 600)
            path((8, 1), (8, 7))
        elif name == "folder":
            path((1, 13), (1, 4), (6, 4), (8, 6), (15, 6), (15, 13), (1, 13))
        elif name == "lock":
            arc((4, 1, 12, 10), 180, 360)
            box(2.5, 6, 13.5, 14, 2, color)
        elif name == "branch":
            path((4, 3), (4, 13))
            path((4, 10), (11, 5), (11, 3))
            for u, v in ((4, 3), (4, 13), (11, 3)):
                self.dot(*point(u, v), size / 10, color)
        elif name == "flag":
            path((3, 14), (3, 2), (13, 3), (11, 6), (13, 9), (3, 8))
        elif name == "pause":
            box(4, 3, 6, 13, 0.5, color)
            box(10, 3, 12, 13, 0.5, color)
        elif name == "chevron":
            path((4, 6), (8, 10), (12, 6))
        elif name == "send":
            path((8, 14), (8, 3), (3, 8))
            path((8, 3), (13, 8))
        elif name == "arrow":
            path((2, 8), (14, 8), (10, 4))
            path((14, 8), (10, 12))
        elif name == "swap":
            path((1, 5), (14, 5), (11, 2))
            path((14, 5), (11, 8))
            path((15, 11), (2, 11), (5, 8))
            path((2, 11), (5, 14))
        elif name == "external":
            path((7, 3), (13, 3), (13, 9))
            path((13, 3), (5, 11))
        elif name == "check":
            path((2, 8), (6, 12), (14, 4))
        elif name == "deny":
            path((4, 4), (12, 12))
            path((4, 12), (12, 4))
        elif name == "pulse":
            path((0, 8), (4, 8), (6, 4), (8, 13), (10, 2), (12, 8), (16, 8))
        elif name == "sessions":
            path((2, 2), (12, 2), (12, 9), (6, 9), (3, 12), (3, 9), (2, 9), (2, 2))
            path((14, 5), (15, 5), (15, 12), (13, 12), (13, 15), (10, 12), (7, 12))
        elif name == "approval":
            path((5, 9), (5, 3), (7, 3), (7, 7), (7, 1), (9, 1), (9, 7),
                 (9, 3), (11, 3), (11, 8), (11, 5), (13, 5), (13, 11),
                 (11, 15), (6, 15), (2, 9), (3, 8), (5, 9))
        elif name == "person":
            arc((1, 1, 15, 15), 0, 360)
            self.dot(*point(8, 6), size / 7, color)
            arc((4, 9, 12, 16), 185, 355)
        elif name == "battery":
            box(0, 4, 14, 12, 2)
            box(2, 6, 12, 10, 0.8, color)
            box(15, 6.5, 16, 9.5, 0.5, color)
        elif name == "signal":
            for index in range(4):
                box(1 + index * 4, 11 - 2 * index, 3 + index * 4, 13, 0.6, color)
        elif name == "quorum":
            arc((2, 1, 14, 13), 0, 360)
            path((9, 9), (14, 14))
        else:
            raise ValueError(f"Unknown symbol {name!r}")

    def chip(self, x, y, value="", *, size=10.5, height=23, width=None, pad=9,
             tint=None, color=None, icon=None, dot=None, family="SFNS",
             prominent=False, force_dark=False):
        if color is None:
            color = self.theme.prominent_text if prominent else (
                "#F5F8FC" if force_dark else self.theme.ink
            )
        width = width or self.chip_width(value, size, pad, icon, dot, family)
        self.panel((x, y, x + width, y + height), height / 2, blur_radius=7,
                   tint=tint, tint_alpha=0.51 if prominent else 0.13,
                   shadow=False, prominent=prominent, force_dark=force_dark)
        middle = y + height / 2
        if icon or dot:
            if icon:
                self.icon(icon, x + pad + 5.5, middle, 11, color)
            else:
                self.dot(x + pad + 3, middle, 2.5, dot)
            self.text(x + pad + (16 if icon else 11), middle, value, size, color,
                      weight="Semibold", family=family,
                      limit=width - 2 * pad - (16 if icon else 11))
        else:
            self.text(x + width / 2, middle, value, size, color, weight="Semibold",
                      family=family, align="m", limit=width - 2 * pad)
        return width

    def chip_width(self, value, size=10.5, pad=9, icon=None, dot=None, family="SFNS"):
        return self.measure(value, size, "Semibold", family) + 2 * pad + (16 if icon else 11 if dot else 0)

    def icon_button(self, x, y, name, *, size=25, tint=None, color=None, prominent=False):
        if color is None:
            color = self.theme.prominent_text if prominent else self.theme.ink
        self.panel((x, y, x + size, y + size), size / 2, blur_radius=7,
                   tint=tint, tint_alpha=0.57 if prominent else 0.15,
                   shadow=False, prominent=prominent)
        self.icon(name, x + size / 2, y + size / 2, size * 0.52, color)


def segmented(scene, x, y, width, labels, selected, *, height=25, size=10.5):
    t = scene.theme
    scene.panel((x, y, x + width, y + height), height / 2, blur_radius=9, shadow=False)
    step = width / len(labels)
    for index, label in enumerate(labels):
        left = x + index * step
        if label == selected:
            scene.panel((left + 2, y + 2, left + step - 2, y + height - 2),
                        height / 2 - 2, blur_radius=6, tint=t.seg_active_tint,
                        tint_alpha=t.seg_active_alpha, shadow=False)
        scene.text(left + step / 2, y + height / 2, label, size,
                   t.ink if label == selected else t.muted, weight="Semibold",
                   align="m", limit=step - 5)


def progress_bar(scene, x, y, width, percent, color, *, height=5, pace=None):
    t = scene.theme
    scene.rect((x, y, x + width, y + height), height / 2, t.track_bg)
    scene.rect((x, y, x + width * percent / 100, y + height), height / 2, color)
    if pace:
        fraction, pace_color = pace
        tick = x + width * fraction
        scene.rect((tick - 1.3, y - 1.2, tick + 1.3, y + height + 1.2), 1.1, t.pace_casing)
        scene.rect((tick - 0.55, y - 0.7, tick + 0.55, y + height + 0.7), 0.5, pace_color)


def mark(scene, x, y, code, size):
    _, accent, _ = providers(scene.theme)[code]
    scene.panel((x, y, x + size, y + size), size * 0.31,
                blur_radius=4, tint=accent, tint_alpha=0.19, rim_alpha=0.16, shadow=False)
    scene.text(x + size / 2, y + size / 2, code, size * 0.39, accent,
               weight="Bold", family="SFNSRounded", align="m", limit=size - 4)


def provider_switcher(scene, x, y, codes, selected, *, width, size=9.5, height=23):
    t = scene.theme
    prov = providers(t)
    gap, pad = 4, 5
    labels = [f"{code} {prov[code][2]}%" if code != "DS" else code for code in codes]
    widths = [scene.chip_width(label, size, pad=pad) for label in labels]
    spare = width - sum(widths) - gap * (len(codes) - 1)
    if spare < 0:
        raise ValueError("Provider switcher exceeds its layout width")
    for code, label, minimum in zip(codes, labels, widths):
        accent = prov[code][1]
        item_width = minimum + spare / len(codes)
        scene.chip(x, y, label, size=size, pad=pad, height=height, width=item_width,
                   tint=accent if code == selected else None,
                   color=accent if code == selected else t.muted)
        x += item_width + gap


def gemini_windows(t: Theme):
    return (
        ("Pro", 76, "gemini-3.1-pro", "Resets in 14h 40m", "Pace: Headroom", (0.58, t.pace_good)),
        ("Flash", 89, "gemini-3.1-flash", "Resets in 14h 40m", "", None),
        ("Flash Lite", 96, "gemini-2.5-flash-lite", "Resets in 14h 40m", "", None),
    )


def claude_windows(t: Theme):
    return (
        ("Session (5h)", 22, "", "Resets in 1h 12m", "Pace: Ahead", (0.46, t.red)),
        ("Weekly", 52, "", "Resets in 3d 6h", "Pace: On track", (0.54, t.pace_good)),
        ("Opus", 38, "", "Resets in 3d 6h", "", None),
    )


def quota_lane(scene, x, y, width, accent, window, *, compact=False, show_model=True):
    t = scene.theme
    name, percent, model, reset, pace_label, pace = window
    value = f"{percent}% left"
    value_width = scene.measure(value, 10.5, "Semibold", "SFNSRounded")
    scene.text(x, y, name, 11, weight="Semibold", limit=width - value_width - 8)
    scene.text(x + width, y, value, 10.5, accent, weight="Semibold",
               family="SFNSRounded", align="r")
    if not compact and show_model and model:
        model_x = x + scene.measure(name, 11, "Semibold") + 6
        model_limit = x + width - value_width - 9 - model_x
        if scene.measure(model, 8.5, family="SFNSMono") > model_limit:
            scene.text(x, y + 13, model, 8.5, t.faint, family="SFNSMono", limit=width)
            y += 10
        else:
            scene.text(model_x, y, model, 8.5, t.faint, family="SFNSMono", limit=model_limit)
    progress_bar(scene, x, y + 10, width, percent, accent, height=4.5 if compact else 5, pace=pace)
    if reset:
        pace_width = scene.measure(pace_label, 9) + 8 if pace_label else 0
        scene.text(x, y + 24, reset, 9, t.muted, limit=width - pace_width)
        if pace_label:
            scene.text(x + width, y + 24, pace_label, 9,
                       t.amber if accent == t.amber and percent == 22 else t.pace_text_good, align="r")
    return 32 if compact else 40


def quota_card(scene, x, y, width, *, code="GE", windows=None, identity=True,
               compact=False, show_model=True, burn=True):
    t = scene.theme
    if windows is None:
        windows = gemini_windows(t)
    name, accent, _ = providers(t)[code]
    plan = "Google One AI Pro" if code == "GE" else "Max 5x"
    gap = 35 if compact else 46
    header = 48 if compact else 58
    footer = 24 if compact else 28
    inner, right = x + 11, x + width - 11
    badge = 25 if compact else 29
    title_x = inner + badge + 8
    toggle_width = scene.chip_width("Left", 9, pad=6)
    plan_x = title_x + scene.measure(name, 13, "Semibold") + 6
    plan_width = scene.chip_width(plan, 8.5, pad=5)
    inline_plan = plan_x + plan_width + 4 <= right - toggle_width
    if not inline_plan and identity and code == "GE":
        header += 11
    height = header + len(windows) * gap + footer
    scene.panel((x, y, x + width, y + height), 15 if compact else 17,
                blur_radius=15, tint=accent, tint_alpha=0.035, shadow=False)
    mark(scene, inner, y + 11, code, badge)
    scene.chip(right - toggle_width, y + 12, "Left", size=9, height=18, pad=6)
    scene.text(title_x, y + 17, name, 13, weight="Semibold")
    if inline_plan:
        scene.chip(plan_x, y + 9, plan, size=8.5, height=16, pad=5, color=accent, tint=accent)
        if identity and code == "GE":
            scene.text(title_x, y + 33, "dev@orbit-nomad.io · Operational", 9, t.muted,
                       limit=right - title_x)
    else:
        scene.chip(title_x, y + 27, plan, size=8.5, height=16, pad=5, color=accent, tint=accent)
        if identity and code == "GE":
            scene.text(inner, y + 48, "dev@orbit-nomad.io · Operational", 9, t.muted,
                       limit=right - inner)
    for index, window in enumerate(windows):
        quota_lane(scene, inner, y + header + index * gap, right - inner, accent,
                   window, compact=compact, show_model=show_model)
    if burn and code == "GE":
        scene.text(inner, y + height - 13, "1,650 tok/m", 9, t.muted, family="SFNSRounded")
    source_width = scene.chip_width("oauth-api", 8.5, 6, family="SFNSMono")
    scene.chip(right - source_width, y + height - 22, "oauth-api", size=8.5, height=17,
               pad=6, family="SFNSMono", color=t.muted)
    return height


APPROVAL = "Run backend integration suite"


def approval(scene, x, y, width, *, style):
    t = scene.theme
    full = style == "desktop"
    inline = style == "hud"
    height = 112 if full else 70 if inline else 66
    scene.panel((x, y, x + width, y + height), 16 if full else 13,
                tint=t.approval_tint, tint_alpha=t.approval_alpha, blur_radius=14, shadow=False)
    pad = 13 if full else 10
    left, right = x + pad, x + width - pad
    scene.icon("approval", left + 6, y + 17, 12, t.amber)
    badge_width = scene.chip_width("Codex", 9, pad=6)
    if full:
        scene.chip(right - badge_width, y + 9, "Codex", size=9, height=17,
                   pad=6, tint=t.green, color=t.green)
    scene.text(left + 15, y + 17, APPROVAL, 12.5 if full else 10.5,
               weight="Semibold", limit=right - left - 15 - (badge_width + 7 if full else 0))
    if full:
        scene.rect((left, y + 33, right, y + 62), 7, t.code_bg)
        scene.text(left + 9, y + 47, "npm run typecheck && npm test", 10.5,
                   family="SFNSMono", limit=right - left - 18)
    labels = [("Deny", t.red), ("Allow Once", t.green)]
    if full:
        labels.insert(1, ("Allow for Workspace", None))
    button_size = 10.5 if full else 9.5
    button_height = 24 if full else 22
    for label, tint in reversed(labels):
        button_width = scene.chip_width(label, button_size)
        right -= button_width
        is_allow = label == "Allow Once"
        text_color = t.prominent_text if is_allow else (t.deny_text if label == "Deny" else t.ink)
        scene.chip(right, y + height - button_height - 10, label, size=button_size,
                   height=button_height, tint=tint, prominent=is_allow, color=text_color)
        right -= 6


def notch(scene, cx, y, *, waiting):
    t = scene.theme
    scene.rect((cx - 76, y - 14, cx + 76, y + 13), 11, "#080A0F")
    if y == 14:
        scene.rect((cx - 76, 0, cx + 76, 11), 0, "#080A0F")
    scene.dot(cx + 1, y - 1, 2.2, "#141B28")
    scene.dot(cx + 1.4, y - 1.4, 0.7, "#2D3850")
    width = 230 if waiting else 188
    x = cx - width / 2
    scene.panel((x, y + 11, x + width, y + 42), 16,
                blur_radius=12, tint=t.notch_panel_tint, tint_alpha=t.notch_panel_alpha)
    for index, accent in enumerate((t.green, t.violet, t.amber, t.rose, t.blue)):
        scene.dot(x + 15 + 8 * index, y + 26.5, 2.35, accent)
    scene.text(x + 58, y + 26.5, "Quorum", 11.5, weight="Semibold")
    if waiting:
        scene.chip(x + 111, y + 17.5, "1 wait", size=9, height=18,
                   pad=6, tint=t.amber, color=t.amber)
    scene.text(x + width - 26, y + 26.5, "76% left", 10.5, t.green,
               weight="Semibold", family="SFNSRounded", align="r")
    scene.icon("chevron", x + width - 14, y + 27, 10, t.muted)


def desktop_menu(scene):
    t = scene.theme
    scene.panel((0, 0, 1200, 31), 0, blur_radius=16,
                tint=t.menubar_tint, tint_alpha=t.menubar_alpha,
                rim_alpha=t.menubar_rim, shadow=False)
    x = 34
    for label in ("", "Quorum Studio", "File", "Edit", "Workflow", "Window"):
        size = 16 if label == "" else 11.5
        weight = "Bold" if label == "Quorum Studio" else "Regular"
        scene.text(x, 15, label, size, weight=weight)
        x += scene.measure(label, size, weight) + 19
    for x, icon_name in ((1008, "quorum"), (1035, "wifi"), (1063, "controls")):
        scene.icon(icon_name, x, 15, 13)
    scene.text(1166, 15, "Sat 12:05", 11.5, align="r")
    notch(scene, 600, 14, waiting=True)


def sidebar(scene):
    t = scene.theme
    prov = providers(t)
    scene.panel((54, 125, 222, 641), 17, tint=t.sidebar_tint, tint_alpha=t.sidebar_alpha,
                blur_radius=19, shadow=False)
    scene.chip(64, 139, "MacBook Pro · Loopback", size=9, height=22, pad=6, dot=t.green)
    scene.icon_button(191, 139, "refresh", size=22)
    scene.text(66, 184, "SERIAL · SHARED WORKSPACE", 8.75, t.muted,
               weight="Semibold", limit=143)
    scene.rect((62, 198, 214, 247), 10, t.sidebar_sel)
    scene.text(71, 211, "Build Multi-Agent MCP Server", 11.5, weight="Semibold",
               limit=136, truncate=True)
    scene.chip(70, 222, "Waiting", size=8.5, height=17, pad=6, tint=t.amber, color=t.amber)
    scene.text(123, 230.5, "4/7", 9, t.muted, family="SFNSMono")
    scene.text(202, 230.5, "main", 9, t.muted, family="SFNSMono", align="r")
    scene.text(71, 263, "Sparse Attention Ablation", 11.5, weight="Semibold",
               limit=136, truncate=True)
    scene.chip(70, 275, "Working", size=8.5, height=17, pad=6, tint=t.green, color=t.green)
    scene.text(128, 283.5, "5/7", 9, t.muted, family="SFNSMono")
    scene.text(66, 317, "WORKSPACES", 8.75, t.muted, weight="Semibold")
    for y, name, branch, icon in (
        (341, "quorum-studio", "main", "folder"),
        (380, "quorum-studio · frontend", "worktree", "branch"),
    ):
        scene.icon(icon, 74, y + 3, 12, t.blue)
        scene.text(86, y, name, 10.5, weight="Semibold", limit=124)
        scene.text(86, y + 13, branch, 9, t.faint, family="SFNSMono")
    scene.icon("lock", 202, 346, 10, t.amber)

    scene.panel((62, 430, 214, 632), 14, blur_radius=12, shadow=False)
    scene.icon("gauge", 77, 446, 11, t.muted)
    scene.text(87, 446, "Multi-AI Quotas", 10.5, weight="Semibold", limit=85)
    scene.chip(176, 437, "Left", size=8.5, height=18, pad=6)
    for index, (code, pace) in enumerate(zip(
        ("CX", "GE", "CL", "AG", "DS"),
        ((0.52, t.pace_good), (0.58, t.pace_good),
         (0.46, t.red), (0.50, t.pace_good), None),
    )):
        name, accent, percent = prov[code]
        y = 467 + 32.5 * index
        mark(scene, 71, y - 7, code, 15)
        value = "¥128.40" if code == "DS" else f"{percent}% left"
        value_width = scene.measure(value, 9.5, "Semibold", "SFNSRounded")
        scene.text(92, y, name, 10, weight="Semibold", limit=108 - value_width - 4)
        scene.text(202, y, value, 9.5, accent, weight="Semibold",
                   family="SFNSRounded", align="r")
        progress_bar(scene, 91, y + 10, 110, percent, accent, height=4, pace=pace)


def toolbar(scene):
    t = scene.theme
    for index, color in enumerate(("#FF5F57", "#FEBC2E", "#28C840")):
        scene.dot(63 + index * 17, 103, 5.4, color)
    scene.text(115, 103, "Quorum Studio", 12.5, weight="Bold")
    segmented(scene, 245, 90.5, 178, ("Single", "Serial", "Parallel"), "Serial")
    scene.chip(596, 90.5, "Search…", width=116, height=25, size=10.5, icon="search",
               color=t.muted)
    scene.panel((722, 90.5, 905, 115.5), 12.5, blur_radius=10, shadow=False)
    scene.icon("plus", 736, 103, 13)
    for x, label, icon_name in ((751, "Pipeline", "pipeline"), (810, "Quotas", "gauge"),
                                 (865, "HUD", "hud")):
        scene.icon(icon_name, x + 5, 103, 10)
        scene.text(x + 13, 103, label, 9.5, t.muted, weight="Semibold")
    scene.icon_button(914, 90.5, "inspector")


def pipeline(scene, left, y, width):
    t = scene.theme
    nodes = (
        ("Gemini · Plan A", "", t.green),
        ("Claude · Plan B", "", t.green),
        ("Cross-Debate", "", t.green),
        ("Codex", "Loop 2/3", t.amber),
        ("Antigravity", "", t.faint),
        ("Accept", "", t.faint),
    )
    font_size, arrow_space = 8.75, 8
    widths = [scene.measure(name, font_size, "Semibold") + 18 for name, _, _ in nodes]
    deepseek_width = scene.measure("DeepSeek", font_size, "Semibold")
    widths[3] += 13 + deepseek_width
    spare = width - sum(widths) - arrow_space * (len(nodes) - 1)
    if spare < 0:
        raise ValueError("Pipeline nodes exceed the stage width")
    x = left
    for index, ((name, detail, color), minimum) in enumerate(zip(nodes, widths)):
        item_width = minimum + spare / len(nodes)
        scene.panel((x, y, x + item_width, y + 34), 10, blur_radius=8,
                    tint=t.amber if detail else None, tint_alpha=0.17, shadow=False)
        scene.dot(x + 8, y + 17, 2.25, color)
        scene.text(x + 14, y + (12 if detail else 17), name, font_size,
                   weight="Semibold", limit=item_width - 17)
        if detail:
            swap_x = x + 14 + scene.measure(name, font_size, "Semibold")
            scene.icon("swap", swap_x + 6.5, y + 12, 8.5, t.amber)
            scene.text(swap_x + 13, y + 12, "DeepSeek", font_size, weight="Semibold",
                       limit=x + item_width - swap_x - 16)
            scene.text(x + 14, y + 24, detail, 8.5, t.amber, family="SFNSRounded")
        x += item_width
        if index < len(nodes) - 1:
            scene.icon("arrow", x + arrow_space / 2, y + 17, 6.5, t.faint)
            x += arrow_space


def workbench(scene):
    t = scene.theme
    scene.panel((43, 75, 955, 654), 22, blur_radius=23,
                tint=t.workbench_tint, tint_alpha=t.workbench_alpha)
    content = wallpaper(902, 568, window=True, is_light=t.is_light)
    mask = Image.new("L", content.size)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, content.width - 1, content.height - 1),
                                           px(19), fill=226 if t.is_light else 218)
    scene.canvas.paste(content, pixels((48, 80)), mask)
    toolbar(scene)
    sidebar(scene)
    left, right = 237, 732
    x = left
    for value, icon_name, tint, color, family in (
        ("quorum-studio", "folder", None, t.ink, "SFNS"),
        ("Write Lock: Codex", "lock", t.amber, t.amber, "SFNS"),
        ("ckpt_01J_pre", "flag", None, t.muted, "SFNSMono"),
    ):
        x += scene.chip(x, 138, value, icon=icon_name, tint=tint, color=color,
                        family=family, size=10) + 6
    pause_width = scene.chip_width("Pause", icon="pause")
    scene.chip(right - pause_width, 138, "Pause", icon="pause")
    pipeline(scene, left, 175, right - left)

    messages = (
        (230, 84, "You", t.blue, "12:03",
         "Run the default six-agent pipeline to build the workspace write-lock and CodexBar quota engine."),
        (326, 104, "Codex · gpt-6.2-sol", t.green, "12:05",
         "DeepSeek flagged a lock-release edge case on abort in iteration 1. Patched core/src/workspace/lock.ts and ready to verify the integration suite."),
    )
    for y, height, author, accent, timestamp, copy in messages:
        scene.rect((left, y, right, y + height), 13, t.msg_bg, t.msg_border, 0.5)
        if author == "You":
            scene.icon("person", left + 18, y + 17, 13, accent)
        else:
            mark(scene, left + 11, y + 9, "CX", 15)
        scene.text(left + 32, y + 17, author, 11, accent, weight="Semibold")
        scene.text(right - 13, y + 17, timestamp, 9.5, t.faint,
                   family="SFNSRounded", align="r")
        scene.paragraph(left + 13, y + 40, copy, 13, right - left - 26, 19)

    approval(scene, left, 471, right - left, style="desktop")
    scene.panel((left, 591, right, 638), 23.5, blur_radius=14, shadow=False)
    agent_width = scene.chip(left + 8, 602, "Codex ▾", tint=t.green, color=t.codex_chip_text, height=25)
    scene.text(left + agent_width + 20, 614.5,
               "Send instruction, research question, or @agent steer…", 11.5, t.muted,
               limit=right - left - agent_width - 65)
    scene.icon_button(right - 36, 600, "send", size=29, tint=t.send_tint, prominent=True)

    scene.line(((744, 129), (744, 638)), t.divider, 0.5)
    segmented(scene, 754, 138, 188, ("Tasks", "Quotas", "Changes", "Term"), "Quotas", size=9.5)
    provider_switcher(scene, 754, 175, ("CX", "GE", "CL", "AG"), "GE",
                      width=188, size=9, height=22)
    quota_card(scene, 751, 209, 194)


def phone(scene):
    t = scene.theme
    x, y, right, bottom = 947, 192, 1170, 679
    btn_color = "#AEB6C2" if t.is_light else "#65707C"
    scene.rect((x - 2, y + 83, x + 2, y + 104), 1.5, btn_color)
    scene.rect((x - 2, y + 114, x + 2, y + 144), 1.5, btn_color)
    scene.rect((x - 2, y + 150, x + 2, y + 180), 1.5, btn_color)
    scene.rect((right - 2, y + 130, right + 2, y + 167), 1.5, btn_color)
    scene.panel((x, y, right, bottom), 35, tint=t.phone_rim_tint, tint_alpha=0.81,
                rim_alpha=0.56, blur_radius=12)
    scene.rect((x + 2, y + 2, right - 2, bottom - 2), 33.5, t.phone_outer, t.phone_outer_stroke, 0.5)
    scene.rect((x + 4, y + 4, right - 4, bottom - 4), 31.5, t.phone_bezel)
    screen = wallpaper(right - x - 13, bottom - y - 13, window=True, is_light=t.is_light)
    mask = Image.new("L", screen.size)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, screen.width - 1, screen.height - 1),
                                           px(29), fill=255)
    scene.canvas.paste(screen, pixels((x + 6.5, y + 6.5)), mask)
    cx = (x + right) / 2
    scene.rect((cx - 30, y + 13, cx + 30, y + 30), 8.5, "#050609")
    scene.dot(cx + 23.5, y + 21.5, 2, "#121827")
    scene.dot(cx + 24, y + 21, 0.65, "#384666")
    scene.text(x + 27, y + 22, "9:41", 10.5, weight="Semibold", family="SFNSRounded")
    for offset, name, size in ((55, "signal", 11), (40, "wifi", 11), (23, "battery", 14)):
        scene.icon(name, right - offset, y + 22, size)

    left, edge = x + 17, right - 17
    width = edge - left
    scene.text(left, 248, "Pulse", 27, weight="Bold")
    scene.icon_button(edge - 25, 236, "refresh", size=25)
    scene.chip(left, 272, "MacBook Pro · Tailscale", size=10, dot=t.green, width=width,
               height=25, pad=10)
    scene.icon("approval", left + 6, 314, 12, t.amber)
    scene.text(left + 16, 314, "Waiting for Approval", 12, weight="Semibold")
    approval(scene, left, 328, width, style="phone")
    scene.text(left, 410, "Multi-AI Quotas", 13, weight="Bold")
    provider_switcher(scene, left, 421, ("GE", "CX", "CL"), "GE",
                      width=width, size=9.5, height=21)
    quota_card(scene, left, 450, width, windows=gemini_windows(t)[:2], compact=True,
               identity=False, burn=False)

    scene.panel((left - 3, 597, edge + 3, 622), 12.5, blur_radius=9,
                tint=t.phone_accessory_tint, tint_alpha=t.phone_accessory_alpha, shadow=False)
    scene.icon("approval", left + 7, 609.5, 10, t.amber)
    scene.text(left + 16, 609.5, APPROVAL, 9, weight="Semibold", limit=width - 51)
    scene.text(edge - 4, 609.5, "Review", 9, t.blue, weight="Bold", align="r")
    tab_x, tab_right = left - 3, edge + 3
    scene.panel((tab_x, 627, tab_right, 662), 17.5, blur_radius=11,
                tint=t.phone_tab_tint, tint_alpha=t.phone_tab_alpha)
    step = (tab_right - tab_x - 6) / 4
    scene.panel((tab_x + 3, 630, tab_x + step + 3, 659), 14.5,
                tint=t.blue, tint_alpha=0.18, blur_radius=5, shadow=False)
    for index, (label, icon_name) in enumerate((
        ("Pulse", "pulse"), ("Quotas", "gauge"), ("Sessions", "sessions"), ("Pipelines", "pipeline"),
    )):
        mid = tab_x + 3 + step * (index + 0.5)
        color = t.phone_tab_active_text if index == 0 else t.ink
        scene.icon(icon_name, mid, 640, 13, color)
        scene.text(mid, 652, label, 7.5, color, weight="Semibold", align="m", limit=step - 2)
        if index == 0:
            scene.dot(mid + 10, 634, 4, "#C84C58")
            scene.text(mid + 10, 634, "1", 5.5, "#FFFFFF", weight="Bold", align="m")
    scene.rect((cx - 29, 668, cx + 29, 670.5), 1.25, t.phone_home_bar)


def watch(scene):
    """Apple Watch stays true to OLED dark watchOS hardware even beside Light macOS/iOS."""
    t = scene.theme
    x, y, right, bottom = 808, 542, 920, 676
    mid = (x + right) / 2
    crown_fill = "#C5CAD2" if t.is_light else "#7A7779"
    case_tint = "#D2D7E0" if t.is_light else "#777477"
    scene.rect((right - 1, y + 34, right + 5, y + 50), 2.5, crown_fill, "#B9B4B1", 0.5)
    for offset in (37, 40, 43, 46):
        scene.line(((right + 1, y + offset), (right + 4, y + offset)), "#57565B", 0.5)
    scene.rect((right - 1, y + 59, right + 2, y + 72), 1, "#55565D")
    scene.panel((x, y, right, bottom), 28, blur_radius=12, tint=case_tint,
                tint_alpha=0.72, rim_alpha=0.62)
    scene.rect((x + 2, y + 2, right - 2, bottom - 2), 26, "#292B32", "#909098", 0.5)
    scene.rect((x + 4, y + 4, right - 4, bottom - 4), 24, "#08090C")
    scene.text(right - 16, y + 16, "9:41", 8, "#99A9BF",
               weight="Semibold", family="SFNSRounded", align="r")
    scene.text(mid, y + 32, "Run backend tests", 9.5, "#F5F8FC", weight="Bold", align="m",
               limit=right - x - 17)
    for offset, label, icon_name, tint in (
        (43, "Allow", "check", DARK.green), (64, "Deny", "deny", None),
    ):
        chip_width = scene.chip_width(label, 8.5, pad=7, icon=icon_name)
        scene.chip(mid - chip_width / 2, y + offset, label, size=8.5, height=18,
                   pad=7, icon=icon_name, tint=tint, prominent=bool(tint),
                   color="#F5F8FC", force_dark=True)
    dark_prov = providers(DARK)
    for cx, code in ((mid - 18, "GE"), (mid + 18, "CX")):
        _, color, percent = dark_prov[code]
        cy = y + 105
        bounds = pixels((cx - 13, cy - 13, cx + 13, cy + 13))
        scene.draw.arc(bounds, 0, 360, fill="#28333D", width=px(2))
        scene.draw.arc(bounds, -90, -90 + percent * 3.6, fill=color, width=px(2))
        scene.text(cx, cy - 3, code, 6, color, weight="Bold", align="m")
        scene.text(cx, cy + 4, str(percent), 8, "#F5F8FC", weight="Semibold",
                   family="SFNSRounded", align="m")


def continuity(theme: Theme):
    scene = Scene(wallpaper(1200, 710, is_light=theme.is_light), theme)
    desktop_menu(scene)
    workbench(scene)
    phone(scene)
    watch(scene)
    return scene.canvas


def quota_popover(scene, x, y, width):
    t = scene.theme
    scene.panel((x + 29, y - 46, x + width - 29, y - 17), 10, blur_radius=12,
                tint=t.popover_bar_tint, tint_alpha=0.72 if t.is_light else 0.16)
    scene.text(x + 42, y - 31, "", 13)
    scene.text(x + 61, y - 31, "Quorum Studio", 10, weight="Semibold")
    anchor = x + width - 113
    scene.panel((anchor - 13, y - 43, anchor + 13, y - 20), 8, blur_radius=7,
                tint=t.blue, tint_alpha=0.43, shadow=False, prominent=t.is_light)
    scene.icon("quorum", anchor, y - 31, 12, "#FFFFFF" if t.is_light else t.ink)
    scene.icon("wifi", anchor + 24, y - 31, 12, t.muted)
    scene.text(x + width - 39, y - 31, "12:05", 9.5, t.muted, align="r")
    scene.draw.polygon([pixels((anchor - 9, y + 2)), pixels((anchor, y - 7)),
                        pixels((anchor + 9, y + 2))], fill=t.popover_arrow)
    height = 438
    scene.panel((x, y, x + width, y + height), 20, tint=t.popover_tint, tint_alpha=t.popover_alpha,
                blur_radius=24)
    left, right = x + 15, x + width - 15
    inner = right - left
    scene.text(left, y + 24, "Quorum Studio", 16, weight="Bold")
    scene.dot(left + 3, y + 42, 2.6, t.green)
    scene.text(left + 12, y + 42, "MacBook Pro · Loopback", 10.5, t.muted)
    scene.icon_button(right - 27, y + 16, "refresh", size=27)
    provider_switcher(scene, left, y + 58, ("CX", "GE", "CL", "AG", "DS"), "GE", width=inner)
    quota_card(scene, left, y + 91, inner, show_model=True)
    approval(scene, left, y + 324, inner, style="hud")
    scene.chip(left, y + 402, "HUD", icon="hud", height=24)
    scene.chip(left + 66, y + 402, "Workbench", icon="external", height=24,
               tint=t.blue, prominent=True)
    scene.icon_button(right - 24, y + 402, "power", size=24, color=t.muted)


def expanded_hud(scene, x, y, width):
    t = scene.theme
    cx = x + width / 2
    scene.panel((x + 47, y - 58, x + width - 47, y - 38), 8, tint=t.hud_top_tint,
                tint_alpha=0.72 if t.is_light else 0.55, blur_radius=12, shadow=False)
    notch(scene, cx, y - 48, waiting=False)
    scene.panel((x, y, x + width, y + 421), 23, tint=t.hud_panel_tint, tint_alpha=t.hud_panel_alpha,
                blur_radius=23)
    left, right = x + 15, x + width - 15
    inner = right - left
    for index, color in enumerate((t.green, t.violet, t.amber, t.rose, t.blue)):
        scene.dot(left + 3 + index * 8, y + 19, 2.2, color)
    scene.text(left + 48, y + 19, "Quorum", 11.5, weight="Semibold")
    waiting_width = scene.chip_width("1 wait", 9, pad=6)
    scene.chip(right - waiting_width - 21, y + 10, "1 wait", size=9, pad=6, height=18,
               tint=t.amber, color=t.amber)
    scene.icon("chevron", right - 5, y + 18, 10, t.muted)
    scene.line(((left, y + 35), (right, y + 35)), t.divider, 0.5)
    approval(scene, left, y + 44, inner, style="hud")
    provider_switcher(scene, left, y + 124, ("CX", "GE", "CL", "AG", "DS"), "CL", width=inner)
    quota_card(scene, left, y + 157, inner, code="CL", windows=claude_windows(t),
               identity=False, burn=False)
    scene.chip(left, y + 385, "Notch", icon="inspector", height=22, size=10)
    workbench_width = scene.chip_width("Workbench", 10, icon="external")
    scene.chip(right - workbench_width, y + 385, "Workbench", icon="external",
               height=22, size=10, tint=t.blue, prominent=True)


def matrix_card(scene, x, y, width, code, plan, rows, source, credits=None):
    t = scene.theme
    height = 104
    scene.panel((x, y, x + width, y + height), 16, tint=t.matrix_tint, tint_alpha=t.matrix_alpha,
                blur_radius=17)
    name, accent, _ = providers(t)[code]
    left, right = x + 13, x + width - 13
    mark(scene, left, y + 10, code, 23)
    scene.text(left + 31, y + 21, name, 12.5, weight="Semibold")
    plan_x = left + 38 + scene.measure(name, 12.5, "Semibold")
    scene.chip(plan_x, y + 13, plan, size=8.5, height=16, pad=6, tint=accent, color=accent)
    for index, (label, remaining) in enumerate(rows):
        lane_y = y + 43 + 22 * index
        quota_lane(scene, left, lane_y, right - left, accent,
                   (label, remaining, "", "", "", None), compact=True)
    if credits:
        scene.text(left, y + 92, credits, 9, t.muted, weight="Semibold", family="SFNSRounded")
    source_width = scene.chip_width(source, 8, pad=6, family="SFNSMono")
    scene.chip(right - source_width, y + 83, source, size=8, height=16, pad=6,
               family="SFNSMono", color=t.muted)


def provider_matrix(scene, x, y, width):
    t = scene.theme
    prov = providers(t)
    scene.text(x, y, "Multi-AI Providers", 15, weight="Bold")
    scene.text(x, y + 19, "GET /api/v1/quotas/providers", 9.5, t.muted, family="SFNSMono")
    matrix_card(scene, x, y + 34, width, "CX", "Plus",
                (("Session (5h)", 64), ("Weekly", 72)), "oauth-api", "42.5 cr")
    matrix_card(scene, x, y + 146, width, "AG", "Pro",
                (("Gemini 4 Neon", 58), ("Claude Pool", 81)), "local-probe")
    matrix_card(scene, x, y + 258, width, "CP", "Copilot Pro",
                (("Premium Requests", 69), ("Chat", 88)), "copilot-api")
    top = y + 370
    scene.panel((x, top, x + width, top + 71), 16, tint=t.matrix_tint, tint_alpha=t.matrix_alpha,
                blur_radius=17)
    scene.line(((x + width / 2, top + 10), (x + width / 2, top + 61)), t.divider, 0.5)
    for offset, code, balance, source in (
        (12, "DS", "¥128.40", "balance-api"),
        (width / 2 + 12, "OR", "$27.50", "openrouter-key"),
    ):
        left = x + offset
        name, accent, _ = prov[code]
        mark(scene, left, top + 11, code, 22)
        scene.text(left + 29, top + 21, name, 10.5, weight="Semibold")
        scene.text(left + 29, top + 37, balance, 11, accent,
                   weight="Semibold", family="SFNSRounded")
        scene.chip(left + 29, top + 48, source, size=8, height=15, pad=5,
                   family="SFNSMono", color=t.muted)


def quota_showcase(theme: Theme):
    scene = Scene(wallpaper(1100, 560, is_light=theme.is_light), theme)
    quota_popover(scene, 44, 85, 318)
    expanded_hud(scene, 391, 107, 318)
    provider_matrix(scene, 738, 70, 318)
    return scene.canvas


def main():
    ASSETS.mkdir(parents=True, exist_ok=True)
    for theme in (DARK, LIGHT):
        for stem, render, expected in (
            ("ui-showcase-liquid-glass", continuity, (2400, 1420)),
            ("quota-codexbar-showcase", quota_showcase, (2200, 1120)),
        ):
            image = render(theme)
            if image.size != expected:
                raise ValueError(f"{stem}-{theme.name} has dimensions {image.size}, expected {expected}")
            out_name = f"{stem}-{theme.name}.png"
            image.save(ASSETS / out_name, dpi=(144, 144), optimize=True)
            print(f"{out_name} — {image.width} × {image.height}")
            if theme is DARK:
                image.save(ASSETS / f"{stem}.png", dpi=(144, 144), optimize=True)


if __name__ == "__main__":
    main()
