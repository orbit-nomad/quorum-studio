"""Render Quorum Studio's documentation illustrations on macOS.

Run from the repository root:
    uv run --with pillow --with numpy python3 docs/diagrams/generate_ui_showcase.py

Layout coordinates are in points. All materials, icons and system text are
drawn directly at 2×, with no external assets or network access.
"""

from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image, ImageColor, ImageDraw, ImageFilter, ImageFont


SCALE = 2
ASSETS = Path(__file__).resolve().parents[1] / "assets"
FONTS = Path("/System/Library/Fonts")
INK = "#F5F8FC"
MUTED = "#99A9BF"
FAINT = "#8190A5"
GREEN = "#34D399"
VIOLET = "#9B87F5"
AMBER = "#F6B54E"
ROSE = "#FB7185"
BLUE = "#60A5FA"
RED = "#FF737A"

PROVIDERS = {
    "CX": ("Codex", GREEN, 64),
    "GE": ("Gemini", VIOLET, 76),
    "CL": ("Claude", AMBER, 22),
    "AG": ("Antigravity", ROSE, 58),
    "DS": ("DeepSeek", BLUE, 100),
    "CP": ("GitHub Copilot", "#38BDF8", 69),
    "OR": ("OpenRouter", "#818CF8", 100),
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
    rim_alpha=0.22, shadow=True,
):
    """Composite backdrop refraction, a soft lift and a specular inner rim."""
    left, top, right, bottom = pixels(box)
    width, height = right - left, bottom - top
    blur = px(blur_radius)
    # Sample beyond the mask to avoid repeating the panel's crop at its edge.
    pad = blur * 2
    sample_box = (max(0, left - pad), max(0, top - pad),
                  min(canvas.width, right + pad), min(canvas.height, bottom + pad))
    sample = canvas.crop(sample_box)
    sample_x, sample_y = left - sample_box[0], top - sample_box[1]
    material = sample.filter(ImageFilter.GaussianBlur(blur)).crop(
        (sample_x, sample_y, sample_x + width, sample_y + height)
    )
    if tint:
        material = Image.blend(material, Image.new("RGB", material.size, tint), tint_alpha)
    vertical = np.linspace(0, 1, height, dtype=np.float32)[:, None, None]
    sheen = 0.058 * np.exp(-vertical * 5) + 0.012 * vertical**5
    refracted = np.asarray(material, dtype=np.float32)
    material = Image.fromarray(
        (refracted * (1 - sheen) + 255 * sheen).astype(np.uint8)
    )
    mask = rounded_mask(width, height, px(radius))

    if shadow:
        for spread, offset, opacity in ((15, 8, 93), (4, 2, 72)):
            margin = px(spread * 3)
            shade = Image.new("L", (width + 2 * margin, height + 2 * margin))
            shade.paste(mask.point(lambda level: level * opacity // 255), (margin, margin))
            shade = shade.filter(ImageFilter.GaussianBlur(px(spread)))
            canvas.paste((0, 0, 0), (left - margin, top - margin + px(offset),
                                     right + margin, bottom + margin + px(offset)), shade)

    rim = rounded_mask(width, height, px(radius), stroke=True)
    light = rim_alpha * (0.37 + 0.63 * (1 - vertical[:, :, 0])**2)
    rim = Image.fromarray((np.asarray(rim) * light).astype(np.uint8))
    material.paste((255, 255, 255), (0, 0, width, height), rim)
    canvas.paste(material, (left, top), mask)


def wallpaper(width, height, *, window=False):
    x = np.linspace(0, 1, px(width), dtype=np.float32)[None, :]
    y = np.linspace(0, 1, px(height), dtype=np.float32)[:, None]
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
    return Image.fromarray(np.rint(field).astype(np.uint8))


class Scene:
    def __init__(self, canvas):
        self.canvas = canvas
        self.draw = ImageDraw.Draw(canvas)

    def measure(self, value, size, weight="Regular", family="SFNS"):
        left, _, right, _ = self.draw.textbbox((0, 0), value, font=font(size, weight, family))
        return (right - left) / SCALE

    def text(self, x, y, value, size, color=INK, *, weight="Regular",
             family="SFNS", align="l", limit=None, truncate=False):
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

    def panel(self, box, radius, **material):
        draw_liquid_glass_panel(self.canvas, box, radius, **material)

    def icon(self, name, x, y, size=14, color=INK):
        """Draw simple native-style symbols on a normalized 16 pt grid."""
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
             tint=None, color=INK, icon=None, dot=None, family="SFNS", prominent=False):
        width = width or self.chip_width(value, size, pad, icon, dot, family)
        self.panel((x, y, x + width, y + height), height / 2, blur_radius=7,
                   tint=tint, tint_alpha=0.51 if prominent else 0.13, shadow=False)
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

    def icon_button(self, x, y, name, *, size=25, tint=None, color=INK, prominent=False):
        self.panel((x, y, x + size, y + size), size / 2, blur_radius=7,
                   tint=tint, tint_alpha=0.57 if prominent else 0.15, shadow=False)
        self.icon(name, x + size / 2, y + size / 2, size * 0.52, color)


def segmented(scene, x, y, width, labels, selected, *, height=25, size=10.5):
    scene.panel((x, y, x + width, y + height), height / 2, blur_radius=9, shadow=False)
    step = width / len(labels)
    for index, label in enumerate(labels):
        left = x + index * step
        if label == selected:
            scene.panel((left + 2, y + 2, left + step - 2, y + height - 2),
                        height / 2 - 2, blur_radius=6, tint="#C3CCE2",
                        tint_alpha=0.17, shadow=False)
        scene.text(left + step / 2, y + height / 2, label, size,
                   INK if label == selected else MUTED, weight="Semibold",
                   align="m", limit=step - 5)


def progress_bar(scene, x, y, width, percent, color, *, height=5, pace=None):
    scene.rect((x, y, x + width, y + height), height / 2, "#303A4D")
    scene.rect((x, y, x + width * percent / 100, y + height), height / 2, color)
    if pace:
        fraction, pace_color = pace
        tick = x + width * fraction
        scene.rect((tick - 1.3, y - 1.2, tick + 1.3, y + height + 1.2), 1.1, "#17202B")
        scene.rect((tick - 0.55, y - 0.7, tick + 0.55, y + height + 0.7), 0.5, pace_color)


def mark(scene, x, y, code, size):
    _, accent, _ = PROVIDERS[code]
    scene.panel((x, y, x + size, y + size), size * 0.31,
                blur_radius=4, tint=accent, tint_alpha=0.19, rim_alpha=0.16, shadow=False)
    scene.text(x + size / 2, y + size / 2, code, size * 0.39, accent,
               weight="Bold", family="SFNSRounded", align="m", limit=size - 4)


def provider_switcher(scene, x, y, codes, selected, *, width, size=9.5, height=23):
    gap, pad = 4, 5
    labels = [f"{code} {PROVIDERS[code][2]}%" if code != "DS" else code for code in codes]
    widths = [scene.chip_width(label, size, pad=pad) for label in labels]
    spare = width - sum(widths) - gap * (len(codes) - 1)
    if spare < 0:
        raise ValueError("Provider switcher exceeds its layout width")
    for code, label, minimum in zip(codes, labels, widths):
        accent = PROVIDERS[code][1]
        item_width = minimum + spare / len(codes)
        scene.chip(x, y, label, size=size, pad=pad, height=height, width=item_width,
                   tint=accent if code == selected else None,
                   color=accent if code == selected else MUTED)
        x += item_width + gap


GEMINI = (
    ("Pro", 76, "gemini-3.1-pro", "Resets in 14h 40m", "Pace: Headroom", (0.58, "#BBF7D0")),
    ("Flash", 89, "gemini-3.1-flash", "Resets in 14h 40m", "", None),
    ("Flash Lite", 96, "gemini-2.5-flash-lite", "Resets in 14h 40m", "", None),
)
CLAUDE = (
    ("Session (5h)", 22, "", "Resets in 1h 12m", "Pace: Ahead", (0.46, RED)),
    ("Weekly", 52, "", "Resets in 3d 6h", "Pace: On track", (0.54, "#BBF7D0")),
    ("Opus", 38, "", "Resets in 3d 6h", "", None),
)


def quota_lane(scene, x, y, width, accent, window, *, compact=False, show_model=True):
    name, percent, model, reset, pace_label, pace = window
    value = f"{percent}% left"
    value_width = scene.measure(value, 10.5, "Semibold", "SFNSRounded")
    scene.text(x, y, name, 11, weight="Semibold", limit=width - value_width - 8)
    scene.text(x + width, y, value, 10.5, accent, weight="Semibold",
               family="SFNSRounded", align="r")
    if not compact and show_model and model:
        model_x = x + scene.measure(name, 11, "Semibold") + 6
        model_limit = x + width - value_width - 9 - model_x
        # Let the full identifier sit above the track when the inspector is narrow.
        if scene.measure(model, 8.5, family="SFNSMono") > model_limit:
            scene.text(x, y + 13, model, 8.5, FAINT, family="SFNSMono", limit=width)
            y += 10
        else:
            scene.text(model_x, y, model, 8.5, FAINT, family="SFNSMono", limit=model_limit)
    progress_bar(scene, x, y + 10, width, percent, accent, height=4.5 if compact else 5, pace=pace)
    if reset:
        pace_width = scene.measure(pace_label, 9) + 8 if pace_label else 0
        scene.text(x, y + 24, reset, 9, MUTED, limit=width - pace_width)
        if pace_label:
            scene.text(x + width, y + 24, pace_label, 9,
                       AMBER if accent == AMBER and percent == 22 else "#8CDDB6", align="r")
    return 32 if compact else 40


def quota_card(scene, x, y, width, *, code="GE", windows=GEMINI, identity=True,
               compact=False, show_model=True, burn=True):
    name, accent, _ = PROVIDERS[code]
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
            scene.text(title_x, y + 33, "dev@orbit-nomad.io · Operational", 9, MUTED,
                       limit=right - title_x)
    else:
        scene.chip(title_x, y + 27, plan, size=8.5, height=16, pad=5, color=accent, tint=accent)
        if identity and code == "GE":
            scene.text(inner, y + 48, "dev@orbit-nomad.io · Operational", 9, MUTED,
                       limit=right - inner)
    for index, window in enumerate(windows):
        quota_lane(scene, inner, y + header + index * gap, right - inner, accent,
                   window, compact=compact, show_model=show_model)
    if burn and code == "GE":
        scene.text(inner, y + height - 13, "1,650 tok/m", 9, MUTED, family="SFNSRounded")
    source_width = scene.chip_width("oauth-api", 8.5, 6, family="SFNSMono")
    scene.chip(right - source_width, y + height - 22, "oauth-api", size=8.5, height=17,
               pad=6, family="SFNSMono", color=MUTED)
    return height


APPROVAL = "Run backend integration suite"


def approval(scene, x, y, width, *, style):
    full = style == "desktop"
    inline = style == "hud"
    height = 112 if full else 70 if inline else 66
    scene.panel((x, y, x + width, y + height), 16 if full else 13,
                tint="#956021", tint_alpha=0.20, blur_radius=14, shadow=False)
    pad = 13 if full else 10
    left, right = x + pad, x + width - pad
    scene.icon("approval", left + 6, y + 17, 12, AMBER)
    badge_width = scene.chip_width("Codex", 9, pad=6)
    if full:
        scene.chip(right - badge_width, y + 9, "Codex", size=9, height=17,
                   pad=6, tint=GREEN, color=GREEN)
    scene.text(left + 15, y + 17, APPROVAL, 12.5 if full else 10.5,
               weight="Semibold", limit=right - left - 15 - (badge_width + 7 if full else 0))
    if full:
        scene.rect((left, y + 33, right, y + 62), 7, "#15191F")
        scene.text(left + 9, y + 47, "npm run typecheck && npm test", 10.5,
                   family="SFNSMono", limit=right - left - 18)
    labels = [("Deny", RED), ("Allow Once", GREEN)]
    if full:
        labels.insert(1, ("Allow for Workspace", None))
    button_size = 10.5 if full else 9.5
    button_height = 24 if full else 22
    for label, tint in reversed(labels):
        button_width = scene.chip_width(label, button_size)
        right -= button_width
        scene.chip(right, y + height - button_height - 10, label, size=button_size,
                   height=button_height, tint=tint, prominent=label == "Allow Once",
                   color="#FFD5D9" if label == "Deny" else INK)
        right -= 6


def notch(scene, cx, y, *, waiting):
    scene.rect((cx - 76, y - 14, cx + 76, y + 13), 11, "#080A0F")
    if y == 14:
        scene.rect((cx - 76, 0, cx + 76, 11), 0, "#080A0F")
    scene.dot(cx + 1, y - 1, 2.2, "#141B28")
    scene.dot(cx + 1.4, y - 1.4, 0.7, "#2D3850")
    width = 230 if waiting else 188
    x = cx - width / 2
    scene.panel((x, y + 11, x + width, y + 42), 16,
                blur_radius=12, tint="#131923", tint_alpha=0.43)
    for index, accent in enumerate((GREEN, VIOLET, AMBER, ROSE, BLUE)):
        scene.dot(x + 15 + 8 * index, y + 26.5, 2.35, accent)
    scene.text(x + 58, y + 26.5, "Quorum", 11.5, weight="Semibold")
    if waiting:
        scene.chip(x + 111, y + 17.5, "1 wait", size=9, height=18,
                   pad=6, tint=AMBER, color=AMBER)
    scene.text(x + width - 26, y + 26.5, "76% left", 10.5, GREEN,
               weight="Semibold", family="SFNSRounded", align="r")
    scene.icon("chevron", x + width - 14, y + 27, 10, MUTED)


def desktop_menu(scene):
    scene.panel((0, 0, 1200, 31), 0, blur_radius=16,
                tint="#263144", tint_alpha=0.29, rim_alpha=0.09, shadow=False)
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
    scene.panel((54, 125, 222, 641), 17, tint="#273752", tint_alpha=0.20,
                blur_radius=19, shadow=False)
    scene.chip(64, 139, "MacBook Pro · Loopback", size=9, height=22, pad=6, dot=GREEN)
    scene.icon_button(191, 139, "refresh", size=22)
    scene.text(66, 184, "SERIAL · SHARED WORKSPACE", 8.75, MUTED,
               weight="Semibold", limit=143)
    scene.rect((62, 198, 214, 247), 10, "#293C56")
    scene.text(71, 211, "Build Multi-Agent MCP Server", 11.5, weight="Semibold",
               limit=136, truncate=True)
    scene.chip(70, 222, "Waiting", size=8.5, height=17, pad=6, tint=AMBER, color=AMBER)
    scene.text(123, 230.5, "4/7", 9, MUTED, family="SFNSMono")
    scene.text(202, 230.5, "main", 9, MUTED, family="SFNSMono", align="r")
    scene.text(71, 263, "Sparse Attention Ablation", 11.5, weight="Semibold",
               limit=136, truncate=True)
    scene.chip(70, 275, "Working", size=8.5, height=17, pad=6, tint=GREEN, color=GREEN)
    scene.text(128, 283.5, "5/7", 9, MUTED, family="SFNSMono")
    scene.text(66, 317, "WORKSPACES", 8.75, MUTED, weight="Semibold")
    for y, name, branch, icon in (
        (341, "quorum-studio", "main", "folder"),
        (380, "quorum-studio · frontend", "worktree", "branch"),
    ):
        scene.icon(icon, 74, y + 3, 12, BLUE)
        scene.text(86, y, name, 10.5, weight="Semibold", limit=124)
        scene.text(86, y + 13, branch, 9, FAINT, family="SFNSMono")
    scene.icon("lock", 202, 346, 10, AMBER)

    scene.panel((62, 430, 214, 632), 14, blur_radius=12, shadow=False)
    scene.icon("gauge", 77, 446, 11, MUTED)
    scene.text(87, 446, "Multi-AI Quotas", 10.5, weight="Semibold", limit=85)
    scene.chip(176, 437, "Left", size=8.5, height=18, pad=6)
    for index, (code, pace) in enumerate(zip(
        ("CX", "GE", "CL", "AG", "DS"), ((0.52, "#BBF7D0"), (0.58, "#BBF7D0"),
        (0.46, RED), (0.50, "#BBF7D0"), None),
    )):
        name, accent, percent = PROVIDERS[code]
        y = 467 + 32.5 * index
        mark(scene, 71, y - 7, code, 15)
        value = "¥128.40" if code == "DS" else f"{percent}% left"
        value_width = scene.measure(value, 9.5, "Semibold", "SFNSRounded")
        scene.text(92, y, name, 10, weight="Semibold", limit=108 - value_width - 4)
        scene.text(202, y, value, 9.5, accent, weight="Semibold",
                   family="SFNSRounded", align="r")
        progress_bar(scene, 91, y + 10, 110, percent, accent, height=4, pace=pace)


def toolbar(scene):
    for index, color in enumerate(("#FF5F57", "#FEBC2E", "#28C840")):
        scene.dot(63 + index * 17, 103, 5.4, color)
    scene.text(115, 103, "Quorum Studio", 12.5, weight="Bold")
    segmented(scene, 245, 90.5, 178, ("Single", "Serial", "Parallel"), "Serial")
    scene.chip(596, 90.5, "Search…", width=116, height=25, size=10.5, icon="search",
               color=MUTED)
    scene.panel((722, 90.5, 905, 115.5), 12.5, blur_radius=10, shadow=False)
    scene.icon("plus", 736, 103, 13)
    for x, label, icon_name in ((751, "Pipeline", "pipeline"), (810, "Quotas", "gauge"),
                                 (865, "HUD", "hud")):
        scene.icon(icon_name, x + 5, 103, 10)
        scene.text(x + 13, 103, label, 9.5, MUTED, weight="Semibold")
    scene.icon_button(914, 90.5, "inspector")


def pipeline(scene, left, y, width):
    nodes = (
        ("Gemini · Plan A", "", GREEN),
        ("Claude · Plan B", "", GREEN),
        ("Cross-Debate", "", GREEN),
        ("Codex", "Loop 2/3", AMBER),
        ("Antigravity", "", FAINT),
        ("Accept", "", FAINT),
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
                    tint=AMBER if detail else None, tint_alpha=0.17, shadow=False)
        scene.dot(x + 8, y + 17, 2.25, color)
        scene.text(x + 14, y + (12 if detail else 17), name, font_size,
                   weight="Semibold", limit=item_width - 17)
        if detail:
            swap_x = x + 14 + scene.measure(name, font_size, "Semibold")
            scene.icon("swap", swap_x + 6.5, y + 12, 8.5, AMBER)
            scene.text(swap_x + 13, y + 12, "DeepSeek", font_size, weight="Semibold",
                       limit=x + item_width - swap_x - 16)
            scene.text(x + 14, y + 24, detail, 8.5, AMBER, family="SFNSRounded")
        x += item_width
        if index < len(nodes) - 1:
            scene.icon("arrow", x + arrow_space / 2, y + 17, 6.5, FAINT)
            x += arrow_space


def workbench(scene):
    scene.panel((43, 75, 955, 654), 22, blur_radius=23, tint="#0A0E15", tint_alpha=0.60)
    content = wallpaper(902, 568, window=True)
    mask = Image.new("L", content.size)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, content.width - 1, content.height - 1),
                                           px(19), fill=218)
    scene.canvas.paste(content, pixels((48, 80)), mask)
    toolbar(scene)
    sidebar(scene)
    left, right = 237, 732
    x = left
    for value, icon_name, tint, color, family in (
        ("quorum-studio", "folder", None, INK, "SFNS"),
        ("Write Lock: Codex", "lock", AMBER, AMBER, "SFNS"),
        ("ckpt_01J_pre", "flag", None, MUTED, "SFNSMono"),
    ):
        x += scene.chip(x, 138, value, icon=icon_name, tint=tint, color=color,
                        family=family, size=10) + 6
    pause_width = scene.chip_width("Pause", icon="pause")
    scene.chip(right - pause_width, 138, "Pause", icon="pause")
    pipeline(scene, left, 175, right - left)

    messages = (
        (230, 84, "You", BLUE, "12:03",
         "Run the default six-agent pipeline to build the workspace write-lock and CodexBar quota engine."),
        (326, 104, "Codex · gpt-6.2-sol", GREEN, "12:05",
         "DeepSeek flagged a lock-release edge case on abort in iteration 1. Patched core/src/workspace/lock.ts and ready to verify the integration suite."),
    )
    for y, height, author, accent, timestamp, copy in messages:
        scene.rect((left, y, right, y + height), 13, "#1A2331", "#293549", 0.5)
        if author == "You":
            scene.icon("person", left + 18, y + 17, 13, accent)
        else:
            mark(scene, left + 11, y + 9, "CX", 15)
        scene.text(left + 32, y + 17, author, 11, accent, weight="Semibold")
        scene.text(right - 13, y + 17, timestamp, 9.5, FAINT,
                   family="SFNSRounded", align="r")
        scene.paragraph(left + 13, y + 40, copy, 13, right - left - 26, 19)

    approval(scene, left, 471, right - left, style="desktop")
    scene.panel((left, 591, right, 638), 23.5, blur_radius=14, shadow=False)
    agent_width = scene.chip(left + 8, 602, "Codex ▾", tint=GREEN, color="#A3EBCD", height=25)
    scene.text(left + agent_width + 20, 614.5,
               "Send instruction, research question, or @agent steer…", 11.5, MUTED,
               limit=right - left - agent_width - 65)
    scene.icon_button(right - 36, 600, "send", size=29, tint="#327AF4", prominent=True)

    scene.line(((744, 129), (744, 638)), "#283242", 0.5)
    segmented(scene, 754, 138, 188, ("Tasks", "Quotas", "Changes", "Term"), "Quotas", size=9.5)
    provider_switcher(scene, 754, 175, ("CX", "GE", "CL", "AG"), "GE",
                      width=188, size=9, height=22)
    quota_card(scene, 751, 209, 194)


def phone(scene):
    x, y, right, bottom = 947, 192, 1170, 679
    # The side controls sit behind the titanium band and OLED border.
    scene.rect((x - 2, y + 83, x + 2, y + 104), 1.5, "#65707C")
    scene.rect((x - 2, y + 114, x + 2, y + 144), 1.5, "#65707C")
    scene.rect((x - 2, y + 150, x + 2, y + 180), 1.5, "#65707C")
    scene.rect((right - 2, y + 130, right + 2, y + 167), 1.5, "#55616C")
    scene.panel((x, y, right, bottom), 35, tint="#5C626C", tint_alpha=0.81,
                rim_alpha=0.56, blur_radius=12)
    scene.rect((x + 2, y + 2, right - 2, bottom - 2), 33.5, "#171C23", "#808994", 0.5)
    scene.rect((x + 4, y + 4, right - 4, bottom - 4), 31.5, "#07090D")
    screen = wallpaper(right - x - 13, bottom - y - 13, window=True)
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
    scene.chip(left, 272, "MacBook Pro · Tailscale", size=10, dot=GREEN, width=width,
               height=25, pad=10)
    scene.icon("approval", left + 6, 314, 12, AMBER)
    scene.text(left + 16, 314, "Waiting for Approval", 12, weight="Semibold")
    approval(scene, left, 328, width, style="phone")
    scene.text(left, 410, "Multi-AI Quotas", 13, weight="Bold")
    provider_switcher(scene, left, 421, ("GE", "CX", "CL"), "GE",
                      width=width, size=9.5, height=21)
    quota_card(scene, left, 450, width, windows=GEMINI[:2], compact=True,
               identity=False, burn=False)

    scene.panel((left - 3, 597, edge + 3, 622), 12.5, blur_radius=9,
                tint="#394C6A", tint_alpha=0.26, shadow=False)
    scene.icon("approval", left + 7, 609.5, 10, AMBER)
    scene.text(left + 16, 609.5, APPROVAL, 9, weight="Semibold", limit=width - 51)
    scene.text(edge - 4, 609.5, "Review", 9, BLUE, weight="Bold", align="r")
    tab_x, tab_right = left - 3, edge + 3
    scene.panel((tab_x, 627, tab_right, 662), 17.5, blur_radius=11,
                tint="#374661", tint_alpha=0.22)
    step = (tab_right - tab_x - 6) / 4
    scene.panel((tab_x + 3, 630, tab_x + step + 3, 659), 14.5,
                tint=BLUE, tint_alpha=0.18, blur_radius=5, shadow=False)
    for index, (label, icon_name) in enumerate((
        ("Pulse", "pulse"), ("Quotas", "gauge"), ("Sessions", "sessions"), ("Pipelines", "pipeline"),
    )):
        mid = tab_x + 3 + step * (index + 0.5)
        color = "#9CC8FF" if index == 0 else INK
        scene.icon(icon_name, mid, 640, 13, color)
        scene.text(mid, 652, label, 7.5, color, weight="Semibold", align="m", limit=step - 2)
        if index == 0:
            scene.dot(mid + 10, 634, 4, "#C84C58")
            scene.text(mid + 10, 634, "1", 5.5, weight="Bold", align="m")
    scene.rect((cx - 29, 668, cx + 29, 670.5), 1.25, "#D6DCE5")


def watch(scene):
    x, y, right, bottom = 808, 542, 920, 676
    mid = (x + right) / 2
    scene.rect((right - 1, y + 34, right + 5, y + 50), 2.5, "#7A7779", "#B9B4B1", 0.5)
    for offset in (37, 40, 43, 46):
        scene.line(((right + 1, y + offset), (right + 4, y + offset)), "#57565B", 0.5)
    scene.rect((right - 1, y + 59, right + 2, y + 72), 1, "#55565D")
    scene.panel((x, y, right, bottom), 28, blur_radius=12, tint="#777477",
                tint_alpha=0.69, rim_alpha=0.62)
    scene.rect((x + 2, y + 2, right - 2, bottom - 2), 26, "#292B32", "#909098", 0.5)
    scene.rect((x + 4, y + 4, right - 4, bottom - 4), 24, "#08090C")
    scene.text(right - 16, y + 16, "9:41", 8, MUTED,
               weight="Semibold", family="SFNSRounded", align="r")
    scene.text(mid, y + 32, "Run backend tests", 9.5, weight="Bold", align="m",
               limit=right - x - 17)
    for offset, label, icon_name, tint in (
        (43, "Allow", "check", GREEN), (64, "Deny", "deny", None),
    ):
        chip_width = scene.chip_width(label, 8.5, pad=7, icon=icon_name)
        scene.chip(mid - chip_width / 2, y + offset, label, size=8.5, height=18,
                   pad=7, icon=icon_name, tint=tint, prominent=bool(tint))
    for cx, code in ((mid - 18, "GE"), (mid + 18, "CX")):
        _, color, percent = PROVIDERS[code]
        cy = y + 105
        bounds = pixels((cx - 13, cy - 13, cx + 13, cy + 13))
        scene.draw.arc(bounds, 0, 360, fill="#28333D", width=px(2))
        scene.draw.arc(bounds, -90, -90 + percent * 3.6, fill=color, width=px(2))
        scene.text(cx, cy - 3, code, 6, color, weight="Bold", align="m")
        scene.text(cx, cy + 4, str(percent), 8, weight="Semibold",
                   family="SFNSRounded", align="m")


def continuity():
    scene = Scene(wallpaper(1200, 710))
    desktop_menu(scene)
    workbench(scene)
    phone(scene)
    watch(scene)
    return scene.canvas


def quota_popover(scene, x, y, width):
    scene.panel((x + 29, y - 46, x + width - 29, y - 17), 10, blur_radius=12,
                tint="#414D67", tint_alpha=0.16)
    scene.text(x + 42, y - 31, "", 13)
    scene.text(x + 61, y - 31, "Quorum Studio", 10, weight="Semibold")
    anchor = x + width - 113
    scene.panel((anchor - 13, y - 43, anchor + 13, y - 20), 8, blur_radius=7,
                tint=BLUE, tint_alpha=0.43, shadow=False)
    scene.icon("quorum", anchor, y - 31, 12)
    scene.icon("wifi", anchor + 24, y - 31, 12, MUTED)
    scene.text(x + width - 39, y - 31, "12:05", 9.5, MUTED, align="r")
    scene.draw.polygon([pixels((anchor - 9, y + 2)), pixels((anchor, y - 7)),
                        pixels((anchor + 9, y + 2))], fill="#3B4358")
    height = 438
    scene.panel((x, y, x + width, y + height), 20, tint="#111823", tint_alpha=0.51,
                blur_radius=24)
    left, right = x + 15, x + width - 15
    inner = right - left
    scene.text(left, y + 24, "Quorum Studio", 16, weight="Bold")
    scene.dot(left + 3, y + 42, 2.6, GREEN)
    scene.text(left + 12, y + 42, "MacBook Pro · Loopback", 10.5, MUTED)
    scene.icon_button(right - 27, y + 16, "refresh", size=27)
    provider_switcher(scene, left, y + 58, ("CX", "GE", "CL", "AG", "DS"), "GE", width=inner)
    quota_card(scene, left, y + 91, inner, show_model=True)
    approval(scene, left, y + 324, inner, style="hud")
    # The action cluster belongs to the popover, in its own bottom inset.
    scene.chip(left, y + 402, "HUD", icon="hud", height=24)
    scene.chip(left + 66, y + 402, "Workbench", icon="external", height=24,
               tint=BLUE, prominent=True)
    scene.icon_button(right - 24, y + 402, "power", size=24, color=MUTED)


def expanded_hud(scene, x, y, width):
    cx = x + width / 2
    scene.panel((x + 47, y - 58, x + width - 47, y - 38), 8, tint="#121A25",
                tint_alpha=0.55, blur_radius=12, shadow=False)
    notch(scene, cx, y - 48, waiting=False)
    scene.panel((x, y, x + width, y + 421), 23, tint="#111820", tint_alpha=0.46,
                blur_radius=23)
    left, right = x + 15, x + width - 15
    inner = right - left
    for index, color in enumerate((GREEN, VIOLET, AMBER, ROSE, BLUE)):
        scene.dot(left + 3 + index * 8, y + 19, 2.2, color)
    scene.text(left + 48, y + 19, "Quorum", 11.5, weight="Semibold")
    waiting_width = scene.chip_width("1 wait", 9, pad=6)
    scene.chip(right - waiting_width - 21, y + 10, "1 wait", size=9, pad=6, height=18,
               tint=AMBER, color=AMBER)
    scene.icon("chevron", right - 5, y + 18, 10, MUTED)
    scene.line(((left, y + 35), (right, y + 35)), "#3D4658", 0.5)
    approval(scene, left, y + 44, inner, style="hud")
    provider_switcher(scene, left, y + 124, ("CX", "GE", "CL", "AG", "DS"), "CL", width=inner)
    quota_card(scene, left, y + 157, inner, code="CL", windows=CLAUDE,
               identity=False, burn=False)
    scene.chip(left, y + 385, "Notch", icon="inspector", height=22, size=10)
    workbench_width = scene.chip_width("Workbench", 10, icon="external")
    scene.chip(right - workbench_width, y + 385, "Workbench", icon="external",
               height=22, size=10, tint=BLUE, prominent=True)


def matrix_card(scene, x, y, width, code, plan, rows, source, credits=None):
    height = 104
    scene.panel((x, y, x + width, y + height), 16, tint="#151D2E", tint_alpha=0.34,
                blur_radius=17)
    name, accent, _ = PROVIDERS[code]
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
        scene.text(left, y + 92, credits, 9, MUTED, weight="Semibold", family="SFNSRounded")
    source_width = scene.chip_width(source, 8, pad=6, family="SFNSMono")
    scene.chip(right - source_width, y + 83, source, size=8, height=16, pad=6,
               family="SFNSMono", color=MUTED)


def provider_matrix(scene, x, y, width):
    scene.text(x, y, "Multi-AI Providers", 15, weight="Bold")
    scene.text(x, y + 19, "GET /api/v1/quotas/providers", 9.5, MUTED, family="SFNSMono")
    matrix_card(scene, x, y + 34, width, "CX", "Plus",
                (("Session (5h)", 64), ("Weekly", 72)), "oauth-api", "42.5 cr")
    matrix_card(scene, x, y + 146, width, "AG", "Pro",
                (("Gemini 4 Neon", 58), ("Claude Pool", 81)), "local-probe")
    matrix_card(scene, x, y + 258, width, "CP", "Copilot Pro",
                (("Premium Requests", 69), ("Chat", 88)), "copilot-api")
    top = y + 370
    scene.panel((x, top, x + width, top + 71), 16, tint="#151D2E", tint_alpha=0.36,
                blur_radius=17)
    scene.line(((x + width / 2, top + 10), (x + width / 2, top + 61)), "#3E4A5D", 0.5)
    for offset, code, balance, source in (
        (12, "DS", "¥128.40", "balance-api"),
        (width / 2 + 12, "OR", "$27.50", "openrouter-key"),
    ):
        left = x + offset
        name, accent, _ = PROVIDERS[code]
        mark(scene, left, top + 11, code, 22)
        scene.text(left + 29, top + 21, name, 10.5, weight="Semibold")
        scene.text(left + 29, top + 37, balance, 11, accent,
                   weight="Semibold", family="SFNSRounded")
        scene.chip(left + 29, top + 48, source, size=8, height=15, pad=5,
                   family="SFNSMono", color=MUTED)


def quota_showcase():
    scene = Scene(wallpaper(1100, 560))
    quota_popover(scene, 44, 85, 318)
    expanded_hud(scene, 391, 107, 318)
    provider_matrix(scene, 738, 70, 318)
    return scene.canvas


def main():
    ASSETS.mkdir(parents=True, exist_ok=True)
    for name, render, expected in (
        ("ui-showcase-liquid-glass.png", continuity, (2400, 1420)),
        ("quota-codexbar-showcase.png", quota_showcase, (2200, 1120)),
    ):
        image = render()
        if image.size != expected:
            raise ValueError(f"{name} has dimensions {image.size}, expected {expected}")
        image.save(ASSETS / name, dpi=(144, 144), optimize=True)
        print(f"{name} — {image.width} × {image.height}")


if __name__ == "__main__":
    main()
