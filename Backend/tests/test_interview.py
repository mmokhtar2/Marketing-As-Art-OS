"""Guided profile interview: validation, completeness, and the API (no network)."""
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.services import interview as iv


# ── validation ──────────────────────────────────────────────────────────────
def q(key):
    return iv.BY_KEY[key]


def test_money_accepts_commas_and_arabic_digits():
    assert iv.validate(q("monthly_budget"), "5,000") == 5000
    assert iv.validate(q("monthly_budget"), "٥٠٠٠") == 5000
    assert iv.validate(q("avg_order_value"), "AED 450.50") == 450.5


def test_number_rejects_text_and_negatives():
    with pytest.raises(iv.AnswerError):
        iv.validate(q("monthly_budget"), "a lot")
    with pytest.raises(iv.AnswerError):
        iv.validate(q("monthly_budget"), "-10")
    with pytest.raises(iv.AnswerError):
        iv.validate(q("monthly_budget"), True)


def test_percent_bounds():
    assert iv.validate(q("engagement_rate_target"), "3.5%") == 3.5
    with pytest.raises(iv.AnswerError):
        iv.validate(q("engagement_rate_target"), "150")


def test_select_normalises_and_rejects_unknown():
    assert iv.validate(q("primary_goal"), "Online Sales") == "online_sales"
    with pytest.raises(iv.AnswerError):
        iv.validate(q("primary_goal"), "world domination")


def test_multi_requires_known_options_and_dedupes():
    assert iv.validate(q("active_channels"), ["Instagram", "instagram", "whatsapp"]) == ["instagram", "whatsapp"]
    with pytest.raises(iv.AnswerError):
        iv.validate(q("active_channels"), ["myspace"])
    with pytest.raises(iv.AnswerError):
        iv.validate(q("active_channels"), [])


def test_list_limits():
    assert iv.validate(q("competitors"), "a.com\nb.com\nA.com") == ["a.com", "b.com"]
    with pytest.raises(iv.AnswerError):
        iv.validate(q("competitors"), "a\nb\nc\nd")


def test_urls_get_scheme_and_bad_ones_fail():
    assert iv.validate(q("social_links"), "instagram.com/x") == ["https://instagram.com/x"]
    with pytest.raises(iv.AnswerError):
        iv.validate(q("social_links"), "not a link")


# ── completeness ────────────────────────────────────────────────────────────
def test_progress_counts_only_required_and_ignores_skips():
    rows = {}
    assert iv.progress(rows).percent == 0
    required = [x.key for x in iv.QUESTIONS if x.required]
    for k in required:
        rows[k] = {"value": 1, "skipped": False}
    assert iv.progress(rows).percent == 100
    rows[required[0]] = {"value": None, "skipped": True}
    p = iv.progress(rows)
    assert p.percent < 100 and p.skipped == 1 and required[0] in p.missing_required


def test_next_key_skips_answered_and_skipped():
    first, second = iv.QUESTIONS[0].key, iv.QUESTIONS[1].key
    rows = {first: {"value": "leads", "skipped": False}, second: {"value": None, "skipped": True}}
    assert iv.progress(rows).next_key == iv.QUESTIONS[2].key


def test_every_select_question_has_options_and_unique_keys():
    for x in iv.QUESTIONS:
        if x.kind in (iv.SELECT, iv.MULTI):
            assert x.options, x.key
    assert len({x.key for x in iv.QUESTIONS}) == len(iv.QUESTIONS)


def test_sink_payloads():
    assert iv.sink_payload(q("monthly_budget"), 5000) == ("brand_profiles", "monthly_budget", "5000")
    t, c, v = iv.sink_payload(q("social_links"), ["https://instagram.com/x", "https://www.tiktok.com/@y"])
    assert (t, c) == ("brand_profiles", "social_media_links") and v["instagram"] and v["tiktok"]
    assert iv.sink_payload(q("leads_target"), 100) is None


# ── API ─────────────────────────────────────────────────────────────────────
class FakeDB:
    def __init__(self):
        self.answers = {}
        self.brand = {"id": "b1"}
        self.patches = []

    async def __call__(self, method, path, params=None, json=None, prefer=None, **kw):
        if path == "onboarding_answers":
            if method == "GET":
                rows = [dict(key=k, **v) for k, v in self.answers.items()]
                if params and params.get("key"):
                    k = params["key"].removeprefix("eq.")
                    rows = [r for r in rows if r["key"] == k]
                return rows
            if method == "POST":
                self.answers[json["key"]] = {"value": json["value"], "skipped": json["skipped"],
                                             "source": json["source"], "updated_at": "now"}
                return []
        if path == "brand_profiles":
            if method == "GET":
                return [self.brand] if self.brand else []
            if method == "PATCH":
                self.patches.append(json)
                return []
        raise AssertionError(f"unexpected call {method} {path}")


@pytest.fixture()
def client(monkeypatch):
    from app.api import interview as api
    from app.core.auth import get_current_user
    db = FakeDB()
    monkeypatch.setattr(api, "_sb", db)
    app = FastAPI()
    app.include_router(api.router)
    app.dependency_overrides[get_current_user] = lambda: {"id": "u1", "email": "a@b.c"}
    return TestClient(app), db


def test_empty_profile_is_zero_percent(client):
    c, _ = client
    r = c.get("/api/onboarding/interview").json()
    assert r["progress"]["percent"] == 0 and r["complete"] is False
    assert r["progress"]["next_key"] == iv.QUESTIONS[0].key
    assert len(r["questions"]) == len(iv.QUESTIONS)


def test_answer_saved_validated_and_written_through(client):
    c, db = client
    r = c.post("/api/onboarding/interview/answer", json={"key": "monthly_budget", "value": "5,000"})
    assert r.status_code == 200 and r.json()["value"] == 5000 and r.json()["synced"] is True
    assert db.answers["monthly_budget"]["value"] == 5000
    assert db.answers["monthly_budget"]["source"] == "stated"
    assert db.patches == [{"monthly_budget": "5000"}]


def test_invalid_answer_is_422_and_not_stored(client):
    c, db = client
    r = c.post("/api/onboarding/interview/answer", json={"key": "monthly_budget", "value": "lots"})
    assert r.status_code == 422 and r.json()["detail"]["error"] == "invalid_answer"
    assert "monthly_budget" not in db.answers


def test_unknown_question_404(client):
    c, _ = client
    assert c.post("/api/onboarding/interview/answer", json={"key": "nope", "value": 1}).status_code == 404
    assert c.post("/api/onboarding/interview/skip", json={"key": "nope"}).status_code == 404


def test_skip_never_overwrites_a_real_answer(client):
    c, db = client
    c.post("/api/onboarding/interview/answer", json={"key": "leads_target", "value": 120})
    c.post("/api/onboarding/interview/skip", json={"key": "leads_target"})
    assert db.answers["leads_target"]["value"] == 120 and db.answers["leads_target"]["skipped"] is False


def test_skip_is_recorded_as_skipped_not_answered(client):
    c, db = client
    r = c.post("/api/onboarding/interview/skip", json={"key": "primary_goal"}).json()
    assert db.answers["primary_goal"]["skipped"] is True
    assert r["progress"]["skipped"] == 1 and r["progress"]["answered"] == 0


def test_no_brand_yet_still_saves_answer(client):
    c, db = client
    db.brand = None
    r = c.post("/api/onboarding/interview/answer", json={"key": "monthly_budget", "value": 100}).json()
    assert r["synced"] is False and db.answers["monthly_budget"]["value"] == 100


def test_stated_kpi_targets_only_returns_real_answers(monkeypatch):
    import asyncio
    from app.api import interview as api
    db = FakeDB()
    monkeypatch.setattr(api, "_sb", db)
    assert asyncio.run(api.stated_kpi_targets("u1")) is None
    db.answers["leads_target"] = {"value": 120, "skipped": False, "source": "stated"}
    db.answers["cpl_target"] = {"value": None, "skipped": True, "source": "stated"}
    assert asyncio.run(api.stated_kpi_targets("u1")) == {"leads_target": 120}
