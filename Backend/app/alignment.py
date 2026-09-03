"""
Phase 2 alignment measurement — the smallest producer for the three inputs
`gates.run_phase2` needs, built only from evidence the SKB already provides.

WHY THIS FILE EXISTS
--------------------
Phase 0 wired Phase 2 onto the request path, and the first live run returned
`validation_score: 0 / "fail"` on a perfectly good strategy. Not a bug: nothing
in the system produced `objective_alignment`, `standards_alignment` or
`cep_distinctiveness`, and an unmeasured check must never be scored as a pass.
This module produces the two that the codebase actually defines, and refuses to
produce the third, which it does not.

WHAT IS DEFINED, AND WHERE
--------------------------
objective_alignment
    `skb/runtime.py::governed_generate` sets it to 1.0 at Phase 1 "by
    construction: retrieval queried the SKB for exactly the objective that was
    classified". The measurable Phase-2 analogue is therefore whether the
    GENERATED OUTPUT still sits on that same objective, measured with the SKB's
    own deterministic weighted-keyword classifier (`objectives.classify_objective`,
    spec §11.1 Deterministic Intelligence). Same classifier, same weights, same
    objective set. No new marketing science is introduced.

standards_alignment
    `runtime.py` defines it at Phase 1 as `1.0 if retrieval.decision_rules else
    0.0` — the standards ARE the approved decision rules for the objective. The
    Phase-2 analogue is how many of those rules the output actually reflects.
    The STANDARD is the SKB's; only the MATCHING METHOD below is an engineering
    choice, and it is deliberately the dullest one available (key-term overlap,
    no model call, no embedding, no threshold that could be mistaken for
    science).

cep_distinctiveness
    NOT DEFINED ANYWHERE. `gates.py` gives a bound (<= 0.35) and nothing else:
    no formula, no components, no spec text, no reference in the Brain docs
    carried into this repo. A number invented here would be indistinguishable
    from a measurement, which is exactly the failure mode this codebase has
    spent months removing. It therefore returns NOT MEASURED, and that is
    reported as the remaining blocker rather than papered over.

EVERY FUNCTION HERE IS DETERMINISTIC AND MAKES NO MODEL CALL.
"""
from __future__ import annotations

import logging
import re
from dataclasses import dataclass
from typing import Any, Optional

logger = logging.getLogger("maa.alignment")

# Words carrying no discriminating power. Kept deliberately tiny: a long
# hand-tuned stop list would itself become an un-reviewed policy.
_STOP = frozenset("""
a an the and or but if then than that this these those of for to in on at by
with from as is are was were be been being it its their there here you your we
our will shall can may should must not no do does did has have had
""".split())

_WORD = re.compile(r"[a-z0-9][a-z0-9\-']+")


@dataclass
class Measurement:
    """A value, or an honest absence. `value is None` means NOT MEASURED and
    must never be coerced to a number by a caller."""
    value: Optional[float]
    measured: bool
    method: str
    detail: str = ""

    @classmethod
    def unavailable(cls, method: str, detail: str) -> "Measurement":
        return cls(value=None, measured=False, method=method, detail=detail)


def _terms(text: str) -> set[str]:
    return {w for w in _WORD.findall((text or "").lower()) if w not in _STOP}


# ── objective alignment ─────────────────────────────────────────────────────

def score_objective_alignment(brief_text: str, output_text: str) -> Measurement:
    """Does the OUTPUT still sit on the objective the BRIEF was classified to?

    Uses the SKB's own classifier on both sides, so the comparison is between
    two runs of the same deterministic function.

      same objective          -> 1.0
      output matched, differs -> the classifier's own confidence in the WRONG
                                 objective, inverted: a confidently-off-target
                                 output scores lower than a marginal one
      brief unmatched         -> NOT MEASURED (out of the governed domain; the
                                 objective laws were never meant to apply)
      output unmatched        -> 0.0 (in-domain brief, output that does not
                                 land on the objective at all)
    """
    method = "skb.objectives.classify_objective (spec §11.1)"
    try:
        from app.skb.objectives import classify_objective
    except Exception as e:  # noqa: BLE001
        return Measurement.unavailable(method, f"classifier unavailable: {e}")

    if not (output_text or "").strip():
        return Measurement.unavailable(method, "no output text to classify")

    brief_cls = classify_objective(brief_text or "")
    if not brief_cls.matched:
        # UNGOVERNED. Scoring alignment to an objective the SKB never claimed
        # would be measuring the request against a standard that does not
        # apply to it.
        return Measurement.unavailable(
            method, "brief is outside the governed domain — no objective to align to")

    out_cls = classify_objective(output_text)
    if not out_cls.matched:
        return Measurement(0.0, True, method,
                           f"output matched no objective; brief was {brief_cls.objective.value}")

    if out_cls.objective == brief_cls.objective:
        return Measurement(1.0, True, method, f"output on objective {out_cls.objective.value}")

    # Off-objective. The more confident the classifier is that the output is
    # about something else, the worse the alignment.
    value = max(0.0, min(1.0, 1.0 - float(out_cls.confidence)))
    return Measurement(round(value, 4), True, method,
                       f"output classified {out_cls.objective.value}, "
                       f"brief {brief_cls.objective.value} "
                       f"(confidence {out_cls.confidence:.2f})")


# ── standards alignment ─────────────────────────────────────────────────────

# A rule counts as reflected when this share of its key terms appear in the
# output. This is a MATCHING parameter, not a marketing threshold: it decides
# when two pieces of text are talking about the same rule, nothing more.
_RULE_TERM_COVERAGE = 0.5


def score_standards_alignment(output_text: str,
                              decision_rules: list[dict[str, Any]]) -> Measurement:
    """Share of the objective's approved decision rules reflected in the output.

    The SKB supplies the standards (approved `decision_rules` for the matched
    objective, exactly as Phase 1 uses them). This measures adherence to those,
    and invents none of its own.
    """
    method = "coverage of skb.decision_rules (approved, objective-scoped)"
    if not decision_rules:
        # Phase 1 already treats "no decision rules" as standards_alignment 0.0
        # for the GATE, but for a Phase 2 measurement of the OUTPUT there is
        # nothing to measure adherence against. Absent evidence, not a zero.
        return Measurement.unavailable(method, "no approved decision rules retrieved")

    out_terms = _terms(output_text)
    if not out_terms:
        return Measurement.unavailable(method, "no output text to measure")

    reflected, considered = 0, 0
    for rule in decision_rules:
        text = " ".join(str(rule.get(k, "")) for k in
                        ("rule_text", "statement", "description", "rule", "name", "title"))
        rule_terms = _terms(text)
        if len(rule_terms) < 3:
            # Too thin to match on without producing noise. Excluded from the
            # denominator rather than counted as a failure — a rule we cannot
            # measure is not a rule the output broke.
            continue
        considered += 1
        overlap = len(rule_terms & out_terms) / len(rule_terms)
        if overlap >= _RULE_TERM_COVERAGE:
            reflected += 1

    if considered == 0:
        return Measurement.unavailable(
            method, f"{len(decision_rules)} rules retrieved, none carried measurable text")

    value = reflected / considered
    return Measurement(round(value, 4), True, method,
                       f"{reflected}/{considered} approved decision rules reflected")


# ── CEP distinctiveness ─────────────────────────────────────────────────────

def score_cep_distinctiveness(*_args, **_kwargs) -> Measurement:
    """NOT MEASURED — deliberately.

    `gates.CEP_DISTINCTIVENESS_MAX = 0.35` is the only trace of this check in
    the codebase. There is no formula, no component list and no spec text
    defining what the 0.35 is a bound ON. Producing a number here would create
    a measurement that looks precise and means nothing, and would then be
    weighted into a composite that gates real output.

    Defining it is a product/scientific decision. Until it is made, this
    returns an explicit absence.
    """
    return Measurement.unavailable(
        "undefined",
        "cep_distinctiveness has no definition in the SKB or the specifications "
        "— only the bound 0.35. Requires a product/scientific definition before "
        "it can be measured.",
    )


def measure_all(*, brief_text: str, output_text: str,
                decision_rules: Optional[list[dict[str, Any]]] = None) -> dict[str, Measurement]:
    """All three, each independently measured or independently absent."""
    return {
        "objective_alignment": score_objective_alignment(brief_text, output_text),
        "standards_alignment": score_standards_alignment(output_text, decision_rules or []),
        "cep_distinctiveness": score_cep_distinctiveness(),
    }
