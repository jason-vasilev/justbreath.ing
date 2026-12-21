"""Build the "Swell" logo: wordmark, animated wordmark and icon.

The wordmark is "justbreathing" set in Nunito, the letters thin at
both ends and heavy in the middle: one breath across it. The dot of the "i"
is a separate circle. In the static logo it sits on the baseline to the
left of the "i", where it reads as the dot in justbreath.ing. In the
animated logo it shakes, falls off the "i", rests on the baseline, then
bounces back up onto the "i".

Run:  python3 -m venv .venv && .venv/bin/pip install fonttools
      .venv/bin/python scripts/build-logo.py

Nunito (SIL Open Font License) is downloaded on first run into
scripts/.cache/, which git ignores.
"""

import math
import pathlib
import urllib.request

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.recordingPen import RecordingPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "logo-options"
CACHE = pathlib.Path(__file__).resolve().parent / ".cache"
FONT_URL = "https://github.com/google/fonts/raw/main/ofl/nunito/Nunito%5Bwght%5D.ttf"

WORD = "justbreathing"
# Lightest weight at the ends, heaviest in the middle, like the bars of the
# icon. The range is wide so each letter is clearly heavier or lighter than
# the one next to it.
W_MIN, W_MAX = 200, 950
# Space each side of the dot when it rests on the baseline, in font units
DOT_SIDE = 42
# Room above the tallest letter for the dot's jump, in font units
HEADROOM = 110
PAD = 30


def font_path():
    CACHE.mkdir(exist_ok=True)
    path = CACHE / "Nunito.ttf"
    if not path.exists():
        urllib.request.urlretrieve(FONT_URL, path)
    return path


VF = TTFont(font_path())
_instances = {}


def instance(weight):
    weight = int(round(weight / 5) * 5)
    if weight not in _instances:
        _instances[weight] = instantiateVariableFont(VF, {"wght": weight}, inplace=False)
    return _instances[weight]


def glyph(font, ch):
    return font.getBestCmap()[ord(ch)]


def weight_at(k, n):
    # Rise and fall across the word in equal steps, like the icon's bars
    return W_MIN + (W_MAX - W_MIN) * (1 - abs(2 * (k + 0.5) / n - 1))


def dot_of_i(font):
    """Centre and radius of the dot of 'i', from its highest contour."""
    rec = RecordingPen()
    font.getGlyphSet()[glyph(font, "i")].draw(rec)
    contours, cur = [], []
    for op, args in rec.value:
        cur.append((op, args))
        if op in ("closePath", "endPath"):
            contours.append(cur)
            cur = []
    best = None
    for c in contours:
        pts = [p for _, args in c for p in args]
        ys = [p[1] for p in pts]
        if best is None or min(ys) > min(p[1] for p in best):
            best = pts
    xs = [p[0] for p in best]
    ys = [p[1] for p in best]
    return ((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2,
            ((max(xs) - min(xs)) + (max(ys) - min(ys))) / 4)


def layout():
    """Glyph paths in font units (y up), and the dot's two positions."""
    n = len(WORD)
    x = 0.0
    parts = []
    top, bottom = 0, 0
    dot = None
    for k, ch in enumerate(WORD):
        font = instance(weight_at(k, n))
        gs = font.getGlyphSet()
        if ch == "i":
            # Make room for the dot to rest on the baseline, like a full
            # stop: DOT_SIDE of clear space each side of it, counting the
            # side bearings of the letters around it
            cx, cy, r = dot_of_i(font)
            prev_name, prev_font, prev_x = parts[-1]
            pb = BoundsPen(prev_font.getGlyphSet())
            prev_font.getGlyphSet()[prev_name].draw(pb)
            ink_end = prev_x + pb.bounds[2]
            lsb = font["hmtx"]["dotlessi"][1]
            rest = (ink_end + DOT_SIDE + r, r - 3)  # on the baseline overshoot
            x = ink_end + 2 * (DOT_SIDE + r) - lsb
            on_i = (x + cx, cy)
            dot = {"r": r, "rest": rest, "on_i": on_i}
            name = "dotlessi"
        elif ch == "j":
            name = "uni0237"  # dotless j: the i keeps the only dot
        else:
            name = glyph(font, ch)
        b = BoundsPen(gs)
        gs[name].draw(b)
        top, bottom = max(top, b.bounds[3]), min(bottom, b.bounds[1])
        parts.append((name, font, x))
        x += font["hmtx"][name][0]
    return parts, x, top, bottom, dot


def svg_paths(parts, y0):
    d = []
    for name, font, x in parts:
        pen = SVGPathPen(font.getGlyphSet(), ntos=lambda v: f"{round(v)}")
        font.getGlyphSet()[name].draw(TransformPen(pen, (1, 0, 0, -1, x, y0)))
        d.append(pen.getCommands())
    return " ".join(d)


# ---- Dot animation -------------------------------------------------------

G = 5200  # gravity, font units per second squared


def flight(p0, p1, apex, ease=None):
    """Ballistic arc from p0 to p1 rising `apex` above the higher end.
    ease "out" moves sideways early (to leave the top of the i before
    dropping), "in" moves sideways late (to rise before crossing onto it).
    Returns (duration, position(t), vertical speed(t))."""
    (x0, y0), (x1, y1) = p0, p1
    peak = max(y0, y1) + apex
    vy = math.sqrt(2 * G * (peak - y0))
    t = (vy + math.sqrt(2 * G * (peak - y1))) / G
    def frac(s):
        u = s / t
        if ease == "out":
            return 1 - (1 - u) ** 3
        if ease == "in":
            return u ** 3
        return u

    return t, (lambda s: (x0 + (x1 - x0) * frac(s), y0 + vy * s - G * s * s / 2)), (lambda s: vy - G * s)


def simplify(frames, tol=1.5, stol=0.01):
    """Drop frames that the browser's straight-line blend between their
    neighbours already draws within tol font units (stol for scale)."""
    out = [frames[0]]
    i = 0
    while i < len(frames) - 1:
        j = i + 1
        # Reach as far ahead as every skipped frame still fits the line
        while j + 1 < len(frames):
            a, b = frames[i], frames[j + 1]
            ok = True
            for f in frames[i + 1:j + 1]:
                k = (f[0] - a[0]) / ((b[0] - a[0]) or 1)
                lerp = [a[n] + (b[n] - a[n]) * k for n in range(1, 5)]
                if (abs(lerp[0] - f[1]) > tol or abs(lerp[1] - f[2]) > tol
                        or abs(lerp[2] - f[3]) > stol or abs(lerp[3] - f[4]) > stol):
                    ok = False
                    break
            if not ok:
                break
            j += 1
        out.append(frames[j])
        i = j
    return out


class Timeline:
    def __init__(self, dot):
        self.dot = dot
        self.t = 0.0
        self.frames = []  # (time, x, y, sx, sy) in font units
        self.pos = dot["on_i"]
        self.add(self.pos)

    def add(self, p, sx=1.0, sy=1.0):
        self.frames.append((self.t, p[0], p[1], sx, sy))

    def wait(self, secs):
        self.t += secs
        self.add(self.pos)

    def squash(self, amount, secs=0.16):
        # Flatten on impact, then spring back
        start = self.t
        for frac, k in ((0.35, 1), (0.7, -0.35), (1, 0)):
            self.t = start + secs * frac
            sy = 1 - amount * k
            self.add(self.pos, 1 / sy, sy)

    def fly(self, to, apex, land=0.22, ease=None):
        dur, at, vy = flight(self.pos, to, apex, ease)
        vmax = abs(vy(0)) or 1
        steps = max(4, int(dur * 40))
        start = self.t
        for i in range(1, steps + 1):
            s = dur * i / steps
            self.t = start + s
            # Stretch a little along the motion while fast
            sy = 1 + 0.12 * min(1, abs(vy(s)) / vmax)
            self.add(at(s), 1 / sy, sy)
        self.pos = to
        self.add(to)
        if land:
            self.squash(land)

    def shake(self, secs=0.7, amp=9, hz=11):
        start = self.t
        steps = int(secs * 40)
        x, y = self.pos
        for i in range(1, steps + 1):
            s = secs * i / steps
            self.t = start + s
            fade = math.sin(math.pi * s / secs)
            self.add((x + amp * fade * math.sin(2 * math.pi * hz * s), y))

    def fall(self, apex=35, bounces=(60, 18)):
        rx, ry = self.dot["rest"]
        drift = 14 * len(bounces)
        self.fly((rx + drift, ry), apex, land=0.3, ease="out")
        for i, h in enumerate(bounces):
            self.fly((rx + drift * (len(bounces) - i - 1) / len(bounces), ry), h, land=0.18 * h / bounces[0])

    def hop(self, h):
        self.squash(0.18, 0.2)  # crouch before jumping
        self.fly(self.pos, h, land=0.15)

    def jump_up(self, apex=70):
        self.squash(0.25, 0.24)
        self.fly(self.dot["on_i"], apex, land=0.2, ease="in")

    def keyframes(self):
        total = self.t
        # Offsets from the dot's place on the "i", where the circle is drawn
        rx, ry = self.dot["on_i"]
        frames = simplify(self.frames)
        scaled = [abs(f[3] - 1) > 0.005 or abs(f[4] - 1) > 0.005 for f in frames]
        lines, last = [], None
        for i, (t, x, y, sx, sy) in enumerate(frames):
            pct = f"{100 * t / total:.3f}".rstrip("0").rstrip(".")
            if pct == last:
                continue
            last = pct
            # The translate and scale properties are keyed apart, so give
            # scale wherever it is or is next to a squashed frame
            tr = f"translate:{x - rx:.0f}px {-(y - ry):.0f}px".replace("-0px", "0").replace(" 0px", " 0")
            near = scaled[max(0, i - 1):i + 2]
            if any(near):
                tr += f";scale:{sx:.2f} {sy:.2f}".replace("0.", ".")
            lines.append(f"{pct}%{{{tr}}}")
        return total, "".join(lines)


def build_animation(dot):
    tl = Timeline(dot)
    # Two slightly different rounds in one loop, so it does not feel
    # mechanical. Long rests in both states.
    tl.wait(4)
    tl.shake()
    tl.fall()
    tl.wait(7)
    tl.hop(40)
    tl.wait(0.35)
    tl.hop(85)
    tl.jump_up()
    tl.wait(7)
    tl.shake(0.5, 7, 13)
    tl.wait(0.4)
    tl.shake(0.8)
    tl.fall(apex=50, bounces=(75, 25, 8))
    tl.wait(9)
    tl.hop(60)
    tl.wait(1.1)
    tl.jump_up(apex=95)
    tl.wait(3)
    return tl


def wordmark(animated):
    parts, width, top, bottom, dot = layout()
    y0 = top + HEADROOM  # baseline, in SVG units from the top
    h = y0 - bottom + PAD
    vb = f"{-PAD} 0 {width + 2 * PAD:.0f} {h:.0f}"
    # The moving dot is drawn on the "i", where the animation starts. Chrome
    # can skip painting a shape that a still animation has moved far from
    # where it is drawn.
    rx, ry = dot["on_i"] if animated else dot["rest"]
    cls = ' class="lo__d"' if animated else ""
    circle = f'<circle{cls} cx="{rx:.1f}" cy="{y0 - ry:.1f}" r="{dot["r"]:.1f}"/>'
    style = ""
    if animated:
        total, frames = build_animation(dot).keyframes()
        sx, sy = dot["rest"]
        style = (
            # The squash is taken from the bottom of the dot. A fixed origin,
            # not transform-box:fill-box, which made Chrome skip painting it.
            f"<style>.lo__d{{transform-origin:{rx:.0f}px {y0 - ry + dot['r']:.0f}px;"
            f"animation:lo-drop {total:.2f}s linear infinite}}"
            f"@keyframes lo-drop{{{frames}}}"
            # Without motion, show the dot as the full stop
            "@media (prefers-reduced-motion:reduce){.lo__d{animation:none;"
            f"translate:{sx - rx:.0f}px {-(sy - ry):.0f}px}}}}</style>"
        )
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" role="img" '
        f'aria-label="justbreath.ing" fill="currentColor">{style}'
        f'<path d="{svg_paths(parts, y0)}"/>{circle}</svg>'
    )


def icon(fill):
    # Five bars, tallest in the middle, with equal gaps between them
    widths = [2, 4, 7, 4, 2]
    heights = [16, 26, 38, 26, 16]
    gap = 4.5
    x = (64 - sum(widths) - gap * (len(widths) - 1)) / 2
    bars = []
    for w, hgt in zip(widths, heights):
        bars.append(f'<rect x="{x:g}" y="{(64 - hgt) / 2:g}" width="{w}" height="{hgt}" rx="{w / 2:g}" fill="#fff"/>')
        x += w + gap
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" '
        f'aria-label="justbreath.ing icon"><rect width="64" height="64" rx="15" fill="{fill}"/>'
        + "".join(bars) + "</svg>"
    )


def write_page_section(fill):
    """Replace section A of the logo options page with the current logo."""
    page = OUT / "index.html"
    html = page.read_text()
    still, ic = wordmark(False), icon(fill)
    # The moving logo as an image: inlined twice on this page, Chrome
    # sometimes skipped painting its dot. Inverted on the dark panel.
    moving = '<img src="a-swell-animated.svg" alt="justbreath.ing" style="width:100%{}">'

    def panel(cls):
        inv = ";filter:invert(.9)" if cls == "dark" else ""
        return (
            f'<div class="{cls}"><div class="big">{moving.format(inv)}</div>'
            f'<div class="row"><div class="sm">{still}</div>'
            f'<span class="i64">{ic}</span><span class="i32">{ic}</span>'
            f'<span class="i16">{ic}</span></div></div>'
        )

    section = (
        "<section><h2>A. Swell</h2><p>The letters go from thin to heavy and back "
        "to thin, like the bars of the icon: one breath across the word. The dot of the i falls off to "
        "become the dot in justbreath.ing, rests, then bounces back up. The big "
        "logo moves; the small one is the still version.</p>"
        f'<div class="pair">{panel("light")}{panel("dark")}</div></section>'
    )
    start = html.index("<section><h2>A. Swell")
    end = html.index("</section>", start) + len("</section>")
    page.write_text(html[:start] + section + html[end:])


if __name__ == "__main__":
    import sys

    fill = sys.argv[1] if len(sys.argv) > 1 else "#0364b4"
    (OUT / "a-swell.svg").write_text(wordmark(False))
    (OUT / "a-swell-animated.svg").write_text(wordmark(True))
    (OUT / "a-swell-icon.svg").write_text(icon(fill))
    write_page_section(fill)
    # The browser tab icon: the five bars
    (ROOT / "public" / "favicon.svg").write_text(icon(fill))
    # The app's header logo, inlined so it takes the text colour
    (ROOT / "assets").mkdir(exist_ok=True)
    (ROOT / "assets" / "logo.svg").write_text(wordmark(True))
    print("Wrote public/logo-options/a-swell.svg, a-swell-animated.svg, a-swell-icon.svg,")
    print("the logo-options page section, public/favicon.svg and assets/logo.svg")
