# Market Opportunity Revenue Impact Simulator — root cause (Round 3, Part B)

## The reported defect

`POST /api/market-opportunity/simulate` fails intermittently with
`"success": false, "error": "...no model returned a usable result. Nothing
has been created/saved..."`. A live test in this engagement showed it
succeed once, then the user reported it still "not working" afterward —
probabilistic, not deterministic.

## Reproduction / investigation

Read `Backend/main.py::market_opportunity_simulate` directly (pre-fix). Two
confirmed, concrete defects, not assumptions:

1. **It was never migrated onto `generation_gateway`, despite the
   codebase's own comment claiming it had been.**
   `Backend/app/services/generation_gateway.py`'s module docstring states:
   > "On total failure: a typed `GenerationFailure`... This reuses the
   > "NOT COMPUTED" disclosure already used by `/api/swot/analyze` and
   > `/api/market-opportunity/analyze` (and, **since the 2026-11-09 fix**,
   > `/api/market-opportunity/simulate`)..."

   But the actual route function called `chat_with_fallback(...)` directly
   — the OLDER helper, not `generation_gateway.run()` — and then did its
   own ad-hoc parsing:
   ```python
   _txt = await chat_with_fallback(..., models=(MODEL_MAIN, MODEL_FAST), per_call_timeout=25.0)
   m = _re_sim.search(r'{[\s\S]*}', _txt)
   if m:
       simulation = json.loads(m.group())
   ```
   This is a real, confirmed discrepancy between a code comment describing
   a fix and the code that actually shipped — not a hypothesis.

2. **No automatic JSON-repair attempt, and a brittle parse.**
   `chat_with_fallback` has no schema/JSON awareness at all — it returns
   the first non-empty string from whichever candidate answers first. The
   greedy regex `r'{[\s\S]*}'` plus a bare `json.loads` has zero tolerance
   for: a reasoning preamble before the JSON, markdown code fences, a
   truncated response (token-budget cutoff), or any model that returns
   multiple `{...}`-shaped blocks. Any ONE of these — common on a free-tier
   model under load — throws inside the function's own `try/except`, and
   the **entire call is written off as a total failure** even though a
   provider DID answer. `generation_gateway.run()` already has exactly the
   mechanism this is missing: "one automatic JSON-repair attempt before a
   candidate is given up on" (its own module docstring), used successfully
   by `/api/vision/analyze`, `/api/sentiment/score`, and others.

3. **Thin provider pool compounding both of the above.** Before this
   session's Part G.4 fix, `chat_with_fallback`'s `_alt_providers()` fed
   it exactly ONE Groq key and ONE OpenRouter key alongside 2 NVIDIA
   models — so when that single free-tier key was rate-limited (which the
   background investigation for this task confirmed happens), the race
   degraded to 2 NVIDIA-only attempts with no repair step, directly
   matching the user's observed "succeeds once, fails next time" pattern
   under load.

## Conclusion

This is a genuine, fixable code defect — not provider flakiness alone.
The thin pool (fixed in Part G.4 of this same session) makes failures more
frequent; the missing `generation_gateway` migration and repair step is
what turns an ordinary malformed/truncated response into a hard failure
instead of a recoverable one.

## Fix applied (this session)

`market_opportunity_simulate` is migrated onto `generation_gateway.run()`
with `_gateway_candidates((MODEL_MAIN, MODEL_FAST, MODEL_DEEPSEEK_FAST))`
(now including the Part G.4 rotation keys when configured) and a real
`schema_validator` (`generation_gateway.make_json_validator(required_keys=
("projected_revenue_aed", "roi_percentage", "monthly_breakdown"), ...)`).
This gives the endpoint, for the first time:
- bounded per-candidate timeouts under one `total_deadline`,
- a circuit breaker per provider/model,
- **one automatic JSON-repair attempt** before a candidate is given up on,
- a structured per-attempt log (`correlation_id`) for debugging a future
  failure without guessing.

The pre-existing data-truthfulness fix is preserved unchanged: on total
failure (every candidate exhausted) the endpoint still returns a clean,
honest `{"success": false, "disclosure": "NOT COMPUTED", ...}` — it never
fabricates a result, matching `/api/market-opportunity/analyze`'s
established contract.

## Verification

- `Backend/tests/test_market_opportunity_simulate_reliability.py`:
  20 consecutive mocked runs succeed with a healthy pool; 20 consecutive
  mocked runs succeed with the primary provider (alt providers + primary
  NVIDIA model) disabled, only backups answering; one test proves a
  malformed first response is repaired/retried rather than failing
  outright.
- `Backend/tests/test_resilience_fallback.py` and
  `Backend/tests/test_resilience_matrix.py`: updated to the new
  `generation_gateway`-based architecture (previously asserted the old
  `chat_with_fallback` call path — now assert the migration and preserve
  every original behavioral guarantee: no fabrication, bounded wall-clock,
  two-tenant isolation).

## What is still open (honestly, not claimed fixed)

The full Part B defect list also named: "Customer Voice: NOT COMPUTED" vs
a displayed sentiment score (a different endpoint,
`/api/market-opportunity/analyze`, and `/api/intelligence/*` — one shared
sentiment method is Part B.2/Part D's scope); competitor-domain spelling
drift (`alo-yoga.com` vs `aloyoga.com`) and name drift ("Alpha Athletics"
vs "Alphalete Athletics") — Part D's shared Competitor Fact Sheet scope;
and the AED-value-vs-input-scale/urgency-labeling issues, which depend on
the Plan Ledger (Part C). These were not addressed in this session; see the
final scorecard for the full accounting.

A genuine 20-consecutive-run proof against the REAL Gymshark pilot account
and REAL provider accounts (rather than this mocked-boundary proof) could
not be attempted from this sandbox — no outbound network egress to NVIDIA/
Groq/OpenRouter, and `PILOT_GYMSHARK_PASSWORD` was not available in this
environment (see the final report's blockers section).
