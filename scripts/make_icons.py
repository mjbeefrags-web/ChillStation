"""Draw the ChillStation icon (three amber rings on night violet) at every size we ship.

python scripts/make_icons.py  ->  apps/web/public/icons, apps/site/public, apps/desktop/assets
"""
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
NIGHT = (21, 19, 28, 255)
LAMP = (255, 180, 94, 255)
LAMP_SOFT = (255, 180, 94, 140)


def draw(size: int, *, background: bool = True, maskable: bool = False, scale: float = 1.0) -> Image.Image:
    s = size * 4  # supersample, then shrink for smooth edges
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if background:
        if maskable:
            d.rectangle((0, 0, s, s), fill=NIGHT)
        else:
            d.rounded_rectangle((0, 0, s - 1, s - 1), radius=int(s * 0.22), fill=NIGHT)
    c = s / 2
    unit = s / 32 * (0.62 if maskable else 0.78 if background else 1.0) * scale
    w = max(2, int(2.4 * unit))

    def ring(r: float, color, width: int | None = None):
        d.ellipse((c - r * unit, c - r * unit, c + r * unit, c + r * unit), outline=color, width=width or w)

    ring(13, LAMP)
    ring(7.5, LAMP_SOFT)
    r = 2.8 * unit
    d.ellipse((c - r, c - r, c + r, c + r), fill=LAMP)
    return img.resize((size, size), Image.LANCZOS)


def main() -> None:
    web = ROOT / "apps/web/public/icons"
    web.mkdir(parents=True, exist_ok=True)
    for n in (192, 512):
        draw(n).save(web / f"icon-{n}.png")
    draw(512, maskable=True).save(web / "maskable-512.png")

    site = ROOT / "apps/site/public"
    site.mkdir(parents=True, exist_ok=True)
    draw(180).save(site / "apple-touch-icon.png")
    draw(512).save(site / "icon-512.png")

    desk = ROOT / "apps/desktop/assets"
    desk.mkdir(parents=True, exist_ok=True)
    big = draw(256)
    big.save(desk / "icon.png")
    big.save(desk / "icon.ico", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    # tray: no background so it sits on the taskbar like other tray icons
    draw(32, background=False).save(desk / "tray.png")
    draw(64, background=False).save(desk / "tray@2x.png")
    for name, img in glyphs().items():  # taskbar thumbnail buttons
        img.save(desk / f"{name}.png")
    print("icons written")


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
