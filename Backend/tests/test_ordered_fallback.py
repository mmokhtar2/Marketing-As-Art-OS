"""Ordered fallback with per-key cooldowns in main.chat_with_fallback. Stubbed providers only: no network, no
provider call. Replaces the old race of every key and model at once."""
import asyncio
import json
import time
from types import SimpleNamespace

import pytest

from app.services import provider_cooldown as pc
from tests._route_harness import main, run

M, F = "model-main", "model-fast"


class Quota(Exception):
    def __init__(self, text="Error code: 429 - busy. Please try again in 2m0s."):
        super().__init__(text)
        self.status_code = 429
        self.response = SimpleNamespace(headers={})


class World:
    """Providers that answer from a script and record every call, in order."""

    def __init__(self, monkeypatch, alts=(), key2=False):
        self.calls, self.script = [], {}
        self.sleep = {}
        monkeypatch.setattr(main, "_alt_providers", lambda: [(n, f"https://{n}.example", "k", f"{n}-model") for n in alts])
        monkeypatch.setattr(main, "nvidia_client_2", object() if key2 else None)
        monkeypatch.setattr(main, "call_nvidia_async", self._nvidia)
        monkeypatch.setattr(main, "_alt_chat", self._alt)
        monkeypatch.setattr(main, "ENGINE_TIME_BUDGET", 1.0)      # a 1 s shared budget, so a timeout takes 0.6 s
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
        return self._next(prov[0])


def ask(**kw):
    kw.setdefault("models", (M,))
    kw.setdefault("per_call_timeout", 1.0)
    return run(main.chat_with_fallback([{"role": "user", "content": "go"}], **kw))


def chain():
    c = []
    main._PROVIDER_CHAIN_CTX.set(c)
    return c


def test_the_order_is_nvidia_then_openrouter_then_the_other_models_then_backups_and_groq_last(monkeypatch):
    World(monkeypatch, alts=("openrouter-2-backup", "groq-2", "openrouter", "groq", "openrouter-backup",
                             "openrouter-2"), key2=True)

    async def labels():
        return [c.label for c in main._ordered_text_candidates((M, F), [], 100, 0.3)]

    assert run(labels()) == [M, f"{M}(key2)", "openrouter", "openrouter-2",
                             F, f"{F}(key2)", "openrouter-backup", "openrouter-2-backup", "groq", "groq-2"]


def test_only_the_primary_is_called_when_it_answers(monkeypatch):
    w = World(monkeypatch, alts=("groq", "openrouter"), key2=True)
    c = chain()
    assert json.loads(ask(models=(M, F)))["from"] == M
    assert w.calls == [M]
    assert c == [f"{M}: ok"]


def test_a_429_moves_to_the_second_key_and_the_first_key_is_then_skipped_without_a_call(monkeypatch):
    w = World(monkeypatch, alts=("groq",), key2=True).say(M, Quota())
    c = chain()
    assert json.loads(ask())["from"] == f"{M}(key2)"
    assert w.calls == [M, f"{M}(key2)"]
    assert pc.STATE.cooling("nvidia", M) > 100 and pc.STATE.cooling("nvidia-2", M) == 0   # "try again in 2m0s"
    assert c[0] == f"{M}: failed (Quota)" and c[1] == f"{M}(key2): ok"
    # the next request does not touch the cooling key at all
    c2 = chain()
    w.calls.clear()
    assert json.loads(ask())["from"] == f"{M}(key2)"
    assert w.calls == [f"{M}(key2)"]
    assert c2[0].startswith(f"{M}: skipped (cooling down") and c2[1] == f"{M}(key2): ok"


def test_a_daily_quota_cools_the_whole_key_including_its_backup_model(monkeypatch):
    daily = Quota("Error code: 429 - Rate limit exceeded: free-models-per-day. Add 10 credits")
    w = World(monkeypatch, alts=("openrouter", "openrouter-backup")).say("openrouter", daily)
    w.say(M, RuntimeError("down")).say(F, RuntimeError("down"))
    chain()
    with pytest.raises(main._FallbackExhausted):
        ask(models=(M, F))
    assert "openrouter" in w.calls and "openrouter-backup" not in w.calls     # same key, same daily quota
    # Until 00:00 UTC, not a minute. Compared with midnight itself: a fixed floor fails late in the UTC day.
    expected = max(pc.MIN_COOLDOWN_SECS, pc._until_utc_midnight(time.time()))
    assert abs(pc.STATE.cooling("openrouter", "anything") - expected) < 30


def test_a_per_minute_429_cools_only_that_model(monkeypatch):
    w = World(monkeypatch, alts=("groq", "openrouter")).say(M, RuntimeError("down")).say(
        "openrouter", Quota("Error code: 429 - tokens per minute (OTPM): Limit 1000, Used 590. Please try again in 9s."))
    assert json.loads(ask())["from"] == "groq"
    assert w.calls == [M, "openrouter", "groq"]
    assert pc.STATE.cooling("openrouter", "openrouter-model") > 0 and pc.STATE.cooling("openrouter", "another-model") == 0


def test_a_timeout_moves_on_and_the_same_model_on_the_other_key_is_not_tried(monkeypatch):
    w = World(monkeypatch, alts=("groq",), key2=True)
    w.sleep[M] = 5.0
    c = chain()
    started = time.monotonic()
    assert json.loads(ask())["from"] == "groq"
    assert time.monotonic() - started < 2.0
    assert w.calls == [M, "groq"] and f"{M}(key2)" not in w.calls
    assert any(x.startswith(f"{M}(key2): skipped") for x in c)
    assert c[0] == f"{M}: failed (TimeoutError)"


def test_empty_and_malformed_replies_move_on_without_a_cooldown(monkeypatch):
    w = World(monkeypatch, alts=("groq", "openrouter")).say(M, "").say("openrouter", "not json, just prose")
    out = run(main.chat_with_fallback([{"role": "user", "content": "Return JSON only"}], models=(M,),
                                      per_call_timeout=1.0))      # a JSON prompt validates every reply as JSON
    assert json.loads(out)["from"] == "groq"
    assert w.calls == [M, "openrouter", "groq"]
    assert pc.STATE.snapshot() == []


def test_when_every_key_is_cooling_nothing_is_called_and_the_reason_is_clear(monkeypatch):
    w = World(monkeypatch, alts=("groq",), key2=True)
    for acct in ("nvidia", "nvidia-2", "groq"):
        pc.STATE.rate_limited(acct, "", Quota("Error code: 429 per day (TPD) Please try again in 9m0s."))
    with pytest.raises(main._FallbackExhausted) as e:
        ask()
    assert w.calls == [] and "cooling down" in str(e.value)


def test_three_timeouts_in_a_row_cool_the_key_for_30_seconds(monkeypatch):
    w = World(monkeypatch, alts=("groq",))
    w.sleep[M] = 5.0
    for _ in range(3):
        ask()
    assert pc.STATE.cooling("nvidia", M) > 20
    w.calls.clear()
    ask()
    assert M not in w.calls                      # skipped, not called a fourth time


def test_an_injected_fault_uses_the_fallback_without_a_provider_call_or_any_cooldown(monkeypatch):
    w = World(monkeypatch, alts=("groq",))
    main._EVAL_FAULT_CTX.set("primary:429")
    try:
        c = chain()
        assert json.loads(ask())["from"] == "groq"
    finally:
        main._EVAL_FAULT_CTX.set(None)
    assert w.calls == ["groq"]                   # the first candidate was never really called
    assert c == [f"{M}: failed (RuntimeError)", "groq: ok"]
    assert pc.STATE.snapshot() == []             # an injected 429 must not cool the real key


def test_the_time_budget_is_shared_by_all_attempts(monkeypatch):
    w = World(monkeypatch, alts=("groq",), key2=True).say("groq", RuntimeError("down"))
    w.sleep[M] = w.sleep[F] = 5.0
    started = time.monotonic()
    with pytest.raises(main._FallbackExhausted) as e:
        ask(models=(M, F))
    assert time.monotonic() - started < 2.5      # one budget (1 s), not one budget per candidate
    assert isinstance(e.value.last_exc, (asyncio.TimeoutError, TimeoutError))


def test_a_truncated_reply_is_still_repaired_only_as_a_last_resort(monkeypatch):
    World(monkeypatch, alts=()).say(M, '{"posts": [{"a": 1}, {"b": 2')
    out = run(main.chat_with_fallback([{"role": "user", "content": "Return JSON only"}], models=(M,),
                                      per_call_timeout=1.0))
    assert json.loads(out) == {"posts": [{"a": 1}]}
