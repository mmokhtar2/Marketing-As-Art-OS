"""The capabilities the worker can run.

Backend/app/api/ordi.py keeps its own list of names, because the web service does not import this package;
ordi/tests/test_api.py fails if the two differ.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Callable

from ordi.capabilities import allocate, causal, forecast, hello, predict, route, schedule, simulate
from ordi.core.schema import JobContext, ResultContract


class UnknownCapability(ValueError):
    pass


@dataclass(frozen=True)
class Capability:
    name: str
    version: str
    run: Callable[[JobContext], ResultContract]


REGISTRY: dict[str, Capability] = {
    c.name: c for c in (
        Capability("hello", hello.VERSION, hello.run),
        Capability("allocate", allocate.VERSION, allocate.run),
        Capability("schedule", schedule.VERSION, schedule.run),
        Capability("forecast", forecast.VERSION, forecast.run),
        Capability("simulate", simulate.VERSION, simulate.run),
        Capability("route", route.VERSION, route.run),
        Capability("predict", predict.VERSION, predict.run),
        Capability("causal", causal.VERSION, causal.run),
    )
}


def names() -> list[str]:
    return sorted(REGISTRY)


def run(job: dict[str, Any]) -> dict[str, Any]:
    """Run one `ordi_jobs` row and return its validated result as plain JSON values."""
    capability = REGISTRY.get(job["capability"])
    if capability is None:
        raise UnknownCapability(f"no capability named {job['capability']!r}")
    context = JobContext(job_id=str(job["id"]), capability=capability.name, industry=job["industry"],
                         params=job.get("params") or {}, dataset=job.get("dataset") or [])
    # Validate again from plain values: the contract holds however the capability built its object.
    result = ResultContract.model_validate(capability.run(context).model_dump())
    for field in ("job_id", "capability", "industry"):
        if getattr(result, field) != getattr(context, field):
            raise ValueError(f"result {field} does not match the job")
    return result.model_dump(mode="json")
