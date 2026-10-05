"""T07: the automation picker offers only rule types that have an executor.

The list comes from the backend (automation_engine), so when an executor is
added the type appears in the picker with no frontend change, and a rule of a
type with no executor cannot be created through the API.
"""
import asyncio

import pytest
from fastapi.testclient import TestClient

from app.services import automation_engine as eng

NOT_EXECUTABLE = ("ab_testing", "competitor_monitor", "sentiment_shield", "funnel_healing")


def run(coro):
    return asyncio.get_event_loop().run_until_complete(coro)


async def _perf(uid):
    return []


async def _posts(uid):
    return {"due": 0, "published": 0, "failed": 0}


# ── 1. the list matches the executors ────────────────────────────────────────
def test_executable_list_is_exactly_the_executors_that_exist():
    assert sorted(eng.executable_rule_types()) == sorted(eng.EXECUTORS)
    assert sorted(eng.executable_rule_types()) == ["budget_optimization", "content_distribution"]


@pytest.mark.parametrize("rule_type", ["budget_optimization", "content_distribution"])
def test_every_listed_type_actually_runs(rule_type):
    out = run(eng.run_rule({"rule_type": rule_type}, "u", campaign_performance=_perf, publish_due=_posts))
    assert "cannot be executed yet" not in out["detail"]


@pytest.mark.parametrize("rule_type", NOT_EXECUTABLE)
def test_every_unlisted_type_has_no_executor(rule_type):
    assert rule_type not in eng.executable_rule_types()
    out = run(eng.run_rule({"rule_type": rule_type}, "u", campaign_performance=_perf, publish_due=_posts))
    assert out["outcome"] == "not_executed"


def test_catalogue_marks_each_known_type():
    cat = {t["type"]: t for t in eng.rule_type_catalogue()}
    assert set(cat) >= set(NOT_EXECUTABLE) | {"budget_optimization", "content_distribution"}
    assert all(cat[t]["executable"] is False for t in NOT_EXECUTABLE)
    assert cat["budget_optimization"]["executable"] is True


def test_refusal_message_is_clear():
    msg = eng.refusal_for("ab_testing")
    assert msg and "ab_testing" in msg and "cannot be created" in msg
    assert eng.refusal_for("budget_optimization") is None


# ── 2. the API refuses a non-executable type ─────────────────────────────────
@pytest.fixture(scope="module")
def client():
    import main
    from app.core.auth import get_current_user
    main.app.dependency_overrides[get_current_user] = lambda: {"id": "u-t07", "email": "t07@example.com"}
    yield TestClient(main.app), main
    main.app.dependency_overrides.pop(get_current_user, None)


def test_rule_types_route_lists_only_what_can_run(client):
    c, _ = client
    body = c.get("/api/automation/rule-types").json()
    executable = [t["type"] for t in body["rule_types"] if t["executable"]]
    assert sorted(executable) == sorted(eng.executable_rule_types())


@pytest.mark.parametrize("rule_type", NOT_EXECUTABLE)
def test_creating_a_rule_of_a_non_executable_type_is_refused(client, rule_type):
    c, _ = client
    r = c.post("/api/automation/rules", json={"description": "watch my competitors", "rule_type": rule_type})
    assert r.status_code == 422
    detail = r.json()["detail"]
    assert detail["error"] == "rule_type_not_executable"
    assert rule_type in detail["message"]


def test_a_generated_rule_of_a_non_executable_type_is_refused(client, monkeypatch):
    """No rule_type in the request: the model picks one. If it picks a type
    with no executor, nothing is saved and the caller is told why."""
    c, main = client

    class _Msg:
        content = '{"name": "x", "description": "x", "rule_type": "funnel_healing", "trigger_condition": "t", "action_logic": "{}"}'

    class _Resp:
        choices = [type("C", (), {"message": _Msg()})()]

    async def fake_llm(**kw):
        return _Resp()

    async def allow(*a, **k):
        return None

    async def zero(owner_id):
        return 0

    inserted = []
    monkeypatch.setattr(main, "call_nvidia_with_timeout", fake_llm)
    monkeypatch.setattr(main, "_active_rule_count", zero)
    from app.services import access
    monkeypatch.setattr(access, "require_resource", allow)

    class _FakeSupabase:
        def table(self, name):
            inserted.append(name)
            raise RuntimeError("no database in this test")

    monkeypatch.setattr(main, "supabase", _FakeSupabase(), raising=False)
    before = list(main._automation_rules)
    r = c.post("/api/automation/rules", json={"description": "fix my funnel"})
    assert r.status_code == 422 and r.json()["detail"]["error"] == "rule_type_not_executable"
    assert inserted == [] and main._automation_rules == before     # nothing saved anywhere
