"""Draw the Festi mark (an f with its arm up, wearing a woven wristband) at every size we ship.

python scripts/make_icons.py  ->  apps/web/public, apps/site/public, apps/desktop/assets, apps/android
"""
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
DUSK = "#171a36"
CANVAS = "#f4f0ff"
THREADS = ("#ffb52e", "#ff5470", "#4cc9f0")  # marigold, flare, pool
INK = "#171a36"

# On a 32 grid. The f: up the stem, over the shoulder, hand in the air.
STEM = [((14.2, 27.2), (14.2, 22), (14.2, 17), (14.2, 13.2)),
        ((14.2, 13.2), (14.2, 8.0), (17.0, 5.4), (22.6, 5.6))]
STEM_W = 5.4
# The band: three threads that dip as they pass in front of the arm.
BAND = ((7.6, 14.2), (12.0, 15.7), (18.0, 15.7), (22.8, 14.2))
THREAD_W = 2.0


def bezier(p, n=120):
    for i in range(n + 1):
        t = i / n
        u = 1 - t
        yield tuple(u**3 * p[0][k] + 3 * u * u * t * p[1][k] + 3 * u * t * t * p[2][k] + t**3 * p[3][k] for k in (0, 1))


def draw(size: int, *, tile: str | None = "round", scale: float = 0.86, plain: bool | None = None, mono: bool = False) -> Image.Image:
    """tile: "round" (app icon), "full" (maskable) or None (transparent). plain: one solid band, for tiny sizes."""
    plain = size <= 24 if plain is None else plain
    s = size * 4 if size < 1024 else size * 2
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if tile == "full":
        d.rectangle((0, 0, s, s), fill=DUSK)
    elif tile:
        d.rounded_rectangle((0, 0, s - 1, s - 1), radius=int(s * 0.23), fill=DUSK)
    unit = s / 32 * scale
    ox, oy = s / 2 - 15.6 * unit, s / 2 - 16.2 * unit

    def stroke(curve, width, fill, dy=0.0):
        r = width / 2 * unit
        for x, y in bezier(curve, max(120, s // 6)):
            cx, cy = ox + x * unit, oy + (y + dy) * unit
            d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=fill)

    body = "#ffffff" if mono else CANVAS
    for part in STEM:
        stroke(part, STEM_W, body)
    if mono:  # Android tints it: cut the band out as a gap
        stroke(BAND, 6.4, (0, 0, 0, 0))
        stroke(BAND, 3.6, body)
    elif plain:
        stroke(BAND, 7.6, INK if tile else (0, 0, 0, 0), 0)
        stroke(BAND, 5.4, THREADS[0], 0)
    else:
        stroke(BAND, 8.6, INK if tile else (0, 0, 0, 0), 0)  # a breath of dusk between arm and band
        for i, colour in enumerate(THREADS):
            stroke(BAND, THREAD_W, colour, (i - 1) * 2.2)
    return img.resize((size, size), Image.LANCZOS)


def curve(p) -> str:
    return f"C{p[1][0]} {p[1][1]} {p[2][0]} {p[2][1]} {p[3][0]} {p[3][1]}"


def mark_svg() -> str:
    """The mark on its own, for inlining: the same shapes as draw()."""
    stem = f"M{STEM[0][0][0]} {STEM[0][0][1]}{''.join(curve(p) for p in STEM)}"
    out = [f'<path d="{stem}" stroke="{CANVAS}" stroke-width="{STEM_W}"/>',
           f'<path d="M{BAND[0][0]} {BAND[0][1]}{curve(BAND)}" stroke="{INK}" stroke-width="8.6"/>']
    for i, colour in enumerate(THREADS):
        dy = (i - 1) * 2.2
        q = [(x, round(y + dy, 2)) for x, y in BAND]
        out.append(f'<path d="M{q[0][0]} {q[0][1]}{curve(q)}" stroke="{colour}" stroke-width="{THREAD_W}"/>')
    return f'<g fill="none" stroke-linecap="round" stroke-linejoin="round">{"".join(out)}</g>'


def icon_svg() -> str:
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7.4" fill="{DUSK}"/>'
            f'<g transform="translate(2.58 2.07) scale(.86)">{mark_svg()}</g></svg>\n')


def save(img: Image.Image, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path)


def main() -> None:
    web = ROOT / "apps/web/public"
    for n in (192, 512):
        save(draw(n), web / f"icons/icon-{n}.png")
    save(draw(512, tile="full", scale=0.66), web / "icons/maskable-512.png")
    save(draw(180, tile="full", scale=0.8), web / "icons/apple-180.png")
    save(draw(96, tile=None, scale=0.95, mono=True), web / "icons/badge-96.png")
    (web / "icon.svg").write_text(icon_svg(), encoding="utf-8", newline="\n")

    site = ROOT / "apps/site/public"
    save(draw(180, tile="full", scale=0.8), site / "apple-touch-icon.png")
    save(draw(512), site / "icon-512.png")
    (site / "icon.svg").write_text(icon_svg(), encoding="utf-8", newline="\n")

    desk = ROOT / "apps/desktop/assets"
    save(draw(256), desk / "icon.png")
    save(draw(1024, scale=0.8), desk / "icon-512.png")
    ico = [16, 24, 32, 48, 64, 128, 256]
    draw(256).save(desk / "icon.ico", sizes=[(n, n) for n in ico], append_images=[draw(n) for n in ico[:-1]])
    # tray: no tile so it sits on the taskbar like other tray icons
    save(draw(32, tile=None, scale=1.08, plain=True), desk / "tray.png")
    save(draw(64, tile=None, scale=1.08, plain=True), desk / "tray@2x.png")
    for name, img in glyphs().items():  # taskbar thumbnail buttons
        save(img, desk / f"{name}.png")

    res = ROOT / "apps/android/app/src/main/res"
    for density, n in {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}.items():
        save(draw(n), res / f"mipmap-{density}/ic_launcher.png")
        save(draw(n * 9 // 4, tile=None, scale=0.5, plain=False), res / f"mipmap-{density}/ic_launcher_fg.png")
        save(draw(n * 9 // 4, tile=None, scale=0.5, mono=True), res / f"mipmap-{density}/ic_launcher_mono.png")
        save(draw(n // 2, tile=None, scale=0.95, mono=True), res / f"drawable-{density}/ic_note.png")
    print("icons written")
    print(mark_svg())


def glyphs(size: int = 32) -> dict[str, Image.Image]:
    s = size * 4
    white = (255, 255, 255, 255)
    out = {}
    for name in ("prev", "play", "pause", "next"):
        img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
        d = ImageDraw.Draw(img)
        m = s * 0.22
        if name == "play":
            d.polygon([(m * 1.25, m), (s - m, s / 2), (m * 1.25, s - m)], fill=white)
        elif name == "pause":
            w = s * 0.17
            d.rounded_rectangle((m, m, m + w, s - m), radius=w / 4, fill=white)
            d.rounded_rectangle((s - m - w, m, s - m, s - m), radius=w / 4, fill=white)
        else:
            bar = s * 0.09
            if name == "next":
                d.polygon([(m, m), (s - m - bar * 1.6, s / 2), (m, s - m)], fill=white)
                d.rectangle((s - m - bar, m, s - m, s - m), fill=white)
            else:
                d.polygon([(s - m, m), (m + bar * 1.6, s / 2), (s - m, s - m)], fill=white)
                d.rectangle((m, m, m + bar, s - m), fill=white)
        out[name] = img.resize((size, size), Image.LANCZOS)
    return out


if __name__ == "__main__":
    main()
