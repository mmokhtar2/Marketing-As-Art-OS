"""W13 (RS1, RS2): resilience through the real HTTP layer (TestClient), with
the provider calls stubbed at the lowest boundary so the real fallback
function, the fault-injection middleware and the error mapping all run."""
import json
import re

import pytest
from fastapi.testclient import TestClient

from tests._route_harness import E, Fakes, USERS, main
from app.core.auth import get_current_user  # noqa: E402

REAL_CHAT = main.chat_with_fallback
FAULTS = ["500", "timeout", "429", "malformed_json", "empty"]
INTEL = {"trends": [{"name": "a", "score": 5}], "sentiment": {}, "insights": ["Gymshark insight"],
         "competitor_gaps": [], "market_opportunities": []}


@pytest.fixture
def client(monkeypatch):
    Fakes(monkeypatch)
    calls = []

    async def _nvidia(model, messages, temperature=0.3, max_tokens=1024, extra_body=None, client=None):
        calls.append(model)
        return json.dumps(INTEL)

    monkeypatch.setattr(main, "chat_with_fallback", REAL_CHAT)          # the real fallback function
    monkeypatch.setattr(main, "_alt_providers", lambda: [])
    monkeypatch.setattr(main, "call_nvidia_async", _nvidia)
    monkeypatch.setattr(main, "nvidia_client_2", None)
    monkeypatch.setenv("EVAL_FAULT_INJECTION", "1")
    main.app.dependency_overrides[get_current_user] = lambda: USERS["gymshark"]
    c = TestClient(main.app)
    c.calls = calls
    yield c
    main.app.dependency_overrides.pop(get_current_user, None)


def _intel(client, fault=None):
    headers = {"X-Eval-Fault": fault} if fault else {}
    return client.post("/api/intelligence/analyze", headers=headers,
                       json={"brand_name": "Gymshark", "industry": "E-Commerce & Retail"})


@pytest.mark.parametrize("fault", FAULTS)
def test_rs1_primary_down_a_backup_answers_and_the_response_says_so(client, fault):
    r = _intel(client, f"primary:{fault}")
    assert r.status_code == 200, r.text[:200]
    body = r.json()
    assert E.find_all(body, "provider_chain", "fallback_used")
    assert body["fallback_used"] is True
    assert "failed" in body["provider_chain"][0] and body["provider_chain"][-1].endswith(": ok")


def test_rs1_all_down_is_friendly_retryable_and_recovers(client):
    r = _intel(client, "all:500")
    assert r.status_code in (502, 503)
    detail = json.dumps(r.json())
    assert "Internal Server Error" not in detail and not re.search(r"Traceback|nvapi-|gsk_", detail)
    assert "try again" in detail.lower() and r.json()["detail"]["retry"] is True
    assert _intel(client, "none").status_code == 200


def test_healthy_run_reports_the_provider_that_answered_and_no_fallback(client):
    body = _intel(client).json()
    assert body["fallback_used"] is False and body["provider_chain"][0].endswith(": ok")


def test_fault_headers_do_nothing_unless_the_server_opts_in(client, monkeypatch):
    monkeypatch.delenv("EVAL_FAULT_INJECTION")
    r = _intel(client, "all:500")
    assert r.status_code == 200 and r.json()["fallback_used"] is False


def test_a_non_json_reply_from_the_first_provider_no_longer_crashes_the_engine(client, monkeypatch):
    async def _first_is_prose(model, messages, temperature=0.3, max_tokens=1024, extra_body=None, client=None):
        return "Sure! Here is my analysis." if model == main.MODEL_FAST else json.dumps(INTEL)

    monkeypatch.setattr(main, "call_nvidia_async", _first_is_prose)
    r = _intel(client)
    assert r.status_code == 200 and r.json()["fallback_used"] is True
    assert "malformed output" in r.json()["provider_chain"][0]


def test_rs1_strategy_all_down_is_a_friendly_502_through_the_inline_path(client):
    r = client.post("/api/strategy/generate", headers={"X-Eval-Fault": "all:500"},
                    json={"brand_name": "Gymshark", "industry": "x", "budget": "50000 USD", "goals": "g"})
    assert r.status_code == 502 and "try again" in json.dumps(r.json()).lower()


def test_rs2_no_hardcoded_model_ids_in_request_bodies():
    src = open(main.__file__, encoding="utf-8").read()
    assert not re.findall(r'"model"\s*:\s*"([a-z0-9\-_.]+/[a-z0-9\-_.]+)"', src)


def test_rs2_health_checks_configured_models_against_live_lists(client, monkeypatch):
    main._MODELS_LIVE_CACHE.update(at=0.0, lists={})

    class _Resp:
        status_code = 200

        @staticmethod
        def json():
            return {"data": [{"id": main.MODEL_MAIN}, {"id": main.MODEL_FAST}]}

    class _Client:
        def __init__(self, *a, **k):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def get(self, url, headers=None):
            return _Resp()

    monkeypatch.setattr(main.httpx, "AsyncClient", _Client)
    monkeypatch.setenv("NVIDIA_API_KEY", "stub")
    main.app.dependency_overrides.pop(get_current_user, None)
    body = main.asyncio.run(main.generation_gateway_health(limit=10))
    models = [m for v in E.find_all(body, "models") if isinstance(v, list) for m in v]
    assert models and all(isinstance(m, dict) and "live" in m for m in models)
    by_id = {m["id"]: m for m in models}
    assert by_id[main.MODEL_MAIN]["live"] is True
    missing = [m for m in models if m["live"] is False]
    assert all(m.get("flag") for m in missing), "a configured id absent from the live list is flagged"
    assert "nvapi-" not in json.dumps(body) and "_key" not in json.dumps(body)
