import os
import json
import re
from app.foundations.quality_gate import _GULF_MARKETS, _GULF_TERMS
import requests
from typing import Optional

import os as _os
# meta/llama-3.3-70b-instruct was retired upstream on 2026-08-26 (HTTP 410).
# Model ids are environment-driven so the next retirement needs no deploy.
_MODEL_MAIN = _os.getenv("MODEL_MAIN", "nvidia/nemotron-3-ultra-550b-a55b")


# strategy.py  —  MAA Strategy Engine
# ML LAYER UPDATE (Task 2): strategy_corpus integrated (STR-001 to STR-012, 5 institutions)
# Auto-detects target (T1-T6) + horizon, injects institutional foundations into prompt.

try:
    from app.engines.strategy_corpus import (
        detect_target, detect_horizon, get_strategy,
        build_institutional_context, TARGET_META,
    )
    _CORPUS_AVAILABLE = True
except ImportError:
    _CORPUS_AVAILABLE = False
    print("[strategy] WARNING: strategy_corpus.py not found — running without ML layer")

# Part A1 (2026-11): deterministic numbers ledger. Every budget/weekly/
# channel-mix/CPM/CPL/lead/revenue/ROAS number below is now computed here,
# once, in Python — never left for the LLM to invent or restate. See
# app/engines/plan_ledger.py's module docstring for the full defect class
# this fixes (three different budgets, impossible ROAS, leads disagreeing
# 10-600x, etc. — all observed on the Gymshark pilot).
from app.engines.plan_ledger import build_plan_ledger, ledger_facts_block, resolve_budget_source, resolve_channel_source
from app.engines.plan_validators import quality_gate_from_ledger
from app.engines.plan_ledger import weeks_from_timeframe

NVIDIA_API_KEY = os.getenv(
    "NVIDIA_API_KEY",
    "",
)
NIM_BASE = "https://integrate.api.nvidia.com/v1"
CHAT_URL  = f"{NIM_BASE}/chat/completions"


def _nim_chat(model, messages, temperature=0.3, max_tokens=2048, timeout=60, extra=None):
    """NVIDIA first; backup providers only if it fails.

    BACKUP COVERAGE FIX (2026-09-16). This module carried its own `requests`
    based NVIDIA call, so it bypassed both call_nvidia_async and nvidia_call —
    the two helpers the universal backup was wired under. It was therefore one
    of the paths a claim of "everything is covered" would have hidden.

    llm_router.nim_chat_with_backup calls NVIDIA exactly as this function did
    and returns the same raw JSON shape, so nothing downstream changes. It only
    reaches a backup provider when NVIDIA fails outright, and skips providers
    with no API key.
    """
    from app.services.llm_router import nim_chat_with_backup
    return nim_chat_with_backup(
        model, messages, temperature=temperature, max_tokens=max_tokens,
        timeout=timeout, extra=extra, chat_url=CHAT_URL,
    )


def _parse_json(text):
    clean = text.strip()
    if "```json" in clean:
        clean = clean.split("```json")[1].split("```")[0]
    elif "```" in clean:
        clean = clean.split("```")[1].split("```")[0]
    clean = clean.strip()
    start, end = clean.find('{'), clean.rfind('}')
    if start != -1 and end != -1 and end > start:
        clean = clean[start:end + 1]
    return json.loads(clean)


def _split_list_like(value) -> list:
    """Normalize a comma/slash/semicolon-separated string, or an existing
    list, into a clean list of strings. Never raises on None/other types."""
    if not value:
        return []
    if isinstance(value, (list, tuple, set)):
        return [str(v).strip() for v in value if str(v).strip()]
    text = str(value)
    parts = re.split(r"[,/;]| and ", text)
    return [p.strip() for p in parts if p.strip()]


def _coerce_float(value) -> Optional[float]:
    try:
        if value in (None, "", []):
            return None
        return float(str(value).replace(",", "").replace("%", "").strip())
    except (TypeError, ValueError):
        return None


def _build_ledger_for_request(data: dict):
    """Build the Part A1 deterministic numbers ledger from a Strategy
    Engine request, folding in whatever interview-derived Brand Profile
    data is available (markets/baselines/channels/budget), the same way
    the rest of this request already folds in `interview_profile`.

    This is the ONE place StrategyEngine.generate_strategy computes
    budget/weekly/channel-mix/CPM/CPL/leads/revenue/ROAS numbers — the
    prompt below only asks the LLM to write prose around them.
    """
    interview_profile = data.get("interview_profile") or {}
    if not isinstance(interview_profile, dict):
        interview_profile = {}
    markets_cat   = interview_profile.get("markets") or {}
    baselines_cat = interview_profile.get("baselines") or {}
    channels_cat  = interview_profile.get("channels") or {}
    budgets_cat   = interview_profile.get("budgets") or {}

    brand_geography = _split_list_like(data.get("target_market")) or None
    requested_markets = (
        _split_list_like(markets_cat.get("target_markets"))
        or brand_geography
        or []
    )

    # Channel-side twin of the budget precedence fix below: see
    # resolve_channel_source's docstring (app/engines/plan_ledger.py) for
    # why `_split(...) or _split(...)` on `data.get("channels")` almost
    # never fell through to the interview's active_channels answer —
    # StrategyRequest.channels has a non-empty default that effectively
    # always wins the `or`.
    channel_resolution = resolve_channel_source(data.get("channels"), channels_cat.get("active_channels"))
    channel_names = channel_resolution["channels"]
    channel_mix_input = None
    if channel_names:
        # Equal weighting across the brand's own stated channels — still a
        # SINGLE source of truth (this dict) rather than letting the LLM
        # assert its own split later. A future pass could weight these by
        # the brand's historical channel performance once that data exists.
        slug = lambda c: re.sub(r"[^a-z0-9]+", "_", c.strip().lower()).strip("_")
        channel_mix_input = {slug(c): 1.0 for c in channel_names}

    # Round 2 (D2 remediation): precedence between the request body's own
    # `budget` field and the interview-derived `budgets.monthly_budget` is
    # no longer "request body wins whenever it's non-empty" (it was always
    # non-empty in practice — see resolve_budget_source's docstring for why
    # that made the interview value unreachable in the dominant real path).
    # The interview value now wins when present, and a non-blocking
    # `conflict` warning is raised (not silently dropped) when both are
    # present and differ meaningfully.
    budget_resolution = resolve_budget_source(data.get("budget"), budgets_cat.get("monthly_budget"))
    budget_raw = budget_resolution["budget_raw"] or 0

    baseline = None
    baseline_leads = _coerce_float(baselines_cat.get("baseline_monthly_leads"))
    baseline_revenue = _coerce_float(baselines_cat.get("baseline_monthly_revenue"))
    if baseline_leads or baseline_revenue:
        baseline = {"leads_per_month": baseline_leads, "revenue_monthly": baseline_revenue}
    avg_order_value = _coerce_float(baselines_cat.get("avg_order_value"))

    return build_plan_ledger(
        total_budget_raw=budget_raw,
        requested_markets=requested_markets,
        brand_geography=brand_geography,
        channel_mix_input=channel_mix_input,
        avg_order_value=avg_order_value,
        baseline=baseline,
        weeks=weeks_from_timeframe(data.get("timeframe")),   # "60 days" is 8 weeks, not a fixed 12
    ), brand_geography, budget_resolution, channel_resolution


def localise_corpus(text: str, markets: list) -> str:
    """The strategy corpus is written for MENA. For a brand with named markets and none in the Gulf, drop that framing
    so the model does not copy it and fail quality gate G2 (live 2026-12-19)."""
    if not markets or {str(m).lower() for m in markets} & _GULF_MARKETS:
        return text
    return re.sub(r"\b(?:%s)\b" % "|".join(_GULF_TERMS), "target-market", text, flags=re.I)


class StrategyEngine:

    MODEL_PRIMARY  = _MODEL_MAIN
    MODEL_STRATEGY = "nvidia/nemotron-3-ultra-550b-a55b"
    MODEL_SCORE    = "nvidia/nemotron-3-ultra-550b-a55b"
    MODEL_FALLBACK = "nvidia/nemotron-3.5-bolt-e4b"

    def generate_strategy(self, data: dict) -> dict:
        """
        ML-layer enhanced generation.
        Detects BIAA AI OS target (T1-T6) + horizon, loads matching corpus strategy
        (STR-001 to STR-012), injects institutional foundations into prompt,
        and returns institution-grounded strategy with citations + MENA adaptation.
        """
        intel_context   = data.get("intelligence_context", "No prior intelligence found.")
        persona_context = data.get("persona_context", "General target market.")
        brand_name      = data.get("brand_name", "this brand")

        # Part A1: compute every budget/weekly/channel-mix/CPM/CPL/lead/
        # revenue/ROAS number deterministically BEFORE calling the LLM. The
        # LLM is only asked to write prose/rationale around these numbers
        # (see `ledger_facts_block` below) and the structured numeric
        # fields it returns are overwritten with the ledger's values after
        # parsing, so even LLM drift cannot reach the user.
        ledger, brand_geography, budget_resolution, channel_resolution = _build_ledger_for_request(data)
        ledger_dict = ledger.to_dict()
        fixed_facts_block = ledger_facts_block(ledger)

        corpus_layer = ""
        strategy_id  = "STR-GENERIC"
        target_id    = "T1"
        horizon      = "short_term"

        if _CORPUS_AVAILABLE:
            classify_text = " ".join([
                data.get("goals", ""), data.get("current_challenges", ""),
                data.get("brand_name", ""), data.get("industry", ""),
            ])
            target_id    = detect_target(classify_text) if classify_text.strip() else "T1"
            horizon      = detect_horizon(data)
            strategy_obj = get_strategy(target_id, horizon)
            if strategy_obj:
                strategy_id  = strategy_obj["strategy_id"]
                corpus_layer = localise_corpus(build_institutional_context(strategy_obj), ledger.get("markets") or [])
                print(f"[strategy.generate] ML layer: {strategy_id} | {target_id} | {horizon}")
            else:
                print(f"[strategy.generate] No corpus match for {target_id}/{horizon}")

        inst_block = (
            "\nINSTITUTIONAL STRATEGY LAYER (MANDATORY - cite >=2 institutions):\n"
            + corpus_layer + "\n"
        ) if corpus_layer else ""

        system_msg = (
            "You are an expert CMO and institutional marketing researcher. "
            "Generate strategies grounded in Ehrenberg-Bass, WARC, MSI, Kellogg, and Wharton science. "
            "Output ONLY valid JSON. No preamble. No markdown. Citations mandatory."
        )

        user_msg = "\n".join([
            "You are a Senior Marketing Strategist (20 yrs) with BIAA AI OS expertise.",
            "Generate a SPECIFIC, ACTIONABLE, INSTITUTION-GROUNDED marketing strategy.",
            "",
            "BRAND BRIEF",
            f"- Brand:      {brand_name}",
            f"- Industry:   {data.get('industry', '')}",
            f"- Budget:     {data.get('budget', '')}",
            f"- Goals:      {data.get('goals', '')}",
            f"- Channels:   {data.get('channels', 'Instagram, TikTok, LinkedIn')}",
            f"- Timeframe:  {data.get('timeframe', '90 days')} = exactly "
            f"{weeks_from_timeframe(data.get('timeframe'))} weeks; week_by_week_actions must have exactly that many entries",
            f"- Market:     {data.get('target_market', '')}",
            f"- Challenges: {data.get('current_challenges', 'Not specified')}",
            "",
            fixed_facts_block,
            inst_block,
            "INTELLIGENCE HUB CONTEXT",
            intel_context,
            "",
            "PERSONA LAYER",
            persona_context,
            "",
            "REQUIREMENTS:",
            "1. Ground every recommendation in institutional evidence - cite >=2 institutions.",
            "2. KPI targets must meet or exceed corpus empirical benchmarks.",
            f"3. Adapt the framework to THIS brand's own markets ({data.get('target_market') or 'as stated by the brand'}): "
            "language, culture, buying behaviour. Do not mention any other region.",
            "4. Address corpus-identified risk factors with brand-specific mitigations.",
            "5. The FIXED FACTS block above is authoritative: budget_breakdown, "
            "channel_tactics budget_percent, and kpi_targets below MUST use those "
            "exact numbers. Do not invent, recompute, or restate different figures "
            "for budget, channel mix, reach, leads, CPL, revenue, or ROI/ROAS — "
            "they will be overwritten with the computed values regardless, so "
            "inventing different ones only makes your prose inconsistent with the "
            "numbers the user actually sees.",
            "",
            "Return ONLY valid JSON:",
            "{",
            f'  "strategy_title": "Specific name for {brand_name}",',
            f'  "strategy_id": "{strategy_id}",',
            f'  "target_framework": "{target_id}",',
            f'  "horizon": "{horizon}",',
            '  "executive_summary": "3-sentence institution-grounded summary with researcher citations",',
            '  "institutional_grounding": {',
            '    "primary_framework": "Name of primary institutional framework",',
            '    "institutions_cited": ["Institution 1", "Institution 2"],',
            '    "key_empirical_standards": ["Standard 1", "Standard 2"],',
            '    "market_adaptation": "How the framework is adapted to the own markets of the brand"',
            '  },',
            '  "week_by_week_actions": [{"week": 1, "focus": "...", "actions": ["..."], "budget_this_week": "X AED", "expected_output": "..."}],',
            '  "channel_tactics": [{"channel": "...", "budget_percent": 0, "specific_content_types": ["..."], "posting_frequency": "X/week", "target_metric": "KPI with number", "first_30_day_action": "...", "institutional_basis": "..."}],',
            '  "content_pillars": [{"pillar": "...", "percentage": 0, "example_content_ideas": ["idea 1", "idea 2"], "reason": "institutional evidence"}],',
            '  "budget_breakdown": {"paid_ads": "X AED (X%)", "content_creation": "X AED (X%)", "tools_software": "X AED (X%)", "influencer_collab": "X AED (X%)", "contingency": "X AED (X%)"},',
            '  "kpi_targets": {',
            '    "month_1": {"reach": "X", "engagement_rate": "X%", "leads": "X", "cost_per_lead": "X AED"},',
            '    "month_3": {"reach": "X", "engagement_rate": "X%", "revenue_target": "X AED", "roi": "X%"},',
            '    "institutional_benchmarks": ["Benchmark 1 from corpus", "Benchmark 2"]',
            '  },',
            '  "quick_wins_first_week": ["Action 1", "Action 2", "Action 3"],',
            '  "risk_factors": [{"risk": "...", "mitigation": "...", "probability": "Low/Medium/High"}],',
            '  "competitor_gaps_to_exploit": ["Opportunity 1 with institutional basis", "Opportunity 2"],',
            '  "institutional_citations": [{"institution": "...", "principle": "...", "citation": "Full academic citation"}],',
            '  "dominance_radar": {"brand_awareness": 0, "content_quality": 0, "channel_coverage": 0, "engagement_rate": 0, "conversion_efficiency": 0, "share_of_voice": 0, "innovation_score": 0, "customer_loyalty": 0}',
            "}",
            "",
            "dominance_radar: Day 2 (2.5) — 8 honest 0-100 estimates vs known competitors, feeds the frontend Dominance Radar chart.",
        ])

        messages = [
            {"role": "system", "content": system_msg},
            {"role": "user",   "content": user_msg},
        ]

        result = None
        for model in [self.MODEL_STRATEGY, self.MODEL_PRIMARY, self.MODEL_FALLBACK]:
            try:
                raw    = _nim_chat(model, messages, temperature=0.35, max_tokens=5000, timeout=90)
                text   = raw["choices"][0]["message"]["content"]
                result = _parse_json(text)
                break
            except (requests.RequestException, json.JSONDecodeError, ValueError, KeyError) as e:
                print(f"[strategy.generate] {model} failed: {e}")
                continue

        if result is None:
            return {"error": "All models failed — please retry."}

        result["_ml_layer"] = {
            "strategy_id": strategy_id,
            "target_id": target_id,
            "horizon": horizon,
            "corpus_version": "1.0.0",
            "institutions": ["EB", "WARC", "MSI", "KELLOGG", "WHARTON"],
        }

        # Part A1: overwrite the structured numeric fields with the ledger's
        # computed values. The LLM was told to use these verbatim (see
        # requirement 5 above); this overwrite is the backstop that makes
        # the guarantee hold even when it doesn't comply — the numbers the
        # user actually sees can never drift from the ledger, regardless of
        # what prose the model wrote around them.
        currency = ledger_dict["currency"]
        result["budget_breakdown"] = {
            **{k: f"{v:,.2f} {currency} ({v / ledger_dict['total_budget'] * 100:.1f}%)"
               for k, v in ledger_dict["budget_lines"].items()},
        }
        _existing_tactics = result.get("channel_tactics") or []
        _new_tactics = []
        for i, c in enumerate(ledger_dict["channel_lines"]):
            base = dict(_existing_tactics[i]) if i < len(_existing_tactics) and isinstance(_existing_tactics[i], dict) else {}
            base["channel"] = c["channel"]
            base["budget_percent"] = round(c["budget_percent"] * 100, 1)
            base["target_metric"] = f"{c['leads']} leads @ {c['cost_per_lead']} {currency} CPL"
            base.setdefault("institutional_basis", f"Benchmark: {c['benchmark_source']}")
            _new_tactics.append(base)
        result["channel_tactics"] = _new_tactics
        k = ledger_dict["kpis"]
        result["kpi_targets"] = {
            "month_1": {
                "reach": f"{k['reach_total'] // 3:,}",
                "engagement_rate": f"{k['engagement_rate']*100:.2f}%",
                "leads": f"{k['leads_total'] // 3:,}",
                "cost_per_lead": f"{k['cost_per_lead_overall']} {currency}" if k['cost_per_lead_overall'] else "N/A",
            },
            "month_3": {
                "reach": f"{k['reach_total']:,}",
                "engagement_rate": f"{k['engagement_rate']*100:.2f}%",
                "revenue_target": f"{k['revenue_total']:,.2f} {currency}",
                "roi": f"{k['roi']*100:.1f}%" if k['roi'] is not None else "N/A",
                "roas": f"{k['roas']}x" if k['roas'] is not None else "N/A",
            },
            "institutional_benchmarks": (result.get("kpi_targets", {}) or {}).get("institutional_benchmarks", []),
        }
        result["_ledger"] = ledger_dict

        # Part A1 (d): deterministic Quality Gate — see plan_validators.py.
        # This is attached here so score_strategy (and any caller that
        # re-scores this same result later) can grade against the ledger's
        # own arithmetic instead of trusting the LLM's self-assessment.
        result["_quality_gate"] = quality_gate_from_ledger(ledger_dict, brand_geography)

        # Round 2 (D2 remediation): which budget source actually fed the
        # ledger, and the non-blocking reconciliation warning when the
        # request body and the interview answer disagreed. Never silently
        # swallowed — surfaced the same way `signup_conflicts` is in
        # main.py's build_personas.
        result["_budget_resolution"] = budget_resolution
        if budget_resolution.get("conflict"):
            result["budget_conflict"] = budget_resolution["conflict"]

        # Channel-side twin: which channel source actually fed the ledger's
        # channel mix, and the non-blocking reconciliation warning when the
        # request body's channels and the interview's active_channels
        # disagreed. Never silently swallowed, same pattern as budget above.
        result["_channel_resolution"] = channel_resolution
        if channel_resolution.get("conflict"):
            result["channel_conflict"] = channel_resolution["conflict"]
        return result

    def score_strategy(self, strategy_data: dict) -> dict:
        """
        Part A1 (d) — Quality Gate.

        BEFORE this change: this method asked an LLM ("Nemotron") to look at
        a strategy and self-report an "overall_score"/"grade" with no
        reference to whether the plan's numbers were even internally
        consistent. This is exactly how a plan containing a $100M revenue
        target against a 500k AED budget, a 250% ROAS that didn't match
        revenue/spend, and leads figures disagreeing 10-600x still got
        scored "8.1 / A" on the Gymshark pilot — the judge never checked
        the arithmetic.

        AFTER this change: when the strategy carries the Part A1 ledger
        (`strategy_data["_ledger"]`, attached by `generate_strategy` above),
        this method runs the real deterministic validators
        (plan_validators.quality_gate_from_ledger) and lets THEM set the
        ceiling on the score — a plan with a critical arithmetic failure
        (budget/weekly mismatch, ROAS not matching revenue/spend, leads x
        CPL exceeding budget, inconsistent channel mix, a duplicated metric
        stated two ways, or markets outside the brand's geography) can
        never score above a D/F ("Budget Efficiency" and the new
        "Numerical Consistency" dimension are taken DIRECTLY from the
        validator pass rate, not from the LLM). The LLM is still used for
        the three dimensions validators genuinely cannot judge — Strategic
        Clarity, Channel Fit (qualitative evidence basis), Actionability,
        and Risk Management — and that part IS still LLM self-assessment;
        this is documented explicitly in the returned `scoring_method` and
        per-dimension `source` fields rather than left to look as rigorous
        as the deterministic half.

        A strategy with no `_ledger` (e.g. one generated before this change,
        or by a code path that has not been wired to the ledger yet) falls
        back to the OLD pure-LLM self-assessment, clearly labeled
        `scoring_method="llm_self_assessment_unverified"` so callers can
        tell the two apart — it is NOT silently presented as validated.
        """
        ledger = strategy_data.get("_ledger")
        if not ledger:
            return self._score_strategy_llm_only(strategy_data)

        gate = strategy_data.get("_quality_gate") or quality_gate_from_ledger(ledger, ledger.get("markets"))

        llm_dims = self._score_qualitative_dimensions_llm(strategy_data)

        n_validators = max(1, len(gate["validator_results"]))
        n_passed = sum(1 for r in gate["validator_results"] if r["status"] == "pass")
        numerical_consistency_score = round((n_passed / n_validators) * 10, 1)
        # Budget Efficiency specifically reflects the budget/weekly/channel-
        # mix/leads-x-CPL validators — not the LLM's opinion of the budget.
        budget_validator_names = {
            "weekly_sum_matches_total", "budget_lines_sum_to_total",
            "leads_times_cpl_within_paid_budget", "channel_mix_consistent",
        }
        budget_results = [r for r in gate["validator_results"] if r["name"] in budget_validator_names]
        budget_pass = sum(1 for r in budget_results if r["status"] == "pass")
        budget_efficiency_score = round((budget_pass / max(1, len(budget_results))) * 10, 1)

        dimensions = [
            {"label": "Strategic Clarity", "score": llm_dims.get("Strategic Clarity", 7.0), "source": "llm_self_assessment"},
            {"label": "Budget Efficiency", "score": budget_efficiency_score, "source": "deterministic_validator"},
            {"label": "Channel Fit", "score": llm_dims.get("Channel Fit", 7.0), "source": "llm_self_assessment"},
            {"label": "Actionability", "score": llm_dims.get("Actionability", 7.0), "source": "llm_self_assessment"},
            {"label": "Risk Management", "score": llm_dims.get("Risk Management", 7.0), "source": "llm_self_assessment"},
            {"label": "Numerical Consistency", "score": numerical_consistency_score, "source": "deterministic_validator"},
        ]
        overall_score = round(sum(d["score"] for d in dimensions) / len(dimensions), 1)
        if not gate["passed"]:
            # Hard ceiling: a plan with a critical arithmetic failure cannot
            # be presented as a good plan regardless of how well-written the
            # prose is. This is the direct fix for "Nemotron 8.1 A rated an
            # impossible plan as good".
            overall_score = min(overall_score, 3.9)
        grade = (
            "A+" if overall_score >= 9 else "A" if overall_score >= 8 else "B+" if overall_score >= 7
            else "B" if overall_score >= 6 else "C" if overall_score >= 5 else "D" if overall_score >= 4 else "F"
        )

        return {
            "overall_score": overall_score,
            "grade": grade,
            "confidence": 90 if gate["passed"] else 60,
            "dimensions": dimensions,
            "institutional_compliance": {
                "citations_present": bool(strategy_data.get("institutional_citations")),
                "mena_adaptation_present": bool(
                    (strategy_data.get("institutional_grounding", {}).get("market_adaptation")
                    or strategy_data.get("institutional_grounding", {}).get("mena_adaptation"))
                ),
                "kpi_vs_benchmarks": "Meets" if gate["passed"] else "Fails arithmetic validation",
            },
            "recommendations": (
                [f"BLOCKING: {f['reason']}" for f in gate["failed_validators"]]
                or [f"Review: {f['reason']}" for f in gate["flagged_validators"]]
                or ["No numerical consistency issues found."]
            ),
            # Explicit, so no caller can mistake this for a fully-LLM score.
            "scoring_method": "hybrid_validators+llm",
            "numerically_validated": True,
            "validator_passed": gate["passed"],
            "validator_results": gate["validator_results"],
        }

    def _score_qualitative_dimensions_llm(self, strategy_data: dict) -> dict:
        """The part of scoring validators genuinely cannot judge — rhetorical
        / strategic quality, not arithmetic. THIS part is still LLM
        self-assessment; callers should treat it as a soft signal, not a
        verified fact, which is exactly why it is reported separately from
        the deterministic dimensions in score_strategy() above."""
        summary = json.dumps({
            k: strategy_data.get(k)
            for k in [
                "strategy_title", "executive_summary", "quick_wins_first_week",
                "risk_factors", "institutional_grounding", "institutional_citations",
            ]
            if strategy_data.get(k)
        }, ensure_ascii=False)
        prompt = "\n".join([
            "Score this marketing strategy's QUALITATIVE dimensions only (0-10 each). "
            "Do not evaluate budget numbers or KPI math — that is checked separately.",
            f"STRATEGY:\n{summary[:2500]}",
            "",
            'Return ONLY valid JSON: {"Strategic Clarity": 8.5, "Channel Fit": 8.0, '
            '"Actionability": 7.8, "Risk Management": 7.5}',
        ])
        messages = [
            {"role": "system", "content": "Marketing strategy evaluator. Return valid JSON only."},
            {"role": "user", "content": prompt},
        ]
        for model in [self.MODEL_SCORE, self.MODEL_PRIMARY, self.MODEL_FALLBACK]:
            try:
                raw = _nim_chat(model, messages, temperature=0.1, max_tokens=1024, timeout=30)
                text = raw["choices"][0]["message"]["content"]
                parsed = _parse_json(text)
                return {k: float(v) for k, v in parsed.items() if isinstance(v, (int, float))}
            except (requests.RequestException, json.JSONDecodeError, ValueError, KeyError) as e:
                print(f"[strategy.score] qualitative LLM scoring {model} failed: {e}")
                continue
        return {}

    def _score_strategy_llm_only(self, strategy_data: dict) -> dict:
        """OLD behavior, preserved as the fallback for a strategy with no
        Part A1 ledger attached. Clearly labeled `llm_self_assessment_
        unverified` — never confused with the deterministic gate above."""
        summary = json.dumps({
            k: strategy_data.get(k)
            for k in [
                "strategy_title", "executive_summary", "channel_tactics",
                "budget_breakdown", "kpi_targets", "quick_wins_first_week",
                "risk_factors", "institutional_grounding", "institutional_citations",
            ]
            if strategy_data.get(k)
        }, ensure_ascii=False)

        corpus_benchmark = ""
        ml_meta = strategy_data.get("_ml_layer", {})
        if _CORPUS_AVAILABLE and ml_meta.get("strategy_id", "STR-GENERIC") != "STR-GENERIC":
            s_obj = get_strategy(ml_meta.get("target_id", "T1"), ml_meta.get("horizon", "short_term"))
            if s_obj:
                bmarks = [p["kpi_target"] for p in s_obj["pillar_kpis"] if p.get("kpi_target")]
                if bmarks:
                    corpus_benchmark = "\n\nINSTITUTIONAL BENCHMARKS:\n" + "\n".join(f"  - {b}" for b in bmarks[:5])

        eval_prompt = "\n".join([
            "Score this marketing strategy across 5 dimensions (each 0-10):",
            "",
            f"STRATEGY:\n{summary[:3000]}",
            corpus_benchmark,
            "",
            "Criteria: Strategic Clarity (institutional grounding), Budget Efficiency,",
            "Channel Fit (reach/frequency evidence), Actionability, Risk Management.",
            "",
            'Return ONLY valid JSON: {"overall_score": 8.1, "grade": "A", "confidence": 88,',
            '"dimensions": [{"label": "Strategic Clarity", "score": 8.5}, {"label": "Budget Efficiency", "score": 7.8},',
            '{"label": "Channel Fit", "score": 8.2}, {"label": "Actionability", "score": 8.0}, {"label": "Risk Management", "score": 7.9}],',
            '"institutional_compliance": {"citations_present": true, "mena_adaptation_present": true, "kpi_vs_benchmarks": "Meets"},',
            '"recommendations": ["Improvement 1", "Improvement 2", "Improvement 3"]}',
            "",
            "Grade: 9-10=A+, 8-8.9=A, 7-7.9=B+, 6-6.9=B, 5-5.9=C, <5=D",
        ])

        messages = [
            {"role": "system", "content": "Marketing strategy evaluator. Return valid JSON only."},
            {"role": "user",   "content": eval_prompt},
        ]

        for model in [self.MODEL_SCORE, self.MODEL_PRIMARY, self.MODEL_FALLBACK]:
            try:
                raw    = _nim_chat(model, messages, temperature=0.1, max_tokens=1024, timeout=45)
                text   = raw["choices"][0]["message"]["content"]
                scored = _parse_json(text)

                dims = scored.get("dimensions", [])
                if "overall_score" not in scored and dims:
                    scored["overall_score"] = round(sum(d.get("score", 7) for d in dims) / len(dims), 1)
                s = scored.get("overall_score", 7.0)
                if "grade" not in scored:
                    scored["grade"] = (
                        "A+" if s >= 9 else "A" if s >= 8 else "B+" if s >= 7
                        else "B" if s >= 6 else "C" if s >= 5 else "D"
                    )
                scored.setdefault("confidence", 80)
                scored.setdefault("dimensions", [])
                scored.setdefault("recommendations", [])
                scored.setdefault("institutional_compliance", {
                    "citations_present": bool(strategy_data.get("institutional_citations")),
                    "mena_adaptation_present": bool(
                        (strategy_data.get("institutional_grounding", {}).get("market_adaptation")
                    or strategy_data.get("institutional_grounding", {}).get("mena_adaptation"))
                    ),
                    "kpi_vs_benchmarks": "Not evaluated",
                })
                # No ledger was available to validate against — this score
                # is pure LLM self-assessment and must never be presented
                # as numerically verified.
                scored["scoring_method"] = "llm_self_assessment_unverified"
                scored["numerically_validated"] = False
                return scored

            except (requests.RequestException, json.JSONDecodeError, ValueError, KeyError) as e:
                print(f"[strategy.score] {model} failed: {e}")
                continue

        return {
            "overall_score": 7.0, "grade": "B", "confidence": 50,
            "dimensions": [
                {"label": "Strategic Clarity", "score": 7.0},
                {"label": "Budget Efficiency", "score": 7.0},
                {"label": "Channel Fit",       "score": 7.0},
                {"label": "Actionability",     "score": 7.0},
                {"label": "Risk Management",   "score": 7.0},
            ],
            "institutional_compliance": {
                "citations_present": False,
                "mena_adaptation_present": False,
                "kpi_vs_benchmarks": "Unavailable",
            },
            "recommendations": ["Scoring model unavailable — manual review recommended."],
            "scoring_method": "llm_self_assessment_unverified",
            "numerically_validated": False,
        }


strategy_engine = StrategyEngine()
