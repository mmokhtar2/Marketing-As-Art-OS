"""Backtest and interval-coverage report per synthetic dataset, with time and memory per forecast and simulation.

    python -m ordi.benchmarks.forecast_report

Writes docs/ordi/phase2_backtests.md, docs/ordi/phase2_resources_measured.md and example results under
docs/ordi/samples/. Each sample runs in its own process, as it does in the worker. Chronos-2 appears only if it
is installed with its files present; nothing is downloaded.
"""
from __future__ import annotations

import datetime
import json
import os
import platform
import subprocess
import sys
import time
from pathlib import Path

from ordi.datasets.synthetic import SAMPLES, sample

DOCS = Path(__file__).resolve().parents[2] / "docs" / "ordi"
SEED = 0


def one(industry: str, model: str) -> None:
    """Child process: run one sample and print what it cost."""
    import psutil

    started = time.perf_counter()
    from ordi.core import registry

    made = sample(industry, model, seed=SEED)
    __import__(f"ordi.capabilities.{made['capability']}.solve")
    imported = time.perf_counter()
    job = {"id": f"sample-{industry}-{model}-{SEED}", "capability": made["capability"], "industry": industry,
           "params": made["params"], "dataset": made["dataset"]}
    result = registry.run(job)
    done = time.perf_counter()
    info = psutil.Process().memory_info()
    print("OUT=" + json.dumps({
        "import_s": imported - started, "run_s": done - imported,
        "peak_mb": getattr(info, "peak_wset", info.rss) / 2**20, "peak_is_true_peak": hasattr(info, "peak_wset"),
        "example": {"label": made["label"], "job": job, "result": result}}))


def main() -> None:
    (DOCS / "samples").mkdir(parents=True, exist_ok=True)
    rows = []
    for industry, model in sorted(SAMPLES):
        capability = sample(industry, model, seed=SEED)["capability"]
        if capability not in ("forecast", "simulate"):
            continue
        child = subprocess.run([sys.executable, "-m", "ordi.benchmarks.forecast_report", industry, model],
                               capture_output=True, text=True, encoding="utf-8", timeout=600, check=True)
        measured = json.loads(next(x for x in child.stdout.splitlines() if x.startswith("OUT="))[4:])
        (DOCS / "samples" / f"{industry}__{model}.json").write_text(
            json.dumps(measured["example"], indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        rows.append((industry, model, capability, len(measured["example"]["job"]["dataset"]), measured))
        print(industry, model, f"{measured['run_s']:.2f}s {measured['peak_mb']:.0f}MB", flush=True)

    machine = (f"Measured {datetime.date.today()} on {platform.system()} {platform.release()}, "
               f"{os.cpu_count()} logical CPUs, Python {platform.python_version()}: a development laptop with other "
               "programs running, not the worker instance.")
    lines = ["# Phase 2 backtests and interval coverage (SYNTHETIC DEMO DATA)", "",
             f"`python -m ordi.benchmarks.forecast_report`, seed {SEED}. {machine}", "",
             "Rolling origin, non-overlapping windows. MASE below 1 means a smaller error than the in-sample "
             "seasonal naive forecast. `observed` is the share of outcomes inside the interval; compare it with the "
             "nominal level. Few points per row, so observed coverage is rough.", "",
             "**These describe generated series. They say nothing about accuracy on real data.**", ""]
    for industry, model, capability, _, measured in rows:
        if capability != "forecast":
            continue
        out = measured["example"]["result"]["outputs"]
        lines += [f"## {industry} / {model}", "",
                  f"{out['observations']} observations, {out['frequency']}, season {out['season_length']}, horizon "
                  f"{out['horizon']}; {out['backtest']['windows']} windows of {out['backtest']['horizon']}. "
                  f"Returned model: **{out['model_used']}**. Chronos-2: {out['chronos']['status']} "
                  f"({out['chronos']['detail']}).", "",
                  "| Model | MASE | sMAPE % | MAE | Level | Nominal | Observed | Points |",
                  "|---|---:|---:|---:|---:|---:|---:|---:|"]
        for score in out["comparison"]:
            for cover in [c for c in out["coverage"] if c["model"] == score["model"]]:
                mase = "n/a" if score["mase"] is None else f"{score['mase']:.3f}"
                lines.append(f"| {score['model']} | {mase} | {score['smape']:.2f} | {score['mae']:.2f} | "
                             f"{cover['level']} | {cover['nominal']:.2f} | {cover['observed']:.2f} | "
                             f"{cover['points']} |")
        lines.append("")
    (DOCS / "phase2_backtests.md").write_text("\n".join(lines), encoding="utf-8")

    table = ["# Phase 2 measured time and memory (generated)", "", machine, "",
             "One fresh process per sample. `import` is loading the libraries, which the worker pays on every job; "
             "`run` is the capability itself. Memory is the process "
             + ("peak working set." if rows and rows[0][4]["peak_is_true_peak"] else "size at the end."), "",
             "| Industry | Model | Capability | Rows | Import s | Run s | Memory MB |",
             "|---|---|---|---:|---:|---:|---:|",
             *[f"| {i} | {m} | {c} | {n} | {v['import_s']:.2f} | {v['run_s']:.2f} | {v['peak_mb']:.0f} |"
               for i, m, c, n, v in rows], ""]
    (DOCS / "phase2_resources_measured.md").write_text("\n".join(table), encoding="utf-8")


if __name__ == "__main__":
    one(*sys.argv[1:3]) if len(sys.argv) == 3 else main()
