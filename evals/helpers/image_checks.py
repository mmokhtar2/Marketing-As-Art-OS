"""Image checks done in code: fetch, dimensions, palette coverage, overlay contrast."""
from __future__ import annotations
import io

import httpx
from PIL import Image

from .math_checks import contrast

SPECS = {"instagram_feed": (1080, 1350), "instagram_square": (1080, 1080), "story_cover": (1080, 1920),
         "youtube_thumbnail": (1280, 720)}


def fetch(url: str):
    """Return (status, content_type, PIL image or None)."""
    r = httpx.get(url, timeout=60, follow_redirects=True)
    ctype = r.headers.get("content-type", "")
    ok = r.status_code == 200 and ctype.startswith("image/")
    return r.status_code, ctype, (Image.open(io.BytesIO(r.content)).convert("RGB") if ok else None)


def _rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def palette_coverage(img: Image.Image, colours, tolerance=48) -> float:
    """Share of pixels within `tolerance` (RGB distance) of any brand colour."""
    small = img.resize((108, max(1, round(108 * img.height / img.width))))
    pal = [_rgb(c) for c in colours]
    px = list(small.getdata())
    near = sum(any(sum((a - b) ** 2 for a, b in zip(p, c)) ** 0.5 <= tolerance for c in pal) for p in px)
    return near / len(px)


def region_contrast(img: Image.Image, box, text_hex: str) -> float:
    """Contrast of the text colour against the average colour of its panel."""
    r, g, b = img.crop(box).resize((1, 1)).getpixel((0, 0))
    return contrast(text_hex, f"#{r:02x}{g:02x}{b:02x}")
