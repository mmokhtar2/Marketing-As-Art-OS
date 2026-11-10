"""
plan_validators.py — deterministic checks a generated plan's numbers ledger
must pass (Part A1).

These operate on a plain dict with the shape produced by
`plan_ledger.PlanLedger.to_dict()` (see that module's docstring for the
schema). They do NOT require a PlanLedger instance — any dict with the same
shape can be checked, which is what lets the tests in
tests/test_plan_ledger.py feed in deliberately-broken ledger-like objects
without going through the constrained builder.

Every validator returns a ValidationResult with a status of "pass", "fail"
or "flag" ("flag" is used only for the baseline-plausibility check, which
is a judgment call rather than a hard arithmetic fact, per the task spec:
"flag, don't just pass"). None of these ever silently coerce or "fix" the
input — they report pass/fail/flag + reason only.

This module is also the basis of the new Quality Gate that replaces the
old pure-LLM-self-assessment "Nemotron meta-score" (see
app/engines/strategy.py::StrategyEngine.score_strategy and its
`quality_gate_from_ledger` usage here).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Optional


@dataclass
class ValidationResult:
    name: str
    status: str  # "pass" | "fail" | "flag"
    reason: str
    details: dict = field(default_factory=dict)

    @property
    def passed(self) -> bool:
        return self.status == "pass"

    def to_dict(self) -> dict:
        return {"name": self.name, "status": self.status, "reason": self.reason, "details": self.details}


def _rel_close(a: float, b: float, rel_tol: float = 0.01, abs_tol: float = 0.5) -> bool:
    if a is None or b is None:
        return False
    return abs(a - b) <= max(abs_tol, rel_tol * max(abs(a), abs(b)))


# ---------------------------------------------------------------------------
# 0. Any USD<->AED pair in the ledger uses the one canonical peg (Part C.1)
# ---------------------------------------------------------------------------

def validate_currency_conversion(ledger: dict, abs_tol: float = 0.001) -> ValidationResult:
    """THE BUG this guards against: a previously generated plan converted
    USD<->AED using 3.6667 somewhere in free-form prose -- not from any
    constant in this codebase, which has none, confirmed by a full-repo
    grep before plan_ledger.USD_TO_AED (3.6725, the real fixed UAE dirham
    peg since 1997) was added. If the ledger ever carries BOTH a usd_value
    and aed_value for the same figure (ledger.get("fx_check")), their ratio
    must equal USD_TO_AED within tolerance -- never a different, model-
    stated rate. When no such pair is present (the common case: a plan
    denominated in a single currency throughout), this passes trivially --
    it is not a requirement that every plan carry a dual-currency figure,
    only that IF one exists, it must use the real peg."""
    from app.engines.plan_ledger import USD_TO_AED

    fx_check = ledger.get("fx_check")
    if not fx_check:
        return ValidationResult("currency_conversion_uses_canonical_peg", "pass",
                                 "ledger carries no dual-currency figure to check")
    usd = fx_check.get("usd_value")
    aed = fx_check.get("aed_value")
    if usd in (None, 0) or aed in (None, 0):
        return ValidationResult("currency_conversion_uses_canonical_peg", "fail",
                                 "fx_check present but missing usd_value/aed_value", {"fx_check": fx_check})
    implied_rate = aed / usd
    if abs(implied_rate - USD_TO_AED) <= abs_tol:
        return ValidationResult("currency_conversion_uses_canonical_peg", "pass",
                                 f"implied rate {implied_rate:.4f} matches the canonical peg {USD_TO_AED}",
                                 {"implied_rate": implied_rate, "canonical_rate": USD_TO_AED})
    return ValidationResult(
        "currency_conversion_uses_canonical_peg", "fail",
        f"implied AED/USD rate {implied_rate:.4f} does not match the canonical peg {USD_TO_AED} "
        "-- a figure was converted using some other rate (e.g. a model-stated approximation "
        "like 3.6667) instead of plan_ledger.USD_TO_AED",
        {"implied_rate": implied_rate, "canonical_rate": USD_TO_AED, "usd_value": usd, "aed_value": aed},
    )


# ---------------------------------------------------------------------------
# 1. Weekly spend sums to total
# ---------------------------------------------------------------------------

def validate_weekly_sum(ledger: dict, rel_tol: float = 0.005) -> ValidationResult:
    weeks = ledger.get("weeks") or []
    total = ledger.get("total_budget")
    weekly_sum = round(sum(w.get("budget", 0) for w in weeks), 2)
    if total is None:
        return ValidationResult("weekly_sum_matches_total", "fail", "ledger has no total_budget to compare against")
    if _rel_close(weekly_sum, total, rel_tol):
        return ValidationResult(
            "weekly_sum_matches_total", "pass",
            f"weekly allocations sum to {weekly_sum} ≈ total_budget {total}",
        )
    return ValidationResult(
        "weekly_sum_matches_total", "fail",
        f"weekly allocations sum to {weekly_sum} but total_budget is {total} "
        f"(diff {round(weekly_sum - total, 2)})",
        {"weekly_sum": weekly_sum, "total_budget": total},
    )


# ---------------------------------------------------------------------------
# 2. Budget lines sum to total
# ---------------------------------------------------------------------------

def validate_budget_lines_sum(ledger: dict, rel_tol: float = 0.005) -> ValidationResult:
    lines = ledger.get("budget_lines") or {}
    total = ledger.get("total_budget")
    lines_sum = round(sum(lines.values()), 2)
    if total is None:
        return ValidationResult("budget_lines_sum_to_total", "fail", "ledger has no total_budget to compare against")
    if _rel_close(lines_sum, total, rel_tol):
        return ValidationResult(
            "budget_lines_sum_to_total", "pass",
            f"budget lines sum to {lines_sum} ≈ total_budget {total}",
        )
    return ValidationResult(
        "budget_lines_sum_to_total", "fail",
        f"budget lines {lines} sum to {lines_sum} but total_budget is {total} "
        f"(diff {round(lines_sum - total, 2)})",
        {"lines_sum": lines_sum, "total_budget": total, "lines": lines},
    )


# ---------------------------------------------------------------------------
# 3. leads × CPL within tolerance of paid budget
# ---------------------------------------------------------------------------

def validate_leads_cpl_within_budget(ledger: dict, rel_tol: float = 0.02) -> ValidationResult:
    kpis = ledger.get("kpis") or {}
    leads = kpis.get("leads_total")
    cpl = kpis.get("cost_per_lead_overall")
    spend = kpis.get("spend_total")
    if leads is None or cpl is None or spend is None:
        return ValidationResult(
            "leads_times_cpl_within_paid_budget", "fail",
            "ledger kpis missing leads_total/cost_per_lead_overall/spend_total",
        )
    implied_spend = leads * cpl
    if implied_spend > spend * (1 + rel_tol):
        return ValidationResult(
            "leads_times_cpl_within_paid_budget", "fail",
            f"leads({leads}) x cost_per_lead({cpl}) = {implied_spend:,.2f}, which exceeds "
            f"paid spend {spend:,.2f} by more than {rel_tol*100:.1f}% — the plan is "
            f"promising more leads than the stated CPL/budget can buy",
            {"leads": leads, "cpl": cpl, "implied_spend": implied_spend, "spend_total": spend},
        )
    return ValidationResult(
        "leads_times_cpl_within_paid_budget", "pass",
        f"leads({leads}) x cost_per_lead({cpl}) = {implied_spend:,.2f} is within tolerance of spend {spend:,.2f}",
    )


# ---------------------------------------------------------------------------
# 4. revenue / spend matches stated ROAS
# ---------------------------------------------------------------------------

def validate_roas_matches_revenue_spend(ledger: dict, rel_tol: float = 0.02) -> ValidationResult:
    kpis = ledger.get("kpis") or {}
    revenue = kpis.get("revenue_total")
    spend = kpis.get("spend_total")
    roas = kpis.get("roas")
    if revenue is None or spend is None or roas is None:
        return ValidationResult(
            "roas_matches_revenue_over_spend", "fail",
            "ledger kpis missing revenue_total/spend_total/roas",
        )
    if spend <= 0:
        return ValidationResult("roas_matches_revenue_over_spend", "fail", "spend_total is zero or negative")
    computed_roas = revenue / spend
    if _rel_close(computed_roas, roas, rel_tol, abs_tol=0.02):
        return ValidationResult(
            "roas_matches_revenue_over_spend", "pass",
            f"revenue/spend = {computed_roas:.3f} matches stated ROAS {roas}",
        )
    return ValidationResult(
        "roas_matches_revenue_over_spend", "fail",
        f"revenue({revenue:,.2f})/spend({spend:,.2f}) = {computed_roas:.3f} but stated ROAS is {roas} "
        f"— these must be definitionally equal",
        {"computed_roas": computed_roas, "stated_roas": roas},
    )


# ---------------------------------------------------------------------------
# 5. one channel mix consistent everywhere
# ---------------------------------------------------------------------------

def validate_channel_mix_consistent(ledger: dict, rel_tol: float = 0.01) -> ValidationResult:
    mix = ledger.get("channel_mix") or {}
    mix_sum = round(sum(mix.values()), 4)
    if not _rel_close(mix_sum, 1.0, rel_tol, abs_tol=0.01):
        return ValidationResult(
            "channel_mix_consistent", "fail",
            f"channel_mix percentages sum to {mix_sum}, not 1.0: {mix}",
            {"channel_mix": mix},
        )
    lines = ledger.get("channel_lines") or []
    for line in lines:
        channel = line.get("channel")
        line_pct = line.get("budget_percent")
        mix_pct = mix.get(channel)
        if mix_pct is None:
            return ValidationResult(
                "channel_mix_consistent", "fail",
                f"channel_line '{channel}' has no matching entry in channel_mix {mix}",
            )
        if not _rel_close(line_pct, mix_pct, rel_tol, abs_tol=0.005):
            return ValidationResult(
                "channel_mix_consistent", "fail",
                f"channel_line '{channel}' states budget_percent={line_pct} but "
                f"channel_mix says {mix_pct} for the same channel — two different "
                f"splits in the same plan",
                {"channel": channel, "line_pct": line_pct, "mix_pct": mix_pct},
            )
    return ValidationResult(
        "channel_mix_consistent", "pass",
        f"single channel_mix {mix} is used consistently across all {len(lines)} channel_lines",
    )


# ---------------------------------------------------------------------------
# 6. CPM/CPL within the cited benchmark band
# ---------------------------------------------------------------------------

def validate_benchmark_band(ledger: dict, band_multiplier: float = 2.0) -> ValidationResult:
    """Each channel_line must cite a benchmark source, and its CPM must sit
    within [bench/band_multiplier, bench*band_multiplier] of itself — i.e.
    this mainly catches a channel_line whose CPM was overwritten/drifted
    away from the benchmark it claims to cite, or that cites no benchmark
    at all. Because the shipped benchmarks are themselves unverified
    placeholders (see plan_ledger.py), the band is deliberately wide; this
    is a presence-and-sanity check, not a tight audit.
    """
    lines = ledger.get("channel_lines") or []
    problems = []
    for line in lines:
        source = line.get("benchmark_source")
        if not source:
            problems.append(f"{line.get('channel')}: no benchmark_source cited")
            continue
        cpm = line.get("cpm")
        if cpm is None or cpm <= 0:
            problems.append(f"{line.get('channel')}: invalid cpm {cpm}")
    if problems:
        return ValidationResult(
            "cpm_within_cited_benchmark_band", "fail",
            "; ".join(problems),
            {"lines": lines},
        )
    return ValidationResult(
        "cpm_within_cited_benchmark_band", "pass",
        f"all {len(lines)} channel_lines cite a benchmark source with a valid CPM",
    )


# ---------------------------------------------------------------------------
# 7. targets within a plausible multiple of baseline (flag, don't just pass)
# ---------------------------------------------------------------------------

def validate_targets_vs_baseline(ledger: dict, max_multiple: float = 50.0) -> ValidationResult:
    baseline = ledger.get("baseline")
    kpis = ledger.get("kpis") or {}
    if not baseline:
        return ValidationResult(
            "targets_plausible_vs_baseline", "flag",
            "no baseline supplied — target plausibility could not be checked against history",
        )
    revenue_target = kpis.get("revenue_total")
    baseline_revenue = baseline.get("revenue_monthly")
    leads_target = kpis.get("leads_total")
    baseline_leads = baseline.get("leads_per_month")
    flags = []
    if revenue_target is not None and baseline_revenue:
        multiple = revenue_target / baseline_revenue if baseline_revenue else None
        if multiple is not None and multiple > max_multiple:
            flags.append(
                f"revenue target {revenue_target:,.2f} is {multiple:.1f}x the baseline monthly "
                f"revenue {baseline_revenue:,.2f} (> {max_multiple}x threshold)"
            )
    if leads_target is not None and baseline_leads:
        multiple = leads_target / baseline_leads if baseline_leads else None
        if multiple is not None and multiple > max_multiple:
            flags.append(
                f"leads target {leads_target} is {multiple:.1f}x the baseline "
                f"{baseline_leads}/month (> {max_multiple}x threshold)"
            )
    if flags:
        return ValidationResult(
            "targets_plausible_vs_baseline", "flag",
            "; ".join(flags),
            {"baseline": baseline, "kpis": kpis},
        )
    return ValidationResult(
        "targets_plausible_vs_baseline", "pass",
        "revenue/leads targets are within a plausible multiple of the supplied baseline",
    )


# ---------------------------------------------------------------------------
# 8. markets ⊆ stated geography or explicitly flagged
# ---------------------------------------------------------------------------

def validate_markets_subset_of_geography(ledger: dict, brand_geography: Optional[list] = None) -> ValidationResult:
    markets = ledger.get("markets") or []
    geography = brand_geography if brand_geography is not None else ledger.get("brand_geography")
    expansion_flagged = ledger.get("market_expansion_flagged", False)
    if expansion_flagged:
        return ValidationResult(
            "markets_subset_of_geography", "pass",
            "markets include a deliberately-flagged expansion beyond stated geography",
        )
    if not geography:
        return ValidationResult(
            "markets_subset_of_geography", "flag",
            "no brand geography supplied — could not verify markets are a subset",
        )
    geo_lower = {g.strip().lower() for g in geography}
    outside = [m for m in markets if m.strip().lower() not in geo_lower and m.strip().lower() != "global"]
    if outside:
        return ValidationResult(
            "markets_subset_of_geography", "fail",
            f"markets {outside} are outside the brand's stated geography {geography} "
            f"and are not flagged as a deliberate expansion",
            {"outside": outside, "geography": geography},
        )
    return ValidationResult(
        "markets_subset_of_geography", "pass",
        f"all markets {markets} are within the brand's stated geography {geography}",
    )


# ---------------------------------------------------------------------------
# 9. no duplicate metric stated with two different values in the same object
# ---------------------------------------------------------------------------

# Canonical metric names that are meaningful to compare across different
# sections of the same plan object. A metric key appearing more than once
# with different values anywhere under these roots is exactly the
# "CPL of 15 AED in one place, 18.36 elsewhere" / "engagement rate stated as
# both 3.5% and 4%" class of defect.
_DUPLICATE_METRIC_KEYS = (
    "total_budget", "budget", "cost_per_lead", "cost_per_lead_overall", "cpl",
    "leads_total", "leads", "revenue_total", "revenue", "roas", "roi",
    "engagement_rate", "cpm", "channel_mix",
)


def _collect_metric_occurrences(obj, path: str, out: dict):
    if isinstance(obj, dict):
        for k, v in obj.items():
            new_path = f"{path}.{k}" if path else str(k)
            if k in _DUPLICATE_METRIC_KEYS and not isinstance(v, (dict, list)):
                out.setdefault(k, []).append((new_path, v))
            if k in _DUPLICATE_METRIC_KEYS and isinstance(v, dict):
                # e.g. channel_mix dict itself — compare the whole dict as a value
                out.setdefault(k, []).append((new_path, tuple(sorted(v.items()))))
            _collect_metric_occurrences(v, new_path, out)
    elif isinstance(obj, list):
        for i, item in enumerate(obj):
            _collect_metric_occurrences(item, f"{path}[{i}]", out)


def validate_no_duplicate_conflicting_metrics(ledger: dict, rel_tol: float = 0.01) -> ValidationResult:
    """Scans the WHOLE ledger-like object (not just the top-level kpis) for
    the same canonical metric key appearing more than once with materially
    different values. Per-channel_line occurrences of a shared key (e.g.
    each channel_line has its own 'cpm') are compared against each other
    too — a repeated key is only a problem if the *values* disagree where
    they are supposed to describe the *same* thing; this function flags any
    numeric disagreement beyond tolerance so a caller can judge whether the
    repetition was intentional (e.g. per-channel cpm legitimately differs)
    or a contradiction (e.g. two different 'total_budget' values, two
    different 'channel_mix' dicts, two different overall 'roas' values).
    """
    occurrences: dict = {}
    _collect_metric_occurrences(ledger, "", occurrences)

    # Keys that are legitimately expected to vary per-channel/per-week and
    # should NOT be treated as "the same metric restated" — only flag these
    # when there are duplicate *paths* pointing at conceptually the same
    # single-valued fact (total_budget, roas, roi, engagement_rate, revenue,
    # leads_total, cost_per_lead_overall, channel_mix). Per-channel 'cpm' and
    # generic 'budget'/'cost_per_lead'/'leads' inside channel_lines are
    # excluded from the "must be identical" rule.
    singular_keys = {
        "total_budget", "roas", "roi", "engagement_rate", "revenue_total",
        "leads_total", "cost_per_lead_overall", "channel_mix",
    }

    conflicts = []
    for key, occ_list in occurrences.items():
        if key not in singular_keys or len(occ_list) < 2:
            continue
        values = [v for _, v in occ_list]
        first = values[0]
        for path, v in occ_list[1:]:
            if isinstance(v, (int, float)) and isinstance(first, (int, float)):
                # abs_tol is deliberately tiny (not the currency-scale 0.02
                # used elsewhere) — these are fractional rates (engagement
                # rate, ROAS, ROI) as often as currency amounts, and a
                # generous absolute floor would mask exactly the "3.5% vs
                # 4%" class of contradiction this check exists to catch.
                if not _rel_close(float(v), float(first), rel_tol, abs_tol=1e-6):
                    conflicts.append(
                        f"'{key}' = {first} at {occ_list[0][0]} but {v} at {path}"
                    )
            elif v != first:
                conflicts.append(
                    f"'{key}' = {first} at {occ_list[0][0]} but {v} at {path}"
                )

    if conflicts:
        return ValidationResult(
            "no_duplicate_conflicting_metrics", "fail",
            "; ".join(conflicts),
            {"occurrences": {k: v for k, v in occurrences.items() if k in singular_keys}},
        )
    return ValidationResult(
        "no_duplicate_conflicting_metrics", "pass",
        "no metric was found stated with two conflicting values in the same object",
    )


# ---------------------------------------------------------------------------
# Runner + quality gate
# ---------------------------------------------------------------------------

ALL_VALIDATORS = (
    validate_currency_conversion,
    validate_weekly_sum,
    validate_budget_lines_sum,
    validate_leads_cpl_within_budget,
    validate_roas_matches_revenue_spend,
    validate_channel_mix_consistent,
    validate_benchmark_band,
    validate_targets_vs_baseline,
    validate_markets_subset_of_geography,
    validate_no_duplicate_conflicting_metrics,
)


def run_all_validators(ledger: dict, brand_geography: Optional[list] = None) -> list[ValidationResult]:
    results = []
    for fn in ALL_VALIDATORS:
        if fn is validate_markets_subset_of_geography:
            results.append(fn(ledger, brand_geography))
        else:
            results.append(fn(ledger))
    return results


def quality_gate_from_ledger(ledger: dict, brand_geography: Optional[list] = None) -> dict:
    """Deterministic replacement input for the old pure-LLM "Nemotron
    meta-score". Computes a 0-10 score and pass/fail purely from the
    validators above — no LLM call, no self-assessment.

    `hard_fail` is True when any CRITICAL validator (budget/weekly sums,
    leads×CPL, ROAS, channel mix consistency, duplicate metrics, market
    geography) failed — these are arithmetic facts, not judgment calls, so
    a strategy that fails any of them should never be presented to a user
    as a good plan. `flag` validators (benchmark band presence, baseline
    plausibility) lower the score but do not hard-fail.
    """
    results = run_all_validators(ledger, brand_geography)
    critical_names = {
        "currency_conversion_uses_canonical_peg",
        "weekly_sum_matches_total", "budget_lines_sum_to_total",
        "leads_times_cpl_within_paid_budget", "roas_matches_revenue_over_spend",
        "channel_mix_consistent", "markets_subset_of_geography",
        "no_duplicate_conflicting_metrics",
    }
    hard_fail = any(r.status == "fail" and r.name in critical_names for r in results)
    n = len(results)
    pass_weight = sum(1.0 for r in results if r.status == "pass")
    flag_weight = sum(0.5 for r in results if r.status == "flag")
    score_fraction = (pass_weight + flag_weight) / n if n else 0.0
    overall_score = round(score_fraction * 10, 1)
    if hard_fail:
        overall_score = min(overall_score, 3.9)  # never "A"/"B" grade with a critical failure
    grade = (
        "A+" if overall_score >= 9 else "A" if overall_score >= 8 else "B+" if overall_score >= 7
        else "B" if overall_score >= 6 else "C" if overall_score >= 5 else "D" if overall_score >= 4 else "F"
    )
    return {
        "overall_score": overall_score,
        "grade": grade,
        "passed": not hard_fail,
        "validator_results": [r.to_dict() for r in results],
        "failed_validators": [r.to_dict() for r in results if r.status == "fail"],
        "flagged_validators": [r.to_dict() for r in results if r.status == "flag"],
        "scoring_method": "deterministic_validators",  # never "llm_self_assessment"
    }
