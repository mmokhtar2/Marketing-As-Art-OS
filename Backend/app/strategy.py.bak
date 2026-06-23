import os
import json
import requests
from typing import Optional

# ─────────────────────────────────────────────
# strategy.py  —  MAA Strategy Engine
#
# FIXES vs broken version:
#  1. MODEL_STRATEGY = "openai/gpt-oss-120b"  (restored — original, confirmed working)
#  2. MODEL_SCORE    = "nvidia/nemotron-3-super-120b-a12b"  (confirmed working)
#  3. Removed "nvidia/llama-3.1-nemotron-70b-instruct" — NOT available on this account
#  4. Improved JSON extraction — finds first { last } even if model adds preamble
# ─────────────────────────────────────────────

NVIDIA_API_KEY = os.getenv(
    "NVIDIA_API_KEY",
    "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",
)
NIM_BASE = "https://integrate.api.nvidia.com/v1"
CHAT_URL  = f"{NIM_BASE}/chat/completions"


def _nim_chat(model, messages, temperature=0.3, max_tokens=2048, timeout=90, extra=None):
    headers = {
        "Authorization": f"Bearer {NVIDIA_API_KEY}",
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    payload = {"model": model, "messages": messages,
               "temperature": temperature, "max_tokens": max_tokens}
    if extra:
        payload.update(extra)
    resp = requests.post(CHAT_URL, headers=headers, json=payload, timeout=timeout)
    resp.raise_for_status()
    return resp.json()


def _parse_json(text: str) -> dict:
    """Robust JSON extractor — handles markdown fences and preamble text."""
    clean = text.strip()
    # Strip markdown fences
    if "```json" in clean:
        clean = clean.split("```json")[1].split("```")[0]
    elif "```" in clean:
        clean = clean.split("```")[1].split("```")[0]
    clean = clean.strip()
    # Extract first complete JSON object
    start = clean.find('{')
    end   = clean.rfind('}')
    if start != -1 and end != -1 and end > start:
        clean = clean[start:end + 1]
    return json.loads(clean)


class StrategyEngine:

    # ── Confirmed-working models on this NVIDIA account ───────────────────────
    MODEL_STRATEGY = "openai/gpt-oss-120b"               # primary — best for strategy
    MODEL_PRIMARY  = "meta/llama-3.3-70b-instruct"       # reliable fallback
    MODEL_SCORE    = "nvidia/nemotron-3-super-120b-a12b"  # confirmed working for scoring
    MODEL_FALLBACK = "meta/llama3-8b-instruct"            # fast last resort

    # ── generate_strategy ─────────────────────────────────────────────────────
    def generate_strategy(self, data: dict) -> dict:
        intel_context   = data.get("intelligence_context", "No prior intelligence found.")
        persona_context = data.get("persona_context", "General target market.")
        brand_name      = data.get("brand_name", "this brand")

        prompt = f"""You are a Senior Marketing Strategist. Generate a SPECIFIC, ACTIONABLE marketing plan.

BRAND BRIEF
Brand: {brand_name}
Industry: {data.get('industry', '')}
Budget: {data.get('budget', '')}
Goals: {data.get('goals', '')}
Channels: {data.get('channels', 'Instagram, TikTok, LinkedIn')}
Timeframe: {data.get('timeframe', '90 days')}
Target Market: {data.get('target_market', '')}
Current Challenges: {data.get('current_challenges', 'Not specified')}

INTELLIGENCE CONTEXT: {intel_context}
PERSONA CONTEXT: {persona_context}

Return ONLY a valid JSON object. No markdown. No preamble. Start with {{ end with }}.

{{"strategy_title":"Specific strategy name for {brand_name}","executive_summary":"3-sentence specific summary","week_by_week_actions":[{{"week":1,"focus":"specific focus","actions":["Specific action 1","Specific action 2"],"budget_this_week":"X AED","expected_output":"measurable result"}},{{"week":2,"focus":"focus","actions":["Action 1","Action 2"],"budget_this_week":"X AED","expected_output":"result"}},{{"week":3,"focus":"focus","actions":["Action 1","Action 2"],"budget_this_week":"X AED","expected_output":"result"}},{{"week":4,"focus":"focus","actions":["Action 1","Action 2"],"budget_this_week":"X AED","expected_output":"result"}}],"channel_tactics":[{{"channel":"Instagram","budget_percent":40,"specific_content_types":["Reels","Stories"],"posting_frequency":"5 per week","target_metric":"engagement rate","first_30_day_action":"specific first step"}}],"content_pillars":[{{"pillar":"pillar name","percentage":40,"example_content_ideas":["idea 1","idea 2"],"reason":"why for this brand"}}],"budget_breakdown":{{"paid_ads":"X AED (X%)","content_creation":"X AED (X%)","tools_software":"X AED (X%)","influencer_collab":"X AED (X%)","contingency":"X AED (X%)"}},"kpi_targets":{{"month_1":{{"reach":"X","engagement_rate":"X%","leads":"X","cost_per_lead":"X AED"}},"month_3":{{"reach":"X","engagement_rate":"X%","revenue_target":"X AED","roi":"X%"}}}},"quick_wins_first_week":["Action 1","Action 2","Action 3"],"risk_factors":[{{"risk":"specific risk","mitigation":"specific action","probability":"Medium"}}],"competitor_gaps_to_exploit":["Opportunity 1","Opportunity 2"]}}"""

        messages = [
            {"role": "system", "content": "Expert CMO. Output ONLY valid JSON. No markdown. No explanation. Start with {."},
            {"role": "user",   "content": prompt},
        ]

        for model in [self.MODEL_STRATEGY, self.MODEL_PRIMARY, self.MODEL_FALLBACK]:
            try:
                print(f"[strategy.generate] Trying: {model}")
                raw  = _nim_chat(model, messages, temperature=0.3, max_tokens=4096, timeout=90)
                text = raw["choices"][0]["message"]["content"]
                parsed = _parse_json(text)
                print(f"[strategy.generate] Success: {model}")
                return parsed
            except requests.exceptions.Timeout:
                print(f"[strategy.generate] {model} timed out")
            except requests.exceptions.HTTPError as e:
                print(f"[strategy.generate] {model} HTTP {e.response.status_code}")
            except (json.JSONDecodeError, ValueError) as e:
                print(f"[strategy.generate] {model} JSON parse failed: {e}")
            except Exception as e:
                print(f"[strategy.generate] {model} error: {e}")

        return {"error": "All models failed — please retry."}

    # ── score_strategy ────────────────────────────────────────────────────────
    def score_strategy(self, strategy_data: dict) -> dict:
        summary = json.dumps({
            k: strategy_data.get(k)
            for k in ["strategy_title", "executive_summary", "channel_tactics",
                      "budget_breakdown", "kpi_targets", "quick_wins_first_week"]
            if strategy_data.get(k)
        }, ensure_ascii=False)[:3000]

        prompt = f"""Score this marketing strategy across 5 dimensions (0-10 each).

STRATEGY: {summary}

Return ONLY valid JSON. No markdown. Start with {{.

{{"overall_score":8.1,"grade":"A-","confidence":88,"dimensions":[{{"label":"Strategic Clarity","score":8.5}},{{"label":"Budget Efficiency","score":7.8}},{{"label":"Channel Fit","score":8.2}},{{"label":"Actionability","score":8.0}},{{"label":"Risk Management","score":7.9}}],"recommendations":["Improvement 1","Improvement 2","Improvement 3"]}}

Grade: 9-10=A+, 8-8.9=A, 7-7.9=B+, 6-6.9=B, 5-5.9=C, below 5=D"""

        messages = [
            {"role": "system", "content": "Strategy evaluator. Return only valid JSON. Start with {."},
            {"role": "user",   "content": prompt},
        ]

        for model in [self.MODEL_SCORE, self.MODEL_PRIMARY, self.MODEL_FALLBACK]:
            try:
                raw    = _nim_chat(model, messages, temperature=0.1, max_tokens=1024, timeout=45)
                scored = _parse_json(raw["choices"][0]["message"]["content"])
                dims   = scored.get("dimensions", [])
                if "overall_score" not in scored and dims:
                    scored["overall_score"] = round(sum(d.get("score", 7) for d in dims) / len(dims), 1)
                s = scored.get("overall_score", 7.0)
                if "grade" not in scored:
                    scored["grade"] = ("A+" if s >= 9 else "A" if s >= 8 else "B+" if s >= 7
                                       else "B" if s >= 6 else "C" if s >= 5 else "D")
                scored.setdefault("confidence", 80)
                return scored
            except Exception as e:
                print(f"[strategy.score] {model} failed: {e}")

        return {
            "overall_score": 7.0, "grade": "B", "confidence": 50,
            "dimensions": [{"label": l, "score": 7.0} for l in
                           ["Strategic Clarity", "Budget Efficiency", "Channel Fit", "Actionability", "Risk Management"]],
            "recommendations": ["Scoring model temporarily unavailable."],
        }


strategy_engine = StrategyEngine()