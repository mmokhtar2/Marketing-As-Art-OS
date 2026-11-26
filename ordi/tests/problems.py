"""Small problem builders shared by the Phase 1 tests. Not test cases."""
import random

from ordi.core import registry


def run(capability, params=None, dataset=None, industry="unit_test"):
    return registry.run({"id": "44444444-4444-4444-4444-444444444444", "capability": capability,
                         "industry": industry, "params": params or {}, "dataset": dataset or []})


def con(name, sense, rhs, field=None, coefficients=None, where=None):
    c = {"name": name, "sense": sense, "rhs": rhs}
    if field:
        c["field"] = field
    if coefficients is not None:
        c["coefficients"] = coefficients
    if where:
        c["where"] = where
    return c


def alloc(items, constraints, sense="maximize", field="value", **extra):
    return run("allocate", {"objective": {"sense": sense, "field": field}, "constraints": constraints, **extra},
               items)


def textbook_lp(**extra):
    """max 3x + 5y, x <= 4, 2y <= 12, 3x + 2y <= 18: optimum 36 at (2, 6); duals 0, 1.5, 1."""
    items = [{"id": "x", "value": 3}, {"id": "y", "value": 5}]
    return items, [con("plant1", "<=", 4, coefficients={"x": 1}),
                   con("plant2", "<=", 12, coefficients={"y": 2}),
                   con("plant3", "<=", 18, coefficients={"x": 3, "y": 2})]


def hard_knapsack(n=400, k=40, seed=3):
    """A multi-dimensional knapsack that a MIP solver cannot close in a second."""
    rng = random.Random(seed)
    weights = [[rng.randint(1, 1000) for _ in range(n)] for _ in range(k)]
    items = [{"id": f"i{i}", "type": "binary",
              "value": sum(weights[j][i] for j in range(k)) + rng.randint(1, 100),
              **{f"w{j}": weights[j][i] for j in range(k)}} for i in range(n)]
    return items, [con(f"cap{j}", "<=", sum(weights[j]) // 2, field=f"w{j}") for j in range(k)]


def resource(rid, **extra):
    return {"type": "resource", "id": rid, **extra}


def shift(sid, start=None, end=None, required=1, **extra):
    row = {"type": "shift", "id": sid, "required": required, **extra}
    if start is not None:
        row.update(start=start, end=end)
    return row


def task(tid, duration, **extra):
    return {"type": "task", "id": tid, "duration": duration, **extra}


def roster(rows, **params):
    return run("schedule", {"problem": "rostering", **params}, rows)


def intervals(rows, **params):
    return run("schedule", {"problem": "intervals", **params}, rows)


def hard_job_shop(tasks=60, machines=6, seed=5):
    rng = random.Random(seed)
    rows = [resource(f"m{m}") for m in range(machines)]
    rows += [task(f"t{i}", rng.randint(7, 97)) for i in range(tasks)]
    return rows, {"horizon": 100_000, "objective": {"makespan_weight": 1}}
