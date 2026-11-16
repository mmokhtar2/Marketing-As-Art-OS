"""ST1-ST8: Strategy and PDF."""
import datetime as dt
import json
import re

import pytest

from evals.helpers import api, engines as E, math_checks as M


def _strategy(brand, run_no, run_dir):
    return E.ok(brand, "strategy", run_no, run_dir)


def _ledger(data):
    led = [v for v in E.find_all(data, "ledger", "plan_ledger") if isinstance(v, dict)]
    assert led, "strategy has no Plan Ledger"
    return led[0]


@pytest.mark.check("ST1")
def test_st1_sums(brand, run_no, run_dir):
    led = _ledger(_strategy(brand, run_no, run_dir))
    assert M.sums_to([w["spend"] for w in led["weekly_allocation"]], led["total_budget"]), "weekly spend != total"
    assert M.sums_to([b["amount"] for b in led["budget_lines"]], led["total_budget"]), "budget lines != total"


@pytest.mark.check("ST2")
def test_st2_roas_defined_once(brand, run_no, run_dir):
    led = _ledger(_strategy(brand, run_no, run_dir))
    assert "paid spend" in str(led.get("roas_definition", "")).lower(), "ROAS definition not stated"
    assert M.roas_ok(led["revenue"], led["paid_spend"], led["roas"]), "revenue / paid spend != stated ROAS"
    assert M.leads_within_budget(led["leads"], led["cpl"], led["paid_spend"]), "leads x CPL exceeds paid budget"


@pytest.mark.check("ST3")
def test_st3_fx_constant(brand, run_no, run_dir):
    led = _ledger(_strategy(brand, run_no, run_dir))
    assert float(led["usd_aed"]) == 3.6725, f"USD/AED is {led.get('usd_aed')}"
    src = (api.ROOT / "Backend").rglob("*.py")
    defs = [str(p.relative_to(api.ROOT)) for p in src if ".venv" not in p.parts and "tests" not in p.parts
            and re.search(r"=\s*3\.67(25)?\b", p.read_text(encoding="utf-8", errors="ignore"))]
    assert len(defs) == 1, f"AED/USD rate defined in {len(defs)} places: {defs[:5]}"


@pytest.mark.check("ST4")
def test_st4_channel_mix(brand, run_no, run_dir):
    data = _strategy(brand, run_no, run_dir)
    # Adapted to the real shape (not weakened): the app stores the mix twice, as
    # {channel: share} inside the internal ledger and as [{channel, share, reason}]
    # in the public ledger. Both are reduced to (channel, share) pairs and must
    # be identical; the share/reason rules are then applied to the public list.
    def _pairs(m):
        rows = m.items() if isinstance(m, dict) else [(c.get("channel"), c.get("share")) for c in m]
        return json.dumps(sorted((str(k).lower(), round(float(v), 4)) for k, v in rows))

    raw = [m for m in E.find_all(data, "channel_mix") if m]
    mixes = {_pairs(m) for m in raw}
    assert raw and len(mixes) == 1, f"{len(mixes)} different channel mixes in one strategy"
    public = [m for m in raw if isinstance(m, list)]
    assert public, "no public channel mix with share and reason"
    for ch in public[0]:
        share = float(ch.get("share", 0))
        assert share <= 0.40 or ch.get("reason"), f"{ch.get('channel')} at {share:.0%} without a data-based reason"
        if brand.label == "gymshark" and str(ch.get("channel", "")).lower() == "linkedin":
            assert ch.get("reason"), "LinkedIn used for an apparel consumer brand without justification"


@pytest.mark.check("ST5")
def test_st5_calendar_real_dates(brand, run_no, run_dir):
    events = [e for v in E.find_all(_strategy(brand, run_no, run_dir), "calendar", "events") if isinstance(v, list)
              for e in v if isinstance(e, dict)]
    assert events, "no dated calendar"
    for e in events:
        name, when = str(e.get("name", "")).lower(), dt.date.fromisoformat(str(e["date"])[:10])
        if "black friday" in name:
            assert when == dt.date(2026, 11, 27), f"Black Friday on {when}"
        if "cyber monday" in name:
            assert when == dt.date(2026, 11, 30), f"Cyber Monday on {when}"
        if "ramadan" in name:
            assert dt.date(2027, 2, 1) <= when <= dt.date(2027, 3, 20) and e.get("source_url"), f"Ramadan on {when}"


@pytest.mark.check("ST6")
def test_st6_kpis_and_citations(brand, run_no, run_dir):
    data = _strategy(brand, run_no, run_dir)
    seen = {}
    for k in [k for v in E.find_all(data, "kpis") if isinstance(v, list) for k in v if isinstance(k, dict)]:
        assert seen.setdefault(k["name"], k["value"]) == k["value"], f"KPI {k['name']} has two values"
    cites = [c for v in E.find_all(data, "citations", "benchmarks") if isinstance(v, list) for c in v]
    assert cites, "no citations"
    for c in cites:
        missing = [f for f in ("title", "year", "publisher", "url") if not (isinstance(c, dict) and c.get(f))]
        assert not missing, f"citation missing {missing}"


@pytest.mark.check("ST7")
def test_st7_pdf_text_clean(brand, run_no, run_dir):
    r = brand.post("/api/strategy/pdf", json={"brand_id": brand.brand_id})
    assert r.status_code == 200 and "pdf" in r.headers.get("content-type", ""), f"PDF endpoint HTTP {r.status_code}"
    (run_dir / f"{brand.label}-strategy-run{run_no}.pdf").write_bytes(r.content)
    try:
        from pypdf import PdfReader
    except ImportError:
        raise api.Blocked("pypdf not installed: pip install pypdf")
    import io
    text = "\n".join(p.extract_text() or "" for p in PdfReader(io.BytesIO(r.content)).pages)
    assert "Engine: not reported" not in text
    assert text.count("(") == text.count(")") and text.count("[") == text.count("]"), "mismatched brackets in PDF"


ARABIC_RANGES = ((0x0600, 0x06FF), (0x0750, 0x077F), (0xFB50, 0xFDFF), (0xFE70, 0xFEFF))


@pytest.mark.check("ST7")
def test_st7_pdf_arabic_renders(brand, run_no, run_dir):
    """[JUDGE] Every page of the exported PDF is rendered to an image (evals/final/, run 1) and a vision judge says
    whether the Arabic on it is shaped, joined, right-to-left and free of empty boxes. A page whose text layer has no
    Arabic cannot show any and is recorded as such without a judge call. (PDF pages are drawn with pypdfium2: a
    headless Chromium has no PDF viewer for Playwright to screenshot.)"""
    import io
    from evals.helpers import judge
    r = brand.post("/api/strategy/pdf", json={"brand_id": brand.brand_id})
    assert r.status_code == 200 and "pdf" in r.headers.get("content-type", ""), f"PDF endpoint HTTP {r.status_code}"
    try:
        import pypdfium2 as pdfium
        from pypdf import PdfReader
    except ImportError as e:
        raise api.Blocked(f"{e.name} not installed: pip install pypdfium2 pypdf") from e
    pages_text = [p.extract_text() or "" for p in PdfReader(io.BytesIO(r.content)).pages]
    pdf = pdfium.PdfDocument(r.content)
    assert len(pdf) == len(pages_text) and len(pdf) > 0, "PDF has no pages"
    out = api.ROOT / "evals" / "final"
    out.mkdir(parents=True, exist_ok=True)
    broken, with_arabic = [], 0
    for i in range(len(pdf)):
        img = pdf[i].render(scale=1.3).to_pil().convert("RGB")
        buf = io.BytesIO()
        img.save(buf, "PNG")
        if run_no == 1:
            (out / f"strategy-pdf-{brand.label}-p{i + 1}.png").write_bytes(buf.getvalue())
        if not any(lo <= ord(ch) <= hi for ch in pages_text[i] for lo, hi in ARABIC_RANGES):
            continue
        with_arabic += 1
        ans = judge.ask_image_bytes(
            "This is one page of a PDF report. Is every piece of Arabic text on it rendered correctly: letters joined "
            "into words, written right to left, readable, with no empty boxes, question marks or mirrored words? "
            "Answer no if any Arabic on the page is broken.", buf.getvalue())
        if ans["answer"] != "yes":
            broken.append(f"page {i + 1}: {ans.get('evidence', '')[:120]}")
    assert not broken, "Arabic does not render correctly: " + "; ".join(broken)


@pytest.mark.check("ST8")
def test_st8_quality_gate_replaces_self_score(brand, run_no, run_dir):
    data = _strategy(brand, run_no, run_dir)
    gate = [g for g in E.find_all(data, "quality_gate") if isinstance(g, dict)]
    assert gate and "checks" in gate[0] and gate[0].get("blocked") is False, "no Quality Gate result on the output"
    assert not E.find_all(data, "self_score", "nemotron_score"), "model self-score still present"
