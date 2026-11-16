"""Per-key cooldown logic (app/services/provider_cooldown.py). Pure: no network, no provider call."""
import asyncio

import pytest

from app.services import provider_cooldown as pc


class _Resp:
    def __init__(self, headers):
        self.headers = headers


class Err(Exception):
    def __init__(self, text, status=429, headers=None):
        super().__init__(text)
        self.status_code = status
        self.response = _Resp(headers or {})


# What the providers actually sent during the 2026-11-16 final-pass run (org ids removed).
GROQ_TPD = ("Error code: 429 - {'error': {'message': 'Rate limit reached for model `qwen/qwen3.8-27b` in organization "
            "`org_x` service tier `on_demand` on tokens per day (TPD): Limit 200000, Used 199944, Requested 764. "
            "Please try again in 5m29.616s. Need more tokens?'}}")
GROQ_OTPM = ("Error code: 429 - Rate limit reached for model `qwen/qwen3.8-27b` on tokens per minute (OTPM): "
             "Limit 1000, Used 590, Requested 600. Please try again in 8.64s.")
OPENROUTER_DAILY = ("Error code: 429 - {'error': {'message': 'Rate limit exceeded: free-models-per-day. Add 10 credits to "
                    "unlock 1000 free model requests per day', 'code': 429, 'metadata': {'headers': {'X-RateLimit-Limit': "
                    "'50', 'X-RateLimit-Remaining': '0', 'X-RateLimit-Reset': '1794873600000'}}}}")


def test_durations_the_providers_send():
    assert pc.parse_duration("5m29.616s") == pytest.approx(329.616)
    assert pc.parse_duration("1m52.32s") == pytest.approx(112.32)
    assert pc.parse_duration("9m31.536s") == pytest.approx(571.536)
    assert pc.parse_duration("1h2m") == 3720
    assert pc.parse_duration("7.66s") == pytest.approx(7.66)
    assert pc.parse_duration("250ms") == pytest.approx(0.25)
    assert pc.parse_duration("30") == 30.0
    assert pc.parse_duration("soon") is None and pc.parse_duration("") is None


def test_groq_daily_cap_waits_the_quoted_time_and_cools_the_whole_key():
    secs, daily = pc.retry_after(Err(GROQ_TPD), now=1000.0)
    assert secs == pytest.approx(329.616) and daily is True


def test_groq_per_minute_cap_is_not_a_daily_limit():
    secs, daily = pc.retry_after(Err(GROQ_OTPM), now=1000.0)
    assert secs == pytest.approx(8.64) and daily is False


def test_openrouter_daily_limit_uses_the_reset_epoch_it_sends():
    # reset 2026-11-17 00:00:00 UTC (the value in the live 429s); "now" is 2026-11-16 19:15:00 UTC
    now = 1794873600 - (4 * 3600 + 45 * 60)
    secs, daily = pc.retry_after(Err(OPENROUTER_DAILY), now=now)
    assert daily is True and secs == pytest.approx(4 * 3600 + 45 * 60)


def test_a_retry_after_header_wins_and_there_is_a_sane_default_and_clamp():
    assert pc.retry_after(Err("429 slow down", headers={"retry-after": "17"}), now=0)[0] == 17
    assert pc.retry_after(Err("Error code: 429 nothing else"), now=0) == (60.0, False)
    assert pc.retry_after(Err("429", headers={"retry-after": "0.1"}), now=0)[0] == pc.MIN_COOLDOWN_SECS
    assert pc.retry_after(Err("429 try again in 400h"), now=0)[0] == pc.MAX_COOLDOWN_SECS
    # a per-day limit with no hint at all waits until 00:00 UTC
    secs, daily = pc.retry_after(Err("Error code: 429 requests per day (RPD) reached"), now=1794873600 - 3600)
    assert daily and secs == pytest.approx(3600)


def test_what_counts_as_rate_limited_and_what_as_slow():
    assert pc.is_rate_limit(Err("x", status=429)) and pc.is_rate_limit(Exception("Error code: 429 - busy"))
    assert not pc.is_rate_limit(RuntimeError("boom")) and not pc.is_rate_limit(Err("x", status=500))
    assert pc.is_slow(asyncio.TimeoutError()) and pc.is_slow(TimeoutError()) and pc.is_slow(ConnectionError())

    class APIConnectionError(Exception):
        pass

    assert pc.is_slow(APIConnectionError("Connection error."))
    assert not pc.is_slow(ValueError("bad json")) and not pc.is_slow(Err("x"))


class Clock:
    def __init__(self):
        self.t = 1000.0

    def __call__(self):
        return self.t


def test_a_daily_429_cools_every_model_of_the_key_until_the_reset():
    clock = Clock()
    st = pc.ProviderState(clock)
    st.rate_limited("openrouter", "nemotron:free", Err(OPENROUTER_DAILY))
    assert st.cooling("openrouter", "liquid/lfm:free") > 3600       # the backup model shares the key's daily quota
    assert st.cooling("openrouter-2", "nemotron:free") == 0          # the second key is a different account
    clock.t = 1794873600 + 1
    assert st.cooling("openrouter", "nemotron:free") == 0


def test_a_per_minute_429_cools_only_that_model_and_only_for_the_quoted_time():
    clock = Clock()
    st = pc.ProviderState(clock)
    st.rate_limited("groq", "qwen/qwen3.8-27b", Err(GROQ_OTPM))
    assert st.cooling("groq", "qwen/qwen3.8-27b") == pytest.approx(8.64 if 8.64 > pc.MIN_COOLDOWN_SECS else 5, abs=0.1)
    assert st.cooling("groq", "openai/gpt-oss-20b") == 0
    clock.t += 10
    assert st.cooling("groq", "qwen/qwen3.8-27b") == 0


def test_three_timeouts_in_a_minute_cool_the_key_for_30_seconds():
    clock = Clock()
    st = pc.ProviderState(clock)
    assert st.timed_out("nvidia") == 0
    clock.t += 20
    assert st.timed_out("nvidia") == 0
    clock.t += 20
    assert st.timed_out("nvidia") == pc.TIMEOUT_COOLDOWN_SECS
    assert st.cooling("nvidia", "any") == pytest.approx(30)
    clock.t += 31
    assert st.cooling("nvidia", "any") == 0


def test_timeouts_spread_over_more_than_a_minute_do_not_add_up():
    clock = Clock()
    st = pc.ProviderState(clock)
    for _ in range(5):
        assert st.timed_out("nvidia") == 0
        clock.t += 40


def test_snapshot_lists_only_what_is_still_cooling_and_reset_clears_it():
    clock = Clock()
    st = pc.ProviderState(clock)
    st.rate_limited("groq", "qwen", Err(GROQ_TPD))
    snap = st.snapshot()
    assert [(s["account"], s["scope"]) for s in snap] == [("groq", "*")] and snap[0]["reason"] == "per-day limit"
    st.reset()
    assert st.snapshot() == []


def test_fmt_wait():
    assert pc.fmt_wait(12) == "12s" and pc.fmt_wait(329.6) == "5m30s" and pc.fmt_wait(4 * 3600 + 45 * 60) == "4h45m"
