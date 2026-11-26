# Phase 1 solve times (SYNTHETIC DEMO DATA)

Measured 2026-11-26 with `python -m ordi.benchmarks.solve_times --runs 20`: one process, one solver thread, seeds 0 to 19.
Machine: Windows 10, 8 logical CPUs, Python 3.11.16. A development laptop with other programs running, not the worker instance.

Time is one full capability run: model, solve, constraint check and explanation. Library import is excluded; the worker pays it once per job.

| Industry | Model | Capability | Rows | p50 s | p95 s | max s | Outcomes |
|---|---|---|---:|---:|---:|---:|---|
| ecommerce_retail | stock_budget | allocate | 18 | 0.029 | 0.064 | 0.092 | succeeded / optimal: 20 |
| financial_services | capital_budget | allocate | 18 | 0.026 | 0.035 | 0.046 | succeeded / optimal: 20 |
| financial_services | portfolio | allocate | 8 | 0.016 | 0.018 | 0.024 | succeeded / optimal: 20 |
| healthcare_operations | nurse_roster | schedule | 31 | 0.078 | 0.109 | 0.182 | succeeded / optimal: 20 |
| logistics_supply_chain | delivery_jobs | schedule | 20 | 0.026 | 0.053 | 0.127 | succeeded / optimal: 20 |
| marketing_advertising | media_mix | allocate | 8 | 0.010 | 0.012 | 0.014 | succeeded / optimal: 20 |

These are observations, not a performance promise. A `time_limit_feasible` or `feasible_time_limit` outcome means the search stopped at its budget without proving optimality, so its time reflects the configured limit.
