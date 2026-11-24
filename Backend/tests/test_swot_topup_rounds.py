"""SWOT quadrant top-up: short provider replies still end with 4-6 real items per quadrant (SW1 untouched)."""
import asyncio
import json
import time

from tests._route_harness import main

from app.foundations import swot as fnd_swot


def _items(prefix, n, threat=False):
    out = []
    for i in range(n):
        it = {"text": f"{prefix} item {i} specific point", "source": "inferred", "inferred": True,
              "reasoning": "reasoned from category norms"}
        if threat:
            it.update({"impact": 3, "likelihood": 3,
                       "counter_strategy": {"text": "act", "owner_role": "Head of Growth", "kpi": "k", "timeframe": "90 days"}})
        out.append(it)
    return out


def test_short_quadrants_are_topped_up_over_rounds_without_padding():
    parsed = {"strengths": _items("s", 5), "weaknesses": _items("w", 4),
              "opportunities": _items("o", 4), "threats": _items("t0", 3, True)}
    calls = []

    async def stub(messages, **kw):
        # a weak provider: gives ONE new threat per call (short replies), and records the model order used
        calls.append(kw.get("models"))
        n = len(calls)
        return json.dumps({"threats": _items(f"t{n}", 1, True)})

    asyncio.run(main._swot_topup_quadrants(parsed, "Gymshark", "Fitness apparel", [{"name": "Nike"}],
                                           time.monotonic() + 60, chat=stub))
    assert len(parsed["threats"]) >= 4
    assert all(len(parsed[q]) <= 6 for q in main._SWOT_QUADS)
    assert all("impact" in t and "likelihood" in t for t in parsed["threats"])
    # only quadrants that were short were queried
    assert len(calls) == 1


def test_provider_order_differs_between_rounds_and_stops_at_three():
    parsed = {"strengths": _items("s", 5), "weaknesses": _items("w", 5),
              "opportunities": _items("o", 5), "threats": _items("t", 1, True)}
    orders = []

    async def stub(messages, **kw):
        orders.append(kw.get("models"))
        return "not json at all"          # useless every time: nothing may be invented

    asyncio.run(main._swot_topup_quadrants(parsed, "Gymshark", "Fitness apparel", [],
                                           time.monotonic() + 60, chat=stub))
    assert len(orders) == 3 and len(set(orders)) == 3
    assert len(parsed["threats"]) == 1             # never padded; the SW1 gate decides


def test_hard_cap_and_deadline_are_respected():
    parsed = {"strengths": _items("s", 1), "weaknesses": _items("w", 5),
              "opportunities": _items("o", 5), "threats": _items("t", 5, True)}

    async def hang(messages, **kw):
        await asyncio.sleep(60)

    t0 = time.monotonic()
    asyncio.run(main._swot_topup_quadrants(parsed, "Gymshark", "Fitness apparel", [],
                                           time.monotonic() + 14, chat=hang))
    assert time.monotonic() - t0 < 25
    assert len(parsed["strengths"]) == 1


def test_sw1_check_is_still_enforced():
    short = {"strengths": _items("s", 3), "weaknesses": _items("w", 4), "opportunities": _items("o", 4),
             "threats": _items("t", 4, True)}
    fnd_swot.shape_swot(short, [])
    assert any(c["status"] == "fail" for c in fnd_swot.swot_checks(short))
