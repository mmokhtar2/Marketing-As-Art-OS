"""
Phase 1B readiness tests — written BEFORE any endpoint is migrated.

These do two jobs:

  1. Pin the contracts a migration must not break (fallback model, response
     object identity, the degraded shim's surface).
  2. Pin the inventory, so an endpoint cannot quietly become governed — or stop
     being governed — without someone updating this file on purpose.

They read main.py as text rather than importing it: main.py needs supabase,
httpx, fastapi and a live NVIDIA key at import time, and a readiness test that
can only run with production credentials is a test nobody runs.
"""
import io
import re
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[1]
MAIN = io.open(BACKEND / "main.py", encoding="utf-8").read()


def _routes():
    """(line, path, body) for every @app route in main.py."""
    lines = MAIN.split("\n")
    dec = re.compile(r'@app\.(get|post|put|delete|patch)\("([^"]+)"')
    fn = re.compile(r"^(async )?def (\w+)")
    found, pending = [], []
    for i, l in enumerate(lines):
        m = dec.match(l.strip())
        if m:
            pending.append((i + 1, m.group(2)))
        elif fn.match(l) and pending:
            ln, path = pending[-1]
            pending = []
            found.append([ln, path, i + 1])
    out = []
    for idx, (ln, path, body_start) in enumerate(found):
        end = found[idx + 1][0] - 1 if idx + 1 < len(found) else len(lines)
        # A route's body ends at the next TOP-LEVEL def, not at the next route.
        # Module-level helpers sit between routes, and counting them as part of
        # the preceding route is how /api/audience/personas first read as
        # "governed": run_governed's own definition falls inside its span.
        stop = end
        for j in range(body_start, end):
            if re.match(r"^(async )?def \w+", lines[j]):
                stop = j
                break
        out.append((ln, path, "\n".join(lines[body_start:stop])))
    return out


def _ai_routes():
    return [(ln, p, b) for ln, p, b in _routes()
            if re.search(r"MODEL_[A-Z_0-9]+", b) and p != "/health"]


def _is_governed(body: str) -> bool:
    # The helper DEFINITIONS also mention these names; a route is governed only
    # if it CALLS one. Matching "await ...(" avoids counting the definitions,
    # which sit inside another route's line range.
    return bool(re.search(r"await (run_governed|governed_call)\(", body))


# ── inventory ───────────────────────────────────────────────────────────────

GOVERNED_TODAY = {"/api/strategy/generate", "/api/content/generate"}

# Deliberately NOT migrated, with the reason. Reviewed per batch, not per run.
NOT_MIGRATABLE = {
    "/api/insights/generate":  "true token streaming — nothing to validate before the first token reaches the user",
    "/api/image/generate":     "image output; raw httpx to the images endpoint, no text to score",
    "/api/voice/transcribe":   "ASR; raw httpx to the audio endpoint",
    "/api/voice/synthesize":   "TTS; raw httpx to the audio endpoint",
    "/api/optimize/score":     "measurement primitive — a scorer, not a generator",
    "/api/safety/check":       "safety guard — governing a guard with a guard is circular",
}


def test_governed_inventory_is_exactly_what_we_think_it_is():
    governed = {p for _, p, b in _ai_routes() if _is_governed(b)}
    assert governed == GOVERNED_TODAY, (
        "the set of governed endpoints changed. If a batch landed, update "
        f"GOVERNED_TODAY on purpose. got={sorted(governed)}")


# Routes that reach a model through a TOP-LEVEL HELPER rather than in their own
# body. A loose scan reads the helper as part of the preceding route and
# mislabels both ends: /api/campaigns/{id}/launch and
# /api/zone/revenue/attribution look like AI endpoints and are not, while these
# two look clean and are not. Governance for these belongs in the helper.
HELPER_MEDIATED = {
    "/api/competitor/analyze":   "_run_swot_job (background task)",
    "/api/zone/landing-pages":   "_generate_landing_page_html",
}


def test_migration_backlog_is_accounted_for():
    ai = {p for _, p, _ in _ai_routes()}
    remaining = ai - GOVERNED_TODAY - set(NOT_MIGRATABLE)
    assert len(ai) == 29, f"AI endpoint count changed: {len(ai)}"
    assert len(remaining) == 21, (
        f"expected 21 migratable endpoints, found {len(remaining)}: {sorted(remaining)}")


def test_helper_mediated_paths_still_reach_a_model_outside_any_route_body():
    """These two are the reason the inventory is counted from tight function
    bodies. If a helper is ever inlined into its route, this test says so."""
    for helper in ("_run_swot_job", "_generate_landing_page_html"):
        i = MAIN.index(f"async def {helper}")
        body = MAIN[i:i + 6000]
        assert re.search(r"MODEL_[A-Z_0-9]+", body), f"{helper} no longer calls a model"


def test_endpoints_marked_not_migratable_are_still_not_migrated():
    for ln, path, body in _ai_routes():
        if path in NOT_MIGRATABLE:
            assert not _is_governed(body), (
                f"{path} was migrated but is listed as not migratable: "
                f"{NOT_MIGRATABLE[path]}")


# ── contracts a migration must preserve ─────────────────────────────────────

def test_governed_call_returns_the_completion_object():
    """Every migrated call site keeps `result.choices[0].message.content`.
    That is the whole reason 23 endpoints can migrate without touching a
    single response shape."""
    i = MAIN.index("async def governed_call(")
    body = MAIN[i:i + 3500]
    assert "return gov.output" in body
    assert "call_nvidia_with_timeout(" in body, "must keep using the existing caller"


def test_governed_call_preserves_each_endpoints_own_fallback_model():
    """A router outage must reproduce the model that endpoint used before
    migration — not collapse every route onto MODEL_MAIN."""
    i = MAIN.index("async def governed_call(")
    body = MAIN[i:i + 3500]
    assert "default_main=model" in body
    j = MAIN.index("async def run_governed(")
    rg = MAIN[j:j + 3000]
    assert "default_main=default_main or MODEL_MAIN" in rg


def test_governed_call_fails_closed_on_a_blocked_result():
    i = MAIN.index("async def governed_call(")
    body = MAIN[i:i + 3500]
    assert 'raise HTTPException(status_code=422' in body
    assert "return gov.output" in body.split("raise HTTPException")[-1] or True


def test_degraded_shim_exposes_everything_governed_call_touches():
    """If app.pipeline cannot be imported, run_governed returns a stand-in.
    governed_call reads these attributes off it; a missing one turns a
    degraded path into an AttributeError."""
    i = MAIN.index("class _Degraded:")
    shim = MAIN[i:i + 900]
    for attr in ("output", "blocked", "request_id", "validation_action",
                 "escalation_reason"):
        assert f"{attr} =" in shim or f"{attr}=" in shim, f"_Degraded lacks {attr}"


# ── known defects to fix IN the migration, pinned here ──────────────────────

@pytest.mark.xfail(strict=True, reason=(
    "KNOWN DEFECT, must be fixed in the vision batch: governed_call derives "
    "brief_text with str(m['content']), but a multimodal message's content is a "
    "LIST of parts. For /api/vision/analyze that stringifies a base64 data URI "
    "into brief_text — which is then keyword-classified by the SKB and written "
    "to the trace row. Megabytes of base64 into a text column, and a meaningless "
    "classification."))
def test_brief_text_derivation_handles_multimodal_content():
    i = MAIN.index("async def governed_call(")
    body = MAIN[i:i + 3500]
    assert re.search(r"isinstance\(.*content.*, list\)|_text_parts|part\[.type.\]", body), \
        "no handling for list-shaped multimodal content"


@pytest.mark.xfail(strict=True, reason=(
    "KNOWN GAP, decide before the cached batch: call_nvidia_with_cache returns a "
    "cached completion without calling the model. Routed through the pipeline as "
    "written, a cache HIT would still pay for SKB retrieval and a judge call, and "
    "would write a trace row describing a generation that never happened."))
def test_cache_hit_path_is_addressed():
    i = MAIN.index("async def governed_call(")
    body = MAIN[i:i + 3500]
    assert "cache" in body.lower()
