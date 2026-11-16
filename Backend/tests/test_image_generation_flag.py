"""IMAGE_GENERATION_ENABLED (default OFF): with no working image provider the product offers no visuals at all.
Off means no asset, no background job, no provider call and no "visuals" key on a post; the pipeline stays in
place and the flag turns it back on (the W5 tests in test_w5_visuals.py prove it with the flag on)."""
import json

import pytest

from tests._route_harness import E, Fakes, USERS, main, run  # adds the repo root to sys.path
from app.foundations import visuals as V  # noqa: E402


def _post(text, fmt="feed post", **kw):
    return {"text": text, "hashtags": ["#Gymshark"], "cta": "Shop the range", "format": fmt, **kw}


YOUTUBE = dict(title="How Gymshark seamless is made", hook="h", script_outline=["a", "b", "c"], length="6 min",
               thumbnail_idea="t")


@pytest.fixture
def off(monkeypatch):
    monkeypatch.delenv("IMAGE_GENERATION_ENABLED", raising=False)
    fakes = Fakes(monkeypatch)
    monkeypatch.setattr(main, "_attach_visuals", fakes.real_attach_visuals)
    started, provider = [], []
    monkeypatch.setattr(main, "_visual_start_job", lambda *a, **k: started.append(a))

    async def _base(*a, **k):
        provider.append(a)
        raise V.ImageProviderError("must not be called")

    monkeypatch.setattr(V, "generate_base", _base)
    main._visual_assets.clear()
    return fakes, started, provider


def _generate(fakes, platform, posts):
    fakes.reply({"posts": posts})
    req = main.ContentRequest(platform=platform, brand_voice="x", campaign_goal="x", quantity=len(posts),
                              product_service="Seamless workout apparel for men and women")
    return json.loads(json.dumps(run(main.generate_content(req, current_user=USERS["gymshark"]))))


def test_the_flag_is_off_unless_set(monkeypatch):
    monkeypatch.delenv("IMAGE_GENERATION_ENABLED", raising=False)
    assert V.image_generation_enabled() is False
    for off_value in ("", "0", "false", "no", "off"):
        monkeypatch.setenv("IMAGE_GENERATION_ENABLED", off_value)
        assert V.image_generation_enabled() is False
    for on_value in ("1", "true", "YES", "on"):
        monkeypatch.setenv("IMAGE_GENERATION_ENABLED", on_value)
        assert V.image_generation_enabled() is True


@pytest.mark.parametrize("platform", ["Instagram", "Facebook", "YouTube"])
def test_off_posts_have_no_visual_slot_job_or_provider_call(off, platform):
    fakes, started, provider = off
    extra = YOUTUBE if platform == "YouTube" else {}
    data = _generate(fakes, platform, [_post("Gymshark seamless is here.", **extra),
                                       _post("Gymshark reel.", "video" if extra else "reel", **extra)])
    posts = [p for v in E.find_all(data, "posts") if isinstance(v, list) for p in v]
    assert posts and all(p["text"] for p in posts), "the text is unaffected"
    assert all("visuals" not in p and "assets" not in p for p in posts)
    assert started == [] and provider == [] and main._visual_assets == {}


def test_off_reels_keep_their_text_storyboard(off):
    fakes, _, _ = off
    data = _generate(fakes, "Instagram", [_post("Gymshark reel.", "reel")])
    reel = [p for v in E.find_all(data, "posts") if isinstance(v, list) for p in v][0]
    assert len(reel["storyboard"]) >= 3 and "visuals" not in reel


def test_off_image_routes_answer_a_clear_503_and_call_no_provider(off):
    _, _, provider = off
    r = run(main.generate_image(main.ImageGenerationRequest(prompt="x", brand_name="Gymshark"), None, USERS["gymshark"]))
    assert r.status_code == 503 and json.loads(r.body)["feature"] == "image_generation"
    r = run(main.visual_retry("abc", current_user=USERS["gymshark"]))
    assert r.status_code == 503
    assert provider == []


def test_features_endpoint_reports_the_flag(monkeypatch):
    monkeypatch.delenv("IMAGE_GENERATION_ENABLED", raising=False)
    assert run(main.system_features()) == {"image_generation": False}
    monkeypatch.setenv("IMAGE_GENERATION_ENABLED", "1")
    assert run(main.system_features()) == {"image_generation": True}
