"""Measure solve times on the synthetic samples and write one example result per decision model.

    python -m ordi.benchmarks.solve_times [--runs 20]

Writes docs/ordi/phase1_solve_times.md and docs/ordi/samples/*.json. The times are measurements of one run on one
machine: report them, never promise them (plan section 7).
"""
from __future__ import annotations

import argparse
import collections
import datetime
import json
import math
import os
import platform
import statistics
import time
from pathlib import Path

from ordi.core import registry
from ordi.datasets.synthetic import SAMPLES, sample

DOCS = Path(__file__).resolve().parents[2] / "docs" / "ordi"


def percentile(values: list[float], fraction: float) -> float:
    """Nearest-rank percentile."""
    ordered = sorted(values)
    return ordered[max(math.ceil(fraction * len(ordered)) - 1, 0)]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--runs", type=int, default=20)
    runs = parser.parse_args().runs
    (DOCS / "samples").mkdir(parents=True, exist_ok=True)
    for module in ("allocate", "schedule"):          # load solver libraries before timing anything
        registry.run({"id": "warm", "capability": module, "industry": "none"})
    __import__("ordi.capabilities.allocate.solve")
    __import__("ordi.capabilities.schedule.solve")
    rows = []
    optimisation = {k: v for k, v in SAMPLES.items()
                    if sample(*k, seed=0)["capability"] in ("allocate", "schedule")}
    for industry, model in sorted(optimisation):
        times, statuses = [], collections.Counter()
        for seed in range(runs):
            made = sample(industry, model, seed=seed)
            job = {"id": f"sample-{industry}-{model}-{seed}", "capability": made["capability"],
                   "industry": industry, "params": made["params"], "dataset": made["dataset"]}
            started = time.perf_counter()
            result = registry.run(job)
            times.append(time.perf_counter() - started)
            statuses[f"{result['status']} / {result['method']['solver_status']}"] += 1
            if seed == 0:
                example = {"label": made["label"], "job": job, "result": result}
                (DOCS / "samples" / f"{industry}__{model}.json").write_text(
                    json.dumps(example, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        rows.append((industry, model, made["capability"], len(made["dataset"]), statistics.median(times),
                     percentile(times, 0.95), max(times),
                     "; ".join(f"{k}: {n}" for k, n in sorted(statuses.items()))))
        print(industry, model, f"p50 {rows[-1][4]:.3f}s p95 {rows[-1][5]:.3f}s", dict(statuses), flush=True)

    lines = [
        "# Phase 1 solve times (SYNTHETIC DEMO DATA)", "",
        f"Measured {datetime.date.today()} with `python -m ordi.benchmarks.solve_times --runs {runs}`: "
        f"one process, one solver thread, seeds 0 to {runs - 1}.",
        f"Machine: {platform.system()} {platform.release()}, {os.cpu_count()} logical CPUs, "
        f"Python {platform.python_version()}. A development laptop with other programs running, "
        "not the worker instance.", "",
        "Time is one full capability run: model, solve, constraint check and explanation. Library import "
        "is excluded; the worker pays it once per job.", "",
        "| Industry | Model | Capability | Rows | p50 s | p95 s | max s | Outcomes |",
        "|---|---|---|---:|---:|---:|---:|---|",
        *[f"| {i} | {m} | {c} | {n} | {a:.3f} | {b:.3f} | {x:.3f} | {s} |" for i, m, c, n, a, b, x, s in rows],
        "", "These are observations, not a performance promise. A `time_limit_feasible` or "
        "`feasible_time_limit` outcome means the search stopped at its budget without proving optimality, "
        "so its time reflects the configured limit.", ""]
    (DOCS / "phase1_solve_times.md").write_text("\n".join(lines), encoding="utf-8")


if __name__ == "__main__":
    main()
