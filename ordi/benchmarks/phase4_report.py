"""Measure the causal capability: interval coverage, how often each claim is made, time and memory.

    python -m ordi.benchmarks.phase4_report

Writes docs/ordi/phase4_coverage.md, docs/ordi/phase4_resources.md and example results under docs/ordi/samples/.
Everything is measured on generated data with a known effect: it says how the method behaves when its assumptions
hold or are broken in these particular ways, and nothing about any real data set.
"""
from __future__ import annotations

import datetime
import json
import math
import os
import platform
import random
import subprocess
import sys
import time
from pathlib import Path

from ordi.datasets.synthetic import PLANTED, sample

DOCS = Path(__file__).resolve().parents[2] / "docs" / "ordi"
SEED = 0
EXAMPLE_ROWS = 20
COVERAGE_SEEDS = 1000
CLAIM_SEEDS = 100
ROWS = 1000
# rows, covariates; each covariate here is two model inputs, so the last three are at or near the size limit
SIZES = ((1500, 2), (10_000, 10), (10_000, 30), (30_000, 20), (50_000, 12))


def table(seed: int, rows: int = ROWS, effect: float = 2.0, kind: str = "plain") -> list[dict]:
    """x1 raises both the chance of treatment and the outcome."""
    rng = random.Random(f"{kind}/{effect}/{seed}")
    out = []
    for i in range(rows):
        a, b, hidden = rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1)
        score = a + 0.3 * b
        if kind == "hidden factor":
            score += 0.8 * hidden
        if kind == "product of covariates":
            score = 1.2 * a * b
        t = int(rng.random() < 1 / (1 + math.exp(-score)))
        own = effect + (b if kind == "effect varies" else 0)
        y = own * t + 3 * a + b + rng.gauss(0, 1)
        if kind == "hidden factor":
            y += 1.5 * hidden
        if kind == "product of covariates":
            y += 2 * a * b
        out.append({"id": f"u{i}", "x1": a, "x2": b, "t": t, "y": y})
    return out


PARAMS = {"treatment": "t", "outcome": "y", "covariates": ["x1", "x2"]}


def coverage(kind: str) -> dict:
    from ordi.capabilities.causal import estimate, inputs
    from ordi.core.schema import JobContext

    inside, errors, widths = 0, [], []
    for seed in range(COVERAGE_SEEDS):
        context = JobContext(job_id="c", capability="causal", industry="benchmark", params=PARAMS,
                             dataset=table(seed, kind=kind))
        data = inputs.parse(context).table
        design = inputs.encode(data)
        found = estimate.run(design.matrix, data.t, data.y, data.binary, seed=0)
        inside += found.low <= 2.0 <= found.high
        errors.append(found.value - 2.0)
        widths.append(found.high - found.low)
    return {"kind": kind, "rate": inside / COVERAGE_SEEDS, "bias": sum(errors) / len(errors),
            "width": sum(widths) / len(widths)}


def claims(kind: str, effect: float) -> dict:
    """How often the whole pipeline ends in each claim."""
    from ordi.core import registry

    counts = {"causal": 0, "associational": 0, "refused": 0}
    covered = 0
    for seed in range(CLAIM_SEEDS):
        result = registry.run({"id": "b", "capability": "causal", "industry": "benchmark", "params": PARAMS,
                               "dataset": table(10_000 + seed, effect=effect, kind=kind)})
        outputs = result["outputs"]
        counts[outputs["claim"] if outputs else "refused"] += 1
        if outputs and outputs["claim"] == "causal":
            covered += outputs["interval"]["low"] <= effect <= outputs["interval"]["high"]
    return {"kind": kind, "effect": effect, "covered": covered, **counts}


def big_case(rows: int, covariates: int) -> dict:
    rng = random.Random(f"size/{rows}/{covariates}")
    data = []
    for i in range(rows):
        x = {f"x{k}": round(rng.gauss(0, 1), 5) for k in range(covariates)}
        t = int(rng.random() < 1 / (1 + math.exp(-x["x0"])))
        data.append({"id": str(i), **x, "t": t, "y": round(2 * t + 3 * x["x0"] + rng.gauss(0, 1), 5)})
    return {"capability": "causal", "dataset": data,
            "params": {"treatment": "t", "outcome": "y", "covariates": [f"x{k}" for k in range(covariates)],
                       "synthetic": True}}


def one(kind: str, a: str, b: str) -> None:
    """Child process: run one case and print what it cost."""
    import psutil

    if kind == "sample":
        made, industry = sample(a, b, seed=SEED), a
    else:
        made, industry = big_case(int(a), int(b)), "benchmark"
    started = time.perf_counter()
    from ordi.core import registry

    for module in ("solve", "estimate", "refute"):
        __import__(f"ordi.capabilities.causal.{module}")
    imported = time.perf_counter()
    job = {"id": f"sample-{a}-{b}-{SEED}", "capability": "causal", "industry": industry, "params": made["params"],
           "dataset": made["dataset"]}
    result = registry.run(job)
    done = time.perf_counter()
    info = psutil.Process().memory_info()
    outputs = result["outputs"]
    example = None
    if kind == "sample":
        kept = dict(job, dataset=job["dataset"][:EXAMPLE_ROWS])
        example = {"label": made["label"], "job": kept, "result": result, "planted_effect": PLANTED[(a, b)],
                   "job_note": (f"Only the first {EXAMPLE_ROWS} of {len(job['dataset'])} input rows are shown. "
                                f"Rebuild with ordi.datasets.synthetic.sample('{a}', '{b}', seed={SEED}).")}
    loaded = [n for n in ("torch", "lightgbm", "shap", "xgboost") if n in sys.modules]
    print("OUT=" + json.dumps({
        "rows": len(made["dataset"]), "import_s": imported - started, "run_s": done - imported,
        "peak_mb": getattr(info, "peak_wset", info.rss) / 2**20, "true_peak": hasattr(info, "peak_wset"),
        "claim": outputs.get("claim", result["status"]), "estimate": outputs.get("estimate"),
        "interval": outputs.get("interval"), "also_loaded": loaded, "example": example}))


def measure(*case: str) -> dict:
    child = subprocess.run([sys.executable, "-m", "ordi.benchmarks.phase4_report", *case], capture_output=True,
                           text=True, encoding="utf-8", timeout=900, check=True)
    found = json.loads(next(x for x in child.stdout.splitlines() if x.startswith("OUT="))[4:])
    print(*case, f"{found['run_s']:.2f}s {found['peak_mb']:.0f}MB {found['claim']}", flush=True)
    return found


def main(only: str = "") -> None:
    """`only="resources"` skips the coverage study, which takes far longer."""
    import importlib.metadata as md

    (DOCS / "samples").mkdir(parents=True, exist_ok=True)
    samples = []
    for industry, model in sorted(PLANTED):
        found = measure("sample", industry, model)
        (DOCS / "samples" / f"{industry}__{model}.json").write_text(
            json.dumps(found["example"], indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
        samples.append((industry, model, found))
    sizes = [(n, k, measure("size", str(n), str(k))) for n, k in SIZES]

    machine = (f"{platform.system()} {platform.release()}, {os.cpu_count()} logical CPUs, Python "
               f"{platform.python_version()}")
    versions = ", ".join(f"{p} {md.version(p)}" for p in ("dowhy", "econml", "scikit-learn", "numpy", "scipy"))
    peak = "peak working set" if samples[0][2]["true_peak"] else "size at the end"
    lines = [
        "# Phase 4 resources: causal (measured)", "",
        f"Generated by `python -m ordi.benchmarks.phase4_report` on {datetime.date.today()}: {machine}; {versions}.", "",
        "**One run per case, on a development laptop with other programs running. Not Linux, not the worker "
        "instance, and not a promise.** All data is SYNTHETIC DEMO DATA.", "",
        f"One fresh process per case, with compiled Python files present. `import` is loading the libraries, which "
        f"the worker pays on every job; `run` is the estimate and the 60 refutation runs. Memory is the process {peak}.",
        "", "Worker defaults for comparison: 120 s per job, 768 MB per job, 2 jobs at once, 50,000 rows.", "",
        "| Case | Rows | Import s | Run s | Memory MB | Claim |", "|---|---:|---:|---:|---:|---|",
        *[f"| {i} / {m} | {v['rows']} | {v['import_s']:.2f} | {v['run_s']:.2f} | {v['peak_mb']:.0f} | "
          f"{v['claim']} |" for i, m, v in samples],
        *[f"| {n} rows, {k} covariates | {n} | {v['import_s']:.2f} | {v['run_s']:.2f} | {v['peak_mb']:.0f} | "
          f"{v['claim']} |" for n, k, v in sizes], "",
        f"Also loaded into the job process, of torch, lightgbm, shap and xgboost: "
        f"{sorted({x for *_, v in samples for x in v['also_loaded']}) or 'none'}.", "",
        "## Pack samples against the planted effect", "",
        "| Sample | Planted | Estimate | 95% interval |", "|---|---:|---:|---|",
        *[f"| {i} / {m} | {PLANTED[(i, m)]:g} | {v['estimate']:.4g} | {v['interval']['low']:.4g} to "
          f"{v['interval']['high']:.4g} |" for i, m, v in samples], "",
        "Jobs above 50,000 rows, or rows times model inputs (covariates, their squares, one per extra text value) "
        "above 1,200,000, are refused. Measured beyond that limit on this machine on 2026-11-26: 50,000 rows with 30 "
        "covariates (3,000,000) ran 85 s at a 770 MB peak, above the 768 MB job limit.", "",
        "DoWhy's default identification searches subsets of the covariates: it took 27 s at 20 model inputs and made "
        "a 10,000 row, 30 covariate job run 198 s. Adjusting for all covariates directly removed that cost.", "",
        "## Not measured", "", "- The Linux worker image, and anything on Linux.",
        "- Two jobs running at once, and memory under a real queue.", "- Text covariates with many values.", ""]
    (DOCS / "phase4_resources.md").write_text("\n".join(lines), encoding="utf-8")

    if only == "resources":
        return
    covered = []
    for kind in ("plain", "effect varies", "product of covariates", "hidden factor"):
        covered.append(coverage(kind))
        print("coverage", covered[-1], flush=True)
    outcomes = []
    for kind, effect in (("plain", 0.0), ("plain", 0.15), ("plain", 0.3), ("plain", 2.0), ("hidden factor", 2.0)):
        outcomes.append(claims(kind, effect))
        print("claims", outcomes[-1], flush=True)
    names = {"plain": "assumptions hold, one effect for everyone",
             "effect varies": "assumptions hold, effect differs between rows",
             "product of covariates": "BROKEN: treatment and outcome depend on x1 times x2, outside the models",
             "hidden factor": "BROKEN: a factor linked to both is not in the data"}
    report = [
        "# Phase 4 coverage and claims: causal (measured, synthetic data)", "",
        f"Generated by `python -m ordi.benchmarks.phase4_report` on {datetime.date.today()}: {machine}; {versions}.", "",
        "## Does the 95% interval contain the true effect?", "",
        f"{COVERAGE_SEEDS} generated tables of {ROWS} rows per line, true effect 2, doubly robust learner.", "",
        "| Data | Contained | Mean error | Mean interval width |", "|---|---:|---:|---:|",
        *[f"| {names[c['kind']]} | {c['rate']:.1%} | {c['bias']:+.3f} | {c['width']:.3f} |" for c in covered], "",
        "## What the whole pipeline claims", "",
        f"{CLAIM_SEEDS} tables of {ROWS} rows per line, gate and all refutations. `contains` counts the causal claims "
        "whose interval holds the true effect.", "",
        "| Data | True effect | Causal | Associational | Refused | Causal claims that contain it |",
        "|---|---:|---:|---:|---:|---:|",
        *[f"| {names[o['kind']]} | {o['effect']:g} | {o['causal']} | {o['associational']} | {o['refused']} | "
          f"{o['covered']} |" for o in outcomes], "",
        "## How to read this", "",
        "- The refutations screen out estimates that cannot be told apart from noise. **They do not detect a factor "
        "that is missing from the data, or a shape the models cannot express.** The BROKEN lines show what happens.",
        "- A causal label therefore always rests on the stated assumptions, which no figure here can test.", ""]
    (DOCS / "phase4_coverage.md").write_text("\n".join(report), encoding="utf-8")


if __name__ == "__main__":
    one(*sys.argv[1:4]) if len(sys.argv) == 4 else main(*sys.argv[1:2])
