"""
MAA OS Strategy Training Corpus — Version 1.0.0
12 institutional-grade strategies (STR-001 to STR-012), 5 institutions.
Data loaded from strategy_corpus_data.json at runtime.
"""
from __future__ import annotations
import os, re, json
from typing import Optional

# ─── Load corpus data ─────────────────────────────────────────────────────────
_DATA_FILE = os.path.join(os.path.dirname(__file__), "strategy_corpus_data.json")

def _load_corpus() -> dict:
    try:
        with open(_DATA_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception as e:
        print(f"[strategy_corpus] WARNING: could not load {_DATA_FILE}: {e}")
        return {}

STRATEGY_CORPUS: dict = _load_corpus()

# ─── Target keyword mapping ───────────────────────────────────────────────────
TARGET_KEYWORDS: list[tuple[str, list[str]]] = [
    ("T1", [
        "mental availability","brand recall","brand awareness","top of mind",
        "category entry point","cep","distinctive brand asset","dba",
        "brand recognition","memory structure","unaided recall","aided recall",
        "brand salience","brand visibility","awareness","brand building",
        "brand identity","brand equity building",
    ]),
    ("T2", [
        "physical availability","distribution","channel presence","omnichannel",
        "point of sale","retail presence","stockout","shelf space",
        "online presence","discoverability","search presence","local seo",
        "channel distribution","digital distribution","google my business",
        "store presence","availability",
    ]),
    ("T3", [
        "penetration","market share","new customers","customer acquisition",
        "non-buyer","light buyer","expand customer base","grow market",
        "new market","geographic expansion","attract customers",
        "customer growth","market growth","user acquisition","scale",
        "brand penetration","category growth",
    ]),
    ("T4", [
        "innovation","product development","new product","lifecycle",
        "product launch","feature development","r&d","product roadmap",
        "jobs to be done","jtbd","product market fit","market signal",
        "product strategy","product portfolio","product iteration",
    ]),
    ("T5", [
        "competitive","differentiation","positioning","competitive advantage",
        "moat","defensive","competitor","market position","unique value",
        "uvp","value proposition","switching cost","market differentiation",
        "competitive strategy","brand differentiation","stand out",
    ]),
    ("T6", [
        "roi","return on investment","efficiency","marketing effectiveness",
        "attribution","ltv","lifetime value","cac","cost per acquisition",
        "budget optimization","marketing mix","mmm","roas","cost efficiency",
        "marketing accountability","marketing measurement","spend optimization",
        "marketing roi","profitability","revenue efficiency",
    ]),
]

TARGET_META: dict[str, dict] = {
    "T1": {"name": "Building Mental Availability",
           "definition": "Memory structures so the brand is retrieved in buying situations."},
    "T2": {"name": "Ensuring Physical Availability",
           "definition": "Present where, when, and how buyers want to buy."},
    "T3": {"name": "Driving Brand Penetration",
           "definition": "Increasing buyers who purchase the brand at least once in a period."},
    "T4": {"name": "Sustaining Product Innovation & Lifecycle Management",
           "definition": "Continuously delivering innovations matched to validated market signals."},
    "T5": {"name": "Competitive Differentiation & Defensive Positioning",
           "definition": "Structural distinctiveness and competitive moats."},
    "T6": {"name": "Maximizing Marketing ROI (Efficiency)",
           "definition": "Measuring and optimizing the revenue return on every marketing investment."},
}


def detect_target(request_text: str) -> str:
    """Classify free-text into T1-T6. Falls back to T1."""
    text = request_text.lower()
    scores: dict[str, int] = {}
    for target_id, keywords in TARGET_KEYWORDS:
        score = sum(1 for kw in keywords if kw in text)
        if score > 0:
            scores[target_id] = score
    if not scores:
        return "T1"
    return max(scores, key=lambda t: scores[t])


def detect_horizon(data: dict) -> str:
    """Determine short_term vs long_term from timeframe/goals."""
    timeframe = str(data.get("timeframe", "")).lower()
    goals = str(data.get("goals", "")).lower()
    combined = timeframe + " " + goals

    long_signals = ["year","years","5 year","3 year","long term","long-term",
                    "strategic","5yr","3yr","multi-year","18 month","24 month","2 year"]
    short_signals = ["month","months","90 day","30 day","60 day","quarter",
                     "short term","short-term","immediate","quick","sprint","now",
                     "this year","6 month","12 month"]

    long_score = sum(1 for s in long_signals if s in combined)
    short_score = sum(1 for s in short_signals if s in combined)

    nums = re.findall(r"(\d+)\s*(?:month|mo\b)", combined)
    if nums:
        months = max(int(n) for n in nums)
        return "short_term" if months <= 12 else "long_term"

    if long_score > short_score:
        return "long_term"
    return "short_term"


def get_strategy(target_id: str, horizon: str) -> Optional[dict]:
    """Return the matching strategy object from the corpus."""
    for sid, strategy in STRATEGY_CORPUS.items():
        if strategy["target_id"] == target_id and strategy["horizon"] == horizon:
            return {"strategy_id": sid, **strategy}
    return None


def build_institutional_context(strategy: dict) -> str:
    """Build concise institutional context block for AI prompt injection."""
    lines = [
        "=== MAA OS INSTITUTIONAL STRATEGY LAYER ===",
        f"Strategy: {strategy['strategy_title']}",
        f"Target: {strategy['target_name']} | Horizon: {strategy['horizon']}",
        "",
        "EXECUTIVE FRAMEWORK:",
        strategy["executive_summary"],
        "",
        "INSTITUTIONAL FOUNDATIONS (cite >=2 in output):",
    ]
    for i, f in enumerate(strategy["foundations"], 1):
        lines.append(
            f"  [{i}] {f['institution']}: {f['principle']} — {f['empirical_standard']} "
            f"[Cite: {f['citation']}]"
        )
    lines += ["", "KPI BENCHMARKS (output must include measurable targets):"]
    for p in strategy["pillar_kpis"]:
        if p["kpi_target"]:
            lines.append(f"  • {p['pillar']}: {p['kpi_target']}")
    lines += ["", "RISK FACTORS TO ADDRESS:"]
    for r in strategy["risk_factors"]:
        lines.append(f"  ! {r['risk']} -> Mitigation: {r['mitigation']}")
    if strategy.get("training_directive"):
        lines += ["", "MAA OS SYSTEM ACTIVATION:", strategy["training_directive"][:600]]
    lines.append("=== END INSTITUTIONAL LAYER ===")
    return "\n".join(lines)
