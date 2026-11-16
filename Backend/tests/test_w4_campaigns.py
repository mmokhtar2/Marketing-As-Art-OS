"""W4 (CA1-CA8, G3): Campaigns text engine, in-process with the model stubbed.
Applies the assertions of evals/test_campaigns.py."""
import json
import re

import pytest
from fastapi import HTTPException

from tests._route_harness import E, Fakes, T, USERS, main, run

VALID_PRIORITY = {"high", "medium", "low", "hero", "support", "evergreen"}


def _post(text, **kw):
    return {"text": text, "hashtags": ["#Gymshark"], "cta": "Shop the range at the link", "format": "feed post",
            "objective": "conversion", "kpi": "click-through rate", "pillar_id": "P1", "persona_id": "A0",
            "priority": "high", **kw}


GOOD = {"posts": [_post("Gymshark seamless, built for your next session."),
                  _post("Be a visionary. Train in Gymshark, for men and women."),
                  _post("New week, new goals with Gymshark.")]}


def _gen(fakes, platform="Instagram", who="gymshark", reply=GOOD, quantity=3):
    fakes.reply(*reply) if isinstance(reply, tuple) else fakes.reply(reply)
    req = main.ContentRequest(platform=platform, brand_voice="Energetic & Youthful",
                              product_service="Seamless workout apparel for men and women",
                              campaign_goal="Increase conversion and revenue", quantity=quantity)
    return run(main.generate_content(req, current_user=USERS[who]))


def _posts(data):
    return [p for v in E.find_all(data, "posts", "items", "content") if isinstance(v, list) for p in v]


def _text(p):
    return " ".join(s for _, s in T.strings(p))


def test_ca2_ca6_structured_posts_with_brand_and_links(monkeypatch):
    posts = _posts(_gen(Fakes(monkeypatch)))
    assert len(posts) == 3
    assert not T.missing_brand([_text(p) for p in posts], "Gymshark", "Be a visionary.", ["#Gymshark"])
    assert not T.placeholder_hashtags(posts)
    for p in posts:
        assert not [k for k in ("pillar_id", "persona_id", "format", "objective", "kpi", "posting_window") if not p.get(k)]
        assert p["market"] in ["UK", "US", "UAE", "Global"] and p["posting_window"]["timezone"]
        assert str(p["priority"]).lower() in VALID_PRIORITY
    assert {p["market"] for p in posts} == {"UK", "US", "UAE"}, "posts rotate across the brand's markets"


def test_prompt_is_market_aware_with_no_mena_default(monkeypatch):
    fakes = Fakes(monkeypatch)
    _gen(fakes, who="second", reply={"posts": [_post("Harbour & Finch Legal reviews your contracts.",
                                                       hashtags=["#Harbour"])]}, quantity=1)
    prompt = fakes.prompts[0]
    assert "Canada" in prompt and "Do not write any Arabic." in prompt
    assert not re.search(r"MENA|Gulf|Dubai|Arabic \+ English", prompt)


def test_missing_brand_regenerates_then_blocks_with_no_posts(monkeypatch):
    fakes = Fakes(monkeypatch)
    with pytest.raises(HTTPException) as e:
        _gen(fakes, reply={"posts": [_post("Train harder this week.", hashtags=["#MyBrandFit"])]}, quantity=1)
    assert e.value.status_code == 422 and "posts" not in json.dumps(e.value.detail)            # G3 / CA1
    assert "CA2" in e.value.detail["quality_gate"]["critical_failures"]
    assert len(fakes.prompts) == 3 and "CORRECTION REQUIRED" in fakes.prompts[1]


def test_second_attempt_can_recover(monkeypatch):
    fakes = Fakes(monkeypatch)
    data = _gen(fakes, reply=({"posts": [_post("No brand here.", hashtags=[])]}, GOOD))
    assert data["quality_gate"]["attempts"] == 2 and len(_posts(data)) == 3


@pytest.mark.parametrize("platform,bad", [
    ("Facebook", "Gymshark drop. Link in bio."),
    ("LinkedIn", "Gymshark news 🔥🔥🔥 Drop a 🔥 below"),
    ("X", "Gymshark " + "x" * 300),
    ("Instagram", "Gymshark leggings are sweat-proof with no chafing."),
])
def test_ca3_ca4_platform_rules_and_claims_block(monkeypatch, platform, bad):
    with pytest.raises(HTTPException) as e:
        _gen(Fakes(monkeypatch), platform=platform, reply={"posts": [_post(bad)]}, quantity=1)
    assert set(e.value.detail["quality_gate"]["critical_failures"]) & {"CA3", "CA4"}


def test_link_in_bio_is_allowed_on_instagram_and_tiktok(monkeypatch):
    for platform in ("Instagram", "TikTok"):
        data = _gen(Fakes(monkeypatch), platform=platform,
                    reply={"posts": [_post("Gymshark restock is live. Link in bio.", format="video")]}, quantity=1)
        assert _posts(data)[0]["format"] in ("feed post", "video")


def test_ca5_youtube_items_are_complete_or_blocked(monkeypatch):
    yt = _post("Gymshark seamless explained.", title="How Gymshark seamless is made", hook="What makes it seamless?",
               script_outline=["Intro", "The knit", "Fit test"], length="6-8 min", thumbnail_idea="Split-screen knit")
    data = _gen(Fakes(monkeypatch), platform="YouTube", reply={"posts": [yt]}, quantity=1)
    for p in _posts(data):
        assert not [k for k in ("title", "hook", "script_outline", "length", "thumbnail_idea") if not p.get(k)]
    with pytest.raises(HTTPException) as e:
        _gen(Fakes(monkeypatch), platform="YouTube", reply={"posts": [_post("Gymshark video")]}, quantity=1)
    assert "CA5" in e.value.detail["quality_gate"]["critical_failures"]


def test_ca7_menswear_only_framing_is_blocked(monkeypatch):
    with pytest.raises(HTTPException) as e:
        _gen(Fakes(monkeypatch), reply={"posts": [_post("Gymshark mens gym wear, built to lift.",
                                                         hashtags=["#Menswear", "#Gymshark"])]}, quantity=1)
    assert "CA7" in e.value.detail["quality_gate"]["critical_failures"]


def test_invented_statistics_are_omitted_from_posts(monkeypatch):
    data = _gen(Fakes(monkeypatch), reply={"posts": [_post("Join 10,000+ athletes. Gymshark seamless is here.")]},
                quantity=1)
    assert _posts(data)[0]["text"] == "Gymshark seamless is here."
    assert not T.unsourced_numbers(data, [])


def test_ca1_platforms_do_not_share_copy_and_failure_returns_no_posts(monkeypatch):
    fakes = Fakes(monkeypatch)
    ig = {_text(p) for p in _posts(_gen(fakes, "Instagram"))}
    fb = {_text(p) for p in _posts(_gen(fakes, "Facebook", reply={"posts": [
        _post("Gymshark on Facebook: see the new seamless colours.", format="image post")]}, quantity=1))}
    assert not (ig & fb)

    async def _down(*a, **k):
        raise main._FallbackExhausted(RuntimeError("all down"))

    monkeypatch.setattr(main, "chat_with_fallback", _down)
    with pytest.raises(HTTPException) as e:
        _gen(fakes, "Facebook")
    assert e.value.status_code == 502 and not E.find_all(e.value.detail, "posts")


def test_ca8_arabic_only_for_arabic_markets_and_only_when_back_translation_matches(monkeypatch):
    fakes = Fakes(monkeypatch)
    posts_in = {"posts": [_post("Gymshark seamless is here.", market="UAE", text_ar="جيم شارك سيملس وصل"),
                          _post("Gymshark seamless is here for the UK.", market="UK", text_ar="نص عربي لا يجب أن يظهر")]}
    data = _gen(fakes, reply=(posts_in, {"back_translation": "Gymshark seamless has arrived", "same_meaning": "yes"}),
                quantity=2)
    uae, uk = _posts(data)
    assert uae["text_ar"] and uae["dialect"] == "Gulf Arabic (Khaleeji)"
    assert uae["arabic_status"] == "verified by back-translation"
    assert "text_ar" not in uk, "no Arabic for a non-Arabic market"

    data = _gen(Fakes(monkeypatch), reply=({"posts": [posts_in["posts"][0]]},
                                           {"back_translation": "air waves line", "same_meaning": "no"}), quantity=1)
    p = _posts(data)[0]
    assert "text_ar" not in p and p["arabic_status"].startswith("removed")


def test_ca8_arabic_in_the_english_field_is_not_verified_against_itself(monkeypatch):
    """Live finding: the model wrote the same Arabic in `text` and `text_ar`; comparing Arabic with itself always
    'matches'. With no English reference the Arabic is dropped and the post ships as English."""
    ar = "جيم شارك سيملس وصل #Gymshark"
    data = _gen(Fakes(monkeypatch), reply=({"posts": [_post(ar, market="UAE", text_ar=ar)]},
                                           {"english": "Gymshark seamless has arrived #Gymshark"}), quantity=1)
    p = _posts(data)[0]
    assert "text_ar" not in p and p["arabic_status"] == "removed: no English source to verify against"
    assert not re.search(r"[؀-ۿ]{3,}", p["text"]) and p["caption"] == p["text"]


def test_ca8_arabic_in_the_cta_or_hashtags_is_removed_not_shipped_unverified(monkeypatch):
    """Live finding (final pass): Arabic in the CTA, where only English is allowed and nothing back-translates it."""
    a_post = _post("Gymshark seamless is here.", cta="تسوق الآن Shop the range", hashtags=["#Gymshark", "#رياضة"])
    b_post = _post("New week, new goals with Gymshark.", cta="تسوقي الآن")
    data = _gen(Fakes(monkeypatch), reply={"posts": [a_post, b_post]}, quantity=2)
    by_text = {p["text"]: p for p in _posts(data)}
    a, b = by_text["Gymshark seamless is here."], by_text["New week, new goals with Gymshark."]
    assert a["cta"] == "Shop the range" and a["hashtags"] == ["#Gymshark"]
    assert b["cta"] == "Discover more"
    assert not re.search(r"[؀-ۿ]", json.dumps(_posts(data), ensure_ascii=False))


def test_personas_and_pillars_come_from_saved_audience_and_strategy(monkeypatch):
    fakes = Fakes(monkeypatch)
    fakes.contexts["brand-gym"]["personas_index"] = [{"id": "A1", "name": "Core lifter"}, {"id": "A2", "name": "Student"}]
    fakes.contexts["brand-gym"]["content_pillars_index"] = [{"id": "P1", "name": "Lifting education"}]
    data = _gen(fakes, reply={"posts": [_post("Gymshark for lifters.", persona_id="A2", pillar_id="P9")]}, quantity=1)
    p = _posts(data)[0]
    assert p["persona_id"] == "A2" and p["pillar_id"] == "P1", "an unknown pillar id is replaced by a real one"
    assert "A1 = Core lifter" in fakes.prompts[0]
