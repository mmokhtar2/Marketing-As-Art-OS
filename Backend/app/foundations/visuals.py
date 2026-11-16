"""Visuals for posts (PLAN.md W5, checks VG1-VG11).

Pipeline per asset, run as a background job:
  brief -> base image from the image model (told NOT to draw text or logos)
        -> composited BY CODE: brand palette treatment, headline + CTA on a
           contrast panel, logo in the safe zone
        -> stored at a stable URL, linked to its post id
Text is always rendered by code, so the exact intended string appears and
its contrast is known. Per-asset state is pending / ready / failed (+Retry);
a failed asset never blocks the post text and is never silently dropped.
"""
from __future__ import annotations

import base64
import io
import os
import re
import uuid
from typing import Any, Awaitable, Callable, Optional

import httpx
from PIL import Image, ImageDraw, ImageFont, ImageOps

# Current platform specs (px). Sources: Instagram feed 4:5 portrait 1080x1350,
# square 1080x1080, Stories/Reels 9:16 1080x1920; YouTube thumbnail 1280x720;
# Facebook feed image 1200x630; LinkedIn 1200x627; X 1600x900.
SPECS = {
    "instagram_feed": (1080, 1350), "instagram_square": (1080, 1080), "story_cover": (1080, 1920),
    "youtube_thumbnail": (1280, 720), "facebook_image": (1200, 630), "linkedin_image": (1200, 627),
    "x_image": (1600, 900),
}
PALETTE_TOLERANCE = 48
SAFE_MARGIN = 0.05
ASSET_TTL = 7 * 24 * 3600
OPTIONAL_VISUAL_PLATFORMS = {"LinkedIn", "X"}  # optional, default on (env VISUALS_OPTIONAL_DEFAULT=0 turns off)
NO_TEXT_RULE = ("No text, no letters, no numbers, no captions, no logos, no watermarks, no brand marks. "
                "No recognisable real person, no celebrity likeness, no third-party logos, no copyrighted characters.")


def spec_for(platform: str, fmt: str = "", index: int = 0) -> Optional[tuple[str, tuple[int, int]]]:
    fmt = (fmt or "").lower()
    if platform == "Instagram":
        if fmt in ("reel", "story"):
            return "story_cover", SPECS["story_cover"]
        return ("instagram_square", SPECS["instagram_square"]) if fmt == "carousel" else ("instagram_feed", SPECS["instagram_feed"])
    if platform == "TikTok":
        return "story_cover", SPECS["story_cover"]
    if platform == "YouTube":
        return "youtube_thumbnail", SPECS["youtube_thumbnail"]
    if platform == "Facebook":
        return "facebook_image", SPECS["facebook_image"]
    if platform in OPTIONAL_VISUAL_PLATFORMS and os.getenv("VISUALS_OPTIONAL_DEFAULT", "1") != "0":
        return ("linkedin_image", SPECS["linkedin_image"]) if platform == "LinkedIn" else ("x_image", SPECS["x_image"])
    return None


def palette_coverage_target() -> float:
    try:
        return max(0.0, min(1.0, float(os.getenv("VISUAL_PALETTE_COVERAGE", "0.40"))))
    except ValueError:
        return 0.40


# ───────────────────────── colour helpers ─────────────────────────
def _rgb(h: str) -> tuple[int, int, int]:
    h = h.strip().lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))  # type: ignore[return-value]


def _hex(c) -> str:
    return "#{:02X}{:02X}{:02X}".format(*c)


def _lum(c) -> float:
    lin = [v / 255 / 12.92 if v / 255 <= 0.03928 else ((v / 255 + 0.055) / 1.055) ** 2.4 for v in c]
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]


def contrast(a, b) -> float:
    la, lb = sorted((_lum(a), _lum(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


def palette_coverage(img: Image.Image, colours: list[str], tolerance: int = PALETTE_TOLERANCE) -> float:
    small = img.convert("RGB").resize((108, max(1, round(108 * img.height / img.width))))
    pal = [_rgb(c) for c in colours]
    px = list(small.getdata())
    near = sum(any(sum((a - b) ** 2 for a, b in zip(p, c)) ** 0.5 <= tolerance for c in pal) for p in px)
    return near / len(px)


def _brand_treatment(img: Image.Image, colours: list[str], strength: float) -> Image.Image:
    """Map the photo onto the brand palette: luminance picks a point on the
    gradient through the palette (dark to light), then each pixel is pulled
    `strength` of the way to its nearest palette colour."""
    pal = sorted((_rgb(c) for c in colours), key=_lum)
    if len(pal) == 1:
        pal = [pal[0], pal[0]]
    grey = ImageOps.grayscale(img)
    lut_r, lut_g, lut_b = [], [], []
    seg = len(pal) - 1
    for v in range(256):
        pos = v / 255 * seg
        i = min(int(pos), seg - 1)
        t = pos - i
        c = tuple(pal[i][k] + (pal[i + 1][k] - pal[i][k]) * t for k in range(3))
        nearest = min(pal, key=lambda p: sum((p[k] - c[k]) ** 2 for k in range(3)))
        c = tuple(round(c[k] + (nearest[k] - c[k]) * strength) for k in range(3))
        lut_r.append(c[0]); lut_g.append(c[1]); lut_b.append(c[2])
    return Image.merge("RGB", (grey.point(lut_r), grey.point(lut_g), grey.point(lut_b)))


def _font(size: int) -> ImageFont.FreeTypeFont:
    path = os.getenv("VISUAL_FONT_PATH", "")
    if path and os.path.exists(path):
        try:
            return ImageFont.truetype(path, size)
        except OSError:
            pass
    return ImageFont.load_default(size=size)


def _wrap(draw: ImageDraw.ImageDraw, text: str, font, max_width: int, max_lines: int) -> list[str]:
    lines, cur = [], ""
    for word in text.split():
        trial = f"{cur} {word}".strip()
        if draw.textlength(trial, font=font) <= max_width or not cur:
            cur = trial
        else:
            lines.append(cur)
            cur = word
    if cur:
        lines.append(cur)
    return lines[:max_lines]


def compose(base: Image.Image, size: tuple[int, int], colours: list[str], headline: str, cta: str,
            brand_name: str, logo: Optional[Image.Image] = None) -> tuple[Image.Image, dict]:
    """Returns (final image at exactly `size`, metadata). Pure and deterministic."""
    w, h = size
    colours = [c for c in colours if re.fullmatch(r"#?[0-9a-fA-F]{3}([0-9a-fA-F]{3})?", c.strip())] or ["#000000", "#FFFFFF"]
    img = ImageOps.fit(base.convert("RGB"), size, method=Image.LANCZOS)

    pal = sorted((_rgb(c) for c in colours), key=_lum)
    panel_colour, text_colour = pal[0], pal[-1]
    if contrast(panel_colour, text_colour) < 4.5:  # brand colours too close: fall back to black/white
        panel_colour, text_colour = ((0, 0, 0), (255, 255, 255)) if _lum(text_colour) > 0.4 else ((255, 255, 255), (0, 0, 0))

    target, strength = palette_coverage_target(), 0.7
    treated = _brand_treatment(img, colours, strength)
    while palette_coverage(treated, colours) < target + 0.05 and strength < 1.0:
        strength = min(1.0, strength + 0.1)
        treated = _brand_treatment(img, colours, strength)
    img = treated
    draw = ImageDraw.Draw(img)

    scale = w / 1080
    margin = round(SAFE_MARGIN * w)
    headline = re.sub(r"\s+", " ", headline or "").strip()
    cta = re.sub(r"\s+", " ", cta or "").strip()
    head_px, cta_px = max(28, round(64 * scale)), max(22, round(36 * scale))
    head_font, cta_font = _font(head_px), _font(cta_px)
    lines = _wrap(draw, headline, head_font, w - 2 * margin, 3)
    rendered_headline = " ".join(lines)
    line_h = round(head_px * 1.2)
    panel_h = margin + len(lines) * line_h + (round(cta_px * 1.9) if cta else 0) + margin
    panel_box = (0, h - panel_h, w, h)
    draw.rectangle(panel_box, fill=panel_colour)
    y = h - panel_h + margin // 2
    for line in lines:
        draw.text((margin, y), line, font=head_font, fill=text_colour)
        y += line_h
    if cta:
        draw.text((margin, y + round(cta_px * 0.35)), cta, font=cta_font, fill=text_colour)

    # logo in the safe zone (top-left). A text wordmark is used when no logo file exists.
    logo_h = round(72 * scale)
    if logo is not None:
        lg = logo.convert("RGBA")
        lg.thumbnail((round(w * 0.28), logo_h), Image.LANCZOS)
        box = (margin, margin, margin + lg.width, margin + lg.height)
        img.paste(lg, box[:2], lg)
        logo_meta = {"kind": "logo file", "box": list(box)}
    else:
        mark_font = _font(round(40 * scale))
        tw = round(draw.textlength(brand_name.upper(), font=mark_font))
        pad = round(14 * scale)
        box = (margin, margin, min(w - margin, margin + tw + 2 * pad), margin + logo_h)
        draw.rectangle(box, fill=panel_colour)
        draw.text((margin + pad, margin + (logo_h - round(40 * scale)) // 2 - round(4 * scale)), brand_name.upper(),
                  font=mark_font, fill=text_colour)
        logo_meta = {"kind": "wordmark (no logo file on the Brand Profile)", "box": list(box)}

    r, g, b = img.crop(panel_box).resize((1, 1)).getpixel((0, 0))
    meta = {
        "width": w, "height": h,
        "text_layer": {"rendered_by": "code", "headline": rendered_headline, "headline_complete": rendered_headline == headline,
                       "cta": cta, "headline_px": head_px, "panel_box": list(panel_box),
                       "text_colour": _hex(text_colour), "panel_colour": _hex(panel_colour),
                       "contrast_ratio": round(contrast(text_colour, (r, g, b)), 2)},
        "logo": logo_meta,
        "palette_coverage": round(palette_coverage(img, colours), 3),
        "palette_treatment_strength": round(strength, 2),
    }
    return img, meta


def visual_lab(meta: dict, brand_linked: bool) -> dict:
    """The Visual Lab's code checks applied to a generated visual (VG11)."""
    t = meta.get("text_layer") or {}
    m = SAFE_MARGIN * 0.8 * meta["width"]
    box = (meta.get("logo") or {}).get("box") or [0, 0, 0, 0]
    return {
        "brand_linked": bool(brand_linked),
        "cta_present": bool(t.get("cta")),
        "contrast_ok": (t.get("contrast_ratio") or 0) >= 4.5,
        "palette_ok": (meta.get("palette_coverage") or 0) >= palette_coverage_target(),
        "logo_in_safe_zone": box[0] >= m and box[1] >= m and box[2] <= meta["width"] - m and box[3] <= meta["height"] - m,
    }


def lab_passes(lab: dict) -> bool:
    return all(lab.get(k) for k in ("brand_linked", "cta_present", "contrast_ok", "palette_ok", "logo_in_safe_zone"))


def to_png(img: Image.Image) -> bytes:
    buf = io.BytesIO()
    img.save(buf, "PNG", optimize=True)
    return buf.getvalue()


# ───────────────────────── brief and storyboard ─────────────────────────
def image_prompt(post: dict, profile) -> str:
    theme = re.sub(r"[#@]\w+", "", str(post.get("title") or post.get("text") or ""))
    theme = re.sub("[🌀-🫿☀-➿]", "", theme)[:220].strip()  # no emoji in the image brief
    return (f"Photograph for a {profile.industry or 'brand'} social post. Theme: {theme}. "
            f"Subject matter: {profile.product[:160]}. Mood: {profile.tone or 'clean and modern'}. "
            f"Colour direction: {', '.join(profile.colours) or 'neutral'}; minimalist composition with clear space "
            f"in the lower third. Diverse, non-identifiable people shown from behind or mid-distance. {NO_TEXT_RULE}")


def headline_for(post: dict, profile) -> str:
    src = str(post.get("title") or post.get("hook") or post.get("text") or profile.slogan or profile.name)
    first = re.split(r"(?<=[.!?])\s", re.sub(r"[#@]\w+", "", src).strip())[0]
    words = first.split()
    return " ".join(words[:9]) if words else (profile.slogan or profile.name)


def storyboard(post: dict, profile) -> list[dict]:
    """Shot list for a Reel/Story (VG9). Frames are a shooting plan in words;
    no video and no key-frame images are generated."""
    cta = post.get("cta") or f"Discover {profile.name}"
    return [
        {"frame": 1, "seconds": "0-2", "shot": "Hook: tight shot of the product in use", "on_screen_text": headline_for(post, profile)},
        {"frame": 2, "seconds": "2-6", "shot": "Detail: close-up of the feature the post talks about", "on_screen_text": ""},
        {"frame": 3, "seconds": "6-10", "shot": "Payoff: the product in its real setting, full frame", "on_screen_text": ""},
        {"frame": 4, "seconds": "10-12", "shot": "End card with logo", "on_screen_text": cta},
    ]


# ───────────────────────── image providers ─────────────────────────
def image_generation_enabled() -> bool:
    """IMAGE_GENERATION_ENABLED, default OFF.

    Off means the product offers no generated visuals at all: posts carry no visual slot, no asset is
    created, no background job runs and no image provider is called, so no failed-asset error can appear.
    The pipeline below stays in place; set IMAGE_GENERATION_ENABLED=1 once an image provider works."""
    return os.getenv("IMAGE_GENERATION_ENABLED", "").strip().lower() in ("1", "true", "yes", "on")


class ImageProviderError(Exception):
    pass


def _nvidia_dims(w: int, h: int) -> tuple[int, int]:
    r = w / h
    for (cw, ch) in ((1024, 1024), (768, 1344), (1344, 768), (896, 1152), (1152, 896), (832, 1216), (1216, 832)):
        if abs(cw / ch - r) < 0.12:
            return cw, ch
    return (768, 1344) if r < 0.8 else (1344, 768) if r > 1.25 else (1024, 1024)


def image_providers() -> list[dict]:
    """Configured image providers, in order. Model ids come from env vars."""
    out = []
    model = os.getenv("IMAGE_MODEL_NVIDIA", "black-forest-labs/flux.1-dev")
    for label, key in (("nvidia", os.getenv("NVIDIA_API_KEY")), ("nvidia-2", os.getenv("NVIDIA_API_KEY_2"))):
        if key:
            out.append({"name": label, "kind": "nvidia", "model": model, "key": key})
    if os.getenv("HUGGINGFACE_TOKEN"):
        out.append({"name": "huggingface", "kind": "hf", "key": os.getenv("HUGGINGFACE_TOKEN"),
                    "model": os.getenv("IMAGE_MODEL_HF", "black-forest-labs/FLUX.1-schnell")})
    return out


async def _call_provider(p: dict, prompt: str, w: int, h: int, timeout: float) -> bytes:
    async with httpx.AsyncClient(timeout=timeout) as client:
        if p["kind"] == "nvidia":
            gw, gh = _nvidia_dims(w, h)
            r = await client.post(f"https://ai.api.nvidia.com/v1/genai/{p['model']}",
                                  headers={"Authorization": f"Bearer {p['key']}", "Accept": "application/json"},
                                  json={"prompt": prompt, "mode": "base", "width": gw, "height": gh,
                                        "steps": 30, "cfg_scale": 3.5, "seed": 0})
            if r.status_code != 200:
                raise ImageProviderError(f"{p['name']} HTTP {r.status_code}")
            art = (r.json().get("artifacts") or [{}])[0].get("base64")
            if not art:
                raise ImageProviderError(f"{p['name']} returned no image")
            return base64.b64decode(art)
        r = await client.post(f"https://api-inference.huggingface.co/models/{p['model']}",
                              headers={"Authorization": f"Bearer {p['key']}"}, json={"inputs": prompt})
        if r.status_code != 200 or not r.headers.get("content-type", "").startswith("image/"):
            raise ImageProviderError(f"{p['name']} HTTP {r.status_code}")
        return r.content


async def generate_base(prompt: str, w: int, h: int, *, fault: Optional[str] = None,
                        per_attempt_timeout: float = 75.0) -> tuple[Image.Image, list[str]]:
    """Try each configured provider in order. Returns (image, provider_chain)."""
    chain: list[str] = []
    providers = image_providers()
    if not providers:
        raise ImageProviderError("no image provider is configured (NVIDIA_API_KEY or HUGGINGFACE_TOKEN)")
    for i, p in enumerate(providers):
        try:
            if fault and (fault.startswith("all:") or (fault.startswith("primary:") and i == 0)):
                raise ImageProviderError(f"{p['name']} injected fault {fault.split(':', 1)[1]}")
            data = await _call_provider(p, prompt, w, h, per_attempt_timeout)
            img = Image.open(io.BytesIO(data))
            img.load()
            chain.append(f"{p['name']}:{p['model']}:ok")
            return img, chain
        except (ImageProviderError, httpx.HTTPError, OSError, ValueError) as e:
            chain.append(f"{p['name']}:{p['model']}:failed ({type(e).__name__})")
    raise ImageProviderError("every image provider failed: " + "; ".join(chain))


# ───────────────────────── asset records ─────────────────────────
def new_asset(post: dict, kind: str, size: tuple[int, int], owner_id: str, brand_id: Optional[str],
              headline: str, cta: str, prompt: str, base_url: str) -> dict:
    aid = uuid.uuid4().hex
    return {"id": aid, "post_id": post.get("id"), "platform": post.get("platform"), "kind": kind,
            "width": size[0], "height": size[1], "status": "pending", "url": None,
            "status_url": f"{base_url}/api/visuals/{aid}", "retry_url": f"{base_url}/api/visuals/{aid}/retry",
            "owner_id": owner_id, "brand_id": brand_id,
            "params": {"prompt": prompt, "headline": headline, "cta": cta}}


def public_asset(asset: dict) -> dict:
    return {k: v for k, v in asset.items() if k not in ("owner_id", "image_b64")}


async def run_asset_job(asset: dict, profile, *, save: Callable[[dict], Awaitable[None]],
                        store_image: Callable[[str, bytes], Awaitable[Optional[str]]],
                        load_logo: Callable[[], Awaitable[Optional[Image.Image]]],
                        safety_judge: Optional[Callable[[bytes], Awaitable[Optional[dict]]]] = None,
                        fault: Optional[str] = None) -> dict:
    """Generate, composite, check and store ONE asset. Never raises: the asset
    ends `ready` or `failed` (with a friendly error and its Retry URL)."""
    size = (asset["width"], asset["height"])
    try:
        logo = await load_logo()
        last_meta: dict = {}
        for attempt in range(2):  # one regeneration if the Visual Lab or safety check fails
            base, chain = await generate_base(asset["params"]["prompt"], *size, fault=fault)
            img, meta = compose(base, size, profile.colours, asset["params"]["headline"], asset["params"]["cta"],
                                profile.name, logo)
            lab = visual_lab(meta, profile.linked)
            png = to_png(img)
            verdict = await safety_judge(png) if safety_judge else None
            last_meta = {**meta, "visual_lab": lab, "provider_chain": chain, "attempts": attempt + 1,
                         "safety": verdict or {"status": "not checked", "reason": "no vision judge available"}}
            if lab_passes(lab) and not (verdict and verdict.get("safe") is False):
                url = await store_image(asset["id"], png)
                asset.update(last_meta, status="ready", url=url, error=None)
                if not url:
                    asset["image_b64"] = base64.b64encode(png).decode()
                    asset["url"] = asset["status_url"] + "/image"
                await save(asset)
                return asset
        asset.update(last_meta, status="failed",
                     error="The visual did not pass our brand and safety checks. Use Retry to generate it again.")
    except ImageProviderError as e:
        asset.update(status="failed", provider_error=str(e)[:300],
                     error="The image could not be generated right now. Use Retry to try again.")
    except Exception as e:  # never let one asset take anything else down
        asset.update(status="failed", provider_error=type(e).__name__,
                     error="The image could not be generated right now. Use Retry to try again.")
    await save(asset)
    return asset
