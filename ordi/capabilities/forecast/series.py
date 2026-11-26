"""Read one time series from a job, and decide whether it is enough to forecast (plan section 5).

dataset rows  {"date": "YYYY-MM-DD" (hourly: "YYYY-MM-DDTHH:00"; step: a whole number under "step"), "value": number}
params        frequency (hourly|daily|weekly|monthly|quarterly|step), season_length?, horizon?, levels?,
              time_field?, value_field?, series?, use_model?, allow_negative?, seed?
A missing period or a null value is a gap. Short gaps are filled and declared; longer ones stop the forecast.
"""
from __future__ import annotations

import datetime as dt
import math
from dataclasses import dataclass, field
from typing import Any, Callable, Optional

import numpy as np

from ordi.core.errors import InputError
from ordi.core.schema import Check, DataSufficiency, JobContext
from ordi.core.sufficiency import Requirement, evaluate

SEASONS = {"hourly": 24, "daily": 7, "weekly": 52, "monthly": 12, "quarterly": 4, "step": 1}
FLOOR, ENOUGH = 12, 24
MAX_GAP_SHARE, MAX_GAP_RUN = 0.05, 2
MAX_PERIODS = 20_000
MAX_HORIZON = 400
EPOCH = dt.datetime(1970, 1, 1)


@dataclass
class Series:
    name: str
    frequency: str
    values: np.ndarray                   # gaps already filled
    season: int                          # the season the models use (1 when history is too short for more)
    stated_season: int
    horizon: int
    levels: list[int]
    observed: int
    filled: list[str] = field(default_factory=list)
    blank_ends: int = 0                  # empty values before the first or after the last observation
    history_times: list[str] = field(default_factory=list)
    future_times: list[str] = field(default_factory=list)


@dataclass
class Parsed:
    series: Optional[Series]
    sufficiency: DataSufficiency
    missing: list[str]


def _calendar(frequency: str) -> tuple[Callable[[Any], int], Callable[[int], str]]:
    """(time text -> period number, period number -> time text)."""

    def day(value: Any) -> dt.date:
        if not isinstance(value, str) or len(value) != 10:
            raise InputError(f"date {value!r} must look like YYYY-MM-DD")
        try:
            return dt.date.fromisoformat(value)
        except ValueError:
            raise InputError(f"date {value!r} is not a real date") from None

    if frequency == "daily":
        return (lambda v: day(v).toordinal()), (lambda n: dt.date.fromordinal(n).isoformat())
    if frequency == "weekly":
        anchor: list[int] = []

        def week(value: Any) -> int:
            ordinal = day(value).toordinal()
            if not anchor:
                anchor.append(ordinal % 7)
            if ordinal % 7 != anchor[0]:
                raise InputError(f"date {value!r}: weekly dates must all fall on the same weekday")
            return (ordinal - anchor[0]) // 7

        return week, (lambda n: dt.date.fromordinal(n * 7 + anchor[0]).isoformat())
    if frequency in ("monthly", "quarterly"):
        months = 1 if frequency == "monthly" else 3
        return (lambda v: (day(v).year * 12 + day(v).month - 1) // months,
                lambda n: dt.date(n * months // 12, n * months % 12 + 1, 1).isoformat())
    if frequency == "hourly":
        def hour(value: Any) -> int:
            try:
                moment = dt.datetime.fromisoformat(value)
            except (TypeError, ValueError):
                raise InputError(f"date {value!r} must look like YYYY-MM-DDTHH:00") from None
            if moment.tzinfo or moment.minute or moment.second or len(value) < 13:
                raise InputError(f"date {value!r} must be a whole hour without a time zone")
            return int((moment - EPOCH).total_seconds() // 3600)

        return hour, (lambda n: (EPOCH + dt.timedelta(hours=n)).isoformat(timespec="minutes"))

    def step(value: Any) -> int:
        if isinstance(value, bool) or not isinstance(value, int):
            raise InputError(f"step {value!r} must be a whole number")
        return value

    return step, str


def _whole(value: Any, name: str, low: int, high: int) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or not low <= value <= high:
        raise InputError(f"{name} must be a whole number from {low} to {high}")
    return value


def _insufficient(checks: list[Check], missing: list[str]) -> Parsed:
    return Parsed(None, DataSufficiency(level="insufficient", checks=checks), missing)


def parse(context: JobContext) -> Parsed:
    params, rows = context.params, context.dataset
    frequency = params.get("frequency")
    if frequency is None:
        return _insufficient([Check(name="frequency", passed=False)],
                             [f"The frequency of the series: one of {', '.join(SEASONS)}"])
    if frequency not in SEASONS:
        raise InputError(f"frequency must be one of {', '.join(SEASONS)}")
    time_field = params.get("time_field", "step" if frequency == "step" else "date")
    value_field = params.get("value_field", "value")
    levels = params.get("levels", [80, 95])
    if (not isinstance(levels, list) or not levels or len(set(map(str, levels))) != len(levels)
            or any(isinstance(x, bool) or not isinstance(x, int) or not 50 <= x <= 99 for x in levels)):
        raise InputError("levels must be distinct whole numbers from 50 to 99")
    season = _whole(params.get("season_length", SEASONS[frequency]), "season_length", 1, 1000)

    to_period, to_text = _calendar(frequency)
    observed: dict[int, float] = {}
    seen: set[int] = set()
    without_field = 0
    for row in rows:
        if time_field not in row or value_field not in row:
            without_field += 1
            continue
        period = to_period(row[time_field])
        if period in seen:
            raise InputError(f"duplicate time {row[time_field]!r}")
        seen.add(period)
        value = row[value_field]
        if value is None:
            continue
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) \
                or abs(value) > 1e12:
            raise InputError(f"value {value!r} at {row[time_field]!r} must be a number")
        observed[period] = float(value)
    if without_field:
        return _insufficient([Check(name="fields", passed=False, detail=f"{without_field} rows lack a field")],
                             [f"A {time_field!r} and a {value_field!r} field in every row"])

    count = len(observed)
    requirements = [Requirement("observations", actual=count, minimum=ENOUGH, floor=FLOOR)]
    if count < FLOOR:
        return _insufficient(evaluate(requirements).checks,
                             [f"At least {FLOOR} observed periods; {count} were given",
                              f"{ENOUGH} or more, covering two seasonal cycles, for the full method"])
    first, last = min(observed), max(observed)
    total = last - first + 1
    if total > MAX_PERIODS:
        raise InputError(f"the series spans more than {MAX_PERIODS} periods")
    gaps = [p for p in range(first, last + 1) if p not in observed]
    run = longest = 0
    for period in range(first, last + 1):
        run = 0 if period in observed else run + 1
        longest = max(longest, run)
    share_ok = len(gaps) <= MAX_GAP_SHARE * total
    gap_checks = [
        Check(name="share of missing periods", passed=share_ok,
              detail=f"{len(gaps)} of {total} missing, at most {MAX_GAP_SHARE:.0%} allowed"),
        Check(name="longest gap", passed=longest <= MAX_GAP_RUN,
              detail=f"{longest} periods, at most {MAX_GAP_RUN} allowed")]
    if not (share_ok and longest <= MAX_GAP_RUN):
        listed = ", ".join(to_text(p) for p in gaps[:10])
        more = f" and {len(gaps) - 10} more" if len(gaps) > 10 else ""
        return _insufficient(evaluate(requirements).checks + gap_checks,
                             [f"Values for the missing periods: {listed}{more}"])

    season_used = season if season > 1 and count >= 2 * season else 1
    if season > 1:
        requirements.append(Requirement("seasonal cycles", actual=round(count / season, 2), minimum=2, floor=0))
    sufficiency = evaluate(requirements)
    level = "limited" if gaps and sufficiency.level == "sufficient" else sufficiency.level
    sufficiency = DataSufficiency(level=level, checks=sufficiency.checks + gap_checks)

    longest_horizon = min(total // 2, MAX_HORIZON)
    default = min(season_used if season_used > 1 else 6, longest_horizon)
    horizon = _whole(params.get("horizon", default), "horizon", 1, longest_horizon)
    periods = np.arange(first, last + 1)
    known = np.array(sorted(observed))
    values = np.interp(periods, known, [observed[p] for p in known])
    return Parsed(Series(
        name=str(params.get("series", value_field)), frequency=frequency, values=values, season=season_used,
        stated_season=season, horizon=horizon, levels=sorted(levels), observed=count,
        filled=[to_text(p) for p in gaps], blank_ends=sum(p < first or p > last for p in seen),
        history_times=[to_text(int(p)) for p in periods],
        future_times=[to_text(last + i) for i in range(1, horizon + 1)]), sufficiency, [])
