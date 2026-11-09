"""
MAA governed generation pipeline — Phase 0 wiring.

WHY THIS FILE EXISTS
--------------------
As of the 2026-09-03 architecture evaluation, MAA had two architectures: the
one that was written and the one that executed. `ModelRouter`, the complexity
classifier, the few-shot injector and the whole `app.skb` governance package
were constructed at startup, reported healthy on /health, and never called by
any request. Model IDs were hard-coded per endpoint, and the quality gate ran
on 2 of ~70 routes.

This module is the single seam through which a generation request now passes:

    brief
      -> complexity classification      (heuristic; no extra model call)
      -> SKB governance + Phase 1       (app.skb.runtime.governed_generate)
      -> model selection                (ml_infrastructure.ModelRouter)
      -> generation                     (caller's coroutine, given the model)
      -> Phase 2 decision validation    (app.skb.gates.run_phase2)
      -> independent judge score        (a model that is NOT the generator)
      -> PASS / FLAG / FAIL

Two principles govern every branch below.

FAIL OPEN ON INFRASTRUCTURE, FAIL CLOSED ON QUALITY.
    A router outage, a Supabase outage or a missing SKB table must never stop a
    user getting an answer — those failures degrade to the previously-hardcoded
    model and an ungoverned tag. A *quality* signal that says the output is bad
    must never be swallowed. The distinction is the whole safety argument.

NEVER FABRICATE A MEASUREMENT.
    Where a score could not be computed the field is None and the disclosure
    says so. This matches the existing `_nemotron_score` contract, which was
    deliberately changed away from a permissive 0.75 fallback in August.

PHASE 0 SCOPE — deliberately NOT here:
  * Ultra is not called. Escalation is *recorded* (`escalation_required`,
    `escalation_reason`) so Phase 1 has the measurements it needs, but no
    stronger model is invoked. Phase 0 adds no new inference spend.
  * Enforcement defaults to shadow mode (see MAA_GOVERNANCE_MODE).
"""
from __future__ import annotations

import logging
import os
import time
import uuid
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable, Optional

logger = logging.getLogger("maa.pipeline")


class _ModelGenerationFailed(Exception):
    """Internal marker, never raised past this module.

    Distinguishes "the model call itself failed" from "SKB governance
    infrastructure failed" inside run()'s try/except around
    skb_runtime.governed_generate(). Both used to land in the same
    `except Exception` below, which logged the model failure as
    "SKB governance unavailable" and then called generate(model) a SECOND
    time against the identical model/provider that had just failed --
    doubling the time to failure with no additional resilience (fixed
    2026-11-09; see run()'s docstring note).
    """
    def __init__(self, cause: BaseException):
        self.cause = cause
        super().__init__(str(cause))

# ── Enforcement mode ────────────────────────────────────────────────────────
# shadow  : evaluate everything, record everything, block nothing. DEFAULT.
# enforce : Phase 2 FAIL and hard-gate failures block the response.
#
# Shadow is the default because turning on gates that have never executed will
# start blocking output that ships today. That is the layer working, not
# breaking -- but it must be measured before it is enforced. `governance_mode`
# is reported on every result so nobody has to guess which mode produced it.
#
# enhance : the gates RUN and their verdict is acted on, but only to improve the
#           output -- a weak first draft is regenerated once with the gate's own
#           findings as guidance and the better of the two ships, always with
#           its disclosure. Nothing is withheld from the user. LAUNCH DEFAULT
#           (2026-10): the SKB is enforced as an output-enhancement layer, not
#           yet as a hard stop, until coverage is developed in later phases.
_MODE = (os.getenv("MAA_GOVERNANCE_MODE", "enhance") or "enhance").strip().lower()
_VALID_MODES = ("shadow", "enhance", "enforce")


def governance_mode() -> str:
    return _MODE if _MODE in _VALID_MODES else "enhance"


def enforcing() -> bool:
    return governance_mode() == "enforce"


def enhancing() -> bool:
    return governance_mode() == "enhance"


# ── Composite scoring ───────────────────────────────────────────────────────
# THE BUG THIS FIXES
# ------------------
# `gates.run_phase2` scored the composite as an unweighted PASS-COUNT over three
# soft checks, so the only reachable values were 0, 33, 67 and 100. The
# architecture's FLAG band (70-84: "ship, but flag for human review") was
# therefore unreachable -- output either shipped clean or was regenerated, and
# nothing was ever routed to a human.
#
# THE FIX, AND WHY IT IS NOT AN INVENTED POLICY
# ---------------------------------------------
# The unreachability came from BINARISING each check, not from weighting them
# equally. Each check now contributes a GRADED sub-score derived only from
# thresholds the architecture already documents (0.95 primary, 0.90 secondary,
# 0.35 CEP max). No new judgement about marketing science is introduced.
#
# The RELATIVE WEIGHTS remain a product decision and are NOT invented here:
# they default to equal thirds, which is exactly what the previous pass-count
# implicitly assumed, and are overridable via env. Changing them away from
# equal is a product/scientific call that REQUIRES APPROVAL -- see
# `weights_require_approval()` and the note surfaced on every result.
_W_OBJECTIVE = float(os.getenv("MAA_COMPOSITE_W_OBJECTIVE", "1"))
_W_STANDARDS = float(os.getenv("MAA_COMPOSITE_W_STANDARDS", "1"))
_W_CEP = float(os.getenv("MAA_COMPOSITE_W_CEP", "1"))

ALIGNMENT_PRIMARY = 0.95      # from gates.OBJECTIVE_ALIGNMENT_PRIMARY
ALIGNMENT_SECONDARY = 0.90    # from gates.OBJECTIVE_ALIGNMENT_SECONDARY
CEP_MAX = 0.35                # from gates.CEP_DISTINCTIVENESS_MAX

BAND_PASS = 85
BAND_FLAG = 70
BAND_REGENERATE = 50


def weights_require_approval() -> bool:
    """True while the composite weights are still the un-approved default."""
    return _W_OBJECTIVE == _W_STANDARDS == _W_CEP


def _grade_alignment(value: Optional[float]) -> float:
    """Graded 0-100 for a 'higher is better' alignment check.

    Uses only the two thresholds the architecture already defines:
      >= 0.95 (primary)   -> 100
      >= 0.90 (secondary) -> 85   (the bottom of the FLAG band, by construction)
      <  0.90             -> linear 0..85 across [0, 0.90]
    """
    if value is None:
        return 0.0
    if value >= ALIGNMENT_PRIMARY:
        return 100.0
    if value >= ALIGNMENT_SECONDARY:
        # Linear across the primary/secondary corridor, 85 -> 100.
        span = ALIGNMENT_PRIMARY - ALIGNMENT_SECONDARY
        return 85.0 + 15.0 * ((value - ALIGNMENT_SECONDARY) / span)
    return max(0.0, 85.0 * (value / ALIGNMENT_SECONDARY))


def _grade_cep(value: Optional[float]) -> float:
    """Graded 0-100 for CEP distinctiveness, where LOWER is better (max 0.35).

    Inside the limit the check is satisfied and scores 100; past it the score
    decays linearly and reaches 0 at twice the limit.
    """
    if value is None:
        return 0.0
    if value <= CEP_MAX:
        return 100.0
    return max(0.0, 100.0 * (1.0 - (value - CEP_MAX) / CEP_MAX))


def composite_score(objective_alignment: Optional[float],
                    standards_alignment: Optional[float],
                    cep_distinctiveness: Optional[float]) -> Optional[int]:
    """Weighted, graded composite in 0-100 — or None for NOT MEASURED.

    PHASE 1A CORRECTION. Phase 0 graded an absent measurement as 0, on the
    principle that an unmeasured check is not a passed check. That principle
    is right and is kept -- but scoring absence as a hard zero was its own
    fabrication: it reported "composite 0, FAIL" for output nobody had
    actually judged, which is a precise-looking number standing in for a
    measurement that never happened. The first live run failed a perfectly
    good strategy exactly this way.

    A composite computed from partial evidence is not a weaker composite, it
    is a different quantity. So: every dimension measured -> a number; any
    dimension absent -> None, and the band becomes NOT MEASURED. Neither a
    pass nor a fail, which is the honest answer.
    """
    if objective_alignment is None or standards_alignment is None or cep_distinctiveness is None:
        return None
    total_w = _W_OBJECTIVE + _W_STANDARDS + _W_CEP
    if total_w <= 0:
        return 0
    score = (
        _grade_alignment(objective_alignment) * _W_OBJECTIVE
        + _grade_alignment(standards_alignment) * _W_STANDARDS
        + _grade_cep(cep_distinctiveness) * _W_CEP
    ) / total_w
    return int(round(score))


def band(composite: Optional[int]) -> str:
    if composite is None:
        return "not_measured"
    if composite >= BAND_PASS:
        return "pass"
    if composite >= BAND_FLAG:
        return "flag"
    if composite >= BAND_REGENERATE:
        return "regenerate"
    return "fail"


# ── Complexity -> model tier ────────────────────────────────────────────────
# The classifier's heuristic path is used by default (call_fn=None), so tagging
# costs ZERO extra inference. Phase 0 must not add model spend.
#
# Routing rule, per the evaluation: simple work may go down a tier; deep work
# must NEVER be routed down to save cost.
_SIMPLE_TASKS = {"chat_fast", "translate", "rewrite", "classification", "metrics"}


def _tier_for(complexity: str) -> str:
    return "fast" if complexity == "simple" else "main"


@dataclass
class GovernedResult:
    """Everything the caller needs to answer, and everything observability
    needs to record. Nothing here is ever a fabricated number."""
    output: Any = None
    ikp: Optional[dict] = None

    request_id: str = ""
    feature: str = ""
    task_type: str = ""
    complexity: str = "standard"

    # governance
    skb_route: str = "unknown"
    skb_tag: str = ""
    skb_coverage: Optional[float] = None
    skb_reason: str = ""

    # model
    selected_model: str = ""
    router_used: bool = False
    model_source: str = "default"     # router | complexity | default | caller

    # validation
    validation_action: str = "not_evaluated"   # pass|flag|regenerate|fail|ikp|not_evaluated
    composite: Optional[int] = None
    hard_gate_failures: list = field(default_factory=list)
    judge_score: Optional[float] = None
    judge_model: str = ""
    judge_independent: Optional[bool] = None
    alignment: dict = field(default_factory=dict)   # name -> {value, measured, method, detail}
    quality_disclosure: str = ""
    escalation_required: bool = False
    escalation_reason: str = ""

    governance_mode: str = "shadow"
    composite_weights_provisional: bool = True

    # enhance mode: was a second, guided draft attempted, and did it replace
    # the first? Reported so "the gates improved this" is a measured statement.
    enhanced: bool = False
    enhancement: dict = field(default_factory=dict)

    latency_ms: int = 0
    blocked: bool = False

    def to_log(self) -> dict:
        """The observability record. One dict, one log line, no second system."""
        return {
            "request_id": self.request_id,
            "feature": self.feature,
            "task_type": self.task_type,
            "complexity": self.complexity,
            "skb_status": self.skb_route,
            "skb_coverage": self.skb_coverage,
            "selected_model": self.selected_model,
            "model_source": self.model_source,
            "validation_result": self.validation_action,
            "validation_score": self.composite,
            "validation_failure_reason": self.escalation_reason or None,
            "judge_score": self.judge_score,
            "judge_model": self.judge_model,
            "judge_independent": self.judge_independent,
            "escalation_required": self.escalation_required,
            "governance_mode": self.governance_mode,
            "latency_ms": self.latency_ms,
            "blocked": self.blocked,
        }

    def public(self) -> dict:
        """The subset that is safe and useful to return to the caller."""
        return {
            "request_id": self.request_id,
            "model": self.selected_model,
            "complexity": self.complexity,
            "skb_status": self.skb_route,
            "skb_tag": self.skb_tag,
            "skb_coverage": self.skb_coverage,
            "validation": self.validation_action,
            "validation_score": self.composite,
            "alignment": self.alignment,
            "quality_score": self.judge_score,
            "quality_disclosure": self.quality_disclosure,
            "governance_mode": self.governance_mode,
            "enhanced": self.enhanced,
            "enhancement": self.enhancement,
        }


async def select_model(
    *,
    task_type: str,
    complexity: str,
    default_main: str,
    default_fast: str,
    router: Any = None,
    brand_id: Optional[str] = None,
) -> tuple[str, str, bool]:
    """Authoritative model selection. Returns (model, source, router_used).

    Order:
      1. complexity == simple  -> fast tier. Cheap work does not need the
         120B reasoning model, and this is the only cost REDUCTION in Phase 0.
      2. ModelRouter.select_model() -> live performance-based choice.
      3. the previously hard-coded default.

    Deep/high-impact work is never routed DOWN a tier to save cost; step 1 only
    ever fires for `simple`.
    """
    if complexity == "simple" or task_type in _SIMPLE_TASKS:
        return default_fast, "complexity", False

    if router is not None:
        try:
            chosen = await router.select_model(task_type=task_type, brand_id=brand_id)
            if chosen:
                return chosen, "router", True
        except Exception as e:  # noqa: BLE001
            # Infrastructure failure -> fail OPEN to the proven default. A
            # routing outage must not cost the user their answer.
            logger.warning("[pipeline] ModelRouter failed, using default %s: %s",
                           default_main, e)

    return default_main, "default", False


def _enhancement_guidance(assessment: dict, rules: list) -> str:
    """Turn a gate verdict into rewrite guidance. Uses only what was measured
    and the SKB rules that were retrieved -- it never invents a standard."""
    weak = [k.replace("_", " ") for k, v in (assessment.get("alignment") or {}).items()
            if v.get("measured") and isinstance(v.get("value"), (int, float))
            and v["value"] < ALIGNMENT_SECONDARY]
    lines = ["The previous draft scored below the quality bar and must be improved."]
    if weak:
        lines.append("Weakest measured dimensions: " + ", ".join(weak) + ".")
    titles = []
    for r in (rules or [])[:5]:
        t = (r.get("rule_name") or r.get("title") or r.get("statement") or "").strip()
        if t:
            titles.append(t[:160])
    if titles:
        lines.append("Apply these standards explicitly: " + " | ".join(titles))
    lines.append("Answer the stated objective directly and keep the same output format.")
    return " ".join(lines)


async def _generate_with_guidance(generate, model: str, guidance: str):
    """Second draft. Passes the guidance when the caller's generator accepts a
    `feedback` argument; otherwise re-runs it unchanged (a fresh sample is
    still a legitimate second attempt, just an unguided one)."""
    import inspect
    try:
        accepts = "feedback" in inspect.signature(generate).parameters
    except (TypeError, ValueError):
        accepts = False
    if accepts:
        return await generate(model, feedback=guidance)
    return await generate(model)


async def classify(task_description: str, task_type: str) -> str:
    """Complexity tag. Heuristic-only by default -> no extra model call."""
    try:
        from ml_infrastructure.complexity_classifier import ComplexityClassifier
        return await ComplexityClassifier(call_fn=None).classify(task_description, task_type)
    except Exception as e:  # noqa: BLE001
        logger.warning("[pipeline] complexity classification failed: %s", e)
        return "standard"


async def run(
    *,
    supabase,
    user_id: str,
    feature: str,
    task_type: str,
    brief_text: str,
    brief: dict,
    generate: Callable[[str], Awaitable[tuple[Any, str]]],
    default_main: str,
    default_fast: str,
    router: Any = None,
    judge: Optional[Callable[[str, str], Awaitable[Optional[float]]]] = None,
    judge_model: str = "",
    generator_family: str = "",
    brand_id: Optional[str] = None,
    industry: str = "",
    channel: str = "",
    objective_alignment: Optional[float] = None,
    standards_alignment: Optional[float] = None,
    cep_distinctiveness: Optional[float] = None,
    schema_complete: bool = True,
    feasibility_ok: bool = True,
    dba_present: bool = True,
    factual_fidelity_ok: bool = True,
) -> GovernedResult:
    """Run one generation through the governed path.

    `generate(model)` must return (parsed_output, raw_text_for_scoring).
    """
    started = time.monotonic()
    res = GovernedResult(
        request_id=uuid.uuid4().hex[:12],
        feature=feature,
        task_type=task_type,
        governance_mode=governance_mode(),
        composite_weights_provisional=weights_require_approval(),
        judge_model=judge_model,
    )

    # ── 1. complexity ──────────────────────────────────────────────────────
    res.complexity = await classify(brief_text, task_type)

    # ── 2. model selection ─────────────────────────────────────────────────
    res.selected_model, res.model_source, res.router_used = await select_model(
        task_type=task_type, complexity=res.complexity,
        default_main=default_main, default_fast=default_fast,
        router=router, brand_id=brand_id,
    )
    model = res.selected_model

    # ── 3. SKB governance + Phase 1, then generation ───────────────────────
    raw_text = ""

    async def _model_coroutine():
        nonlocal raw_text
        try:
            parsed, raw_text = await generate(model)
        except Exception as gen_exc:  # noqa: BLE001
            # Tag this as a MODEL failure, not a governance-infrastructure
            # failure, before it reaches the except block below -- see
            # _ModelGenerationFailed's docstring.
            raise _ModelGenerationFailed(gen_exc) from gen_exc
        return parsed

    output = None
    retrieval_sink: list = []
    try:
        from app.skb import runtime as skb_runtime
        output, ikp, governance = await skb_runtime.governed_generate(
            supabase,
            user_id=user_id,
            brief_text=brief_text,
            brief=brief,
            model_coroutine=_model_coroutine,
            industry=industry,
            channel=channel,
            retrieval_sink=retrieval_sink,
        )
        res.skb_route = str(governance.get("route", "unknown"))
        res.skb_tag = str(governance.get("tag", ""))
        res.skb_coverage = governance.get("kcs")
        res.skb_reason = str(governance.get("rationale", ""))
        if ikp is not None:
            # In-domain, under-covered, strict mode on. The SKB refused, and
            # that refusal stands in both modes -- it is the SKB's own gate,
            # not this module's, and SKB_STRICT is already opt-in.
            res.ikp = ikp
            res.blocked = True
            res.validation_action = "ikp"
            res.escalation_required = True
            res.escalation_reason = "skb_coverage_insufficient"
            res.latency_ms = int((time.monotonic() - started) * 1000)
            logger.info("[pipeline] %s", res.to_log())
            return res
    except _ModelGenerationFailed as e:
        # The model call itself failed (timeout, every provider down, bad
        # response) -- not governance infrastructure. Do NOT retry against
        # the same model/provider under the "governance unavailable" label
        # (that was the accidental double-retry-same-provider bug: it
        # doubled the time to failure with zero added resilience). Propagate
        # the original exception type/message unchanged so callers' existing
        # `except asyncio.TimeoutError` / typed-error handling still applies.
        logger.warning("[pipeline] model generation failed, not retrying: %s", e.cause)
        raise e.cause from None
    except Exception as e:  # noqa: BLE001
        # Governance infrastructure is unavailable (import error, missing
        # tables, Supabase down) -- NOT a model-call failure, which is caught
        # above. Fail OPEN: generate ungoverned rather than deny the user an
        # answer -- but say so, loudly and in the response tag.
        logger.warning("[pipeline] SKB governance unavailable, generating ungoverned: %s", e)
        res.skb_route = "unavailable"
        res.skb_tag = "UNVALIDATED — GOVERNANCE UNAVAILABLE"
        res.skb_reason = f"{type(e).__name__}: {e}"
        output, raw_text = await generate(model)

    res.output = output

    # ── 4. Phase 2 decision validation ─────────────────────────────────────
    # Alignment inputs default to None when the caller cannot measure them.
    # None grades to 0 rather than silently passing: an unmeasured check is
    # not a passed check.
    # PHASE 1A: produce the three measurements from SKB evidence rather than
    # leaving them absent. A caller may still pass them explicitly (tests do);
    # anything it does not supply is measured here, and anything that cannot be
    # measured stays None -- NOT MEASURED, not zero.
    rules = retrieval_sink[0].decision_rules if retrieval_sink else []
    hard = {
        "feasibility_budget": feasibility_ok,
        "dba_presence": dba_present,
        "schema_completeness": schema_complete,
        "factual_fidelity": factual_fidelity_ok,
    }
    hard_failures = [k for k, ok in hard.items() if not ok]

    def _assess(text: str) -> dict:
        """Grade one draft. Pure: it reads the caller-supplied alignment values
        and never mutates them, so a second draft is graded on its own text."""
        oa, sa, cep = objective_alignment, standards_alignment, cep_distinctiveness
        alignment: dict = {}
        try:
            from app import alignment as _align
            measured = _align.measure_all(brief_text=brief_text, output_text=text,
                                          decision_rules=rules)
            alignment = {k: {"value": m.value, "measured": m.measured,
                             "method": m.method, "detail": m.detail}
                         for k, m in measured.items()}
            if oa is None:
                oa = measured["objective_alignment"].value
            if sa is None:
                sa = measured["standards_alignment"].value
            if cep is None:
                cep = measured["cep_distinctiveness"].value
        except Exception as e:  # noqa: BLE001
            logger.warning("[pipeline] alignment measurement unavailable: %s", e)
        composite = composite_score(oa, sa, cep)
        required, reason = False, ""
        if hard_failures:
            action = "fail"
            required, reason = True, "hard_gate:" + ",".join(hard_failures)
        else:
            action = band(composite)
            if action == "not_measured":
                # Cannot confirm quality. Flagged for attention, but the reason
                # says "unmeasured", never "failed" -- the two are different
                # facts and the trace must not conflate them.
                required = True
                unmeasured = [k for k, v in alignment.items() if not v.get("measured")]
                reason = "not_measured:" + ",".join(unmeasured or ["unknown"])
            elif action in ("flag", "regenerate", "fail"):
                required, reason = True, f"composite_{action}:{composite}"
        return {"alignment": alignment, "composite": composite, "action": action,
                "escalation_required": required, "escalation_reason": reason}

    def _adopt(a: dict) -> None:
        res.alignment = a["alignment"]
        res.composite = a["composite"]
        res.validation_action = a["action"]
        res.escalation_required = a["escalation_required"]
        res.escalation_reason = a["escalation_reason"]

    res.hard_gate_failures = hard_failures
    first = _assess(raw_text)
    _adopt(first)

    # ── 4b. enhancement (enhance mode only) ────────────────────────────────
    # The gates act on their verdict by improving the draft, not by withholding
    # it. A draft in the REGENERATE or FAIL band gets ONE guided second attempt;
    # the better-scoring draft ships. A hard-gate failure is a fact about the
    # request (budget, schema), not the wording, so a rewrite cannot fix it and
    # none is attempted. One attempt only: this must bound inference spend.
    if (enhancing() and not hard_failures
            and first["action"] in ("regenerate", "fail")):
        res.enhancement = {"attempted": True, "adopted": False,
                           "initial_score": first["composite"],
                           "initial_validation": first["action"]}
        try:
            guidance = _enhancement_guidance(first, rules)
            out2, raw2 = await _generate_with_guidance(generate, model, guidance)
            second = _assess(raw2)
            if (second["composite"] or -1) > (first["composite"] or -1):
                output, raw_text = out2, raw2
                res.output = out2
                _adopt(second)
                res.enhanced = True
                res.enhancement["adopted"] = True
            res.enhancement["final_score"] = res.composite
        except Exception as e:  # noqa: BLE001
            # The first draft already exists; an enhancement failure must never
            # cost the user the answer they would otherwise have received.
            logger.warning("[pipeline] enhancement attempt failed, keeping first draft: %s", e)
            res.enhancement["error"] = type(e).__name__

    # ── 5. independent judge ───────────────────────────────────────────────
    if judge is not None and raw_text:
        try:
            res.judge_score = await judge(brief_text, raw_text)
        except Exception as e:  # noqa: BLE001
            logger.warning("[pipeline] judge unavailable: %s", e)
            res.judge_score = None

    res.judge_independent = bool(judge_model) and judge_model != model
    if res.judge_score is None:
        res.quality_disclosure = "NOT COMPUTED — the quality scorer was unavailable"
    elif not res.judge_independent:
        res.quality_disclosure = (
            "PROVISIONAL — scored by the same model that generated the output; "
            "not an independent measurement"
        )
    else:
        res.quality_disclosure = (
            "PROVISIONAL — judge model score, threshold not yet re-calibrated "
            "against the retired reward model"
        )

    # ── 6. enforcement ─────────────────────────────────────────────────────
    # Shadow mode records the verdict and ships. Enhance mode has already acted
    # on the verdict above (step 4b) and ships the better draft with its
    # disclosure. Enforce mode blocks on a hard gate or an outright FAIL --
    # never on FLAG, which by definition means "ship, but mark for review".
    if enforcing() and (res.hard_gate_failures or res.validation_action == "fail"):
        res.blocked = True
        res.output = None

    res.latency_ms = int((time.monotonic() - started) * 1000)
    logger.info("[pipeline] %s", res.to_log())
    _persist(supabase, user_id, res)
    return res


def _persist(supabase, user_id: str, res: GovernedResult) -> None:
    """Best-effort observability row. Never raises into the request path, and
    never blocks a response on a logging failure."""
    if supabase is None:
        return
    try:
        row = res.to_log()
        row["user_id"] = user_id
        supabase.table("maa_pipeline_traces").insert(row).execute()
    except Exception as e:  # noqa: BLE001
        logger.debug("[pipeline] trace persist skipped: %s", e)
