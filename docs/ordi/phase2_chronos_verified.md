# Chronos-2 in the worker image: **UNVERIFIED**

The file name was set in advance. **The model has still never been loaded or run.** No figure here describes it
forecasting.

## The build, 2026-11-26

`docker build -f ordi/worker/Dockerfile.chronos -t ordi-worker:chronos-verify .` on Docker Desktop 29.9.3
(linux/amd64), Windows laptop, 15.7 GB RAM.

| Step | State | Measured |
|---|---|---|
| Resolve and install `requirements-chronos.txt` | succeeded | 1583.6 s, 101 packages |
| torch | `2.15.0+cpu`, from the CPU-only index | wheel 209.5 MB; no line of the build log mentions nvidia, cuda, cublas or triton |
| Download `amazon/chronos-2` at revision `29ec3766d36d6f73f0696f85560a422f50e8498c` | succeeded | 584.5 s, 4 files |
| Export the image | succeeded | layers 254.1 s |
| Unpack the image | **interrupted** | Claude Code stopped the build: the system was critically low on memory |

Installed: chronos-forecasting 2.3.2, transformers 5.24.1, accelerate 1.16.0, einops 0.8.2, huggingface-hub 2.5.0,
numpy 2.4.6, scipy 1.15.3, xgboost-cpu 3.2.0, dowhy 0.14, econml 0.17.1.

Docker listed the image afterwards at 1.24 GB (not checked after unpacking). Free memory on the machine was then
between 0.6 and 1.0 GB. The build was not restarted and no container was started from the image. The image and the
build cache from this build were then removed.

## Not verified

| Question | Answer |
|---|---|
| Does torch import and the model load in the image? | UNVERIFIED |
| Memory and time of a forecast job with Chronos-2 | UNVERIFIED, no number exists |
| Does it fit the default 768 MB and 120 s per job? | UNVERIFIED |
| Does the backtest gate accept or reject it against the seasonal baseline? | UNVERIFIED |
| Is `fallback_used` right when the model is present? | UNVERIFIED with the real model; tested only with a stand-in |

## Measured: the path without the model

Image `ordi-worker:p4` (no torch) with the repository's `ordi/worker`, real worker loop, 1 CPU, 2 GB, default limits.

| Job | Rows | Status | Seconds | Job peak, MB | Model returned | `fallback_used` | `chronos.status` |
|---|---:|---|---:|---:|---|---|---|
| ecommerce_retail/demand_forecast | 140 | succeeded | 8.5 | 273 | auto_ets | true | unavailable |
| financial_services/revenue_forecast | 48 | succeeded | 7.5 | 274 | seasonal_naive | true | unavailable |
| healthcare_operations/admissions_forecast | 150 | succeeded | 8.7 | 274 | auto_ets | true | unavailable |
| logistics_supply_chain/shipment_forecast | 126 | succeeded | 8.6 | 274 | auto_ets | true | unavailable |
| marketing_advertising/leads_forecast | 104 | succeeded | 7.6 | 274 | auto_ets | true | unavailable |
| energy_utilities/load_forecast | 504 | succeeded | 11.0 | 276 | auto_ets | true | unavailable |

On this path `fallback_used` is honest: each result says Chronos-2 was unavailable and why (torch is not installed).

## To finish the verification

With several gigabytes of memory free, from the repository root, in a Python 3.11 environment that has
`ordi/tests/requirements.txt`:

    docker build -f ordi/worker/Dockerfile.chronos -t ordi-worker:chronos .
    python -m ordi.benchmarks.realmodel_report ordi-worker:chronos chronos_one_default_limits \
        chronos_one_raised_limits chronos_all_samples chronos_two_at_once_2gb chronos_long_series

The build took about 40 minutes here, mostly downloads. Set `DOCKER` to the full path of `docker` if it is not on
`PATH`. The Chronos scenarios have not been run; the same script was exercised with the other scenarios. Raw figures
go to `docs/ordi/realmodel_measurements.json`.
