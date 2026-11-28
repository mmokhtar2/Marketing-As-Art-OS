"""Write the stored results of the Wave B demo pages to docs/ordi/samples/.

    python -m ordi.benchmarks.wave_b_samples [industry ...]

One result per capability that the industry's row in plan section 6 lists, made by the seeded generator and the real
engine, with its comparison where it is an optimisation. ordi.benchmarks.demo_samples writes every stored sample. Each runs in its own process with one maths-library thread, as a worker job does. Chronos-2 appears only if
it is installed with its files present; nothing is downloaded. All data is SYNTHETIC DEMO DATA.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

from ordi.datasets.synthetic import PLANTED, sample
from ordi.worker.main import THREAD_SETTINGS

SAMPLES = Path(__file__).resolve().parents[2] / "docs" / "ordi" / "samples"
SEED = 0
EXAMPLE_ROWS = 20          # prediction and treatment examples keep only this many input rows

# Industry -> the models shown, in the order of its plan row.
WAVE_B: dict[str, tuple[str, ...]] = {
    "insurance": ("claims_forecast", "adjuster_roster", "claim_triage"),
    "saas_technology": ("arr_forecast", "success_capacity", "success_review"),
    "manufacturing": ("production_schedule", "product_mix", "downtime_stress"),
    "healthcare_operations": ("admissions_forecast", "nurse_roster", "surge_simulation"),
    "energy_utilities": ("load_forecast", "crew_schedule", "outage_stress"),
    "real_estate": ("occupancy_forecast", "maintenance_budget", "maintenance_teams"),
    "marketing_advertising": ("leads_forecast", "media_mix", "outreach_response"),
}


def build(industry: str, model: str) -> dict:
    """The stored example of one decision model: label, job and result."""
    from ordi.core import compare, registry, whatif

    made = sample(industry, model, seed=SEED)
    job = {"id": f"sample-{industry}-{model}-{SEED}", "capability": made["capability"], "industry": industry,
           "params": made["params"], "dataset": made["dataset"]}
    result = compare.attach(job, registry.run(job))       # a comparison only for allocate, schedule and route
    example = {"label": made["label"], "job": job, "result": result}
    grid = whatif.build(job, result)       # the What-If runs, for the one model of the pack that has a grid
    if grid:
        example["what_if"] = grid
    if made["capability"] in ("predict", "causal"):
        example["job"] = dict(job, dataset=job["dataset"][:EXAMPLE_ROWS])
        example["job_note"] = (f"Only the first {EXAMPLE_ROWS} of {len(job['dataset'])} input rows are shown. "
                               f"Rebuild the job with ordi.datasets.synthetic.sample('{industry}', '{model}', "
                               f"seed={SEED}).")
    if made["capability"] == "causal":
        example["planted_effect"] = PLANTED[(industry, model)]
    return example


def write(industry: str, model: str) -> None:
    example = build(industry, model)
    SAMPLES.mkdir(parents=True, exist_ok=True)
    (SAMPLES / f"{industry}__{model}.json").write_text(
        json.dumps(example, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    result = example["result"]
    print(industry, model, result["capability"], result["status"], result["method"]["solver_status"],
          f"fallback={result['fallback_used']}", result["outputs"].get("claim", ""), flush=True)


def main(industries: list[str]) -> None:
    unknown = sorted(set(industries) - set(WAVE_B))
    if unknown:
        raise SystemExit(f"not a wave B industry: {', '.join(unknown)}")
    env = {**os.environ, **{name: "1" for name in THREAD_SETTINGS}}
    for industry in industries or list(WAVE_B):
        for model in WAVE_B[industry]:
            subprocess.run([sys.executable, "-m", "ordi.benchmarks.wave_b_samples", "--one", industry, model],
                           env=env, timeout=900, check=True)


if __name__ == "__main__":
    write(*sys.argv[2:4]) if sys.argv[1:2] == ["--one"] else main(sys.argv[1:])
