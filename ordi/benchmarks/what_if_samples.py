"""Solve the What-If grid of each industry and store it under the sample's `what_if` block.

    python -m ordi.benchmarks.what_if_samples                       # every industry that is not already complete
    python -m ordi.benchmarks.what_if_samples insurance             # chosen industries
    python -m ordi.benchmarks.what_if_samples --force insurance     # solve again even if complete
    python -m ordi.benchmarks.what_if_samples --verify              # solve again, compare, write nothing

Each industry runs in its own process with one maths-library thread, as a worker job does, and its sample is written
as soon as it finishes, so an interrupted run continues where it stopped. An industry is complete when its stored
block was made from the pack's present grid and the sample's present inputs. The stored result is not touched.
Solve times, which differ from run to run, go to ordi/fixtures/phase5e_whatif_runs.json and not into the samples.
All data is SYNTHETIC DEMO DATA.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import time
from collections import Counter
from pathlib import Path
from typing import Optional

from ordi.benchmarks.wave_b_samples import SAMPLES
from ordi.core import packs, whatif, whatif_contract
from ordi.worker.main import THREAD_SETTINGS

RUNS = SAMPLES.parent / "phase5e_whatif_runs.json"


def sample_path(industry: str) -> Path:
    return SAMPLES / f"{industry}__{packs.load(industry).what_if.model}.json"


def configured() -> list[str]:
    return [name for name in packs.names() if packs.load(name).what_if]


def complete(industry: str) -> bool:
    stored = json.loads(sample_path(industry).read_text(encoding="utf-8"))
    block = stored.get("what_if")
    if not block or block.get("config_hash") != whatif.config_hash(packs.load(industry).what_if, stored["job"]):
        return False
    try:
        whatif_contract.WhatIfBlock.model_validate(block)
    except ValueError:
        return False
    return True


def _write(path: Path, value: dict) -> None:
    """Whole or not at all: a half-written file never takes the place of a stored one."""
    part = path.with_name(path.name + ".part")
    part.write_text(json.dumps(value, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    os.replace(part, path)


def one(industry: str, verify: bool) -> None:
    path = sample_path(industry)
    stored = json.loads(path.read_text(encoding="utf-8"))
    times: list[float] = []
    began = last = time.monotonic()

    def timed(index: int, status: str) -> None:
        nonlocal last
        now = time.monotonic()
        times.append(round(now - last, 3))
        last = now

    block = whatif.build(stored["job"], stored["result"], on_run=timed)
    seconds = round(time.monotonic() - began, 1)
    if verify:
        if block != stored.get("what_if"):
            raise SystemExit(f"{industry}: solving again gave a different block")
        print(f"{industry}: solved again in {seconds} s, identical to the stored block", flush=True)
        return
    _write(path, {**stored, "what_if": block})
    record = json.loads(RUNS.read_text(encoding="utf-8")) if RUNS.exists() else {}
    statuses = Counter(p["status"] for p in block["points"])
    capital = block["capital_decision"]
    record[industry] = {"model": block["model"], "capability": block["capability"], "grid_solves": block["solves"],
                        "capital_decision_solves": len(capital["runs"]) if capital else 0,
                        "statuses": dict(sorted(statuses.items())),
                        "solver_statuses": dict(sorted(Counter(str(p["solver_status"])
                                                              for p in block["points"]).items())),
                        "seconds_total": seconds, "seconds_per_grid_run": times}
    _write(RUNS, dict(sorted(record.items())))
    print(f"{industry}: {block['solves']} runs {dict(statuses)} in {seconds} s", flush=True)


def main(arguments: list[str], only: Optional[list[str]] = None) -> None:
    flags = {a for a in arguments if a.startswith("--")}
    chosen = [a for a in arguments if not a.startswith("--")] or configured()
    unknown = sorted(set(chosen) - set(configured()))
    if unknown or flags - {"--force", "--verify"}:
        raise SystemExit(f"unknown: {', '.join(unknown + sorted(flags - {'--force', '--verify'}))}")
    env = {**os.environ, **{name: "1" for name in THREAD_SETTINGS}}
    for industry in chosen:
        if not flags and complete(industry):
            print(f"{industry}: already complete", flush=True)
            continue
        command = [sys.executable, "-m", "ordi.benchmarks.what_if_samples", "--one", industry]
        subprocess.run(command + (["verify"] if "--verify" in flags else []), env=env, timeout=3600, check=True)


if __name__ == "__main__":
    if sys.argv[1:2] == ["--one"]:
        one(sys.argv[2], sys.argv[3:4] == ["verify"])
    else:
        main(sys.argv[1:])
