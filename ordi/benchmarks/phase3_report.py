"""Time and memory of route and predict, and an example result per Phase 3 decision model.

    python -m ordi.benchmarks.phase3_report

Writes docs/ordi/phase3_resources.md and example results under docs/ordi/samples/. Every case runs in its own
process, as in the worker. The figures are measurements of one run on one machine: report them, never promise them.
"""
from __future__ import annotations

import datetime
import json
import os
import platform
import random
import subprocess
import sys
import time
from pathlib import Path

from ordi.datasets.synthetic import SAMPLES, sample

DOCS = Path(__file__).resolve().parents[2] / "docs" / "ordi"
SEED = 0
EXAMPLE_ROWS = 20                       # a prediction example keeps only this many input rows
ROUTE_SIZES = ((50, 6), (100, 10), (200, 20), (500, 60), (500, 100))         # stops, vehicles
PREDICT_SIZES = ((1500, 5), (10_000, 20), (50_000, 20), (50_000, 40))        # rows, features


def route_case(stops: int, vehicles: int) -> dict:
    rng = random.Random(f"route/{stops}/{vehicles}")
    place = lambda: {"lat": 10 + rng.uniform(-0.1, 0.1), "lon": 20 + rng.uniform(-0.1, 0.1)}  # noqa: E731
    rows = [{"type": "depot", "id": "hub", **place()}]
    for n in range(stops):
        row = {"type": "stop", "id": f"s{n}", "demand": rng.randint(1, 10), "service_time": 5, **place()}
        if n % 2:
            earliest = rng.randrange(0, 240, 15)
            row["window"] = [earliest, earliest + 240]
        rows.append(row)
    capacity = int(sum(r.get("demand", 0) for r in rows) * 1.4 / vehicles) + 1
    rows += [{"type": "vehicle", "id": f"v{k}", "capacity": capacity, "shift": [0, 600]} for k in range(vehicles)]
    return {"capability": "route", "params": {"speed_kmh": 30, "synthetic": True}, "dataset": rows}


def predict_case(count: int, features: int) -> dict:
    rng = random.Random(f"predict/{count}/{features}")
    start = datetime.date(2024, 1, 1)
    rows = []
    for i in range(count):
        row = {f"x{k}": round(rng.random(), 5) for k in range(features)}
        chance = 0.7 if (row["x0"] > 0.5) != (row["x1"] > 0.5) else 0.1
        row.update(id=str(i), date=(start + datetime.timedelta(days=i * 700 // count)).isoformat(),
                   hit=int(rng.random() < chance) if i < count - 100 else None)
        rows.append(row)
    return {"capability": "predict", "params": {"target": "hit", "time_field": "date", "synthetic": True},
            "dataset": rows}


def one(kind: str, a: str, b: str) -> None:
    """Child process: run one case and print what it cost."""
    import psutil

    if kind == "sample":
        made = sample(a, b, seed=SEED)
        industry = a
    else:
        made = (route_case if kind == "route" else predict_case)(int(a), int(b))
        industry = "benchmark"
    started = time.perf_counter()
    from ordi.core import registry

    __import__(f"ordi.capabilities.{made['capability']}.solve")
    if made["capability"] == "predict":
        __import__("xgboost")
    imported = time.perf_counter()
    job = {"id": f"sample-{a}-{b}-{SEED}", "capability": made["capability"], "industry": industry,
           "params": made["params"], "dataset": made["dataset"]}
    result = registry.run(job)
    done = time.perf_counter()
    info = psutil.Process().memory_info()
    outputs = result["outputs"]
    if made["capability"] == "route":
        note = (f"{outputs['totals']['stops_served']}/{outputs['totals']['stops_total']} served, ended by "
                f"{outputs['search']['stopped_by'].replace('_', ' ')}" if result["status"] == "succeeded"
                else result["method"]["solver_status"])
    else:
        note = f"returned {outputs.get('model_used', result['status'])}"
    kept = dict(job, dataset=job["dataset"][:EXAMPLE_ROWS]) if made["capability"] == "predict" else job
    example = {"label": "SYNTHETIC DEMO DATA", "job": kept, "result": result}
    if kept is not job:
        example["job_note"] = (f"Only the first {EXAMPLE_ROWS} of {len(job['dataset'])} input rows are shown. "
                               f"Rebuild the job with ordi.datasets.synthetic.sample('{a}', '{b}', seed={SEED}).")
    print("OUT=" + json.dumps({
        "capability": made["capability"], "rows": len(made["dataset"]), "status": result["status"], "note": note,
        "import_s": imported - started, "run_s": done - imported,
        "peak_mb": getattr(info, "peak_wset", info.rss) / 2**20, "true_peak": hasattr(info, "peak_wset"),
        "example": example if kind == "sample" else None}))


def measure(*case: str) -> dict:
    child = subprocess.run([sys.executable, "-m", "ordi.benchmarks.phase3_report", *case], capture_output=True,
                           text=True, encoding="utf-8", timeout=900, check=True)
    found = json.loads(next(x for x in child.stdout.splitlines() if x.startswith("OUT="))[4:])
    print(*case, f"{found['run_s']:.2f}s {found['peak_mb']:.0f}MB {found['note']}", flush=True)
    return found


def main() -> None:
    import importlib.metadata as md

    (DOCS / "samples").mkdir(parents=True, exist_ok=True)
    samples = []
    for industry, model in sorted(SAMPLES):
        if sample(industry, model, seed=SEED)["capability"] not in ("route", "predict"):
            continue
        found = measure("sample", industry, model)
        (DOCS / "samples" / f"{industry}__{model}.json").write_text(
            json.dumps(found["example"], indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        samples.append((industry, model, found))
    routes = [(s, v, measure("route", str(s), str(v))) for s, v in ROUTE_SIZES]
    predictions = [(n, f, measure("predict", str(n), str(f))) for n, f in PREDICT_SIZES]

    peak = "peak working set" if samples[0][2]["true_peak"] else "size at the end"
    versions = ", ".join(f"{p} {md.version(p)}" for p in ("ortools", "xgboost-cpu", "numpy", "scipy"))

    def cost(m: dict) -> str:
        return f"{m['import_s']:.2f} | {m['run_s']:.2f} | {m['peak_mb']:.0f} | {m['status']}: {m['note']} |"

    lines = [
        "# Phase 3 resources: route and predict (measured)", "",
        f"Generated by `python -m ordi.benchmarks.phase3_report` on {datetime.date.today()}: "
        f"{platform.system()} {platform.release()}, {os.cpu_count()} logical CPUs, Python "
        f"{platform.python_version()}; {versions}.", "",
        "**One run per case, on a development laptop with other programs running. Not Linux, not the worker "
        "instance, and not a promise.** All data is SYNTHETIC DEMO DATA; the results say nothing about real data.", "",
        f"One fresh process per case. `import` is loading the libraries, which the worker pays on every job; `run` "
        f"is the capability itself. Memory is the process {peak}.", "",
        "Worker defaults for comparison: 120 s per job, 768 MB per job, 2 jobs at once, 50,000 rows.", "",
        "## Industry samples", "",
        "| Industry | Model | Rows | Import s | Run s | Memory MB | Outcome |", "|---|---|---:|---:|---:|---:|---|",
        *[f"| {i} | {m} | {v['rows']} | {cost(v)}" for i, m, v in samples], "",
        "## Larger routing problems (default time limit 20 s)", "",
        "| Stops | Vehicles | Import s | Run s | Memory MB | Outcome |", "|---:|---:|---:|---:|---:|---|",
        *[f"| {s} | {v} | {cost(m)}" for s, v, m in routes], "",
        "A search ended by the time limit is feasible but not repeatable, and the result says so.", "",
        "## Larger training tables", "",
        "| Rows | Features | Import s | Run s | Memory MB | Outcome |", "|---:|---:|---:|---:|---:|---|",
        *[f"| {n} | {f} | {cost(m)}" for n, f, m in predictions], "",
        "A table of rows times feature columns above 2,000,000 is refused. Before that limit existed, 50,000 rows "
        "by 100 features was measured on this machine on 2026-11-26 at a 1004 MB peak, above the 768 MB job limit.",
        "",
        "## Not measured", "",
        "- The Linux worker image, and anything on Linux.",
        "- Two jobs running at once, and memory under a real queue.",
        "- Problems with many depots, very tight windows or many text categories.",
        "- The exact feasibility check at its largest permitted size.", ""]
    (DOCS / "phase3_resources.md").write_text("\n".join(lines), encoding="utf-8")


if __name__ == "__main__":
    one(*sys.argv[1:4]) if len(sys.argv) == 4 else main()
