import os
import json
import requests
from typing import Optional

import os as _os
# meta/llama-3.3-70b-instruct was retired upstream on 2026-08-26 (HTTP 410).
# Model ids are environment-driven so the next retirement needs no deploy.
_MODEL_MAIN = _os.getenv("MODEL_MAIN", "nvidia/nemotron-3-super-120b-a12b")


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


class StrategyEngine:

    MODEL_PRIMARY  = _MODEL_MAIN
    MODEL_STRATEGY = "openai/gpt-oss-120b"
    MODEL_SCORE    = "nvidia/nemotron-3-super-120b-a12b"
    MODEL_FALLBACK = "meta/llama3-8b-instruct"

    def generate_strategy(self, data: dict) -> dict:
        """
        ML-layer enhanced generation.
        Detects MAA OS target (T1-T6) + horizon, loads matching corpus strategy
        (STR-001 to STR-012), injects institutional foundations into prompt,
        and returns institution-grounded strategy with citations + MENA adaptation.
        """
        intel_context   = data.get("intelligence_context", "No prior intelligence found.")
        persona_context = data.get("persona_context", "General target market.")
        brand_name      = data.get("brand_name", "this brand")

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
                corpus_layer = build_institutional_context(strategy_obj)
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
            "You are a Senior Marketing Strategist (20 yrs) with Marketing As Art OS expertise.",
            "Generate a SPECIFIC, ACTIONABLE, INSTITUTION-GROUNDED marketing strategy.",
            "",
            "BRAND BRIEF",
            f"- Brand:      {brand_name}",
            f"- Industry:   {data.get('industry', '')}",
            f"- Budget:     {data.get('budget', '')}",
            f"- Goals:      {data.get('goals', '')}",
            f"- Channels:   {data.get('channels', 'Instagram, TikTok, LinkedIn')}",
            f"- Timeframe:  {data.get('timeframe', '90 days')}",
            f"- Market:     {data.get('target_market', '')}",
            f"- Challenges: {data.get('current_challenges', 'Not specified')}",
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
            "3. Include MENA/Arabic market adaptation (Gulf Arabic context, GCC dynamics).",
            "4. Address corpus-identified risk factors with brand-specific mitigations.",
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
            '    "mena_adaptation": "Specific Arabic/MENA market adaptation of the framework"',
            '  },',
            '  "week_by_week_actions": [{"week": 1, "focus": "...", "actions": ["..."], "budget_this_week": "X AED", "expected_output": "..."}],',
            '  "channel_tactics": [{"channel": "...", "budget_percent": 0, "specific_content_types": ["..."], "posting_frequency": "X/week", "target_metric": "KPI with number", "first_30_day_action": "...", "institutional_basis": "..."}],',
            '  "content_pillars": [{"pillar": "...", "percentage": 0, "example_content_ideas": ["(Arabic)...", "(English)..."], "reason": "institutional evidence"}],',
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
        return result

    def score_strategy(self, strategy_data: dict) -> dict:
        """
        Nemotron evaluation layer — corpus-aware.
        Scores the strategy against institutional benchmarks + standard 5 dimensions.
        """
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
                        strategy_data.get("institutional_grounding", {}).get("mena_adaptation")
                    ),
                    "kpi_vs_benchmarks": "Not evaluated",
                })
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
        }


strategy_engine = StrategyEngine()
