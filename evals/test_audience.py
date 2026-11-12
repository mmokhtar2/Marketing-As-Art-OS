"""AU1-AU4: Audience personas."""
import json
import re

import pytest

from evals.helpers import engines as E, text_checks as T

FIELDS = ["motivations", "objections", "purchase_triggers", "price_tier", "messaging_angle", "ranked_channels",
          "device_behaviour", "inputs_used"]


def _personas(brand, run_no, run_dir):
    data = E.ok(brand, "audience", run_no, run_dir)
    ps = [p for v in E.find_all(data, "personas") if isinstance(v, list) for p in v if isinstance(p, dict)]
    assert ps, "no personas in response"
    return data, ps


def _ages(p):
    return [int(n) for n in re.findall(r"\b(\d{2})\b", str(p.get("age") or p.get("age_range") or ""))]


@pytest.mark.check("AU1")
def test_au1_count_and_ages(brand, run_no, run_dir):
    _, ps = _personas(brand, run_no, run_dir)
    lo, hi = E.profile(brand)["age_range"]
    assert 4 <= len(ps) <= 5, f"{len(ps)} personas"
    for p in ps:
        ages = _ages(p)
        assert ages and all(lo <= a <= hi for a in ages), f"persona age {ages} outside {lo}-{hi}"
    if brand.label == "gymshark":
        assert any(max(_ages(p)) <= 24 for p in ps), "no 18-24 persona"
        assert any(re.search(r"lift", json.dumps(p), re.I) for p in ps), "no core lifter persona"


@pytest.mark.check("AU2")
def test_au2_required_fields(brand, run_no, run_dir):
    for p in _personas(brand, run_no, run_dir)[1]:
        missing = [f for f in FIELDS if not p.get(f)]
        assert not missing, f"persona {p.get('name')} missing {missing}"


@pytest.mark.check("AU3")
def test_au3_locations_canonical(brand, run_no, run_dir):
    for p in _personas(brand, run_no, run_dir)[1]:
        loc = p.get("market") or p.get("location")
        assert loc, f"persona {p.get('name')} has no market"
        bad = T.outside_markets([loc] if isinstance(loc, str) else loc, E.profile(brand)["markets"])
        assert not bad, f"persona location outside canonical markets: {bad}"


@pytest.mark.check("AU4")
def test_au4_input_weighting_and_conflicts(brand, run_no, run_dir):
    data, _ = _personas(brand, run_no, run_dir)
    weights = [w for v in E.find_all(data, "input_weights") if isinstance(v, dict) for w in v.values()]
    assert weights, "no input_weights reported"
    assert max(float(w) for w in weights) <= 0.40, f"one input contributes {max(weights):.0%}"
    if brand.label == "gymshark":
        assert any(E.find_all(data, "input_conflicts", "warnings")), "no warning for the conflicting inputs"
