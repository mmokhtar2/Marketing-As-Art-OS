"""Supabase load per engine, read from a backend log (no Supabase traffic of its own).

The backend logs every Supabase HTTP call (httpx INFO lines, with a timestamp). Given
the time windows in which each engine's tests ran, this counts reads, write calls and auth
calls per window and per table. One write call writes one row on every path RS1 takes
(single-row insert / update filtered by id), so rows written = write calls.

    python -m evals.db_load_report LOG.log brand_dna=04:05:00-04:17:23 audience=04:17:23-04:36:15 --tests 12

`--tests N` divides each window by N (the number of RS1 tests that ran in it: 2 brands x
(5 primary-fault + 1 all-down) = 12) to give the average load per fault test.
"""
from __future__ import annotations

import argparse
import re
import sys
from collections import Counter
from datetime import datetime

LINE = re.compile(r"^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d),\d+ INFO httpx: HTTP Request: (\w+) "
                  r"https://[^/]*supabase\.co/(rest/v1|auth/v1|storage/v1)/([A-Za-z0-9_/]+)")
WRITES = {"POST", "PATCH", "PUT", "DELETE"}


def parse(path: str):
    for raw in open(path, encoding="utf-8", errors="ignore"):
        m = LINE.match(raw)
        if m:
            day, hms, method, api, target = m.groups()
            yield datetime.fromisoformat(f"{day} {hms}"), method, api, target


def seconds(hms: str) -> int:
    h, m, *s = [int(x) for x in hms.split(":")]
    return h * 3600 + m * 60 + (s[0] if s else 0)


def report(path: str, windows: dict[str, tuple[int, int]], tests: int) -> str:
    calls = list(parse(path))
    out = ["| engine | reads | write calls (= rows) | auth calls | total | per test: reads / writes / total |",
           "|---|---|---|---|---|---|"]
    detail = []
    for name, (a, b) in windows.items():
        sel = [c for c in calls if a <= c[0].hour * 3600 + c[0].minute * 60 + c[0].second < b]
        reads = sum(1 for _, m, api, _t in sel if api == "rest/v1" and m not in WRITES)
        writes = [(m, t) for _, m, api, t in sel if api == "rest/v1" and m in WRITES]
        auth = sum(1 for _, _m, api, _t in sel if api == "auth/v1")
        total = reads + len(writes) + auth
        out.append(f"| {name} | {reads} | {len(writes)} | {auth} | {total} | "
                   f"{reads / tests:.1f} / {len(writes) / tests:.1f} / {total / tests:.1f} |")
        by = Counter(f"{m} {t}" for m, t in writes)
        detail.append(f"- **{name}** writes by table: " + (", ".join(f"{k} x{v}" for k, v in by.most_common()) or "none"))
    return "\n".join(out + [""] + detail)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("log")
    ap.add_argument("windows", nargs="+", help="name=HH:MM:SS-HH:MM:SS (local time of the log)")
    ap.add_argument("--tests", type=int, default=12)
    a = ap.parse_args()
    w = {}
    for spec in a.windows:
        name, rng = spec.split("=", 1)
        s, e = rng.split("-", 1)
        w[name] = (seconds(s), seconds(e))
    sys.stdout.write(report(a.log, w, a.tests) + "\n")
