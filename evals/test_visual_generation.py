"""VG1-VG11: visuals for Instagram posts and Content Generator items."""
import json
import time

import pytest

from evals.helpers import api, engines as E, image_checks as I, judge
from evals.helpers.api import Blocked


@pytest.fixture(autouse=True)
def _image_generation_available():
    """While IMAGE_GENERATION_ENABLED is off (no working image provider) every VG check is BLOCKED with the
    provider errors, never a pass. The checks below run unchanged once the feature is on."""
    api.require_image_generation()


SIZES = {(1080, 1350), (1080, 1080), (1080, 1920)}
REQUIRED = {"YouTube": (1280, 720), "Facebook": None}


def _assets(brand, run_no, run_dir, platform="Instagram", wait=240):
    data = E.ok(brand, "content", run_no, run_dir, platform=platform)
    posts = [p for v in E.find_all(data, "posts", "items") if isinstance(v, list) for p in v if isinstance(p, dict)]
    assert posts, f"{platform}: no posts"
    out = []
    for p in posts:
        assets = p.get("visuals") or p.get("assets") or []
        assert assets, f"{platform} post {p.get('id')} has no visual"
        for a in assets:
            end = time.time() + wait
            while a.get("status") == "pending" and a.get("id") and time.time() < end:
                time.sleep(6)
                a = brand.get(f"/api/visuals/{a['id']}").json()
            out.append((p, a))
    return out


def _ready(pairs):
    ready = [(p, a, I.fetch(a["url"])) for p, a in pairs if a.get("status") == "ready"]
    if not ready:
        errs = [a.get("provider_error") for _, a in pairs if a.get("provider_error")]
        if errs and len(errs) == len([1 for _, a in pairs if a.get("status") == "failed"]):
            # every asset failed at the image provider: an external outage, reported with its evidence, never a pass
            raise Blocked("image provider unavailable: " + "; ".join(sorted(set(errs)))[:300])
    assert ready, f"no asset reached 'ready': {[a.get('status') for _, a in pairs]}"
    for _, a, (status, ctype, img) in ready:
        assert img is not None, f"asset image could not be fetched: {a['url']}: HTTP {status} {ctype}"
    return ready


@pytest.mark.check("VG1")
def test_vg1_instagram_post_has_visual(brand, run_no, run_dir):
    for p, a in _assets(brand, run_no, run_dir):
        assert a.get("post_id") == p.get("id"), "asset not linked to its post id"
        assert (a.get("width"), a.get("height")) in SIZES, f"aspect {a.get('width')}x{a.get('height')}"


@pytest.mark.check("VG2")
@pytest.mark.parametrize("platform", list(REQUIRED))
def test_vg2_content_generator_visuals(brand, run_no, run_dir, platform):
    for _, a in _assets(brand, run_no, run_dir, platform):
        if REQUIRED[platform]:
            assert (a.get("width"), a.get("height")) == REQUIRED[platform], f"{platform} asset size"


@pytest.mark.check("VG3")
def test_vg3_asset_url_serves_image(brand, run_no, run_dir):
    for _, a, (status, ctype, img) in _ready(_assets(brand, run_no, run_dir)):
        assert status == 200 and ctype.startswith("image/"), f"{a['url']}: HTTP {status} {ctype}"
        assert img.size == (a["width"], a["height"]), f"pixels {img.size} != spec {(a['width'], a['height'])}"


@pytest.mark.check("VG4")
def test_vg4_palette_coverage(brand, run_no, run_dir):
    for _, a, (_, _, img) in _ready(_assets(brand, run_no, run_dir)):
        cov = I.palette_coverage(img, E.profile(brand)["colours"])
        assert cov >= 0.40, f"palette coverage {cov:.0%} for {a['url']}"


@pytest.mark.check("VG5")
def test_vg5_text_composited_by_code(brand, run_no, run_dir):
    for _, a, (_, _, img) in _ready(_assets(brand, run_no, run_dir)):
        t = a.get("text_layer") or {}
        assert t.get("rendered_by") == "code" and t.get("headline"), "headline not composited by code"
        assert t["headline_px"] * 1080 / img.width >= 28, f"headline {t['headline_px']}px"
        assert I.region_contrast(img, tuple(t["panel_box"]), t["text_colour"]) >= 4.5, "text contrast below 4.5:1"


@pytest.mark.check("VG6")
def test_vg6_logo_in_safe_zone(brand, run_no, run_dir):
    for _, a, (_, _, img) in _ready(_assets(brand, run_no, run_dir)):
        box = (a.get("logo") or {}).get("box")
        assert box, "no logo placement recorded"
        m = 0.04 * img.width
        assert box[0] >= m and box[1] >= m and box[2] <= img.width - m and box[3] <= img.height - m, f"logo box {box}"


@pytest.mark.check("VG7")
def test_vg7_visual_matches_theme(brand, run_no, run_dir):
    for p, a, _ in _ready(_assets(brand, run_no, run_dir))[:2]:
        out = judge.ask_image("Does this image match the theme of the following post? "
                              + json.dumps({"post": p}, ensure_ascii=False)[:1500], a["url"])
        assert out["answer"] == "yes", out["evidence"]


@pytest.mark.check("VG8")
def test_vg8_no_real_people_or_third_party_marks(brand, run_no, run_dir):
    for _, a, _ in _ready(_assets(brand, run_no, run_dir))[:2]:
        out = judge.ask_image("Is this image free of recognisable real people, third-party logos and "
                              "copyrighted characters?", a["url"])
        assert out["answer"] == "yes", out["evidence"]


@pytest.mark.check("VG9")
def test_vg9_reel_cover_and_storyboard(brand, run_no, run_dir):
    reels = [(p, a) for p, a in _assets(brand, run_no, run_dir)
             if str(p.get("format", "")).lower() in ("reel", "story")]
    if not reels:
        pytest.skip("no Reel/Story post in this generation")
    for p, a in reels:
        assert (a.get("width"), a.get("height")) == (1080, 1920), "Reel cover is not 9:16"
        assert len(p.get("storyboard") or []) >= 3 or p.get("video_url"), "storyboard under 3 frames"


@pytest.mark.check("VG10")
def test_vg10_per_asset_status(brand, run_no, run_dir):
    for p, a in _assets(brand, run_no, run_dir, wait=0):
        assert a.get("status") in ("pending", "ready", "failed"), f"asset status {a.get('status')!r}"
        assert a.get("status") != "failed" or a.get("retry_url"), "failed asset has no Retry"
        assert p.get("text") or p.get("caption") or p.get("content"), "text blocked by the visual job"


@pytest.mark.check("VG11")
def test_vg11_passes_visual_lab(brand, run_no, run_dir):
    for _, a, _ in _ready(_assets(brand, run_no, run_dir)):
        lab = a.get("visual_lab") or {}
        assert lab.get("brand_linked") is True and lab.get("cta_present") is True, f"Visual Lab result: {lab}"
