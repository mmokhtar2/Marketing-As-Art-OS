import os
import time
import json
import requests
from typing import Optional
from datetime import datetime

import os as _os
# meta/llama-3.3-70b-instruct was retired upstream on 2026-08-26 (HTTP 410).
# Model ids are environment-driven so the next retirement needs no deploy.
_MODEL_MAIN = _os.getenv("MODEL_MAIN", "nvidia/nemotron-3-ultra-550b-a55b")


# ─────────────────────────────────────────────
# intelligence.py  —  MAA Intelligence Engine
#
# FIXES vs original:
#  1. API URL corrected to integrate.api.nvidia.com/v1/chat/completions
#  2. get_latest_intelligence() queries Supabase first, generates + persists if not found
#  3. analyze_competitors() actually calls LLM and parses into {gap, tactic, priority}[]
#     matching the CompetitorInsight type in StrategyEngine.tsx
#  4. API key pulled from env
#  5. Supabase client injected so DB reads/writes actually work
# ─────────────────────────────────────────────

NVIDIA_API_KEY = os.getenv(
    "NVIDIA_API_KEY",
    "",
)
SUPABASE_URL    = os.getenv("NEXT_PUBLIC_SUPABASE_URL", "")
SUPABASE_SECRET = os.getenv("SUPABASE_SECRET_KEY") or os.getenv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "")

CHAT_URL = "https://integrate.api.nvidia.com/v1/chat/completions"


def _nim_chat(
    model: str,
    messages: list,
    temperature: float = 0.3,
    max_tokens: int = 1024,
    timeout: int = 45,
) -> dict:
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
        timeout=timeout, chat_url=CHAT_URL,
    )


def _parse_json(text: str):
    clean = text.strip()
    if "```json" in clean:
        clean = clean.split("```json")[1].split("```")[0]
    elif "```" in clean:
        clean = clean.split("```")[1].split("```")[0]
    return json.loads(clean.strip())


def _get_supabase():
    """Lazy Supabase client — returns None if not configured."""
    if not SUPABASE_URL or not SUPABASE_SECRET:
        return None
    try:
        from supabase import create_client
        return create_client(SUPABASE_URL, SUPABASE_SECRET)
    except Exception as e:
        print(f"[intelligence] Supabase init skipped: {e}")
        return None


class IntelligenceEngine:

    MODEL_PRIMARY  = _MODEL_MAIN
    MODEL_RESEARCH = "nvidia/nemotron-3-ultra-550b-a55b"
    MODEL_FAST     = "nvidia/nemotron-3.5-bolt-e4b"

    # ── get_latest_intelligence ───────────────────────────────────────────────
    def get_latest_intelligence(self, brand_name: str, user_id: Optional[str] = None) -> dict:
        """
        1. Tries to load the most recent intelligence record for this brand from Supabase.
        2. If nothing stored, calls AI to generate a fresh context and persists it.
        3. Returns dict with: summary, market_segment, personas, keywords, trend_signals
        """
        db = _get_supabase()

        # ── Step 1: check DB ──
        if db:
            try:
                q = db.table("intelligence").select("*").eq("brand_name", brand_name)
                if user_id:
                    # Tenant scope: never serve another account's stored brief.
                    q = q.eq("user_id", user_id)
                result = q.order("created_at", desc=True).limit(1).execute()
                if result.data:
                    row = result.data[0]
                    print(f"[intelligence] Loaded stored intel for '{brand_name}'")
                    return {
                        "summary":        row.get("summary", ""),
                        "market_segment": row.get("market_segment", ""),
                        "personas":       row.get("personas", ""),
                        "keywords":       row.get("keywords", ""),
                        "trend_signals":  row.get("trend_signals") or [],
                        "source":         "stored",
                    }
            except Exception as e:
                print(f"[intelligence] DB read failed (will generate): {e}")

        # ── Step 2: generate fresh context ──
        prompt = f"""
You are a market intelligence AI specialising in UAE/GCC marketing.
Provide a concise intelligence brief for this brand.

Brand: {brand_name}

Return ONLY valid JSON:
{{
  "summary":        "2-3 sentences describing the market context for this brand in UAE/GCC",
  "market_segment": "primary market segment (e.g. Luxury Retail, B2B SaaS, F&B)",
  "personas":       "1-2 sentence description of the most likely buyer personas",
  "keywords":       "8 high-value marketing keywords, comma-separated",
  "trend_signals":  ["trending signal 1", "trending signal 2", "trending signal 3"],
  "opportunity_score": 78
}}
"""
        generated = {}
        _t0 = time.monotonic()
        for model in [self.MODEL_PRIMARY, self.MODEL_FAST]:
            if time.monotonic() - _t0 > 20:
                break  # keep the whole first-load generation under ~50s
            try:
                raw  = _nim_chat(model, [
                    {"role": "system", "content": "Market intelligence AI. Return valid JSON only."},
                    {"role": "user",   "content": prompt},
                ], temperature=0.3, max_tokens=512, timeout=25)
                generated = _parse_json(raw["choices"][0]["message"]["content"])
                break
            except Exception as e:
                print(f"[intelligence.generate] {model} failed: {e}")

        placeholder = not generated
        if not generated:
            # Final fallback — minimal but valid
            generated = {
                "summary":        f"Brand intelligence for {brand_name} — no cached data available.",
                "market_segment": "General",
                "personas":       "General market audience.",
                "keywords":       f"{brand_name}, marketing, brand awareness, UAE",
                "trend_signals":  [],
                "opportunity_score": 70,
            }

        # ── Step 3: persist to DB (never persist the placeholder) ──
        if db and not placeholder:
            try:
                db.table("intelligence").insert({
                    "brand_name":     brand_name,
                    "summary":        generated.get("summary", ""),
                    "personas":       generated.get("personas", ""),
                    "market_segment": generated.get("market_segment", ""),
                    "keywords":       generated.get("keywords", ""),
                    "trend_signals":  generated.get("trend_signals", []),
                    "raw_data":       generated,
                    "user_id":        user_id,
                    "created_at":     datetime.now().isoformat(),
                }).execute()
                print(f"[intelligence] Persisted intel for '{brand_name}'")
            except Exception as e:
                print(f"[intelligence] DB write skip: {e}")

        return {**generated, "source": "placeholder" if placeholder else "generated"}

    # ── analyze_competitors ───────────────────────────────────────────────────
    def analyze_competitors(
        self,
        brand_name: str,
        strategy_context: list,
        industry: str = "",
    ) -> list:
        """
        DeepSeek / Nemotron counter-logic layer.
        Takes competitor_gaps_to_exploit[] from the strategy and returns
        CompetitorInsight[] matching the StrategyEngine.tsx type:
          { gap: string, tactic: string, priority: "High"|"Medium"|"Low" }
        """
        if not strategy_context:
            return []

        gaps_text = "\n".join(f"- {g}" for g in strategy_context[:5])

        prompt = f"""
You are a competitive strategy expert for {brand_name} in the {industry or 'marketing'} industry.

These competitor gaps have been identified in the primary strategy:
{gaps_text}

For each gap, generate a specific counter-tactic to exploit it.
Return ONLY a JSON array — no prose, no markdown:
[
  {{
    "gap":      "5-word max label for the gap",
    "tactic":   "1 specific sentence describing the counter-tactic to execute",
    "priority": "High"
  }},
  {{
    "gap":      "...",
    "tactic":   "...",
    "priority": "Medium"
  }},
  {{
    "gap":      "...",
    "tactic":   "...",
    "priority": "High"
  }},
  {{
    "gap":      "...",
    "tactic":   "...",
    "priority": "Low"
  }}
]

Return exactly 4 items. Priority must be one of: High, Medium, Low.
"""
        messages = [
            {"role": "system", "content": "Competitive strategy expert. Return valid JSON array only."},
            {"role": "user",   "content": prompt},
        ]

        for model in [self.MODEL_RESEARCH, self.MODEL_PRIMARY, self.MODEL_FAST]:
            try:
                raw    = _nim_chat(model, messages, temperature=0.3, max_tokens=1024, timeout=45)
                text   = raw["choices"][0]["message"]["content"]
                parsed = _parse_json(text)

                # Ensure it's a list of dicts with required keys
                if isinstance(parsed, list):
                    cleaned = []
                    for item in parsed[:6]:
                        if isinstance(item, dict):
                            cleaned.append({
                                "gap":      str(item.get("gap", "Competitor gap"))[:60],
                                "tactic":   str(item.get("tactic", "Exploit this gap immediately.")),
                                "priority": item.get("priority", "Medium")
                                            if item.get("priority") in ("High", "Medium", "Low")
                                            else "Medium",
                            })
                    if cleaned:
                        return cleaned

                # If model returned a dict wrapper instead of a list
                if isinstance(parsed, dict):
                    insights = parsed.get("competitor_insights") or parsed.get("insights") or []
                    if insights:
                        return self.analyze_competitors.__func__(  # retry with extracted list
                            self, brand_name, [i.get("gap", str(i)) for i in insights], industry
                        )

            except Exception as e:
                print(f"[intelligence.competitors] {model} failed: {e}")
                continue

        # Fallback: convert the raw gap strings into basic insight objects
        return [
            {
                "gap":      g[:60],
                "tactic":   f"Develop targeted campaign to capture {g.lower()} opportunity.",
                "priority": "High" if i == 0 else ("Medium" if i == 1 else "Low"),
            }
            for i, g in enumerate(strategy_context[:4])
        ]

    # ── run_swot ──────────────────────────────────────────────────────────────
    def run_swot(self, competitor_url: str) -> str:
        """Original SWOT analysis — now using correct API URL."""
        try:
            raw = _nim_chat(
                self.MODEL_PRIMARY,
                [{"role": "user", "content": f"Perform a detailed SWOT 2.0 analysis for {competitor_url}. Include Strengths, Weaknesses, Opportunities, Threats, and strategic recommendations."}],
                temperature=0.2, max_tokens=1024, timeout=30,
            )
            return raw["choices"][0]["message"]["content"]
        except Exception as e:
            return f"SWOT analysis failed: {e}"


intelligence_engine = IntelligenceEngine()