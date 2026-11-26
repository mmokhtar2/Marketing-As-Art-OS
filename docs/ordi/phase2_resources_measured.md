# Phase 2 measured time and memory (generated)

Measured 2026-11-26 on Windows 10, 8 logical CPUs, Python 3.11.16: a development laptop with other programs running, not the worker instance.

One fresh process per sample. `import` is loading the libraries, which the worker pays on every job; `run` is the capability itself. Memory is the process peak working set.

| Industry | Model | Capability | Rows | Import s | Run s | Memory MB |
|---|---|---|---:|---:|---:|---:|
| ecommerce_retail | demand_forecast | forecast | 140 | 5.51 | 0.95 | 187 |
| energy_utilities | load_forecast | forecast | 504 | 6.21 | 3.74 | 187 |
| energy_utilities | outage_stress | simulate | 168 | 2.47 | 0.02 | 100 |
| financial_services | liquidity_stress | simulate | 36 | 2.36 | 0.02 | 100 |
| financial_services | revenue_forecast | forecast | 48 | 5.60 | 0.33 | 187 |
| healthcare_operations | admissions_forecast | forecast | 150 | 5.64 | 0.91 | 187 |
| healthcare_operations | surge_simulation | simulate | 90 | 2.15 | 0.02 | 99 |
| logistics_supply_chain | disruption_stress | simulate | 90 | 2.11 | 0.02 | 99 |
| logistics_supply_chain | shipment_forecast | forecast | 126 | 7.79 | 0.73 | 187 |
| marketing_advertising | campaign_simulation | simulate | 40 | 2.51 | 0.02 | 100 |
| marketing_advertising | leads_forecast | forecast | 104 | 5.12 | 0.43 | 186 |
