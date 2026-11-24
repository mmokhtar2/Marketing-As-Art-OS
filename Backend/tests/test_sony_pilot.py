"""sony-pilot: regression suite for the defects the Sony pilot (consumer electronics: PlayStation, Alpha, Bravia,
audio) produced. Every defect is asserted with Sony inputs AND a second, unrelated brand (Harbour & Finch Legal).

Unit level: the model is stubbed at its boundary, the route functions are the real ones.
Live level (only when quotas are healthy): `SONY_LIVE=1 python -m pytest tests/test_sony_pilot.py -k live -q`
runs the same route functions against the real providers and asserts the same invariants.

Run just this suite:  python -m pytest tests/test_sony_pilot.py -q
"""
import json
import os
import re

import pytest
from fastapi import HTTPException

from tests._route_harness import BRAND_IDS, Fakes, HARBOUR_CTX, USERS, main, run
from tests._swot_fixture import complete as _complete_swot
from app.foundations import pilot_guards as PG, profile_views as PV, quality_gate as QG, swot as SW

REAL_CHAT = main.chat_with_fallback

SONY_CTX = {
    "brand_name": "Sony", "slogan": "Be moved.", "industry": "Consumer Electronics", "tone": "Premium & Innovative",
    "colors": ["#000000", "#FFFFFF", "#0070D1", "#E2E8F0"],
    "product_service": "PlayStation consoles and games, Alpha mirrorless cameras, Bravia televisions, headphones and audio",
    "target_market": "Gamers, photographers and home-entertainment buyers aged 18-45 worldwide",
    "business_type": "Consumer electronics maker", "primary_platform": "Instagram",
    "audience_geographic": ["United States", "United Kingdom", "Japan"],
    "competitors": [{"name": "Nintendo", "url": "https://nintendo.com"}, {"name": "Samsung", "url": "https://samsung.com"}],
}
SONY_USER = {"id": "owner-sony", "email": "pilot.sony@example.test"}
BRAND_IDS["owner-sony"] = "brand-sony"

BULLET = re.compile(r"^\s*(?:[-*•·▪◦‣–—]|\d+[.)])\s")
SONY_WORDS = "playstation alpha bravia headphones audio console camera television".split()

BRANDS = {
    "sony": dict(user=SONY_USER, ctx=SONY_CTX, brand="Sony", industry="Consumer Electronics",
                 competitors=[{"name": "Nintendo", "url": "https://nintendo.com"}, {"name": "Samsung", "url": ""}],
                 rival="Nintendo"),
    "legal": dict(user=USERS["second"], ctx=HARBOUR_CTX, brand="Harbour & Finch Legal", industry="Legal Services",
                  competitors=[{"name": "Clio", "url": "https://clio.com"}, {"name": "LegalZoom", "url": ""}],
                  rival="LegalZoom"),
}


# ───────────────────────── model reply builders ─────────────────────────
def _topic(key):
    if key == "sony":
        return {
            "a": dict(
                strengths=["PlayStation is a leading console brand for premium games", "Alpha cameras hold a loyal creator following",
                           "Bravia televisions pair naturally with a PlayStation living room", "Sony headphones are trusted for noise cancelling",
                           "First-party studios supply exclusive PlayStation games"],
                weaknesses=["Console supply can lag demand at launch", "Premium pricing limits reach in cost-led markets",
                            "Many product lines make the brand story hard to tell", "Alpha lens range costs more than rivals",
                            "Bravia faces crowded television shelves"],
                opportunities=["Bundle Bravia televisions with PlayStation for a living-room upgrade offer",
                               "Win photography students from Nintendo-era casual hobbies with Alpha starter kits",
                               "Grow a headphone subscription for ear-tip replacement and care", "Launch creator-focused Alpha live-stream kits",
                               "Expand trade-in programmes for older consoles"],
                threats=["Samsung televisions compete hard on price", "Nintendo wins families with lower-priced hardware",
                         "Phone cameras erode entry-level camera sales", "Handheld PC gaming pulls players off consoles"]),
            "b": dict(
                strengths=["A single ecosystem links games, screens, cameras and sound", "Sensor technology gives Alpha cameras a quality edge",
                           "PlayStation Network gives a recurring relationship with players", "Brand heritage in Japanese electronics signals reliability",
                           "Strong retail presence in electronics chains"],
                weaknesses=["Software updates can fragment older devices", "Limited presence in the budget television tier",
                            "Online store experience lags specialist retailers", "Audio line is less visible than gaming",
                            "Dependence on a few flagship launches"],
                opportunities=["Offer Alpha owners a subscription for cloud photo backup tied to PlayStation accounts",
                               "Compete with Samsung by guaranteeing Bravia picture calibration at home",
                               "Build a student bundle of headphones and a console", "Pilot refurbished Alpha bodies for new photographers",
                               "Add accessibility-focused controllers and headsets"],
                threats=["Component shortages can delay launches", "Samsung bundles televisions with phones and appliances",
                         "Subscription fatigue slows PlayStation Plus growth", "Counterfeit accessories damage trust"]),
        }
    return {
        "a": dict(
            strengths=["Fixed-fee contract review gives small businesses predictable costs", "Employment law advice is delivered by named senior lawyers",
                       "Calm, plain-English communication builds client trust", "Canadian focus means local statute knowledge",
                       "Fast turnaround on routine contracts"],
            weaknesses=["Small team limits capacity in busy seasons", "Little brand awareness outside one province",
                        "Few self-serve tools compared with online providers", "Premium rates versus document services",
                        "Referral dependence makes growth uneven"],
            opportunities=["Win owners who outgrow LegalZoom templates with a hybrid review plan",
                           "Offer employment-handbook packages for first-time employers", "Partner with accountants for referrals",
                           "Run quarterly contract health checks", "Publish plain-English guides for founders"],
            threats=["LegalZoom competes on price and brand reach", "Clio-powered boutique firms undercut fixed fees",
                     "AI drafting tools reduce demand for routine review", "Regulatory change raises compliance cost"]),
        "b": dict(
            strengths=["Senior lawyers handle every file", "Clear scoped quotes before work starts", "Recognised in local business associations",
                       "Specialised in small-business employment disputes", "Reliable service levels on urgent reviews"],
            weaknesses=["Limited marketing budget", "No client portal yet", "Narrow service range beyond contracts",
                        "Slow to adopt automation", "Hiring senior lawyers is slow"],
            opportunities=["Take mid-size firms' overflow work through subcontracting", "Win share from LegalZoom with live video consultations",
                           "Launch a retainer for monthly questions", "Create industry-specific contract packs for trades",
                           "Offer onboarding workshops for new managers"],
            threats=["Free template libraries lower perceived value", "Larger firms bundle legal with accounting",
                     "Economic slowdown cuts small-business legal spend", "Clio-based competitors improve client portals"]),
    }


def reply(key, variant="a", bullets=None, extra_opps=(), extra_strengths=()):
    t = _topic(key)[variant]
    brand = BRANDS[key]["brand"]
    rival = BRANDS[key]["rival"]

    def pre(i):
        return {"-": "- ", "*": "* ", "•": "• "}.get(bullets, "") if bullets else ""

    def items(name, texts, threats=False):
        out = []
        for i, x in enumerate(texts):
            it = {"text": pre(i) + x, "source": "inferred", "reasoning": f"reasoned from {brand}'s own inputs"}
            if threats:
                it.update(impact=3 + (i % 2), likelihood=2 + (i % 3))
            out.append(it)
        return out
    d = {
        "competitors": [{"name": rival, "price_tier": "mid", "audience": "mainstream", "channels": ["retail"],
                         "content_cadence": "weekly", "positioning": "mainstream value", "threat_level": "HIGH",
                         "strengths": [pre(0) + "Strong distribution", pre(1) + "Recognised brand"],
                         "weaknesses": [pre(0) + "Narrower range"], "threat_rationale": f"Competes with {brand} for the same buyers"}],
        "strengths": items("s", list(t["strengths"]) + list(extra_strengths)),
        "weaknesses": items("w", t["weaknesses"]),
        "opportunities": items("o", list(t["opportunities"]) + list(extra_opps)),
        "threats": items("t", t["threats"], True),
        "insights": [{"text": f"{brand} can win against {rival} by leading on its own strengths",
                      "source": "inferred", "reasoning": "from the brand inputs"}],
        "counter_strategies": [{"text": f"Counter threat {i + 1}", "owner_role": "Head of Growth", "kpi": "repeat purchase rate",
                                "timeframe": "90 days"} for i in range(4)],
        "recommended_positioning": f"{brand} stands for dependable quality that customers can feel.",
        "market_gap": f"{brand} can own the clearest promise against {rival} in its category.",
    }
    return d


class ChatStub:
    """Replaces chat_with_fallback: serves queued replies, records every call's keyword arguments."""

    def __init__(self, *replies):
        self.replies, self.calls, self.prompts = list(replies), [], []

    async def __call__(self, messages, **kw):
        self.calls.append(kw)
        self.prompts.append(messages[-1]["content"])
        r = self.replies.pop(0) if len(self.replies) > 1 else self.replies[0]
        if isinstance(r, BaseException):
            raise r
        return r if isinstance(r, str) else json.dumps(r)


def setup(monkeypatch, key, chat):
    b = BRANDS[key]
    fakes = Fakes(monkeypatch, contexts={BRAND_IDS[b["user"]["id"]]: dict(b["ctx"])})
    if os.getenv("SONY_LIVE") == "1":
        monkeypatch.setattr(main, "chat_with_fallback", REAL_CHAT)
    else:
        monkeypatch.setattr(main, "chat_with_fallback", chat)
    return fakes, b


def swot(monkeypatch, key, chat, rerun=False, prev=None):
    fakes, b = setup(monkeypatch, key, chat)
    if prev is not None:
        async def _prev(*a, **k):
            return json.loads(json.dumps(prev))
        monkeypatch.setattr(main, "_swot_previous_valid", _prev)
    req = main.SWOTRequest(brand_name=b["brand"], industry=b["industry"], competitors=b["competitors"], rerun=rerun)
    return run(main.swot_analyze(req, current_user=b["user"])), b


def quadrants(data):
    return {q: data[q] for q in ("strengths", "weaknesses", "opportunities", "threats")}


def all_text(obj):
    return [s for _, s in QG.strings(obj)]


KEYS = pytest.mark.parametrize("key", ["sony", "legal"])


# ═════════════════════════════ A. SWOT ═════════════════════════════
@KEYS
@pytest.mark.parametrize("bullet", ["-", "*", "•"])
def test_a1_no_leading_bullet_in_any_quadrant_threat_or_strength(monkeypatch, key, bullet):
    out, _ = swot(monkeypatch, key, ChatStub(reply(key, "a", bullets=bullet)))
    data = out["data"]
    for q, items in quadrants(data).items():
        assert len(items) >= 4
        for it in items:
            assert not BULLET.match(it["text"]), f"{q}: {it['text']}"
    for t in data["ranked_threats"] + [r["text"] for r in data["risks"]]:
        assert not BULLET.match(t)
    for c in data["competitors"]:
        assert all(not BULLET.match(s) for s in c["strengths"] + c["weaknesses"])
    assert PG.leading_bullets(data) == []


@KEYS
def test_a2_opportunity_never_uses_a_competitors_ip_or_anything_unlawful(monkeypatch, key):
    rival = BRANDS[key]["rival"]
    bad = [f"Target {rival} IP for a crossover bundle", f"License {rival}'s trademarks to launch co-branded products",
           f"Copy {rival}'s product designs and undercut them", f"Build on {rival} characters to attract families"]
    chat = ChatStub(reply(key, "a", extra_opps=bad))
    out, _ = swot(monkeypatch, key, chat)
    text = " ".join(i["text"] for i in out["data"]["opportunities"])
    for b in bad:
        assert b not in text
    assert not re.search(r"\b(IP|trademarks?|characters?|designs?)\b", text, re.I) or not re.search(rival, text, re.I)
    assert all(not PG.competitor_item_problems(i["text"], [rival]) for i in out["data"]["opportunities"])
    # each quadrant is its own call and none asks for more than 500 output tokens; an offending item is refused as
    # it arrives (never shown), and the quadrant still holds 4 to 6 good ones
    assert len(chat.calls) >= 4 and all(c["max_tokens"] <= 500 for c in chat.calls)
    assert 4 <= len(out["data"]["opportunities"]) <= 6


@KEYS
def test_a2_unfixable_offending_opportunity_is_dropped_not_shown(monkeypatch, key):
    rival = BRANDS[key]["rival"]
    bad = f"Target {rival} IP for a crossover bundle"
    # every reply keeps proposing it: the item is dropped, the rest still shows and the quadrant is topped up
    chat = ChatStub(reply(key, "a", extra_opps=[bad]))
    out, _ = swot(monkeypatch, key, chat)
    assert all(bad not in i["text"] for i in out["data"]["opportunities"])


def test_a2_validator_unit_cases():
    assert PG.competitor_item_problems("Target Nintendo IP for crossover", ["Nintendo"])
    assert PG.competitor_item_problems("Use Nintendo characters in ads", ["Nintendo"])
    assert PG.competitor_item_problems("Counterfeit-proof packaging to pirate Samsung designs", ["Samsung"])
    assert PG.competitor_item_problems("Mention Nintendo on the homepage", ["Nintendo"])   # names it, not about competing
    assert not PG.competitor_item_problems("Win family buyers from Nintendo with a lower-priced bundle", ["Nintendo"])
    assert not PG.competitor_item_problems("Launch a student bundle", ["Nintendo"])


@KEYS
def test_a3_cross_brand_wording_triggers_regeneration_and_never_displays(monkeypatch, key):
    leak = ["Introduce B2B SaaS pricing tiers for enterprise buyers", "Adopt SMB SaaS pricing with seat-based plans",
            "Learn from Gymshark community drops", "Copy the Notion template gallery"]
    chat = ChatStub(reply(key, "a", extra_opps=leak[:2], extra_strengths=leak[2:3]), reply(key, "b"))
    out, _ = swot(monkeypatch, key, chat)
    blob = " ".join(all_text(quadrants(out["data"])) + all_text(out["data"]["insights"]))
    for term in ("B2B SaaS", "SMB SaaS", "Gymshark", "Notion", "seat-based"):
        assert term.lower() not in blob.lower(), term
    assert len(chat.calls) >= 2


def test_a3_vocabulary_is_derived_from_the_brand_profile():
    sony = PG.brand_vocabulary(SONY_CTX)
    legal = PG.brand_vocabulary(HARBOUR_CTX)
    assert PG.cross_brand_leaks({"t": "B2B SaaS and SMB SaaS pricing"}, sony)
    assert PG.cross_brand_leaks({"t": "Perfect fit for gym wear"}, sony)
    assert PG.cross_brand_leaks({"t": "Learn from Gymshark"}, legal)
    saas = PG.brand_vocabulary({"industry": "B2B SaaS", "product": "software platform for teams"})
    assert not PG.cross_brand_leaks({"t": "B2B SaaS pricing tiers"}, saas)       # legitimate for a SaaS brand
    assert not PG.cross_brand_leaks({"t": "PlayStation bundles for new gamers"}, sony)


@KEYS
def test_a4_every_item_has_a_source_url_or_an_inferred_label_with_a_reason(monkeypatch, key):
    r = reply(key, "a")
    r["strengths"][0] = {"text": r["strengths"][0]["text"], "source": "https://example.test/report"}
    r["weaknesses"][0] = {"text": r["weaknesses"][0]["text"]}                                  # nothing at all
    r["opportunities"][0] = {"text": r["opportunities"][0]["text"], "source": "inferred"}      # label, no reason
    out, _ = swot(monkeypatch, key, ChatStub(r))
    for q, items in quadrants(out["data"]).items():
        for it in items:
            assert it.get("source_url") or (it.get("inferred") and it.get("reasoning", "").strip()), (q, it)
            assert it["source_label"].startswith(("http", "Inferred: "))
    assert out["data"]["strengths"][0]["source_url"] == "https://example.test/report"
    assert out["data"]["weaknesses"][0]["inferred"] is True


@KEYS
def test_a5_no_placeholder_metrics_only_real_computed_counts(monkeypatch, key):
    r = reply(key, "a")
    r["accuracy"], r["signals"] = None, None
    out, _ = swot(monkeypatch, key, ChatStub(r))
    data = out["data"]
    assert "accuracy" not in data and "signals" not in data
    m = data["metrics"]
    total = sum(len(v) for v in quadrants(data).values())
    assert m["strategic_points"] == total
    assert m["sourced_points"] + m["inferred_points"] == total
    assert m["sourced_share_pct"] in range(0, 101)
    shown_copy = {k: v for k, v in data.items() if k != "quality_gate"}   # the gate's own check names are metadata
    assert not re.search(r"NOT COMPUTED|SIGNAL COUNT|ACCURACY: -", json.dumps(shown_copy), re.I)


@KEYS
def test_a6_rerun_is_a_different_strategy_and_the_result_differs(monkeypatch, key):
    first, _ = swot(monkeypatch, key, ChatStub(reply(key, "a")))
    prev = first["data"]
    prev["provider_chain"] = ["nvidia/nemotron-3.5-bolt-e4b: ok"]
    chat = ChatStub(reply(key, "b"))
    out, _ = swot(monkeypatch, key, chat, rerun=True, prev=prev)
    call = chat.calls[0]
    # the different strategy is the provider order: the provider/model that made the previous result goes last, so
    # another one answers first (the large reasoning model cannot answer a 500-token call, so it is not the lever)
    assert call["avoid_labels"] == ("nvidia/nemotron-3.5-bolt-e4b",)
    assert call["temperature"] > 0.2
    assert "DEEPER SECOND PASS" in chat.prompts[0] and "concrete competitor product lines" in chat.prompts[0]
    assert all(c["max_tokens"] <= 500 for c in chat.calls)
    assert not out.get("kept_previous")
    assert PG.overlap(prev, out["data"]) < 0.70 and PG.differs_materially(prev, out["data"])
    assert out["data"]["run_strategy"]["variant"] == "deeper second pass"


@KEYS
def test_a6_rerun_that_restates_the_first_result_is_regenerated_then_kept_calmly(monkeypatch, key):
    first, _ = swot(monkeypatch, key, ChatStub(reply(key, "a")))
    prev = first["data"]
    same = ChatStub(reply(key, "a"))
    out, _ = swot(monkeypatch, key, same, rerun=True, prev=prev)
    assert out["success"] is True and out["kept_previous"] is True
    assert out["notice"] == "We kept your previous analysis; a fresh one is not available right now. Try again later."
    assert out["data"]["strengths"] == prev["strengths"]          # the previous valid result stays on screen
    assert len(same.calls) >= 2                                    # one regeneration was tried first


@KEYS
def test_a6_rerun_when_every_provider_fails_never_errors_and_never_empties(monkeypatch, key):
    first, _ = swot(monkeypatch, key, ChatStub(reply(key, "a")))
    prev = first["data"]
    for failure in (main._FallbackExhausted(RuntimeError("all down")), "not json at all", {"strengths": []}):
        out, _ = swot(monkeypatch, key, ChatStub(failure), rerun=True, prev=prev)
        assert out["kept_previous"] is True and out["notice"].startswith("We kept your previous analysis")
        assert all(len(v) >= 4 for v in quadrants(out["data"]).values())
        assert "couldn't finish" not in json.dumps(out).lower()


@KEYS
def test_a6_first_ever_run_failing_is_a_friendly_retry_not_a_raw_error(monkeypatch, key):
    chat = ChatStub(main._FallbackExhausted(RuntimeError("all down")))
    with pytest.raises(HTTPException) as e:
        swot(monkeypatch, key, chat)
    detail = e.value.detail
    assert isinstance(detail, dict) and detail["retry"] is True
    assert not re.search(r"Traceback|RuntimeError|all down|\bNone\b", json.dumps(detail))


def test_a6_overlap_measure():
    a = {"strengths": [{"text": "PlayStation is a leading console brand"}]}
    assert PG.overlap(a, {"strengths": [{"text": "PlayStation is a leading console brand!"}]}) == 1.0
    assert PG.overlap(a, {"strengths": [{"text": "Handheld PC gaming pulls players away"}]}) == 0.0


# ═════════════════════════════ B. Audience ═════════════════════════════
def persona(i, **kw):
    p = {"name": f"Persona {i}", "age": 24 + i, "occupation": "Role", "location": "London, UK",
         "device_behavior": "mobile-first", "motivations": [f"motivation {i}"], "objections": [f"objection {i}"],
         "purchase_triggers": [f"trigger {i}"], "pain_points": [f"pain {i}"], "ranked_channels": ["Instagram"],
         "price_tier": "premium", "messaging_angle": f"angle {i}", "day_in_the_life": "A day.",
         "inputs_used": ["Customer type", "Goals", "Channels"], "segment": "core user" if i == 0 else "other",
         "core_activity": "playing games" if i == 0 else "", "market": "United Kingdom"}
    p.update(kw)
    return p


def audience(monkeypatch, key, *replies):
    chat = ChatStub(*replies)
    fakes, b = setup(monkeypatch, key, chat)
    cats = {"sony": dict(customer_type=["Early adopters / innovation seekers", "Performance-focused professionals"],
                         business_type=["Consumer goods / retail brand"], offer=["Technology hardware + software offering"],
                         geographic=["United Kingdom"], customer_drivers=["Interest in Cutting-Edge Technology & Innovation"],
                         pain_points=["Poor product-market fit or low differentiation"], goals=["Increase conversion and revenue"],
                         channels=["Social media and visual platforms"], buying_behavior=["Research-driven decision makers"],
                         technographics=["Mobile-first and app-first audiences"]),
            "legal": dict(customer_type=["Small business owners / founders"], business_type=["Professional services / consultancy"],
                          offer=["Consulting / strategy services"], geographic=["United Kingdom"],
                          customer_drivers=["Values Authenticity & Transparency"], pain_points=["High operational or delivery costs"],
                          goals=["Reduce friction and speed up adoption"], channels=["Email and direct customer outreach"],
                          buying_behavior=["Research-driven decision makers"], technographics=["Privacy-conscious technology users"])}[key]
    req = main.AudienceRequest(industry=b["industry"], product_service=b["ctx"]["product_service"],
                               target_description="Adults 18-45", **cats)
    return run(main.build_personas(req, current_user=b["user"])), chat


def shown(out):
    return out["personas"]["personas"]


@KEYS
def test_b1_validation_notes_are_never_returned_or_displayed(monkeypatch, key):
    # ages outside the range + a persona missing fields: the old route returned "Persona 2 still failed validation..."
    bad = [persona(0, age=61), persona(1), persona(2, age=70), persona(3)]
    out, _ = audience(monkeypatch, key, {"personas": bad})
    assert out["validation_warnings"] == [] and out["input_distribution_warnings"] == []
    copy = {k: v for k, v in out["personas"].items() if k not in ("provider_chain", "quality_gate", "fallback_used")}
    assert not re.search(r"validation|failed|clamped|regeneration", json.dumps(copy), re.I)
    assert all(PV.persona_complete(p) for p in shown(out))


@KEYS
def test_b2_a_persona_missing_required_fields_is_never_shown_and_four_complete_ones_exist(monkeypatch, key):
    marcus = persona(1, name="Marcus Thorne", pain_points=[], ranked_channels=[], motivations=[], objections=[], inputs_used=[])
    out, chat = audience(monkeypatch, key, {"personas": [persona(0), marcus, persona(2)]})
    ps = shown(out)
    assert len(ps) == 4 and all(PV.persona_complete(p) for p in ps)
    assert "Marcus Thorne" not in [p["name"] for p in ps]
    for p in ps:
        for f in ("pain_points", "ranked_channels", "motivations", "objections", "inputs_used"):
            assert p[f], (p["name"], f)
    assert out.get("audience_note") is None
    assert len({p["name"] for p in ps}) == 4


def test_b2_with_too_few_inputs_it_shows_fewer_complete_personas_with_an_honest_note(monkeypatch):
    incomplete = persona(1, pain_points=[], inputs_used=[])
    chat = ChatStub({"personas": [persona(0), incomplete]})
    monkeypatch.setattr(PV, "fallback_personas", lambda **k: [])      # nothing can be built from the inputs
    fakes, b = setup(monkeypatch, "sony", chat)
    req = main.AudienceRequest(industry="Consumer Electronics", product_service=SONY_CTX["product_service"],
                               target_description="Adults 18-45")
    out = run(main.build_personas(req, current_user=SONY_USER))
    assert len(shown(out)) == 1 and all(PV.persona_complete(p) for p in shown(out))
    assert out["audience_note"].startswith("We could build 1 complete audience type")


@KEYS
def test_b3_apparel_wording_never_reaches_a_non_apparel_brand(monkeypatch, key):
    leaky = persona(1, motivations=["Demand for Superior Quality & Perfect Fit"],
                    pain_points=["Sizing and fit for gym wear"], messaging_angle="Perfect fit activewear")
    out, _ = audience(monkeypatch, key, {"personas": [persona(0), leaky, persona(2), persona(3)]})
    blob = json.dumps(out["personas"]).lower()
    for term in ("perfect fit", "gym wear", "activewear", "sizing"):
        assert term not in blob, term


def test_b3_no_hardcoded_apparel_wording_in_audience_label_lists_or_prompts():
    root = os.path.join(os.path.dirname(__file__), "..", "..", "Frontend")
    src = open(os.path.join(root, "app", "audience", "page.tsx"), encoding="utf-8").read()
    labels = open(os.path.join(root, "lib", "audienceLabels.ts"), encoding="utf-8").read()
    apparel = re.compile(r"perfect fit|body types?|body positivity|gymshark|apparel|activewear|gym wear|fashion capitals", re.I)
    assert not apparel.search(src), apparel.search(src)
    assert not apparel.search(labels)
    prompt_src = open(os.path.join(os.path.dirname(__file__), "..", "app", "foundations", "profile_views.py"), encoding="utf-8").read()
    assert not re.search(r"for gym wear and activewear", prompt_src)
    main_src = open(os.path.join(os.path.dirname(__file__), "..", "main.py"), encoding="utf-8").read()
    assert "sizing/fit, stock-outs/drop FOMO" not in main_src


# ═════════════════════════════ C. Brand DNA ═════════════════════════════
def dna_reply(key):
    brand, rival = BRANDS[key]["brand"], BRANDS[key]["rival"]
    return {
        "positioning_statement": f"{brand} is better than {rival} at what customers care about. {brand} makes every day better.",
        "brand_voice": "Premium and warm", "slogan": "A model slogan",
        "tagline_alternatives": [{"text": "Be moved", "rationale": "ties to the slogan"}],
        "key_differentiators": [
            {"text": f"- {brand} ecosystem across its whole range", "proof_points": [{"inferred": True, "reasoning": "from the brand inputs"}]},
            {"text": "Sensor technology", "proof_points": [{"url": "https://brand.example/product", "reasoning": "product page"}]}],
        "voice_guide": {"dos": ["a", "b", "c", "d", "e"], "donts": ["a", "b", "c", "d", "e"],
                        "sample_captions": [f"{brand} one", f"{brand} two", f"{brand} three"]},
        "competitive_advantage": f"An integrated offer from {brand}. Unlike {rival} it is complete. Introduce SMB SaaS pricing.",
        "platform_strategy": {"platform": "Instagram", "strategy": f"{brand} shows products in use",
                              "note": "The live profile was fetched and the strategy follows it."},
        "competitor_context_note": f"This positioning is grounded in a direct contrast with {rival}.",
    }


@KEYS
def test_c_brand_dna_no_system_note_role_map_template_and_no_unsupported_competitor_contrast(monkeypatch, key):
    b = BRANDS[key]
    chat = ChatStub(dna_reply(key))
    fakes, _ = setup(monkeypatch, key, chat)
    req = main.BrandDNARequest(brand_name=b["brand"], industry=b["industry"], tone="Premium", colors=b["ctx"]["colors"],
                               product_service=b["ctx"]["product_service"], target_market=b["ctx"]["target_market"],
                               slogan=b["ctx"]["slogan"], known_competitors=b["competitors"])
    dna = run(main.analyze_brand(req, current_user=b["user"]))["brand_dna"]
    blob = json.dumps(dna)
    assert not re.search(r"live profile was fetched|could not be fetched|known at generation time", blob, re.I)
    assert dna["platform_strategy"].get("note", "") == ""
    # colour role map in plain language
    rm = dna["colour_role_map"]
    assert rm["roles"] and rm["summary"] and all("plain" in x for x in rm["text_on_background"] + rm["never_for_text"])
    # one differentiator template: claim + (source | Inferred + reason)
    for d in dna["differentiators"]:
        assert not BULLET.match(d["text"])
        assert d["source_label"].startswith("http") or d["source_label"].startswith("Inferred: ")
    # no competitor contrast without Fact Sheet support, no cross-industry wording, phrased as the brand's strength
    rival = b["rival"]
    assert rival.lower() not in (dna["positioning_statement"] + dna["competitive_advantage"]).lower()
    assert "smb saas" not in blob.lower()
    assert dna["positioning_statement"].strip() and dna["competitive_advantage"].strip()


def test_c_g4_system_notes_are_caught_for_every_engine():
    for engine in ("brand_dna", "audience", "swot", "insights", "competitor_map"):
        for note in ("The live profile was fetched", "Validation notes: Persona 2 still failed validation",
                     "SIGNAL COUNT NOT COMPUTED 12", "after regeneration", "correlation_id abc"):
            g = QG.evaluate(engine, {"summary": f"Fine copy. {note}", "inputs_used": ["x"]})
            assert any(c["id"] == "G4" and c["status"] == "fail" for c in g["checks"]), (engine, note)
    # and the repair step removes the sentence rather than blocking the user
    out = {"text": "Good sentence. The live profile was fetched. Another good one."}
    QG.repair(out)
    assert "fetched" not in out["text"] and "Good sentence." in out["text"]


def test_c_role_map_is_plain_language_not_a_raw_pair_dump():
    rm = PV.colour_role_map(["#000000", "#FFFFFF", "#4A5568", "#E2E8F0"])
    assert {"roles", "text_on_background", "never_for_text", "summary"} <= set(rm)
    assert all(re.search(r"text on", x["plain"]) for x in rm["text_on_background"] + rm["never_for_text"])
    assert PV.colour_name("#000000") == "black" and PV.colour_name("#FFFFFF") == "white"


# ═════════════════════════════ D. Global ═════════════════════════════
@KEYS
def test_d1_a_blocked_generation_returns_the_last_gate_passing_result_not_an_error(monkeypatch, key):
    first, b = swot(monkeypatch, key, ChatStub(reply(key, "a")))
    good = first["data"]
    # a later run whose output fails a critical gate check (4 items needed, only 1 ever provided)
    thin = reply(key, "b")
    for q in ("strengths", "weaknesses", "opportunities", "threats"):
        thin[q] = thin[q][:1]
    out, _ = swot(monkeypatch, key, ChatStub(thin), prev=good)
    assert out["kept_previous"] is True and out["data"]["strengths"] == good["strengths"]


def test_d1_every_generation_passes_through_the_quality_gate():
    src = open(os.path.join(os.path.dirname(__file__), "..", "main.py"), encoding="utf-8").read()
    for engine in ("swot", "audience", "brand_dna"):
        assert re.search(rf'_finalize_or_block\(\s*"{engine}"', src), engine


def test_d3_sony_pilot_summary_no_dashes_no_cross_brand_no_notes_labelled(monkeypatch):
    """The one-glance regression: SWOT clean, labelled and no notes; rerun differs; audience complete."""
    out, _ = swot(monkeypatch, "sony", ChatStub(reply("sony", "a", bullets="-")))
    d = out["data"]
    assert PG.leading_bullets(d) == []
    assert PG.cross_brand_leaks(quadrants(d), PG.brand_vocabulary(SONY_CTX)) == []
    assert PG.system_note_hits(quadrants(d)) == []
    assert all(i.get("source_url") or i.get("inferred") for v in quadrants(d).values() for i in v)
    d["provider_chain"] = ["nvidia/nemotron-3.5-bolt-e4b: ok"]
    rerun, _ = swot(monkeypatch, "sony", ChatStub(reply("sony", "b")), rerun=True, prev=d)
    assert PG.differs_materially(d, rerun["data"])
    aud, _ = audience(monkeypatch, "sony", {"personas": [persona(0), persona(1, pain_points=[]), persona(2), persona(3)]})
    assert len(shown(aud)) == 4 and aud["validation_warnings"] == []


# ═════════════════════════════ LIVE (quota permitting) ═════════════════════════════
live = pytest.mark.skipif(os.getenv("SONY_LIVE") != "1", reason="set SONY_LIVE=1 to run against the real providers")


@live
@KEYS
def test_live_swot_and_rerun(monkeypatch, key):
    fakes, b = setup(monkeypatch, key, None)
    req = main.SWOTRequest(brand_name=b["brand"], industry=b["industry"], competitors=b["competitors"])
    first = run(main.swot_analyze(req, current_user=b["user"]))["data"]
    vocab = PG.brand_vocabulary(b["ctx"])
    for data in (first,):
        assert PG.leading_bullets(data) == [] and PG.cross_brand_leaks(quadrants(data), vocab) == []
        assert all(i.get("source_url") or i.get("inferred") for v in quadrants(data).values() for i in v)
    prev = json.loads(json.dumps(first))
    print(f"\nLIVE swot[{key}] first: counts={ {q: len(v) for q, v in quadrants(first).items()} } "
          f"chain={[c for c in (first.get('provider_chain') or []) if c.endswith(': ok')][:3]}")

    async def _prev(*a, **k):
        return json.loads(json.dumps(prev))
    monkeypatch.setattr(main, "_swot_previous_valid", _prev)
    again = run(main.swot_analyze(main.SWOTRequest(brand_name=b["brand"], industry=b["industry"],
                                                   competitors=b["competitors"], rerun=True), current_user=b["user"]))
    assert again["success"] is True
    kept = bool(again.get("kept_previous"))
    print(f"LIVE swot[{key}] rerun: kept_previous={kept} "
          f"overlap={None if kept else round(PG.overlap(prev, again['data']), 2)}")
    if not kept:
        assert PG.differs_materially(prev, again["data"])


@live
@KEYS
def test_live_audience_four_complete_personas(monkeypatch, key):
    out, _ = audience(monkeypatch, key, {})
    ps = shown(out)
    print(f"\nLIVE audience[{key}]: personas={len(ps)} kept_previous={bool(out.get('kept_previous'))} "
          f"chain={[c for c in (out['personas'].get('provider_chain') or []) if c.endswith(': ok')][:4]}")
    assert len(ps) >= 3 and all(PV.persona_complete(p) for p in ps)
    assert out["validation_warnings"] == []


# ═════════════ D1: one regeneration with a different model order before the cached result ═════════════
def _blocked():
    return HTTPException(status_code=422, detail={"message": "x", "retry": True, "quality_gate": {"blocked": True}})


def test_d1_gate_block_regenerates_once_with_a_different_model_order_then_succeeds():
    seen = []

    async def core(req, user):
        seen.append((main._REGEN_ORDER_CTX.get(), main._ALLOW_CACHED_CTX.get()))
        if len(seen) == 1:
            raise _blocked()
        return {"ok": True}
    assert run(main._regenerate_once_on_gate_block(core, None, None)) == {"ok": True}
    assert seen == [(False, False), (True, True)]      # 2nd attempt: other order, cached fallback now allowed


def test_d1_second_block_is_the_only_point_where_the_cached_result_applies_and_other_errors_are_not_retried():
    calls = []

    async def always(req, user):
        calls.append(main._ALLOW_CACHED_CTX.get())
        raise _blocked()
    with pytest.raises(HTTPException):
        run(main._regenerate_once_on_gate_block(always, None, None))
    assert calls == [False, True]

    n = []

    async def other(req, user):
        n.append(1)
        raise HTTPException(status_code=502, detail={"retry": True})
    with pytest.raises(HTTPException):
        run(main._regenerate_once_on_gate_block(other, None, None))
    assert n == [1]


def test_d1_regen_order_reverses_models_and_demotes_the_first_provider(monkeypatch):
    captured = {}

    def fake(models, messages, max_tokens, temperature):
        captured["models"] = models
        return []
    monkeypatch.setattr(main, "_ordered_text_candidates", fake)
    t = main._REGEN_ORDER_CTX.set(True)
    try:
        with pytest.raises(Exception):
            run(REAL_CHAT([{"role": "user", "content": "x"}], models=("a", "b", "c")))
    finally:
        main._REGEN_ORDER_CTX.reset(t)
    assert captured["models"] == ("c", "b", "a")


def test_d1_audience_and_brand_dna_routes_go_through_the_regeneration_wrapper():
    import inspect
    assert "_regenerate_once_on_gate_block" in inspect.getsource(main.build_personas)
    assert "_regenerate_once_on_gate_block" in inspect.getsource(main.analyze_brand)
