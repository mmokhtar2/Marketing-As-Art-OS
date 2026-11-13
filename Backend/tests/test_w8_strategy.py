"""W8 (ST4-ST8): Strategy views and PDF, in-process with the model stubbed.
Applies the assertions of evals/test_strategy.py."""
import datetime as dt
import io
import json
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from tests._route_harness import E, Fakes, GYMSHARK_CTX, USERS, main, run  # adds the repo root to sys.path
from app.engines.plan_ledger import build_plan_ledger  # noqa: E402
from app.foundations import brand, strategy_view as SV  # noqa: E402

REPLY = {"strategy_title": "Gymshark 90-day growth plan", "executive_summary": "Grow conversion for Gymshark.",
         "channels": [{"channel": "x", "budget_percent": 90}], "kpi_targets": {},
         "content_mix": {"educational": 30, "community": 30, "product": 40}}


def _strategy(fakes, **over):
    fakes.reply(REPLY)
    body = dict(brand_name="Gymshark", industry="E-Commerce & Retail", budget="50000 USD",
                goals="Increase conversion and revenue", target_market="UK, US, UAE, Global")
    body.update(over)
    return run(main.generate_strategy(main.StrategyRequest(**body), current_user=USERS["gymshark"]))


def _pairs(m):
    rows = m.items() if isinstance(m, dict) else [(c.get("channel"), c.get("share")) for c in m]
    return json.dumps(sorted((str(k).lower(), round(float(v), 4)) for k, v in rows))


def test_st4_one_mix_from_audience_channels_no_unjustified_linkedin(monkeypatch):
    fakes = Fakes(monkeypatch)
    fakes.contexts["brand-gym"]["personas_index"] = [
        {"id": "A1", "ranked_channels": ["Instagram Reels", "TikTok", "LinkedIn"]},
        {"id": "A2", "ranked_channels": ["TikTok", "YouTube"]}]
    data = _strategy(fakes)
    raw = [m for m in E.find_all(data, "channel_mix") if m]
    assert len({_pairs(m) for m in raw}) == 1
    public = [m for m in raw if isinstance(m, list)][0]
    assert [c["channel"] for c in public] == ["instagram", "tiktok", "youtube"]
    for ch in public:
        assert float(ch["share"]) <= 0.40 or ch.get("reason")
    assert data["strategy"]["channel_source"].startswith("audience personas")
    assert "linkedin" not in json.dumps(raw).lower()


def test_channel_above_40_percent_carries_a_data_based_reason(monkeypatch):
    data = _strategy(Fakes(monkeypatch), channels="Instagram, TikTok")
    public = [m for m in E.find_all(data, "channel_mix") if isinstance(m, list)][0]
    assert all(c["share"] == 0.5 and "2 channel(s)" in c["reason"] for c in public)


def test_linkedin_is_kept_for_a_b2b_brand_and_dropped_for_a_consumer_brand():
    p = brand.from_ai_context({"brand_name": "Harbour & Finch Legal", "industry": "Legal Services",
                               "social_media_links": {"linkedin": "u", "facebook": "u"}}, "b")
    assert "Linkedin" in SV.derive_channels(p, {})[0]
    g = brand.from_ai_context({**GYMSHARK_CTX, "social_media_links": {"linkedin": "u", "tiktok": "u"}}, "b")
    assert SV.derive_channels(g, {})[0] == ["Instagram", "Tiktok"]


def test_st5_calendar_uses_real_dates():
    led = build_plan_ledger("50000 USD", start_date=dt.date(2026, 11, 16), weeks=14,
                            channel_mix_input={"instagram": 1.0}).to_dict()
    events = {e["name"]: e for e in SV.calendar(led)}
    assert events["Black Friday"]["date"] == "2026-11-27" and events["Cyber Monday"]["date"] == "2026-11-30"
    assert events["Christmas Day"]["date"] == "2026-12-25" and events["Boxing Day"]["date"] == "2026-12-26"
    ram = [e for n, e in events.items() if "ramadan" in n.lower()]
    assert ram and dt.date(2027, 2, 1) <= dt.date.fromisoformat(ram[0]["date"]) <= dt.date(2027, 3, 20)
    assert ram[0]["source_url"] and ram[0]["verified"] is False
    autumn = build_plan_ledger("50000 USD", start_date=dt.date(2026, 9, 1), weeks=8).to_dict()
    assert not [e for e in SV.calendar(autumn) if "ramadan" in e["name"].lower()], "no event outside its window"
    assert all(e.get("date") for e in SV.calendar(led))


def test_st6_one_value_per_kpi_and_complete_citations(monkeypatch):
    data = _strategy(Fakes(monkeypatch), channels="Instagram, TikTok")
    seen = {}
    for k in [k for v in E.find_all(data, "kpis") if isinstance(v, list) for k in v if isinstance(k, dict)]:
        assert seen.setdefault(k["name"], k["value"]) == k["value"]
    assert seen["Revenue"] == data["ledger"]["revenue"]
    cites = [c for v in E.find_all(data, "citations", "benchmarks") if isinstance(v, list) for c in v]
    assert cites
    for c in cites:
        assert not [f for f in ("title", "year", "publisher", "url") if not c.get(f)]
    assert data["strategy"]["uncited_assumptions"]["channels"] == ["tiktok"], "a missing source is stated, not hidden"


def test_st8_gate_is_pass_fail_only(monkeypatch):
    data = _strategy(Fakes(monkeypatch))
    blob = json.dumps(data)
    assert '"overall_score"' not in blob and '"grade"' not in blob
    assert data["quality_gate"]["blocked"] is False and not E.find_all(data, "self_score", "nemotron_score")


class _Table:
    def __init__(self, rows):
        self.rows = rows

    def __getattr__(self, name):
        return lambda *a, **k: self

    def execute(self):
        return SimpleNamespace(data=self.rows)


def test_st1_st7_pdf_comes_from_the_same_ledger_and_is_clean(monkeypatch):
    pypdf = pytest.importorskip("pypdf")
    fakes = Fakes(monkeypatch)
    data = _strategy(fakes, channels="Instagram, TikTok")
    saved = [d for t, d in fakes.saved if t == "strategies"][0]["strategy_data"]
    monkeypatch.setattr(main, "supabase", _Table([{"strategy_data": saved}]))
    r = run(main.strategy_pdf(main.StrategyPdfRequest(), current_user=USERS["gymshark"]))
    assert r.media_type == "application/pdf"
    text = "\n".join(p.extract_text() or "" for p in pypdf.PdfReader(io.BytesIO(r.body)).pages)
    assert "Engine: not reported" not in text
    assert text.count("(") == text.count(")") and text.count("[") == text.count("]")
    total = f"{data['ledger']['total_budget']:,.2f}"
    assert total in text and "Gymshark" in text, "the PDF total is the UI total"


def test_pdf_without_a_saved_plan_is_a_friendly_404(monkeypatch):
    Fakes(monkeypatch)
    monkeypatch.setattr(main, "supabase", _Table([]))
    with pytest.raises(HTTPException) as e:
        run(main.strategy_pdf(main.StrategyPdfRequest(), current_user=USERS["gymshark"]))
    assert e.value.status_code == 404 and "Generate a plan first" in e.value.detail["message"]
