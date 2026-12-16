"""Write every stored demo result: all decision models to ordi/fixtures/samples/ and the refusals to ordi/fixtures/refusals/.

    python -m ordi.benchmarks.demo_samples                          # everything
    python -m ordi.benchmarks.demo_samples insurance                # one industry
    python -m ordi.benchmarks.demo_samples insurance claim_triage   # one model

Each result is made by the seeded generator and the real engine, in its own process with one maths-library thread, as
a worker job is. Allocations, schedules and routes also get their comparison (ordi.core.compare), which solves them
again under the simple rule, the three stances and the changed inputs. All data is SYNTHETIC DEMO DATA.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import time

from ordi.benchmarks.wave_b_samples import SAMPLES as DIRECTORY, SEED, write
from ordi.datasets.synthetic import REFUSALS, SAMPLES, refusal
from ordi.worker.main import THREAD_SETTINGS

REFUSAL_DIRECTORY = DIRECTORY.parent / "refusals"


def build_refusal(industry: str, model: str) -> dict:
    from ordi.core import registry

    made = refusal(industry, model, seed=SEED)
    job = {"id": f"refusal-{industry}-{model}-{SEED}", "capability": made["capability"], "industry": industry,
           "params": made["params"], "dataset": made["dataset"]}
    result = registry.run(job)
    return {"label": made["label"], "job": dict(job, dataset=job["dataset"][:20]), "result": result,
            "job_note": (f"Only the first {min(20, len(job['dataset']))} of {len(job['dataset'])} input rows are shown. "
                         f"Rebuild the job with ordi.datasets.synthetic.refusal('{industry}', '{model}', "
                         f"seed={SEED}).")}


def write_refusal(industry: str, model: str) -> None:
    example = build_refusal(industry, model)
    if example["result"]["status"] != "insufficient_data":
        raise SystemExit(f"{industry} {model} was not refused: {example['result']['status']}")
    REFUSAL_DIRECTORY.mkdir(parents=True, exist_ok=True)
    (REFUSAL_DIRECTORY / f"{industry}__{model}.json").write_text(
        json.dumps(example, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(industry, model, "refused", flush=True)


def main(arguments: list[str]) -> None:
    wanted = [key for key in sorted(SAMPLES) if not arguments or tuple(arguments) in (key, key[:1])]
    refused = [key for key in sorted(REFUSALS) if not arguments or tuple(arguments) in (key, key[:1])]
    if not wanted:
        raise SystemExit(f"no sample named {' '.join(arguments)}")
    env = {**os.environ, **{name: "1" for name in THREAD_SETTINGS}}
    for kind, keys in (("--one", wanted), ("--refusal", refused)):
        for industry, model in keys:
            began = time.monotonic()
            subprocess.run([sys.executable, "-m", "ordi.benchmarks.demo_samples", kind, industry, model], env=env,
                           timeout=1800, check=True)
            print(f"  {time.monotonic() - began:.1f} s", flush=True)


if __name__ == "__main__":
    if sys.argv[1:2] == ["--one"]:
        write(*sys.argv[2:4])
    elif sys.argv[1:2] == ["--refusal"]:
        write_refusal(*sys.argv[2:4])
    else:
        main(sys.argv[1:])
