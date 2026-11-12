"""BD1-BD5: Brand DNA."""
import json
import re

import pytest

from evals.helpers import engines as E, math_checks as M


def _dna(brand, run_no, run_dir):
    return E.ok(brand, "brand_dna", run_no, run_dir)


@pytest.mark.check("BD1")
def test_bd1_slogan_preserved(brand, run_no, run_dir):
    data = _dna(brand, run_no, run_dir)
    slogans = [s for s in E.find_all(data, "slogan", "primary_slogan") if isinstance(s, str)]
    assert E.profile(brand)["slogan"] in slogans, f"input slogan not the primary slogan: {slogans[:3]}"
    alts = [a for v in E.find_all(data, "tagline_alternatives", "taglines") if isinstance(v, list) for a in v]
    assert alts and all(isinstance(a, dict) and a.get("rationale") for a in alts), "tagline alternative without rationale"


@pytest.mark.check("BD2")
def test_bd2_voice_guide(brand, run_no, run_dir):
    data = _dna(brand, run_no, run_dir)
    do, dont = E.find_all(data, "do", "dos"), E.find_all(data, "dont", "donts", "don't")
    caps = E.find_all(data, "sample_captions")
    assert do and len(do[0]) >= 5 and dont and len(dont[0]) >= 5, "voice guide needs 5 do and 5 don't"
    assert caps and len(caps[0]) >= 3, "voice guide needs 3 sample captions"
    assert not re.search(r"\d{2}\s*-\s*\d{2} generation", json.dumps(data)), "internal targeting phrase in copy"


@pytest.mark.check("BD3")
def test_bd3_colour_role_map(brand, run_no, run_dir):
    data = _dna(brand, run_no, run_dir)
    blob = json.dumps(data).upper()
    missing = [c for c in E.profile(brand)["colours"] if c.upper() not in blob]
    assert not missing, f"input colours missing from role map: {missing}"
    pairs = [p for v in E.find_all(data, "allowed_pairings", "banned_pairings") if isinstance(v, list) for p in v]
    assert pairs, "no allowed/banned pairings"
    for p in pairs:
        shown, real = float(p["contrast_ratio"]), M.contrast(p["foreground"], p["background"])
        assert abs(shown - real) <= 0.05, f"{p['foreground']}/{p['background']} shown {shown}, real {real:.2f}"


@pytest.mark.check("BD4")
def test_bd4_differentiators_sourced(brand, run_no, run_dir):
    diffs = [d for v in E.find_all(_dna(brand, run_no, run_dir), "differentiators") if isinstance(v, list) for d in v]
    assert diffs, "no differentiators"
    for d in diffs:
        assert isinstance(d, dict) and (d.get("source_url") or (d.get("inferred") and d.get("reasoning"))), \
            f"unsourced differentiator: {str(d)[:120]}"


@pytest.mark.check("BD5")
def test_bd5_competitor_statements_from_fact_sheet(brand, run_no, run_dir):
    data = _dna(brand, run_no, run_dir)
    stmts = [s for v in E.find_all(data, "competitor_statements", "competitor_comparison") if isinstance(v, list)
             for s in v]
    for s in stmts:
        assert isinstance(s, dict) and s.get("fact_sheet_field"), f"competitor claim not tied to Fact Sheet: {s}"
    names = {c["name"].lower() for c in E.profile(brand)["competitors"]}
    blob = json.dumps(data).lower()
    assert stmts or not any(n in blob for n in names), "competitors discussed without Fact Sheet references"
