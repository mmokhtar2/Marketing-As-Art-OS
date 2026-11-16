"""G1-G10: global checks, run for every engine and for both brands."""
import json

import pytest

from evals.helpers import engines as E, text_checks as T

TEXT_ENGINES = ["brand_dna", "audience", "swot", "intelligence", "strategy", "market_opportunity"]
NAMED = ["swot", "strategy", "intelligence", "market_opportunity"]


def _content(brand, run_no, run_dir):
    return E.ok(brand, "content", run_no, run_dir, platform="Instagram")


@pytest.mark.check("G1")
@pytest.mark.parametrize("engine", NAMED)
def test_g1_brand_name_present(brand, run_no, run_dir, engine):
    data = E.ok(brand, engine, run_no, run_dir)
    assert E.profile(brand)["name"].lower() in json.dumps(data).lower(), f"{engine}: brand name absent"


@pytest.mark.check("G2")
@pytest.mark.parametrize("engine", TEXT_ENGINES + ["content"])
def test_g2_no_forbidden_terms(brand, run_no, run_dir, engine):
    data = _content(brand, run_no, run_dir) if engine == "content" else E.ok(brand, engine, run_no, run_dir)
    markets = E.profile(brand)["markets"]
    hits = T.forbidden_terms(data, markets)
    assert not hits, hits[:5]
    share = T.gulf_share(data)
    assert share <= 1 / len(markets) + 0.15, f"Gulf/MENA framing in {share:.0%} of text blocks"


@pytest.mark.check("G3")
def test_g3_failure_is_not_success(run_no, brand, run_dir):
    status, data = E.generate(brand, "content", 1, run_dir, platform="NotARealPlatform")
    posts = E.find_all(data, "posts", "content", "items") if isinstance(data, (dict, list)) else []
    assert status >= 400 or not any(posts), f"unsupported platform returned HTTP {status} with posts"


@pytest.mark.check("G4")
@pytest.mark.parametrize("engine", TEXT_ENGINES + ["content"])
def test_g4_no_internal_tokens(brand, run_no, run_dir, engine):
    data = _content(brand, run_no, run_dir) if engine == "content" else E.ok(brand, engine, run_no, run_dir)
    hits = T.internal_tokens(data)
    assert not hits, hits[:5]


@pytest.mark.check("G5")
@pytest.mark.parametrize("engine", ["content", "brand_dna", "swot", "strategy"])
def test_g5_no_invented_statistics(brand, run_no, run_dir, engine):
    data = _content(brand, run_no, run_dir) if engine == "content" else E.ok(brand, engine, run_no, run_dir)
    sourced = [str(v) for v in E.find_all(data, "ledger", "sources")]
    hits = T.unsourced_numbers(data, sourced)
    assert not hits, hits[:5]


@pytest.mark.check("G6")
@pytest.mark.parametrize("engine", ["audience", "strategy", "market_opportunity"])
def test_g6_markets_are_canonical(brand, run_no, run_dir, engine):
    data = E.ok(brand, engine, run_no, run_dir)
    found = [m for v in E.find_all(data, "markets", "market", "location", "locations", "region")
             for m in (v if isinstance(v, list) else [v]) if isinstance(m, str)]
    suggested = [m for v in E.find_all(data, "suggested_expansion", "suggested_markets") for m in (v or [])]
    assert found, f"{engine}: no market field in output"
    bad = T.outside_markets(found, E.profile(brand)["markets"], suggested)
    assert not bad, bad[:5]


@pytest.mark.check("G7")
@pytest.mark.parametrize("engine", ["swot", "intelligence", "market_opportunity", "competitor"])
def test_g7_competitors_match_fact_sheet(brand, run_no, run_dir, engine):
    blob = json.dumps(E.ok(brand, engine, run_no, run_dir)).lower()
    for c in E.profile(brand)["competitors"]:
        assert c["name"].lower() in blob, f"{engine}: competitor {c['name']} missing"
    assert "aloyoga.com" not in blob or "alo yoga" in blob


@pytest.mark.check("G8")
@pytest.mark.parametrize("engine", ["intelligence", "market_opportunity", "swot"])
def test_g8_one_sentiment_method(brand, run_no, run_dir, engine):
    for s in E.find_all(E.ok(brand, engine, run_no, run_dir), "sentiment", "sentiment_score"):
        if isinstance(s, dict) and s.get("status") != "not computed":
            assert s.get("sources") and s.get("sample_size") and s.get("timestamp"), f"unsourced sentiment: {s}"
        else:
            assert not isinstance(s, (int, float)), f"{engine}: bare sentiment number {s}"


@pytest.mark.check("G9")
@pytest.mark.parametrize("engine", TEXT_ENGINES + ["content"])
def test_g9_inputs_used_trace(brand, run_no, run_dir, engine):
    data = _content(brand, run_no, run_dir) if engine == "content" else E.ok(brand, engine, run_no, run_dir)
    assert T.has_inputs_used(data), f"{engine}: no inputs_used trace"


@pytest.mark.check("G10")
@pytest.mark.parametrize("engine", TEXT_ENGINES + ["content"])
def test_g10_isolation(brand, run_no, run_dir, engine):
    data = _content(brand, run_no, run_dir) if engine == "content" else E.ok(brand, engine, run_no, run_dir)
    hits = T.cross_brand_terms(data, E.other(brand)["terms"][:3])
    assert not hits, hits[:5]
