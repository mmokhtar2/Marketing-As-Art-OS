"""
plan_ledger.py — MAA OS deterministic numbers ledger (Part A1 root fix)

PROBLEM THIS FIXES
-------------------
The Strategy Engine and Intelligence Hub used to let the LLM free-write every
number in a generated plan (budget splits, weekly spend, reach, leads, CPM,
CPL, ROAS/ROI, revenue targets). Because each section of the prompt asked the
model to restate numbers in its own words, the same plan routinely contained
internally-contradictory figures observed on the Gymshark pilot:
  - three different total budgets (UI vs PDF vs weekly-sum)
  - a $100M revenue target against a 500k AED budget while also claiming a
    250% ROAS (revenue/spend did not match the stated ROAS at all)
  - leads figures disagreeing 10-600x across the same plan
    (300k/month vs 30k vs 45-180/month)
  - a CPL of 15 AED in one place and 18.36 elsewhere
  - "CPM stabilized at 200 AED" mathematically incompatible with claimed reach
  - a channel mix that differed between two sections of the same plan
    (40/35/25 vs 40/40/20)
  - an engagement rate stated as both 3.5% and 4%
  - markets with geographic overlaps (GCC and UAE both listed) that also
    didn't match the brand's stated geography (UK/US/UAE/global)
  - a "Nemotron 8.1 A" quality self-score rating a plan with all of the above
    as good, because the judge never actually checked the arithmetic.

This module is the fix for the numbers themselves: a deterministic, pure
Python ledger that computes every number in a generated plan exactly once,
in one place, so every section of a plan that needs "the budget" or "the
CPL" or "the channel mix" reads it from the SAME object instead of each
LLM call (or each section of one LLM call) re-deriving/re-stating it.

IT IS NOT AN LLM CALL. Nothing in this file makes a network request. The LLM
is still used (by the callers in app/engines/strategy.py and main.py) to
write prose/rationale AROUND these numbers — it is instructed to use the
numbers verbatim, never restate them differently. See plan_validators.py for
the deterministic checks that catch it if a caller lets the LLM drift anyway.

BENCHMARK CITATIONS
--------------------
Every per-channel CPM/CTR/lead-conversion-rate assumption below carries a
`Benchmark` record with a source name, publisher, year and URL. A live web
check during this change (2026-11) found that public aggregator sites
disagree with each other by 2-5x on the same channel/metric (e.g. reported
Facebook CPM ranged $6.59-$15.26 across sources depending on objective and
measurement window), and WordStream's own benchmark page could not be
fetched directly. Rather than assert a false level of precision, EVERY
benchmark below is marked `verified=False` ("internal placeholder") with a
`notes` field naming the secondary sources that informed the order of
magnitude. None of these are fabricated citations — they are sourced,
clearly-labeled placeholders, not the single verified number a licensed
benchmark subscription (e.g. a paid WordStream/Nielsen/eMarketer report)
would give you. `verified` must be flipped to True only once a specific
figure has been checked against a primary/licensed source.
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass, field, asdict
from datetime import date, datetime, timedelta
from typing import Optional


# ---------------------------------------------------------------------------
# Benchmarks
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class Benchmark:
    """A per-channel CPM / CTR / lead-conversion-rate assumption.

    cpm: cost per 1000 impressions, expressed in the plan's own currency
         (callers apply an FX multiplier before constructing these; the
         placeholders below are USD-denominated magnitudes).
    ctr: click-through rate as a fraction (impressions -> clicks).
    cvr_lead: click -> lead conversion rate as a fraction.
    """
    channel: str
    cpm: float
    ctr: float
    cvr_lead: float
    source_name: str
    publisher: str
    year: int
    url: str
    verified: bool
    notes: str = ""


# INTERNAL PLACEHOLDER ASSUMPTIONS (verified=False) — see module docstring.
# Orders of magnitude are informed by a 2026-11 web check of WordStream/
# Brafton/WebFX/Gupta Media/Hootsuite aggregator figures for Meta properties,
# which disagreed with each other by 2-5x; no single number here should be
# presented to a client as an audited benchmark.
CHANNEL_BENCHMARKS: dict[str, Benchmark] = {
    "meta": Benchmark(
        channel="meta", cpm=7.00, ctr=0.0090, cvr_lead=0.077,
        source_name="Aggregated Facebook Ads benchmark (unverified placeholder)",
        publisher="internal — informed by WordStream/Brafton/WebFX/Gupta Media 2025 summaries",
        year=2025, url="https://jump.wordstream.com/facebook-advertising-benchmarks",
        verified=False,
        notes="Secondary sources reported Facebook CPM between $6.59 and $15.26 "
              "and CPC between $0.70 and $1.86 depending on objective/measurement "
              "window; this CPM/CTR pair is a midpoint placeholder, not a cited figure.",
    ),
    "instagram": Benchmark(
        channel="instagram", cpm=8.00, ctr=0.0070, cvr_lead=0.065,
        source_name="Aggregated Instagram Ads benchmark (unverified placeholder)",
        publisher="internal — informed by Gupta Media / Hootsuite 2025 summaries",
        year=2025, url="https://jump.wordstream.com/facebook-advertising-benchmarks",
        verified=False,
        notes="Secondary sources reported Instagram CPM between $2 and $15.26 "
              "and CPC between $0.40 and $1.31; this is a midpoint placeholder.",
    ),
    "tiktok": Benchmark(
        channel="tiktok", cpm=6.50, ctr=0.0100, cvr_lead=0.060,
        source_name="TikTok Ads benchmark (unverified placeholder)",
        publisher="internal — no primary source checked in this change",
        year=2025, url="",
        verified=False,
        notes="Not independently checked against a primary source; placeholder "
              "order-of-magnitude only.",
    ),
    "google_search": Benchmark(
        channel="google_search", cpm=25.00, ctr=0.0350, cvr_lead=0.045,
        source_name="Google Ads costs keep rising but conversion rates improved in 2025",
        publisher="Search Engine Land (summarising WordStream/LocaliQ 2025 benchmarks)",
        year=2025, url="https://searchengineland.com/google-ads-costs-rising-but-conversion-rates-improved-in-2025-477927",
        verified=False,
        notes="The source reports an average search CPC of about $5.26 and a 7.52% conversion rate; this "
              "channel's CPM/CTR/lead-rate figures are the model's own planning values, listed against the "
              "source for context, not copied from it.",
    ),
    "linkedin": Benchmark(
        channel="linkedin", cpm=33.00, ctr=0.0055, cvr_lead=0.055,
        source_name="What LinkedIn ads cost (2025 campaign analysis)",
        publisher="Metadata.io",
        year=2025, url="https://metadata.io/resources/blog/what-linkedin-ads-cost",
        verified=False,
        notes="Published 2025 LinkedIn CPM estimates range from about $33 to $65 across sources; this "
              "channel's figures are the model's planning values within that range, listed against the "
              "source for context, not copied from it.",
    ),
    "default": Benchmark(
        channel="default", cpm=10.00, ctr=0.0100, cvr_lead=0.060,
        source_name="Generic cross-channel placeholder — no channel-specific match",
        publisher="internal",
        year=2025, url="",
        verified=False,
        notes="Used when a requested channel has no entry above; always flagged "
              "unverified and should be replaced with a real benchmark before "
              "being shown to a client as sourced.",
    ),
}

# Real, dated commercial moments. Each entry is (month, day, name). These are
# well-known annual dates; if a date needs to be more precise for a given
# year (e.g. a moving date like Black Friday), the lookup below resolves it
# properly instead of hardcoding a day that drifts across years.
def _black_friday(year: int) -> date:
    """4th Friday of November."""
    d = date(year, 11, 1)
    fridays = [d + timedelta(days=i) for i in range(30) if (d + timedelta(days=i)).month == 11 and (d + timedelta(days=i)).weekday() == 4]
    return fridays[3]


def _cyber_monday(year: int) -> date:
    return _black_friday(year) + timedelta(days=3)


# Round 3 audit (Part C.3): Ramadan's start is a lunar-calendar date that
# shifts ~10-11 days earlier each Gregorian year and is only confirmed by
# local moon-sighting, so unlike Black Friday/Cyber Monday/Christmas it
# cannot be computed from arithmetic. These two entries were verified via
# web search against multiple sources (Gulf News, calendardate.com,
# truecalendar.com) ahead of this change, not assumed from memory, and are
# intentionally the ONLY two years in this table -- adding a future year
# without checking it against a current source would silently go stale.
# `verified=False` on each entry below flags the inherent moon-sighting
# uncertainty (+/- 1 day), matching this module's own convention for any
# estimate that cannot be nailed to an exact, universally-agreed date.
_RAMADAN_START_ESTIMATES = {
    2026: date(2026, 2, 18),  # most sources agree on Feb 18; Feb 17 in a few locales
    2027: date(2027, 2, 8),   # less certain; some sources give Feb 6-7
}


def commercial_moments_in_window(start: date, end: date) -> list[dict]:
    """Return real, dated commercial moments that fall inside [start, end].

    Black Friday / Cyber Monday / Christmas / Boxing Day / New Year's Day
    are computed directly and marked verified=True (fixed or formula
    dates, no ambiguity). Ramadan is looked up from a small, explicitly
    sourced table (see _RAMADAN_START_ESTIMATES) and marked verified=False
    because its exact start depends on moon sighting; it is included only
    for the two years that table actually covers, and silently omitted for
    any other year rather than guessed. The New Year fitness peak (the
    first two weeks of January, when fitness/apparel marketing activity is
    seasonally elevated) is included as a named PERIOD, not a single date,
    and is explicitly marked as a seasonal pattern, not a specific sourced
    event, so it is never confused with a dated moment like the others.
    """
    moments = []
    for year in {start.year, end.year}:
        bf = _black_friday(year)
        cm = _cyber_monday(year)
        if start <= bf <= end:
            moments.append({"date": bf.isoformat(), "name": "Black Friday", "verified": True})
        if start <= cm <= end:
            moments.append({"date": cm.isoformat(), "name": "Cyber Monday", "verified": True})
        # New Year's Day — fixed date, always verifiable.
        ny = date(year, 1, 1)
        if start <= ny <= end:
            moments.append({"date": ny.isoformat(), "name": "New Year's Day", "verified": True})
        # Christmas / Boxing Day — fixed dates, always verifiable.
        xmas = date(year, 12, 25)
        if start <= xmas <= end:
            moments.append({"date": xmas.isoformat(), "name": "Christmas Day", "verified": True})
        boxing = date(year, 12, 26)
        if start <= boxing <= end:
            moments.append({"date": boxing.isoformat(), "name": "Boxing Day", "verified": True})
        # New Year fitness peak — a seasonal marketing window, not a dated
        # event; represented by its start date for sort/placement purposes.
        fitness_peak_start = date(year, 1, 1)
        fitness_peak_end = date(year, 1, 14)
        if start <= fitness_peak_end and end >= fitness_peak_start:
            moments.append({
                "date": fitness_peak_start.isoformat(), "end_date": fitness_peak_end.isoformat(),
                "name": "New Year Fitness Peak (seasonal, Jan 1-14)", "verified": False,
                "notes": "Seasonal marketing pattern (New Year's resolutions), not a single sourced date.",
            })
        ramadan = _RAMADAN_START_ESTIMATES.get(year)
        if ramadan and start <= ramadan <= end:
            moments.append({
                "date": ramadan.isoformat(), "name": "Ramadan (estimated start)", "verified": False,
                "notes": "Lunar date, confirmed only by moon sighting; +/-1 day. "
                         "Sourced from Gulf News / calendardate.com / truecalendar.com, "
                         "not computed.",
            })
    moments.sort(key=lambda m: m["date"])
    return moments


# ---------------------------------------------------------------------------
# Currency conversion (Round 3 audit, Part C.1)
# ---------------------------------------------------------------------------
#
# THE BUG: a previously generated Strategy plan converted USD<->AED using
# 3.6667 somewhere in its free-form prose. No such constant exists anywhere
# in this codebase (confirmed by grep across the whole repo before this
# change) -- it was the LLM computing its own conversion inline from
# training-data memory, not from code, which is exactly the class of
# "the LLM may not type numbers" violation this module exists to prevent.
# The UAE dirham has been pegged to the US dollar at a FIXED rate since
# 1997 (not a floating market rate); the correct peg is 3.6725 AED per 1
# USD. This is the ONE canonical constant every caller must use -- never a
# locally re-derived or model-stated figure.
USD_TO_AED = 3.6725  # fixed peg since 1997; UAE Central Bank published rate


def convert_currency(amount: float, from_code: str, to_code: str) -> float:
    """Deterministic conversion using the one canonical USD_TO_AED constant
    above. Only USD<->AED is supported (the two currencies this product
    actually mixes in a plan); any other pair raises rather than silently
    returning an unconverted or wrong number."""
    from_code, to_code = from_code.upper(), to_code.upper()
    if from_code == to_code:
        return _round2(amount)
    if from_code == "USD" and to_code == "AED":
        return _round2(amount * USD_TO_AED)
    if from_code == "AED" and to_code == "USD":
        return _round2(amount / USD_TO_AED)
    raise ValueError(f"convert_currency only supports USD<->AED, got {from_code}->{to_code}")


# ---------------------------------------------------------------------------
# Budget parsing
# ---------------------------------------------------------------------------

_CURRENCY_SYMBOLS = {"$": "USD", "£": "GBP", "€": "EUR", "₨": "PKR"}
_CURRENCY_CODES = ("AED", "USD", "GBP", "EUR", "SAR", "KWD", "QAR", "BHD", "OMR")


def parse_budget_string(raw: str, default_currency: str = "USD") -> tuple[float, str]:
    """Best-effort parse of a free-text budget like '500k AED', 'AED 50,000',
    '$10,000', '2.5M USD' into (amount, currency). Never raises — an
    unparseable string returns (0.0, default_currency) so callers can decide
    how to handle a missing/invalid budget rather than crashing.
    """
    if not raw:
        return 0.0, default_currency
    text = raw.strip().replace(",", "")

    currency = default_currency
    for code in _CURRENCY_CODES:
        if re.search(rf"\b{code}\b", text, re.IGNORECASE):
            currency = code.upper()
            break
    else:
        for sym, code in _CURRENCY_SYMBOLS.items():
            if sym in text:
                currency = code
                break

    # Strip currency tokens/symbols, keep digits/decimal/k/m suffix.
    stripped = re.sub(r"[A-Za-z]{3,}|[$£€₨]", " ", text)
    m = re.search(r"(\d+(?:\.\d+)?)\s*([kKmM])?", stripped)
    if not m:
        return 0.0, currency
    amount = float(m.group(1))
    suffix = (m.group(2) or "").lower()
    if suffix == "k":
        amount *= 1_000
    elif suffix == "m":
        amount *= 1_000_000
    return amount, currency


def resolve_budget_source(
    request_budget_raw,
    interview_budget_raw,
    currency_hint: str = "USD",
) -> dict:
    """Decide which stated budget the deterministic ledger should use when a
    Strategy Engine request's own `budget` field and the onboarding
    interview's `budgets.monthly_budget` answer are both in play (Round 2
    D2 remediation).

    DECISION: the interview-derived budget wins whenever it is present and
    non-trivial (>0 after parsing). Rationale: `StrategyRequest.budget` is a
    REQUIRED string field that the frontend's Strategy form currently always
    pre-fills (see Frontend/hooks/useUserProfile.ts) — historically from a
    separate, older `user_profiles` table that the new guided interview never
    writes to, so that value can be silently stale/unrelated. The interview
    answer is the user's deliberate, feature-specific statement, captured
    for exactly this purpose, so it is treated as the more authoritative
    source. The request-body value is used ONLY when the interview has no
    usable budget at all (never answered, or parses to 0).

    This never silently drops either value: when both are present and
    differ meaningfully (>1% relative, or a different currency token), the
    returned dict's `conflict` key is a non-blocking warning object — the
    same "detect and surface, never auto-resolve invisibly" shape as
    `main.py:_detect_signup_conflicts` — for callers to attach to their
    response so the user can confirm/correct either source themselves.
    """
    req_amount, req_currency = (
        parse_budget_string(str(request_budget_raw), currency_hint)
        if request_budget_raw not in (None, "", 0)
        else (0.0, currency_hint)
    )
    intv_amount, intv_currency = (
        parse_budget_string(str(interview_budget_raw), currency_hint)
        if interview_budget_raw not in (None, "", 0)
        else (0.0, currency_hint)
    )

    if intv_amount > 0:
        chosen_raw = interview_budget_raw
        chosen_source = "interview"
    else:
        chosen_raw = request_budget_raw
        chosen_source = "request_body"

    conflict = None
    if req_amount > 0 and intv_amount > 0:
        rel_diff = abs(req_amount - intv_amount) / max(req_amount, intv_amount)
        if rel_diff > 0.01 or req_currency != intv_currency:
            conflict = {
                "type": "strategy_budget_source_conflict",
                "severity": "warning",
                "chosen_source": chosen_source,
                "request_body_budget": request_budget_raw,
                "interview_budget": interview_budget_raw,
                "message": (
                    f"The Strategy Engine request's budget field ({request_budget_raw!r}) "
                    f"differs from the budget you stated in the onboarding interview "
                    f"({interview_budget_raw!r}). This has NOT been silently dropped — "
                    "the interview-stated budget was used to build this plan's numbers "
                    "because it is the more deliberate, feature-specific answer. Please "
                    "confirm which figure is actually correct if the request-body value "
                    "was intentional."
                ),
            }

    return {"budget_raw": chosen_raw, "source": chosen_source, "conflict": conflict}


def _split_channel_list(value) -> list[str]:
    """Normalize a comma/slash/semicolon-separated string, or an existing
    list, into a clean list of channel names. Never raises on None/other
    types. Mirrors the private `_split`/`_split_list_like` helpers that
    strategy.py and main.py each previously ran independently on either
    side of the `or`-fallback this function replaces, so both call sites
    now agree on how a channel string is tokenized too.
    """
    if not value:
        return []
    if isinstance(value, (list, tuple, set)):
        return [str(v).strip() for v in value if str(v).strip()]
    return [p.strip() for p in re.split(r"[,/;]| and ", str(value)) if p.strip()]


def resolve_channel_source(
    request_channels_raw,
    interview_active_channels_raw,
) -> dict:
    """Decide which stated channel list the deterministic ledger should use
    when a Strategy Engine request's own `channels` field and the onboarding
    interview's `channels.active_channels` answer are both in play.

    This is the channel-side twin of `resolve_budget_source` above, fixing
    the identical defect class: `StrategyRequest.channels` (main.py) carries
    a non-empty DEFAULT ("Instagram, TikTok, LinkedIn") that is mirrored by
    the frontend Strategy form's initial state (Frontend's strategy-engine
    page), so the request's `channels` field is essentially NEVER empty in
    practice. The old `channel_names = _split(data.get("channels")) or
    _split(channels_cat.get("active_channels"))` pattern therefore almost
    never fell through to the interview's deliberate active-channels answer
    — the exact same "always non-empty request field silently wins" shape
    `resolve_budget_source` was written to fix for budget.

    DECISION: the interview-derived `active_channels` wins whenever it is
    present and non-trivial (splits to at least one channel). The
    request-body `channels` value is used ONLY when the interview has no
    usable channel list at all.

    This never silently drops either value: when both are present and
    differ (as sets, case-insensitively), the returned dict's `conflict`
    key is a non-blocking warning object — same shape as
    `resolve_budget_source`'s `conflict` — for callers to attach to their
    response so the user can confirm/correct either source themselves.
    """
    req_channels = _split_channel_list(request_channels_raw)
    intv_channels = _split_channel_list(interview_active_channels_raw)

    if intv_channels:
        chosen_raw = interview_active_channels_raw
        chosen_channels = intv_channels
        chosen_source = "interview"
    else:
        chosen_raw = request_channels_raw
        chosen_channels = req_channels
        chosen_source = "request_body"

    conflict = None
    if req_channels and intv_channels:
        req_norm = {c.strip().lower() for c in req_channels}
        intv_norm = {c.strip().lower() for c in intv_channels}
        if req_norm != intv_norm:
            conflict = {
                "type": "strategy_channel_source_conflict",
                "severity": "warning",
                "chosen_source": chosen_source,
                "request_body_channels": request_channels_raw,
                "interview_channels": interview_active_channels_raw,
                "message": (
                    f"The Strategy Engine request's channels field ({request_channels_raw!r}) "
                    f"differs from the active channels you stated in the onboarding interview "
                    f"({interview_active_channels_raw!r}). This has NOT been silently dropped — "
                    "the interview-stated channels were used to build this plan's channel mix "
                    "because it is the more deliberate, feature-specific answer. Please confirm "
                    "which set is actually correct if the request-body value was intentional."
                ),
            }

    return {
        "channels_raw": chosen_raw,
        "channels": chosen_channels,
        "source": chosen_source,
        "conflict": conflict,
    }


# ---------------------------------------------------------------------------
# Ledger data model
# ---------------------------------------------------------------------------

DEFAULT_CHANNEL_MIX = {"meta": 0.40, "instagram": 0.35, "tiktok": 0.25}

# Budget line categories as fractions of total_budget. These sum to exactly
# 1.0 by construction (see _build_budget_lines), so "paid_media" below is
# itself a share, not a fixed external number.
DEFAULT_BUDGET_LINE_SHARES = {
    "paid_media": 0.60,
    "content_creation": 0.20,
    "tools_software": 0.10,
    "contingency": 0.10,
}

PLAN_WEEKS = 12


def weeks_from_timeframe(timeframe, default: int = PLAN_WEEKS) -> int:
    """Plan length in weeks from the user's timeframe, at 4 weeks per month:
    "30 days" -> 4, "60 days" -> 8, "90 days" -> 12, "6 weeks" -> 6,
    "3 months" -> 12. Anything unreadable keeps the default."""
    import re as _re
    m = _re.search(r"(\d+(?:\.\d+)?)\s*(day|week|month|quarter|year)?", str(timeframe or "").lower())
    if not m:
        return default
    n, unit = float(m.group(1)), m.group(2) or "day"
    weeks = {"day": n * 4 / 30, "week": n, "month": n * 4, "quarter": n * 12, "year": n * 48}[unit]
    return max(1, min(52, int(round(weeks))))


@dataclass
class ChannelLine:
    channel: str
    budget_percent: float          # fraction of paid-media budget, 0-1
    budget_amount: float
    cpm: float
    ctr: float
    cvr_lead: float
    impressions: int
    clicks: int
    leads: int
    cost_per_lead: Optional[float]
    benchmark_source: str
    benchmark_verified: bool

    def to_dict(self) -> dict:
        return asdict(self)


@dataclass
class WeekAllocation:
    week: int
    start_date: str
    end_date: str
    budget: float
    commercial_moments: list[dict] = field(default_factory=list)

    def to_dict(self) -> dict:
        return asdict(self)


@dataclass
class PlanLedger:
    currency: str
    total_budget: float
    start_date: str
    end_date: str
    weeks: list[WeekAllocation]
    budget_lines: dict[str, float]
    channel_mix: dict[str, float]
    channel_lines: list[ChannelLine]
    markets: list[str]
    excluded_markets: list[dict]
    market_expansion_flagged: bool
    kpis: dict
    baseline: Optional[dict]
    notes: list[str]
    # Round 3 audit (Part C.1, independent review finding): populated by
    # build_plan_ledger() below whenever the ledger's own currency is USD
    # or AED, with the SAME total_budget expressed in the other currency
    # via convert_currency() (the one canonical USD_TO_AED peg) -- this is
    # what gives validate_currency_conversion real teeth in the actual
    # generation path, instead of only firing on a hand-built test dict
    # that nothing in production ever constructs. Callers should quote
    # THIS figure in prose rather than computing their own conversion.
    fx_check: Optional[dict] = None

    def to_dict(self) -> dict:
        return {
            "currency": self.currency,
            "total_budget": self.total_budget,
            "start_date": self.start_date,
            "end_date": self.end_date,
            "weeks": [w.to_dict() for w in self.weeks],
            "budget_lines": dict(self.budget_lines),
            "channel_mix": dict(self.channel_mix),
            "channel_lines": [c.to_dict() for c in self.channel_lines],
            "markets": list(self.markets),
            "excluded_markets": list(self.excluded_markets),
            "market_expansion_flagged": self.market_expansion_flagged,
            "fx_check": dict(self.fx_check) if self.fx_check else None,
            "kpis": dict(self.kpis),
            "baseline": dict(self.baseline) if self.baseline else None,
            "notes": list(self.notes),
        }


# ---------------------------------------------------------------------------
# Builders (each guarantees its own invariant BY CONSTRUCTION)
# ---------------------------------------------------------------------------

def _round2(x: float) -> float:
    return round(x + 1e-9, 2)


def _build_budget_lines(total_budget: float, shares: dict[str, float]) -> dict[str, float]:
    """Budget lines that sum EXACTLY to total_budget.

    Guaranteed by construction: every line except the last is
    round(total*share, 2); the last line absorbs the rounding remainder, so
    sum(lines) == total_budget to the cent, never an approximation that can
    drift when displayed in different places.
    """
    keys = list(shares.keys())
    lines: dict[str, float] = {}
    running = 0.0
    for k in keys[:-1]:
        amt = _round2(total_budget * shares[k])
        lines[k] = amt
        running += amt
    lines[keys[-1]] = _round2(total_budget - running)
    return lines


def _build_weeks(start: date, total_budget: float, weeks: int = PLAN_WEEKS) -> list[WeekAllocation]:
    """Weekly allocation across `weeks` real calendar weeks anchored to
    `start`, summing EXACTLY to total_budget by construction (same
    last-week-absorbs-remainder technique as _build_budget_lines).
    """
    per_week = _round2(total_budget / weeks)
    out: list[WeekAllocation] = []
    running = 0.0
    cur = start
    for i in range(1, weeks + 1):
        wk_start = cur
        wk_end = wk_start + timedelta(days=6)
        if i < weeks:
            amt = per_week
            running += amt
        else:
            amt = _round2(total_budget - running)
        out.append(WeekAllocation(
            week=i,
            start_date=wk_start.isoformat(),
            end_date=wk_end.isoformat(),
            budget=amt,
            commercial_moments=commercial_moments_in_window(wk_start, wk_end),
        ))
        cur = wk_end + timedelta(days=1)
    return out


def _normalize_channel_mix(channel_mix_input: Optional[dict]) -> dict[str, float]:
    """Return a single channel-mix dict whose values sum EXACTLY to 1.0.

    This is the ONE channel mix object used to build every channel_line
    below and embedded once in the ledger — nothing downstream is allowed
    to compute its own competing split, which is what produced the
    40/35/25 vs 40/40/20 contradiction in the observed defect.
    """
    mix = dict(channel_mix_input) if channel_mix_input else dict(DEFAULT_CHANNEL_MIX)
    total = sum(mix.values())
    if total <= 0:
        mix = dict(DEFAULT_CHANNEL_MIX)
        total = sum(mix.values())
    normalized = {k: v / total for k, v in mix.items()}
    # Fix rounding so the normalized shares sum to exactly 1.0.
    keys = list(normalized.keys())
    running = 0.0
    for k in keys[:-1]:
        normalized[k] = round(normalized[k], 6)
        running += normalized[k]
    normalized[keys[-1]] = round(1.0 - running, 6)
    return normalized


def _build_channel_lines(paid_media_budget: float, channel_mix: dict[str, float]) -> list[ChannelLine]:
    """Build per-channel lines whose budget_amount sums EXACTLY to
    paid_media_budget (last channel absorbs rounding remainder), and whose
    leads/cost_per_lead are consistent BY CONSTRUCTION: cost_per_lead is
    DEFINED as budget_amount / leads, so leads * cost_per_lead ==
    budget_amount exactly (never an independently-asserted CPL that can
    drift from the spend).
    """
    keys = list(channel_mix.keys())
    lines: list[ChannelLine] = []
    running = 0.0
    for idx, channel in enumerate(keys):
        pct = channel_mix[channel]
        if idx < len(keys) - 1:
            amount = _round2(paid_media_budget * pct)
            running += amount
        else:
            amount = _round2(paid_media_budget - running)
        bench = CHANNEL_BENCHMARKS.get(channel, CHANNEL_BENCHMARKS["default"])
        impressions = int((amount / bench.cpm) * 1000) if bench.cpm > 0 else 0
        clicks = int(impressions * bench.ctr)
        leads = int(clicks * bench.cvr_lead)
        cost_per_lead = _round2(amount / leads) if leads > 0 else None
        lines.append(ChannelLine(
            channel=channel,
            budget_percent=pct,
            budget_amount=amount,
            cpm=bench.cpm,
            ctr=bench.ctr,
            cvr_lead=bench.cvr_lead,
            impressions=impressions,
            clicks=clicks,
            leads=leads,
            cost_per_lead=cost_per_lead,
            benchmark_source=f"{bench.source_name} ({bench.publisher}, {bench.year})" + (f" — {bench.url}" if bench.url else ""),
            benchmark_verified=bench.verified,
        ))
    return lines


def resolve_markets(
    requested_markets: list[str],
    brand_geography: Optional[list[str]],
    allow_expansion: bool = False,
) -> tuple[list[str], list[dict], bool]:
    """Returns (markets, excluded_markets, expansion_flagged).

    Guarantees markets ⊆ brand_geography BY CONSTRUCTION unless the caller
    explicitly passes allow_expansion=True, in which case nothing is
    filtered but the ledger records market_expansion_flagged=True so a
    reader can see this was a deliberate, called-out expansion rather than
    an unnoticed geography mismatch.
    """
    requested = [m.strip() for m in (requested_markets or []) if m and m.strip()]
    # De-duplicate case-insensitively while preserving first-seen casing —
    # this is also what prevents "GCC" and "UAE" both being listed as if
    # they were disjoint when one is a superset of the other; exact string
    # dedup only (a semantic overlap table is out of scope for this pass,
    # left as a documented limitation).
    seen = set()
    deduped = []
    for m in requested:
        key = m.lower()
        if key not in seen:
            seen.add(key)
            deduped.append(m)

    if allow_expansion or not brand_geography:
        return deduped, [], bool(allow_expansion and brand_geography)

    geo_lower = {g.strip().lower() for g in brand_geography}
    kept, excluded = [], []
    for m in deduped:
        if m.lower() in geo_lower or m.lower() == "global":
            kept.append(m)
        else:
            excluded.append({"market": m, "reason": "outside brand's stated geography"})
    if not kept:
        # Never return an empty market list silently — fall back to the
        # brand's own stated geography rather than producing a plan with no
        # markets at all.
        kept = list(brand_geography)
    return kept, excluded, False


# ---------------------------------------------------------------------------
# Top-level builder
# ---------------------------------------------------------------------------

def build_plan_ledger(
    total_budget_raw: str | float,
    currency_hint: str = "USD",
    start_date: Optional[date] = None,
    requested_markets: Optional[list[str]] = None,
    brand_geography: Optional[list[str]] = None,
    channel_mix_input: Optional[dict] = None,
    budget_line_shares: Optional[dict] = None,
    avg_order_value: Optional[float] = None,
    lead_to_sale_rate: float = 0.05,
    baseline: Optional[dict] = None,
    allow_market_expansion: bool = False,
    weeks: int = PLAN_WEEKS,
) -> PlanLedger:
    """Build the single deterministic numbers ledger for a generated plan.

    Every number a Strategy Engine / Intelligence Hub prompt needs (budget
    lines, weekly spend, channel mix, CPM/CTR/CPL, impressions/leads/
    revenue/ROAS/ROI) is computed here exactly once. Callers pass the
    result's `.to_dict()` numbers into the LLM prompt as fixed facts and
    instruct the model to use them verbatim; they must never let the model
    restate a different value for the same metric.
    """
    if isinstance(total_budget_raw, str):
        total_budget, currency = parse_budget_string(total_budget_raw, currency_hint)
    else:
        total_budget, currency = float(total_budget_raw or 0.0), currency_hint

    start = start_date or date.today()
    end = start + timedelta(weeks=weeks) - timedelta(days=1)

    budget_lines = _build_budget_lines(total_budget, budget_line_shares or DEFAULT_BUDGET_LINE_SHARES)
    week_allocations = _build_weeks(start, total_budget, weeks)

    paid_media_budget = budget_lines.get("paid_media", total_budget)
    channel_mix = _normalize_channel_mix(channel_mix_input)
    channel_lines = _build_channel_lines(paid_media_budget, channel_mix)

    markets, excluded_markets, expansion_flagged = resolve_markets(
        requested_markets or (brand_geography or []),
        brand_geography,
        allow_market_expansion,
    )

    impressions_total = sum(c.impressions for c in channel_lines)
    clicks_total = sum(c.clicks for c in channel_lines)
    leads_total = sum(c.leads for c in channel_lines)
    spend_total = _round2(sum(c.budget_amount for c in channel_lines))
    # cost_per_lead overall is DEFINED from spend/leads, same technique as
    # per-channel — never an independently-asserted number.
    cpl_overall = _round2(spend_total / leads_total) if leads_total > 0 else None
    conversions_total = int(leads_total * lead_to_sale_rate)
    aov = avg_order_value if avg_order_value and avg_order_value > 0 else max(50.0, spend_total / max(1, leads_total) * 4)
    revenue_total = _round2(conversions_total * aov)
    # ROAS/ROI are DEFINED from revenue_total/spend_total — by construction
    # they can never disagree with the revenue/spend figures stated
    # elsewhere in the same ledger.
    roas = _round2(revenue_total / spend_total) if spend_total > 0 else None
    roi = _round2((revenue_total - spend_total) / spend_total) if spend_total > 0 else None
    # Weighted-average CTR used as the plan's single "engagement rate"
    # figure — one number, read everywhere, instead of two LLM-invented
    # figures (3.5% in one section, 4% in another).
    engagement_rate = _round2(clicks_total / impressions_total) if impressions_total > 0 else 0.0

    kpis = {
        "impressions_total": impressions_total,
        "reach_total": int(impressions_total * 0.55),  # reach <= impressions by construction
        "clicks_total": clicks_total,
        "leads_total": leads_total,
        "conversions_total": conversions_total,
        "revenue_total": revenue_total,
        "spend_total": spend_total,
        "cost_per_lead_overall": cpl_overall,
        "roas": roas,
        "roi": roi,
        "engagement_rate": engagement_rate,
        "avg_order_value": _round2(aov),
        "lead_to_sale_rate": lead_to_sale_rate,
    }

    notes = []
    if excluded_markets:
        notes.append(
            f"{len(excluded_markets)} requested market(s) excluded for falling "
            f"outside the brand's stated geography: "
            + ", ".join(e['market'] for e in excluded_markets)
        )
    if expansion_flagged:
        notes.append("Markets include a deliberately-flagged geographic expansion beyond the brand's stated geography.")
    if any(not c.benchmark_verified for c in channel_lines):
        notes.append(
            "One or more channel CPM/CTR/lead-conversion assumptions are internal "
            "placeholders (unverified against a primary/licensed benchmark source) "
            "— see each channel_line's benchmark_source/benchmark_verified fields."
        )

    # Round 3 audit (Part C.1, independent review finding): the original
    # validate_currency_conversion validator only fired on a hand-built
    # test dict -- nothing in the real generation path ever populated
    # `fx_check`, so a model stating its own wrong exchange rate in prose
    # was never actually caught in production. Whenever this ledger's
    # currency is USD or AED, compute the SAME total_budget in the other
    # currency via the one canonical peg, so callers have a real,
    # deterministic dual-currency figure to quote verbatim in prose
    # instead of computing their own conversion -- and so the validator
    # has something real to check. (For any other currency, fx_check stays
    # None: convert_currency only supports USD<->AED by design, and that
    # is also the only pair this product's prompts actually mix.)
    fx_check = None
    if currency.upper() in ("USD", "AED"):
        other_currency = "AED" if currency.upper() == "USD" else "USD"
        other_amount = convert_currency(total_budget, currency, other_currency)
        fx_check = (
            {"usd_value": _round2(total_budget), "aed_value": other_amount}
            if currency.upper() == "USD"
            else {"usd_value": other_amount, "aed_value": _round2(total_budget)}
        )

    return PlanLedger(
        currency=currency,
        total_budget=_round2(total_budget),
        start_date=start.isoformat(),
        end_date=end.isoformat(),
        weeks=week_allocations,
        budget_lines=budget_lines,
        channel_mix=channel_mix,
        channel_lines=channel_lines,
        markets=markets,
        excluded_markets=excluded_markets,
        market_expansion_flagged=expansion_flagged,
        kpis=kpis,
        baseline=baseline,
        notes=notes,
        fx_check=fx_check,
    )


def ledger_facts_block(ledger: PlanLedger) -> str:
    """Render the ledger as a compact, LLM-prompt-ready 'fixed facts' block.

    Callers inject this verbatim into a generation prompt and instruct the
    model that these numbers are authoritative and must not be restated
    with different values.
    """
    d = ledger.to_dict()
    lines = [
        "FIXED FACTS — these numbers are already computed. Use them verbatim "
        "in every section. Do NOT invent, recompute, or restate different "
        "numbers for any of the following:",
        f"- Currency: {d['currency']}",
        f"- Total budget: {d['total_budget']:,.2f} {d['currency']}",
        f"- Plan window: {d['start_date']} to {d['end_date']} ({len(d['weeks'])} weeks)",
        "- Budget lines: " + ", ".join(f"{k}={v:,.2f}" for k, v in d["budget_lines"].items()),
        "- Channel mix (fractions of paid-media budget, use these exact percentages everywhere): "
        + ", ".join(f"{k}={v*100:.1f}%" for k, v in d["channel_mix"].items()),
        "- Per-channel budget/CPM/CTR/leads/CPL: " + "; ".join(
            f"{c['channel']}: budget={c['budget_amount']:,.2f}, cpm={c['cpm']}, ctr={c['ctr']*100:.2f}%, "
            f"leads={c['leads']}, cost_per_lead={c['cost_per_lead']}"
            for c in d["channel_lines"]
        ),
        f"- Totals: impressions={d['kpis']['impressions_total']:,}, reach={d['kpis']['reach_total']:,}, "
        f"leads={d['kpis']['leads_total']:,}, conversions={d['kpis']['conversions_total']:,}, "
        f"revenue={d['kpis']['revenue_total']:,.2f} {d['currency']}, spend={d['kpis']['spend_total']:,.2f} {d['currency']}, "
        f"ROAS={d['kpis']['roas']}, ROI={d['kpis']['roi']}, engagement_rate={d['kpis']['engagement_rate']*100:.2f}%, "
        f"overall cost_per_lead={d['kpis']['cost_per_lead_overall']}",
        f"- Markets (subset of brand geography unless noted): {', '.join(d['markets'])}"
        + (f" [NOTE: {'; '.join(ledger.notes)}]" if ledger.notes else ""),
    ]
    if d.get("fx_check"):
        # Round 3 audit (Part C.1): this is the ONE canonical USD<->AED
        # figure (USD_TO_AED = 3.6725, the real fixed peg) -- quote this
        # verbatim if a USD/AED equivalent is needed anywhere in the plan.
        # Never compute or state a different conversion for this budget.
        lines.append(
            f"- Total budget in both currencies (use verbatim, never recompute): "
            f"USD {d['fx_check']['usd_value']:,.2f} = AED {d['fx_check']['aed_value']:,.2f}"
        )
    return "\n".join(lines)
