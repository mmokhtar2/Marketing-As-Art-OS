"""W11 (AU1-AU4) and W12 (BD1-BD5): Audience and Brand DNA, in-process with
the model stubbed. Applies the assertions of evals/test_audience.py and
evals/test_brand_dna.py."""
import json
import re

import pytest
from fastapi import HTTPException

from tests._route_harness import E, Fakes, M, T, USERS, main, run
from app.foundations import profile_views as PV  # noqa: E402

FIELDS = ["motivations", "objections", "purchase_triggers", "price_tier", "messaging_angle", "ranked_channels",
          "device_behaviour", "inputs_used", "pain_points"]
CATS = [["Customer type", "Geographic markets", "Channels"], ["Business type", "Offer", "Goals"],
        ["Customer drivers", "Pain points", "Technographics"], ["Buying behavior", "Goals", "Customer type"]]


def _persona(i, age, location, segment="other", **kw):
    return {"name": f"P{i}", "age": age, "occupation": "x", "location": location, "device_behavior": "mobile-first",
            "motivations": ["m"], "objections": ["o"], "purchase_triggers": ["t"], "pain_points": ["p"], "ranked_channels": ["Instagram"],
            "price_tier": "mid-market", "messaging_angle": "a", "inputs_used": CATS[i], "segment": segment, **kw}


GOOD = {"personas": [_persona(0, 21, "Manchester, UK"), _persona(1, 28, "New York", "core user", occupation="Lifter", core_activity="weightlifting"),
                     _persona(2, 32, "Dubai"), _persona(3, 25, "London")]}


def _audience(fakes, reply):
    fakes.reply(reply)
    req = main.AudienceRequest(industry="E-Commerce & Retail", product_service="gym wear",
                               target_description="18-34 worldwide", geographic=["UK", "US", "UAE", "global"],
                               business_type=["subscription-based service model"],
                               offer=["sustainability-focused product"])
    return run(main.build_personas(req, current_user=USERS["gymshark"]))


def test_au1_au2_au3_personas_meet_the_contract(monkeypatch):
    fakes = Fakes(monkeypatch)
    data = _audience(fakes, GOOD)
    ps = [p for v in E.find_all(data, "personas") if isinstance(v, list) for p in v if isinstance(p, dict)]
    assert 4 <= len(ps) <= 5
    for p in ps:
        ages = [int(n) for n in re.findall(r"\b(\d{2})\b", str(p.get("age")))]
        assert ages and all(18 <= a <= 34 for a in ages)
        assert not [f for f in FIELDS if not p.get(f)]
        assert not T.outside_markets([p["market"]], ["UK", "US", "UAE", "Global"])
    assert any(int(p["age"]) <= 24 for p in ps) and any(re.search("lift", json.dumps(p), re.I) for p in ps)
    assert [p["market"] for p in ps] == ["UK", "US", "UAE", "UK"]
    assert "core user" in fakes.prompts[0] and "aged 18-24" in fakes.prompts[0]
    gate = {c["id"]: c["status"] for c in data["personas"]["quality_gate"]["checks"]}
    assert all(gate[k] == "pass" for k in ("AU1", "AU2", "AU3", "AU4"))


def test_au4_input_weights_capped_and_conflicting_inputs_warned(monkeypatch):
    data = _audience(Fakes(monkeypatch), GOOD)
    weights = [w for v in E.find_all(data, "input_weights") if isinstance(v, dict) for w in v.values()]
    assert weights and max(weights) <= 0.40 and sum(weights) == pytest.approx(1.0, abs=0.02)
    assert any(E.find_all(data, "input_conflicts", "warnings")), "subscription + sustainability apparel is flagged"


def test_failures_are_reported_on_the_gate_not_retried_in_a_correction_loop(monkeypatch):
    # personas are built one call at a time (the next call is steered by a directive), so there is no whole-set
    # correction retry any more: four complete personas end the loop and the gate reports what is still wrong
    fakes = Fakes(monkeypatch)
    bad = {"personas": [_persona(i, 27, "Paris") for i in range(4)]}
    data = _audience(fakes, bad)
    assert len(fakes.prompts) == 1 and "CORRECTION REQUIRED" not in fakes.prompts[0]
    gate = {c["id"]: c for c in data["personas"]["quality_gate"]["checks"]}
    assert gate["AU1"]["status"] == "fail" and gate["AU3"]["status"] == "fail"
    assert all(p["market"] is None for p in data["personas"]["personas"]), "an outside location is never relabelled"


DNA = {
    "positioning_statement": "Gymshark is the lifting-first alternative to Lululemon.", "brand_voice": "bold",
    "slogan": "A model-invented slogan",
    "tagline_alternatives": [{"text": "Lift your vision", "rationale": "ties lifting to the slogan"}, {"text": "No reason"}],
    "key_differentiators": [
        {"text": "Creator community", "proof_points": [{"url": "https://instagram.com/gymshark", "reasoning": "profile"}]},
        {"text": "Lifting heritage", "proof_points": [{"inferred": True, "reasoning": "from the brand inputs"}]}],
    "voice_guide": {"dos": ["a", "b", "c", "d", "e"], "donts": ["a", "b", "c", "d", "e"],
                    "sample_captions": ["Gymshark one", "Gymshark two", "Gymshark three"]},
    "platform_strategy": {"platform": "Instagram", "strategy": "s"},
}


def _dna(fakes, reply, **over):
    fakes.reply(reply)
    body = dict(brand_name="Gymshark", industry="E-Commerce & Retail", tone="Energetic & Youthful",
                colors=["#000000", "#FFFFFF", "#4A5568", "#E2E8F0"], product_service="gym wear",
                target_market="18-34 worldwide", slogan="Be a visionary.",
                known_competitors=[{"name": "Lululemon", "url": "https://lululemon.com"}])
    body.update(over)
    return run(main.analyze_brand(main.BrandDNARequest(**body), current_user=USERS["gymshark"]))


def test_bd1_slogan_preserved_and_alternatives_have_rationale(monkeypatch):
    data = _dna(Fakes(monkeypatch), DNA)
    slogans = [s for s in E.find_all(data, "slogan", "primary_slogan") if isinstance(s, str)]
    assert "Be a visionary." in slogans and "A model-invented slogan" not in json.dumps(data)
    alts = [a for v in E.find_all(data, "tagline_alternatives", "taglines") if isinstance(v, list) for a in v]
    assert alts and all(a.get("rationale") for a in alts)


def test_bd2_bd3_voice_guide_and_recomputed_colour_pairings(monkeypatch):
    data = _dna(Fakes(monkeypatch), DNA)
    do, dont = E.find_all(data, "do", "dos"), E.find_all(data, "dont", "donts")
    assert len(do[0]) >= 5 and len(dont[0]) >= 5 and len(E.find_all(data, "sample_captions")[0]) >= 3
    blob = json.dumps(data).upper()
    assert all(c in blob for c in ["#000000", "#FFFFFF", "#4A5568", "#E2E8F0"])
    pairs = [p for v in E.find_all(data, "allowed_pairings", "banned_pairings") if isinstance(v, list) for p in v]
    assert len(pairs) == 12
    for p in pairs:
        assert abs(float(p["contrast_ratio"]) - M.contrast(p["foreground"], p["background"])) <= 0.05
    banned = {(p["foreground"], p["background"]) for p in data["brand_dna"]["banned_pairings"]}
    assert ("#FFFFFF", "#E2E8F0") in banned and ("#000000", "#FFFFFF") not in banned


def test_bd4_bd5_differentiators_sourced_and_competitor_statements_tied_to_fact_sheet(monkeypatch):
    fakes = Fakes(monkeypatch)
    fakes.contexts["brand-gym"]["competitor_fact_sheet"] = {"lululemon": {
        "name": "Lululemon", "positioning_claim": "Premium studio athleisure", "price_tier": "Premium",
        "fetch_status": "sourced", "source_url": "https://lululemon.com"}}
    data = _dna(fakes, DNA)
    diffs = [d for v in E.find_all(data, "differentiators") if isinstance(v, list) for d in v]
    assert diffs and all(d.get("source_url") or (d.get("inferred") and d.get("reasoning")) for d in diffs)
    stmts = [s for v in E.find_all(data, "competitor_statements", "competitor_comparison") if isinstance(v, list) for s in v]
    assert stmts and all(s.get("fact_sheet_field") for s in stmts)
    assert {s["fact_sheet_field"] for s in stmts} == {"positioning_claim", "price_tier"}


def test_bd2_short_voice_guide_is_blocked(monkeypatch):
    bad = {**DNA, "voice_guide": {"dos": ["a"], "donts": ["b"], "sample_captions": ["Gymshark"]}}
    with pytest.raises(HTTPException) as e:
        _dna(Fakes(monkeypatch), bad)
    assert e.value.status_code == 422 and "BD2" in e.value.detail["quality_gate"]["critical_failures"]


def test_colour_pairings_are_pure_arithmetic():
    allowed, banned = PV.colour_pairings(["#000000", "#FFFFFF"])
    assert [p["contrast_ratio"] for p in allowed] == [21.0, 21.0] and banned == []
