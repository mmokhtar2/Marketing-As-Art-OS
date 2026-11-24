"""Provider hardening (live Sony run findings): key sanitising, a refused key skipped for the process, the per-minute
output-token budget (Groq), OpenRouter's per-attempt limit and model cooldown, provider order, one small call per SWOT
quadrant and per persona, and the never-blank rule (legal-brand Audience timeout). Stubbed providers only: no network."""
import asyncio
import json
import logging
import time
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from app.services import provider_cooldown as pc, provider_keys as pk, token_budget as tb
from tests._route_harness import main, run
from tests.test_sony_pilot import BRANDS, ChatStub, audience, persona, reply, shown, swot

M, F = "model-main", "model-fast"
FAKE_KEY = "nvapi-" + "A" * 64


# ═════════════════════════════ 1. key sanitising and policing ═════════════════════════════
@pytest.mark.parametrize("raw", [
    f'"{FAKE_KEY}"', f"'{FAKE_KEY}'", f"  {FAKE_KEY}  ", f"{FAKE_KEY}\n", f"Bearer {FAKE_KEY}", f"bearer   {FAKE_KEY}",
    f'"Bearer {FAKE_KEY}"', f" 'Bearer {FAKE_KEY}' \r\n", f"{FAKE_KEY[:20]} {FAKE_KEY[20:]}", FAKE_KEY])
def test_sanitize_key_strips_quotes_whitespace_and_bearer(raw):
    assert pk.sanitize_key(raw) == FAKE_KEY


def test_sanitize_key_handles_empty_and_none():
    assert pk.sanitize_key(None) == "" and pk.sanitize_key('""') == "" and pk.sanitize_key("  ") == ""


def test_startup_check_rejects_a_bad_nvidia_key_and_logs_the_variable_name_never_the_value(caplog):
    caplog.set_level(logging.WARNING, logger="maa.providers")
    bad = "stub-" + "x" * 30
    rows = pk.check_startup({"NVIDIA_API_KEY": bad, "NVIDIA_API_KEY_2": f'"{FAKE_KEY}"', "GROQ_API_KEY": "gsk_" + "b" * 40})
    by = {r["account"]: r for r in rows}
    assert by["nvidia"]["ok"] is False and "nvapi-" in by["nvidia"]["reason"]
    assert by["nvidia-2"]["ok"] is True and by["groq"]["ok"] is True       # the quoted key is repaired, not rejected
    assert pk.REGISTRY.rejected("nvidia") and not pk.REGISTRY.rejected("nvidia-2")
    log = " ".join(r.getMessage() for r in caplog.records)
    assert "NVIDIA_API_KEY" in log and bad not in log and FAKE_KEY not in log


def test_the_app_reads_keys_through_the_sanitiser(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", f'  "gsk_{"c" * 40}"\n')
    monkeypatch.setenv("OPENROUTER_API_KEY", "")
    monkeypatch.delenv("GROQ_API_KEY_2", raising=False)
    monkeypatch.delenv("OPENROUTER_API_KEY_2", raising=False)
    (name, _base, key, _model), = main._alt_providers()
    assert name == "groq" and key == "gsk_" + "c" * 40


class Refused(Exception):
    def __init__(self):
        super().__init__("Error code: 401 - {'detail': \"Invalid JWT serialization: Missing dot delimiter(s)\"}")
        self.status_code = 401


class World:
    """Providers that answer from a script and record every call, in order."""

    def __init__(self, monkeypatch, alts=(), key2=False, budget=1.0):
        self.calls, self.script, self.sleep, self.tokens = [], {}, {}, []
        monkeypatch.setattr(main, "_alt_providers", lambda: [(n, f"https://{n}.example", "k", f"{n}-model") for n in alts])
        monkeypatch.setattr(main, "nvidia_client_2", object() if key2 else None)
        monkeypatch.setattr(main, "call_nvidia_async", self._nvidia)
        monkeypatch.setattr(main, "_alt_chat", self._alt)
        monkeypatch.setattr(main, "ENGINE_TIME_BUDGET", budget)
        monkeypatch.setattr(main, "_MIN_ATTEMPT_SECS", 0.2)

    def say(self, label, *outcomes):
        self.script[label] = list(outcomes)
        return self

    def _next(self, label):
        self.calls.append(label)
        queue = self.script.get(label) or ["ok"]
        out = queue.pop(0) if len(queue) > 1 else queue[0]
        if isinstance(out, Exception):
            raise out
        return f'{{"from": "{label}"}}' if out == "ok" else out

    async def _nvidia(self, model, messages, temperature=0.3, max_tokens=1024, extra_body=None, client=None):
        label = model + ("(key2)" if client is not None else "")
        if label in self.sleep:
            self.calls.append(label)
            await asyncio.sleep(self.sleep[label])
        text = self._next(label) if label not in self.sleep else "late"
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=text))])

    def _alt(self, prov, messages, max_tokens=1024):
        self.tokens.append((prov[0], max_tokens))
        if prov[0] in self.sleep:
            self.calls.append(prov[0])
            time.sleep(self.sleep[prov[0]])
            return "late"
        return self._next(prov[0])


def ask(**kw):
    kw.setdefault("models", (M,))
    kw.setdefault("per_call_timeout", 1.0)
    return run(main.chat_with_fallback([{"role": "user", "content": "go"}], **kw))


def test_a_401_skips_that_key_for_the_rest_of_the_process_not_on_every_call(monkeypatch):
    w = World(monkeypatch, alts=("groq",), key2=True).say(M, Refused())
    assert json.loads(ask())["from"] == f"{M}(key2)"
    assert w.calls == [M, f"{M}(key2)"] and pk.REGISTRY.rejected("nvidia")
    w.calls.clear()
    c = []
    main._PROVIDER_CHAIN_CTX.set(c)
    assert json.loads(ask())["from"] == f"{M}(key2)"
    assert w.calls == [f"{M}(key2)"], "the refused key is not called again"
    assert c[0] == f"{M}: skipped (key refused)"
    assert pc.STATE.snapshot() == []            # a 401 is not a cooldown, it is permanent for this process


def test_a_401_on_every_key_is_a_clear_exhausted_error_without_further_calls(monkeypatch):
    w = World(monkeypatch, key2=True).say(M, Refused()).say(f"{M}(key2)", Refused())
    with pytest.raises(main._FallbackExhausted):
        ask()
    w.calls.clear()
    with pytest.raises(main._FallbackExhausted) as e:
        ask()
    assert w.calls == [] and "key refused" in str(e.value)


# ═════════════════════════════ 2. the per-minute output-token budget ═════════════════════════════
class Clock:
    def __init__(self):
        self.t = 100.0

    def __call__(self):
        return self.t


def test_budget_sizes_each_request_to_what_is_left_and_never_more():
    clk = Clock()
    b = tb.TokenBudget(clock=clk)
    assert b.grant("groq", "qwen/qwen3.8-27b", 900) == 900           # 1000 per minute: 100 left
    assert b.remaining("groq", "qwen/qwen3.8-27b") == 100
    assert b.grant("groq", "qwen/qwen3.8-27b", 500) == 0             # under 300 left: skip, do not call
    assert b.grant("groq-2", "qwen/qwen3.8-27b", 500) == 500         # another key has its own budget
    assert b.remaining("groq-2", "qwen/qwen3.8-27b") == 500


def test_budget_settles_to_what_the_call_really_produced_and_the_window_slides():
    clk = Clock()
    b = tb.TokenBudget(clock=clk)
    n = b.grant("groq", "qwen/qwen3.8-27b", 500)
    b.settle("groq", "qwen/qwen3.8-27b", n, 180)                     # the reply was short
    assert b.remaining("groq", "qwen/qwen3.8-27b") == 820
    b.grant("groq", "qwen/qwen3.8-27b", 800)
    assert b.grant("groq", "qwen/qwen3.8-27b", 400) == 0
    clk.t += 61                                                       # a minute later everything is available again
    assert b.remaining("groq", "qwen/qwen3.8-27b") == 1000


def test_budget_leaves_uncapped_providers_alone_and_exhaust_blocks_the_minute():
    b = tb.TokenBudget(clock=Clock())
    assert b.grant("openrouter", "m", 4096) is None and b.remaining("nvidia", "m") is None
    b.exhaust("groq", "qwen/qwen3.8-27b")
    assert b.remaining("groq", "qwen/qwen3.8-27b") == 0 and b.grant("groq", "qwen/qwen3.8-27b", 400) == 0


def _groq_sdk(monkeypatch, usage_tokens=None, boom=None):
    seen = []

    class _Completions:
        def create(self, **kw):
            seen.append(kw)
            if boom:
                raise boom
            usage = SimpleNamespace(completion_tokens=usage_tokens) if usage_tokens is not None else None
            return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content="{}"))], usage=usage)

    class _OAI:
        def __init__(self, **kw):
            seen.append({"client": kw})
            self.chat = SimpleNamespace(completions=_Completions())

    import openai
    monkeypatch.setattr(openai, "OpenAI", _OAI)
    return seen


QWEN = ("groq", "https://x", "k", "qwen/qwen3.8-27b")


def test_a_groq_call_is_sized_to_the_budget_and_a_drained_key_is_not_called(monkeypatch):
    seen = _groq_sdk(monkeypatch, usage_tokens=120)
    msgs = [{"role": "user", "content": "hi"}]
    main._alt_chat(QWEN, msgs, 500)
    assert [s for s in seen if "max_tokens" in s][-1]["max_tokens"] == 500
    main._alt_chat(QWEN, msgs, 900)
    assert [s for s in seen if "max_tokens" in s][-1]["max_tokens"] == 880      # 1000 - 120 used by the first call
    main._alt_chat(QWEN, msgs, 900)                                              # 760 left, 640 after the settle
    n_before = len([s for s in seen if "max_tokens" in s])
    tb.BUDGET.exhaust("groq", "qwen/qwen3.8-27b")
    with pytest.raises(tb.BudgetExhausted):
        main._alt_chat(QWEN, msgs, 400)
    assert len([s for s in seen if "max_tokens" in s]) == n_before, "no request was sent"


def test_a_429_from_groq_drains_that_keys_minute(monkeypatch):
    class Quota(Exception):
        status_code = 429
    _groq_sdk(monkeypatch, boom=Quota("Error code: 429 - tokens per minute (OTPM)"))
    with pytest.raises(Quota):
        main._alt_chat(QWEN, [{"role": "user", "content": "hi"}], 400)
    assert tb.BUDGET.remaining("groq", "qwen/qwen3.8-27b") == 0


def test_the_fallback_skips_a_groq_key_with_fewer_than_300_tokens_left_without_calling_it(monkeypatch):
    w = World(monkeypatch, alts=("groq", "groq-2")).say(M, RuntimeError("down"))
    # the capped model's real name, so the budget applies
    monkeypatch.setattr(main, "_alt_providers", lambda: [("groq", "u", "k", "qwen/qwen3.8-27b"), ("groq-2", "u", "k", "qwen/qwen3.8-27b")])
    tb.BUDGET.charge("groq", "qwen/qwen3.8-27b", 800)       # 200 left < 300
    c = []
    main._PROVIDER_CHAIN_CTX.set(c)
    assert json.loads(ask())["from"] == "groq-2"
    assert w.calls == [M, "groq-2"]
    assert any(x.startswith("groq: skipped (only 200 output tokens left") for x in c)


def test_groq_is_the_last_resort_after_nvidia_and_openrouter(monkeypatch):
    World(monkeypatch, alts=("groq", "openrouter", "groq-2", "openrouter-backup"), key2=True)
    labels = [c.label for c in run(_labels((M, F)))]
    assert labels.index("openrouter") < labels.index(F) < labels.index("openrouter-backup") < labels.index("groq") < labels.index("groq-2")
    assert labels[:2] == [M, f"{M}(key2)"]


async def _labels(models):
    return main._ordered_text_candidates(models, [], 100, 0.3)


# ═════════════════════════════ 3. OpenRouter: 20 s per attempt, cooled after 2 timeouts, capped share ═════════════════════════════
def test_openrouter_attempts_are_capped_at_20_seconds_and_at_a_share_of_the_budget(monkeypatch):
    seen = []
    real = asyncio.wait_for

    async def spy(aw, timeout):
        seen.append(timeout)
        return await real(aw, timeout)
    w = World(monkeypatch, alts=("openrouter",), budget=100.0)
    monkeypatch.setattr(main, "_MIN_ATTEMPT_SECS", 1.0)
    monkeypatch.setattr(main.asyncio, "wait_for", spy)
    w.say(M, RuntimeError("down"))
    ask(per_call_timeout=100.0)
    assert w.calls == [M, "openrouter"]
    assert seen[1] <= 20.0 + 1e-6, "an OpenRouter attempt is at most 20 s however large the shared budget is"


def test_a_model_that_times_out_twice_is_cooled_down_and_not_called_again(monkeypatch):
    w = World(monkeypatch, alts=("openrouter",), budget=1.0)
    w.sleep["openrouter"] = 1.5
    w.say(M, RuntimeError("down"))
    for _ in range(2):
        with pytest.raises(main._FallbackExhausted):
            ask(per_call_timeout=1.0)
    assert pc.STATE.cooling("openrouter", "openrouter-model") > 100          # that model only, for minutes
    assert pc.STATE.cooling("openrouter", "some-other-model") == 0
    w.calls.clear()
    with pytest.raises(main._FallbackExhausted):
        ask(per_call_timeout=1.0)
    assert "openrouter" not in w.calls


def test_openrouter_cannot_consume_the_time_the_other_providers_need(monkeypatch):
    # OpenRouter hangs; NVIDIA's second model and Groq come after it in the order and must still get their turn
    w = World(monkeypatch, alts=("openrouter", "groq"), budget=3.0)
    w.sleep["openrouter"] = 2.5
    w.say(M, RuntimeError("down"))
    monkeypatch.setattr(main, "_MIN_ATTEMPT_SECS", 0.3)
    started = time.monotonic()
    out = ask(models=(M, F), per_call_timeout=3.0)
    assert json.loads(out)["from"] == F
    assert time.monotonic() - started < 3.0
    assert w.calls[:2] == [M, "openrouter"]


# ═════════════════════════════ 4. one small call per SWOT quadrant ═════════════════════════════
@pytest.mark.parametrize("key", ["sony", "legal"])
def test_swot_is_generated_one_quadrant_per_call_in_sequence_each_under_500_tokens(monkeypatch, key):
    inflight, peak, asked = [0], [0], []

    class Seq(ChatStub):
        async def __call__(self, messages, **kw):
            inflight[0] += 1
            peak[0] = max(peak[0], inflight[0])
            try:
                await asyncio.sleep(0)
                asked.append(messages[-1]["content"])
                return await super().__call__(messages, **kw)
            finally:
                inflight[0] -= 1
    chat = Seq(reply(key, "a"))
    out, _ = swot(monkeypatch, key, chat)
    assert peak[0] == 1, "calls run one after another so a per-minute token budget is respected"
    assert all(c["max_tokens"] <= 500 for c in chat.calls)
    first_four = [next(q for q in ("strengths", "weaknesses", "opportunities", "threats") if f'{{"{q}": [..]}}' in p)
                  for p in asked[:4]]
    assert first_four == ["strengths", "weaknesses", "opportunities", "threats"]
    threats_prompt = asked[3]
    for field in ("impact", "likelihood", "counter_strategy"):
        assert field in threats_prompt
    d = out["data"]
    assert all(4 <= len(d[q]) <= 6 for q in ("strengths", "weaknesses", "opportunities", "threats"))
    assert d["risks"] and all(r["counter_strategy"]["owner_role"] for r in d["risks"])


@pytest.mark.parametrize("key", ["sony", "legal"])
def test_a_failed_quadrant_call_is_filled_by_the_top_up_and_every_guard_still_applies(monkeypatch, key):
    good = reply(key, "a", bullets="-")

    class Flaky(ChatStub):
        n = 0

        async def __call__(self, messages, **kw):
            Flaky.n += 1
            if Flaky.n == 2:                       # the weaknesses call dies
                raise main._FallbackExhausted(RuntimeError("provider down"))
            return await super().__call__(messages, **kw)
    out, _ = swot(monkeypatch, key, Flaky(good))
    d = out["data"]
    assert all(len(d[q]) >= 4 for q in ("strengths", "weaknesses", "opportunities", "threats"))
    assert not any(i["text"].lstrip()[:1] in "-*•" for q in ("strengths", "weaknesses") for i in d[q])


# ═════════════════════════════ 5. one persona per call, and the never-blank rule ═════════════════════════════
@pytest.mark.parametrize("key", ["sony", "legal"])
def test_personas_are_built_one_per_call_within_600_tokens_until_four_are_complete(monkeypatch, key):
    replies = [{"personas": [persona(i)]} for i in range(4)]
    out, chat = audience(monkeypatch, key, *replies)
    assert len(chat.calls) == 4 and all(c["max_tokens"] <= 600 for c in chat.calls)
    assert [p["name"] for p in shown(out)] == [f"Persona {i}" for i in range(4)]
    assert "CORE user" in chat.prompts[0] and "CORE user" not in chat.prompts[1]
    assert "Persona 0" in chat.prompts[1]                          # later calls are told who exists already


def test_legal_brand_audience_timeout_returns_the_friendly_retry_state_never_a_raw_504(monkeypatch):
    # live finding: the legal brand's Audience call timed out and the user saw HTTP 504
    with pytest.raises(HTTPException) as e:
        audience(monkeypatch, "legal", main._FallbackExhausted(asyncio.TimeoutError()))
    assert e.value.status_code == 503 and e.value.status_code != 504
    d = e.value.detail
    assert isinstance(d, dict) and d["retry"] is True and "try again" in d["message"].lower()
    assert "504" not in d["message"] and "timed out" not in d["message"].lower() and d["correlation_id"]


def test_a_wait_timeout_in_a_persona_call_is_the_same_friendly_state(monkeypatch):
    with pytest.raises(HTTPException) as e:
        audience(monkeypatch, "legal", asyncio.TimeoutError())
    assert e.value.status_code == 503 and e.value.detail["retry"] is True


def test_legal_brand_audience_timeout_keeps_the_last_valid_audience_with_a_calm_note(monkeypatch):
    previous = {"personas": [persona(i) for i in range(4)], "quality_gate": {"blocked": False}}
    monkeypatch.setitem(BRANDS["legal"]["ctx"], "last_valid_audience", previous)
    out, _ = audience(monkeypatch, "legal", main._FallbackExhausted(asyncio.TimeoutError()))
    assert out["kept_previous"] is True and out["status"] == "SUCCESS"
    assert out["audience_note"] == "We kept your previous audience; a fresh one is not available right now. Try again later."
    assert len(shown(out)) == 4 and out["validation_warnings"] == []


def test_a_partial_timeout_keeps_the_complete_personas_it_has_and_never_a_half_built_one(monkeypatch):
    replies = [{"personas": [persona(0)]}, {"personas": [persona(1)]},
               main._FallbackExhausted(asyncio.TimeoutError())]
    out, chat = audience(monkeypatch, "legal", *replies)
    ps = shown(out)
    assert 2 <= len(ps) <= 5
    from app.foundations import profile_views as PV
    assert all(PV.persona_complete(p) for p in ps)
    assert out["validation_warnings"] == []
