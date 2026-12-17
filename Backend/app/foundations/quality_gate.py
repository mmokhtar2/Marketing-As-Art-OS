"""Quality Gate (PLAN.md W1.6, check ST8). Replaces the model self-score.

Every generation is run through deterministic pass/fail validators. A
critical failure means: regenerate (at most 2 retries), then BLOCK with a
friendly error. The gate never produces a 0-10 score, only pass/fail checks
with the offending evidence.

The validators mirror PLAN.md section 5 global checks (G1, G2, G4, G5, G6,
G8, G9) so the product enforces at generation time what `evals/` verifies
after the fact. Term lists are configurable through env vars.
"""
from __future__ import annotations

import json
import os
import re
from typing import Any, Awaitable, Callable, Iterable, Optional

from . import sentiment as _sentiment

MAX_RETRIES = 2
FRIENDLY_BLOCK = ("We couldn't produce a result that passed our quality checks. "
                  "Nothing was saved. Please try again.")

_DEFAULT_FORBIDDEN = ["Agent Core", "Arabic AI marketing", "MAA OS", "BIAA AI OS", "AI marketing OS", "blue ocean",
                      "known at generation time", "LOCAL DEMO", "BANDED IN BROWSER", "+ inferred", "- inferred"]
_GULF_TERMS = ["MENA", "Gulf", "GCC", "Dubai", "Riyadh", "Saudi", "Abu Dhabi", "Doha", "Kuwait"]
_GULF_MARKETS = {"uae", "united arab emirates", "saudi arabia", "ksa", "gcc", "mena", "qatar", "kuwait",
                 "bahrain", "oman"}
_INTERNAL = [r"\+ inferred", r"- inferred", r"known at generation time", r"LOCAL DEMO", r"BANDED IN BROWSER",
             r"\(Flagged as", r"NOT COMPUTED[^\n]{0,12}\d", r"\d[^\n]{0,12}NOT COMPUTED", r"6 Months: 6m",
             r"POST\s*·\s*POST", r"NOT CONNECTED", r"Engine: not reported",
             # Sony pilot: system notes that reached user copy in Brand DNA, Audience, SWOT, Insights, Competitor Map
             r"live profile was (?:not )?fetched", r"validation notes?\b", r"still failed validation",
             r"after regeneration", r"signal count not computed", r"correlation[_ ]id", r"\bage clamped\b"]
_UNSOURCED = [r"\b\d{1,3}(?:,\d{3})+\+", r"\b\d+(?:\.\d+)?[KkMm]\+", r"\b\d+(?:\.\d+)?% of\b"]
# Subtrees whose numbers are computed or cited, never model prose.
_TRUSTED_KEYS = {"ledger", "plan_ledger", "_ledger", "sources", "benchmarks", "citations", "quality_gate",
                 "inputs_used", "governance", "fact_sheet", "competitor_facts"}


def forbidden_terms() -> list[str]:
    extra = [t.strip() for t in os.getenv("QUALITY_GATE_FORBIDDEN_TERMS", "").split(",") if t.strip()]
    return _DEFAULT_FORBIDDEN + extra


def strings(obj: Any, path: str = "$", skip: Iterable[str] = ()) -> Iterable[tuple[str, str]]:
    if isinstance(obj, str):
        yield path, obj
    elif isinstance(obj, dict):
        for k, v in obj.items():
            if k in skip:
                continue
            yield from strings(v, f"{path}.{k}", skip)
    elif isinstance(obj, (list, tuple)):
        for i, v in enumerate(obj):
            yield from strings(v, f"{path}[{i}]", skip)


def _scan(obj: Any, patterns: list[str], skip: Iterable[str] = ()) -> list[str]:
    hits = []
    for p, s in strings(obj, skip=skip):
        for pat in patterns:
            m = re.search(pat, s, re.I)
            if m:
                hits.append(f"{p}: ...{s[max(0, m.start() - 40):m.end() + 40]}...")
    return hits


def _check(cid: str, name: str, evidence: list, critical: bool = True) -> dict:
    return {"id": cid, "name": name, "status": "fail" if evidence else "pass", "critical": critical,
            "evidence": [str(e)[:200] for e in evidence[:5]]}


def gulf_share(obj: Any) -> float:
    blocks = [s for _, s in strings(obj) if len(s) > 40]
    if not blocks:
        return 0.0
    return sum(any(re.search(rf"\b{t}\b", s, re.I) for t in _GULF_TERMS) for s in blocks) / len(blocks)


def evaluate(engine: str, output: Any, *, brand_name: str = "", markets: Optional[list] = None,
             require_brand_name: bool = False, ledger_gate: Optional[dict] = None,
             extra_checks: Optional[list[dict]] = None) -> dict:
    """Run the validators over one engine output. Returns the public
    `quality_gate` object: {"checks": [...], "blocked": bool, ...}."""
    markets = list(markets or [])
    checks: list[dict] = []

    if require_brand_name and brand_name:
        blob = json.dumps(output, default=str, ensure_ascii=False).lower()
        checks.append(_check("G1", "brand name present", [] if brand_name.lower() in blob
                             else [f"'{brand_name}' does not appear in the {engine} output"]))

    g2 = _scan(output, [re.escape(t) for t in forbidden_terms()])
    has_gulf_market = bool({m.lower() for m in markets} & _GULF_MARKETS)
    if markets and not has_gulf_market:
        g2 += _scan(output, [rf"\b{re.escape(t)}\b" for t in _GULF_TERMS])
    elif markets:
        share = gulf_share(output)
        if share > 1 / len(markets) + 0.15:
            g2.append(f"Gulf/MENA framing in {share:.0%} of text blocks; the brand has {len(markets)} markets")
    checks.append(_check("G2", "no forbidden terms; places inside the brand's markets", g2))

    g4 = _scan(output, _INTERNAL)
    g4 += [f"{p}: truncated ...{s[-50:]}" for p, s in strings(output)
           if re.search(r"verdict|summary", p, re.I) and s.rstrip().endswith(("...", "…"))]
    checks.append(_check("G4", "no internal tokens or system notes in user copy", g4))

    checks.append(_check("G5", "no invented statistics", _scan(output, _UNSOURCED, skip=_TRUSTED_KEYS)))

    bad_sent = []

    def walk(node: Any, path: str = "$") -> None:
        if isinstance(node, dict):
            for k, v in node.items():
                if k in _sentiment.SENTIMENT_KEYS and not _sentiment.is_valid(v):
                    bad_sent.append(f"{path}.{k}: {str(v)[:120]}")
                else:
                    walk(v, f"{path}.{k}")
        elif isinstance(node, list):
            for i, v in enumerate(node):
                walk(v, f"{path}[{i}]")

    walk(output)
    checks.append(_check("G8", "one sentiment method (sourced, or not computed and no number)", bad_sent))

    has_trace = "inputs_used" in json.dumps(output, default=str)
    checks.append(_check("G9", "inputs used trace present", [] if has_trace else ["no inputs_used on the output"]))

    for r in (ledger_gate or {}).get("validator_results") or []:
        checks.append({"id": f"LEDGER:{r.get('name')}", "name": str(r.get("name")),
                       "status": "pass" if r.get("status") == "pass" else "fail",
                       # a ledger "flag" (e.g. placeholder benchmark) is reported but does not block
                       "critical": r.get("status") == "fail", "evidence": [str(r.get("detail") or r.get("message") or "")][:1]})

    checks += list(extra_checks or [])
    failures = [c for c in checks if c["status"] == "fail" and c.get("critical")]
    return {"method": "deterministic validators (pass/fail only)", "engine": engine, "checks": checks,
            "blocked": bool(failures), "critical_failures": [c["id"] for c in failures]}


_SENTENCE = re.compile(r"(?<=[.!?。])\s+")


def repair(output: Any) -> int:
    """Omit, in place, every sentence that carries an invented statistic or an
    internal token (PLAN.md W4.4: a statistic without a ledger field or a
    source is omitted). Trusted subtrees are left untouched. Returns the
    number of sentences removed."""
    removed = 0
    pats = [re.compile(p, re.I) for p in _UNSOURCED + _INTERNAL]

    def fix(s: str) -> str:
        nonlocal removed
        if not any(p.search(s) for p in pats):
            return s
        kept = []
        for sent in _SENTENCE.split(s):
            if any(p.search(sent) for p in pats):
                removed += 1
            else:
                kept.append(sent)
        return " ".join(kept).strip()

    def walk(node: Any) -> Any:
        if isinstance(node, dict):
            for k in list(node.keys()):
                if k in _TRUSTED_KEYS:
                    continue
                node[k] = walk(node[k])
            return node
        if isinstance(node, list):
            return [walk(v) for v in node]
        if isinstance(node, str):
            return fix(node)
        return node

    walk(output)
    return removed


class GateBlocked(Exception):
    """Raised when an output still fails a critical check after the retries."""

    def __init__(self, gate: dict):
        super().__init__("quality gate blocked the output: " + ", ".join(gate.get("critical_failures") or []))
        self.gate = gate

    def http_detail(self) -> dict:
        return {"message": FRIENDLY_BLOCK, "retry": True,
                "quality_gate": {"blocked": True, "critical_failures": self.gate.get("critical_failures"),
                                 "checks": [c for c in self.gate.get("checks", []) if c["status"] == "fail"]}}


def correction_text(gate: dict) -> str:
    lines = [f"- {c['name']}: {'; '.join(c['evidence'][:2])}" for c in gate.get("checks", [])
             if c["status"] == "fail" and c.get("critical")]
    return ("CORRECTION REQUIRED. The previous attempt failed these checks and was rejected. "
            "Fix every one of them:\n" + "\n".join(lines))


async def run_gated(generate: Callable[[str], Awaitable[Any]], finalize: Callable[[Any], tuple[Any, dict]],
                    max_retries: int = MAX_RETRIES) -> tuple[Any, dict]:
    """generate(correction) -> raw output; finalize(raw) -> (public output, gate).
    Retries with the failed checks as correction text; raises GateBlocked when
    the last attempt still fails a critical check."""
    correction, gate, out = "", {}, None
    for attempt in range(max_retries + 1):
        raw = await generate(correction)
        out, gate = finalize(raw)
        gate["attempts"] = attempt + 1
        if not gate.get("blocked"):
            return out, gate
        correction = correction_text(gate)
    raise GateBlocked(gate)
