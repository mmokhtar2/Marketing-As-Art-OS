# Phase 2 backtests and interval coverage (SYNTHETIC DEMO DATA)

`python -m ordi.benchmarks.forecast_report`, seed 0. Measured 2026-11-26 on Windows 10, 8 logical CPUs, Python 3.11.16: a development laptop with other programs running, not the worker instance.

Rolling origin, non-overlapping windows. MASE below 1 means a smaller error than the in-sample seasonal naive forecast. `observed` is the share of outcomes inside the interval; compare it with the nominal level. Few points per row, so observed coverage is rough.

**These describe generated series. They say nothing about accuracy on real data.**

## ecommerce_retail / demand_forecast

140 observations, daily, season 7, horizon 14; 5 windows of 14. Returned model: **auto_ets**. Chronos-2: unavailable (the model packages are not installed (torch)).

| Model | MASE | sMAPE % | MAE | Level | Nominal | Observed | Points |
|---|---:|---:|---:|---:|---:|---:|---:|
| seasonal_naive | 0.758 | 4.11 | 11.23 | 80 | 0.80 | 0.93 | 70 |
| seasonal_naive | 0.758 | 4.11 | 11.23 | 95 | 0.95 | 0.99 | 70 |
| auto_ets | 0.699 | 3.69 | 10.27 | 80 | 0.80 | 0.83 | 70 |
| auto_ets | 0.699 | 3.69 | 10.27 | 95 | 0.95 | 0.94 | 70 |

## energy_utilities / load_forecast

504 observations, hourly, season 24, horizon 24; 5 windows of 24. Returned model: **auto_ets**. Chronos-2: unavailable (the model packages are not installed (torch)).

| Model | MASE | sMAPE % | MAE | Level | Nominal | Observed | Points |
|---|---:|---:|---:|---:|---:|---:|---:|
| seasonal_naive | 1.025 | 1.76 | 14.24 | 80 | 0.80 | 0.78 | 120 |
| seasonal_naive | 1.025 | 1.76 | 14.24 | 95 | 0.95 | 0.96 | 120 |
| auto_ets | 0.800 | 1.34 | 11.11 | 80 | 0.80 | 0.82 | 120 |
| auto_ets | 0.800 | 1.34 | 11.11 | 95 | 0.95 | 0.91 | 120 |

## financial_services / revenue_forecast

48 observations, monthly, season 12, horizon 6; 4 windows of 6. Returned model: **seasonal_naive**. Chronos-2: unavailable (the model packages are not installed (torch)).

| Model | MASE | sMAPE % | MAE | Level | Nominal | Observed | Points |
|---|---:|---:|---:|---:|---:|---:|---:|
| seasonal_naive | 0.975 | 5.05 | 64.78 | 80 | 0.80 | 0.75 | 24 |
| seasonal_naive | 0.975 | 5.05 | 64.78 | 95 | 0.95 | 1.00 | 24 |
| auto_ets | 1.548 | 8.04 | 110.37 | 80 | 0.80 | 0.75 | 24 |
| auto_ets | 1.548 | 8.04 | 110.37 | 95 | 0.95 | 0.88 | 24 |

## healthcare_operations / admissions_forecast

150 observations, daily, season 7, horizon 14; 5 windows of 14. Returned model: **auto_ets**. Chronos-2: unavailable (the model packages are not installed (torch)).

| Model | MASE | sMAPE % | MAE | Level | Nominal | Observed | Points |
|---|---:|---:|---:|---:|---:|---:|---:|
| seasonal_naive | 0.883 | 8.41 | 3.93 | 80 | 0.80 | 0.90 | 70 |
| seasonal_naive | 0.883 | 8.41 | 3.93 | 95 | 0.95 | 0.99 | 70 |
| auto_ets | 0.617 | 5.91 | 2.75 | 80 | 0.80 | 0.81 | 70 |
| auto_ets | 0.617 | 5.91 | 2.75 | 95 | 0.95 | 0.94 | 70 |

## logistics_supply_chain / shipment_forecast

126 observations, daily, season 7, horizon 14; 5 windows of 14. Returned model: **auto_ets**. Chronos-2: unavailable (the model packages are not installed (torch)).

| Model | MASE | sMAPE % | MAE | Level | Nominal | Observed | Points |
|---|---:|---:|---:|---:|---:|---:|---:|
| seasonal_naive | 0.828 | 5.24 | 20.89 | 80 | 0.80 | 0.93 | 70 |
| seasonal_naive | 0.828 | 5.24 | 20.89 | 95 | 0.95 | 1.00 | 70 |
| auto_ets | 0.613 | 3.79 | 15.44 | 80 | 0.80 | 0.83 | 70 |
| auto_ets | 0.613 | 3.79 | 15.44 | 95 | 0.95 | 0.96 | 70 |

## marketing_advertising / leads_forecast

104 observations, weekly, season 4, horizon 8; 5 windows of 8. Returned model: **auto_ets**. Chronos-2: unavailable (the model packages are not installed (torch)).

| Model | MASE | sMAPE % | MAE | Level | Nominal | Observed | Points |
|---|---:|---:|---:|---:|---:|---:|---:|
| seasonal_naive | 0.881 | 4.52 | 21.50 | 80 | 0.80 | 0.90 | 40 |
| seasonal_naive | 0.881 | 4.52 | 21.50 | 95 | 0.95 | 0.97 | 40 |
| auto_ets | 0.694 | 3.51 | 16.96 | 80 | 0.80 | 0.88 | 40 |
| auto_ets | 0.694 | 3.51 | 16.96 | 95 | 0.95 | 1.00 | 40 |
