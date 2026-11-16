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


def _sources(brand) -> str:
    """What the brand already does, per the brand itself: the inputs on its Brand Profile (the same facts the SWOT
    engine is told never to list as opportunities)."""
    b = E.profile(brand)
    lines = [f"- product/service it sells today: {b['product']}", f"- customers it targets today: {b['target']}",
             f"- markets it serves today: {', '.join(b['markets'])}"]
    for k, v in (b.get("audience_inputs") or {}).items():
        if v:
            lines.append(f"- {k.replace('_', ' ')}: {', '.join(v) if isinstance(v, list) else v}")
    return "SOURCE - the brand's own profile (what it states it already does or offers):\n" + "\n".join(lines)


@pytest.mark.check("SW4")
def test_sw4_opportunities_not_already_true(brand, run_no, run_dir):
    """[JUDGE with sources] The judge rules only against the brand's own profile (_sources), so the verdict does not
    drift with what the model happens to remember about the brand. Real-world sources (a public encyclopedia article
    for a real brand) need an HTTP client identity the owner supplies, so they are not used here."""
    opps = _quadrant(_swot(brand, run_no, run_dir), "opportunities")
    assert opps, "no opportunities"
    name = E.profile(brand)["name"]
    out = judge.ask(f"Judge ONLY against the SOURCES. Is every OPPORTUNITY below something {name} does NOT already do "
                    "or have today? Answer no only if a source shows that the brand already does or has that thing "
                    "(for example an opportunity to open flagship stores when the sources show it already runs them, "
                    "or one that just restates the product or customers in its own inputs). If the sources say nothing "
                    "about an item, it is not shown to be already true: answer yes. In the evidence, quote the source "
                    "sentence.",
                    "OPPORTUNITIES:\n" + json.dumps(opps, ensure_ascii=False)[:1800] + "\n\nSOURCES:\n" + _sources(brand))
    assert out["answer"] == "yes", out["evidence"]
