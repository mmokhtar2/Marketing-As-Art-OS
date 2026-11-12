"""SW1-SW4: SWOT."""
import json

import pytest

from evals.helpers import engines as E, judge

QUADRANTS = ["strengths", "weaknesses", "opportunities", "threats"]


def _swot(brand, run_no, run_dir):
    return E.ok(brand, "swot", run_no, run_dir)


def _quadrant(data, q):
    v = E.find_all(data, q)
    return v[0] if v and isinstance(v[0], list) else []


@pytest.mark.check("SW1")
@pytest.mark.parametrize("q", QUADRANTS)
def test_sw1_items_sourced(brand, run_no, run_dir, q):
    items = _quadrant(_swot(brand, run_no, run_dir), q)
    assert 4 <= len(items) <= 6, f"{q}: {len(items)} items"
    for i in items:
        assert isinstance(i, dict) and (i.get("source_url") or i.get("source") or i.get("inferred")), \
            f"{q} item without source or inferred label: {str(i)[:120]}"


@pytest.mark.check("SW2")
def test_sw2_risks_scored_with_counter_strategy(brand, run_no, run_dir):
    risks = [r for v in E.find_all(_swot(brand, run_no, run_dir), "risks", "ranked_risks") if isinstance(v, list)
             for r in v]
    assert risks, "no ranked risks"
    for r in risks:
        assert float(r["impact"]) * float(r["likelihood"]) == pytest.approx(float(r["score"])), f"bad arithmetic: {r}"
        cs = r.get("counter_strategy") or {}
        missing = [k for k in ("owner_role", "kpi", "timeframe") if not cs.get(k)]
        assert not missing, f"counter-strategy missing {missing}"


@pytest.mark.check("SW3")
def test_sw3_competitors_from_fact_sheet(brand, run_no, run_dir):
    data = _swot(brand, run_no, run_dir)
    user = {c["name"].lower() for c in E.profile(brand)["competitors"]}
    comps = [c for v in E.find_all(data, "competitors") if isinstance(v, list) for c in v]
    assert comps, "SWOT lists no competitors"
    for c in comps:
        name = (c.get("name") if isinstance(c, dict) else str(c)).lower()
        if name not in user:
            assert isinstance(c, dict) and c.get("origin") == "added by system" and c.get("reason"), \
                f"unlabelled competitor {name}"


@pytest.mark.check("SW4")
def test_sw4_opportunities_not_already_true(brand, run_no, run_dir):
    opps = _quadrant(_swot(brand, run_no, run_dir), "opportunities")
    assert opps, "no opportunities"
    out = judge.ask(f"Is every item below something {E.profile(brand)['name']} does NOT already do today "
                    "(for example it must not list opening flagship stores if the brand already has them)?",
                    json.dumps(opps, ensure_ascii=False))
    assert out["answer"] == "yes", out["evidence"]
