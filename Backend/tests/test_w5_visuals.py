"""W5 (VG1-VG11): visuals for posts. The image model is replaced by a
synthetic photo; everything else (compositing, palette, contrast, logo, job
states, routes) is the real code, checked with evals/helpers/image_checks."""
import asyncio
import base64
import io
import json

import pytest
from PIL import Image

from tests._route_harness import E, Fakes, GYMSHARK_CTX, HARBOUR_CTX, USERS, main, run  # adds the repo root to sys.path
from app.foundations import brand, visuals as V  # noqa: E402
from evals.helpers import image_checks as I  # noqa: E402

SIZES = {(1080, 1350), (1080, 1080), (1080, 1920)}


def _photo(size=(1024, 1024)):
    """A busy colour photo stand-in: gradients plus blocks, nothing near the brand palette."""
    img = Image.new("RGB", size)
    px = img.load()
    for y in range(size[1]):
        for x in range(size[0]):
            px[x, y] = ((x * 255) // size[0], 120 + (y * 100) // size[1], 255 - (x * 200) // size[0])
    return img


@pytest.mark.parametrize("ctx", [GYMSHARK_CTX, HARBOUR_CTX])
@pytest.mark.parametrize("size", [(1080, 1350), (1080, 1080), (1080, 1920), (1280, 720), (1200, 630)])
def test_compose_meets_every_code_checked_spec(ctx, size):
    p = brand.from_ai_context(ctx, "b")
    img, meta = V.compose(_photo(), size, p.colours, "Built for your next session", "Shop the range", p.name)
    assert img.size == size                                                                    # VG3
    assert I.palette_coverage(img, p.colours) >= 0.40                                          # VG4
    t = meta["text_layer"]
    assert t["rendered_by"] == "code" and t["headline"] == "Built for your next session"       # VG5
    assert t["headline_px"] * 1080 / img.width >= 28
    assert I.region_contrast(img, tuple(t["panel_box"]), t["text_colour"]) >= 4.5
    box, m = meta["logo"]["box"], 0.04 * img.width                                             # VG6
    assert box[0] >= m and box[1] >= m and box[2] <= img.width - m and box[3] <= img.height - m
    lab = V.visual_lab(meta, True)                                                             # VG11
    assert lab["brand_linked"] is True and lab["cta_present"] is True and V.lab_passes(lab)


def test_logo_file_is_used_when_the_profile_has_one():
    logo = Image.new("RGBA", (400, 200), (255, 0, 0, 255))
    _, meta = V.compose(_photo(), (1080, 1080), ["#000000", "#FFFFFF"], "Headline", "CTA", "Gymshark", logo)
    assert meta["logo"]["kind"] == "logo file"


def test_specs_per_platform_and_format():
    assert V.spec_for("Instagram", "feed post")[1] == (1080, 1350)
    assert V.spec_for("Instagram", "carousel")[1] == (1080, 1080)
    assert V.spec_for("Instagram", "reel")[1] == (1080, 1920) and V.spec_for("TikTok", "video")[1] == (1080, 1920)
    assert V.spec_for("YouTube", "video")[1] == (1280, 720) and V.spec_for("Facebook", "image post") is not None
    assert V.spec_for("LinkedIn", "text post") is not None and V.spec_for("X", "post") is not None


def test_image_prompt_forbids_text_logos_and_real_people():
    p = brand.from_ai_context(GYMSHARK_CTX, "b")
    prompt = V.image_prompt({"text": "Gymshark seamless #Gymshark"}, p)
    assert "No text" in prompt and "no logos" in prompt and "No recognisable real person" in prompt
    assert "#Gymshark" not in prompt


@pytest.fixture
def visuals(monkeypatch):
    fakes = Fakes(monkeypatch)
    state = {"fail": False, "calls": 0, "safe": True}

    async def _base(prompt, w, h, *, fault=None, per_attempt_timeout=75.0):
        state["calls"] += 1
        if state["fail"]:
            raise V.ImageProviderError("every image provider failed: nvidia:failed")
        return _photo((512, 512)), ["nvidia:test:ok"]

    async def _store(asset_id, png):
        return None  # storage unavailable -> served by the API

    async def _judge(png):
        return {"status": "checked", "safe": state["safe"], "flags": [] if state["safe"] else ["third_party_logo"]}

    monkeypatch.setattr(V, "generate_base", _base)
    monkeypatch.setattr(main, "_attach_visuals", fakes.real_attach_visuals)
    monkeypatch.setattr(main, "_visual_store_image", _store)
    monkeypatch.setattr(main, "_visual_safety_judge", _judge)
    monkeypatch.setenv("BACKEND_URL", "https://api.test")
    monkeypatch.setenv("IMAGE_GENERATION_ENABLED", "1")  # the pipeline is kept; these tests prove it with the flag on
    main._visual_assets.clear()
    return fakes, state


def _generate(fakes, platform, posts):
    """Runs the content route and lets the background visual jobs finish."""
    fakes.reply({"posts": posts})

    async def go():
        req = main.ContentRequest(platform=platform, brand_voice="x", campaign_goal="x", quantity=len(posts),
                                  product_service="Seamless workout apparel for men and women")
        data = await main.generate_content(req, current_user=USERS["gymshark"])
        first = json.loads(json.dumps(data))  # what the client receives, before the jobs finish
        await asyncio.gather(*list(main._visual_tasks))
        return first

    return run(go())


def _post(text, fmt="feed post", **kw):
    return {"text": text, "hashtags": ["#Gymshark"], "cta": "Shop the range", "format": fmt, **kw}


def test_instagram_posts_get_linked_pending_assets_and_text_is_not_blocked(visuals):
    fakes, _ = visuals
    data = _generate(fakes, "Instagram", [_post("Gymshark seamless is here."), _post("Gymshark reel.", "reel")])
    posts = [p for v in E.find_all(data, "posts") if isinstance(v, list) for p in v]
    for p in posts:
        a = p["visuals"][0]
        assert a["post_id"] == p["id"] and (a["width"], a["height"]) in SIZES                  # VG1
        assert a["status"] == "pending" and a["retry_url"] and p["text"]                       # VG10
        assert "owner_id" not in a
    reel = [p for p in posts if p["format"] == "reel"][0]                                       # VG9
    assert (reel["visuals"][0]["width"], reel["visuals"][0]["height"]) == (1080, 1920)
    assert len(reel["storyboard"]) >= 3


def test_asset_becomes_ready_and_its_url_serves_the_exact_image(visuals):
    fakes, _ = visuals
    data = _generate(fakes, "Instagram", [_post("Gymshark seamless is here.")])
    aid = data["content"]["posts"][0]["visuals"][0]["id"]
    a = run(main.visual_status(aid, current_user=USERS["gymshark"]))
    assert a["status"] == "ready" and a["url"] == f"https://api.test/api/visuals/{aid}/image"
    r = run(main.visual_image(aid))
    img = Image.open(io.BytesIO(r.body)).convert("RGB")
    assert r.media_type == "image/png" and img.size == (a["width"], a["height"])               # VG3
    assert I.palette_coverage(img, GYMSHARK_CTX["colors"]) >= 0.40                             # VG4
    assert a["text_layer"]["rendered_by"] == "code" and a["logo"]["box"]                       # VG5, VG6
    assert a["visual_lab"]["brand_linked"] is True and a["visual_lab"]["cta_present"] is True  # VG11
    assert a["safety"]["safe"] is True and "image_b64" not in a


def test_youtube_thumbnail_and_facebook_image_sizes(visuals):
    fakes, _ = visuals
    yt = _post("Gymshark explained", "video", title="How Gymshark seamless is made", hook="h",
               script_outline=["a", "b", "c"], length="6 min", thumbnail_idea="t")
    data = _generate(fakes, "YouTube", [yt])
    a = data["content"]["posts"][0]["visuals"][0]
    assert (a["width"], a["height"]) == (1280, 720)                                            # VG2
    data = _generate(fakes, "Facebook", [_post("Gymshark on Facebook.", "image post")])
    assert data["content"]["posts"][0]["visuals"], "Facebook image is required"


def test_failed_asset_is_failed_with_retry_and_never_omitted_then_retry_recovers(visuals):
    fakes, state = visuals
    state["fail"] = True
    data = _generate(fakes, "Instagram", [_post("Gymshark seamless is here.")])
    post = data["content"]["posts"][0]
    assert post["text"] and post["visuals"], "the text is returned and the asset keeps its place"
    aid = post["visuals"][0]["id"]
    a = run(main.visual_status(aid, current_user=USERS["gymshark"]))
    assert a["status"] == "failed" and a["retry_url"] and "Retry" in a["error"]                # VG10
    assert "nvidia" not in a["error"].lower(), "provider detail stays out of the user-facing error"

    state["fail"] = False

    async def retry():
        out = await main.visual_retry(aid, current_user=USERS["gymshark"])
        await asyncio.gather(*list(main._visual_tasks))
        return out

    assert run(retry())["status"] == "pending"
    assert run(main.visual_status(aid, current_user=USERS["gymshark"]))["status"] == "ready"


def test_unsafe_image_is_regenerated_once_then_failed(visuals):
    fakes, state = visuals
    state["safe"] = False
    data = _generate(fakes, "Instagram", [_post("Gymshark seamless is here.")])
    a = run(main.visual_status(data["content"]["posts"][0]["visuals"][0]["id"], current_user=USERS["gymshark"]))
    assert a["status"] == "failed" and a["attempts"] == 2 and state["calls"] == 2
    assert a["url"] is None, "an image that failed the safety check is never published"


def test_assets_are_private_to_their_owner(visuals):
    fakes, _ = visuals
    data = _generate(fakes, "Instagram", [_post("Gymshark seamless is here.")])
    aid = data["content"]["posts"][0]["visuals"][0]["id"]
    assert run(main.visual_status(aid, current_user=USERS["second"])).status_code == 404
    assert run(main.visual_retry(aid, current_user=USERS["second"])).status_code == 404


def test_provider_chain_falls_back_and_reports_all_down(monkeypatch):
    monkeypatch.setenv("NVIDIA_API_KEY", "k1")
    monkeypatch.setenv("NVIDIA_API_KEY_2", "k2")
    monkeypatch.delenv("HUGGINGFACE_TOKEN", raising=False)
    buf = io.BytesIO()
    _photo((64, 64)).save(buf, "PNG")
    seen = []

    async def _call(p, prompt, w, h, timeout):
        seen.append(p["name"])
        if p["name"] == "nvidia":
            raise V.ImageProviderError("nvidia HTTP 500")
        return buf.getvalue()

    monkeypatch.setattr(V, "_call_provider", _call)
    img, chain = run(V.generate_base("p", 1080, 1350))
    assert seen == ["nvidia", "nvidia-2"] and "failed" in chain[0] and chain[1].endswith(":ok")
    with pytest.raises(V.ImageProviderError):
        run(V.generate_base("p", 1080, 1350, fault="all:500"))
