# Chronos-2 in the worker image: verified on a development laptop

2026-11-27. Chronos-2 loads and runs in `ordi/worker/Dockerfile.chronos`, through the real worker loop.
**It does not fit the default 768 MB per job.** Not measured on Render, not on real customer data, and the queue was a
throwaway PostgreSQL behind the test suite's REST stand-in, **not Supabase**.

Raw figures: [`realmodel_measurements.json`](realmodel_measurements.json).

## The build

`docker build -f ordi/worker/Dockerfile.chronos -t ordi-worker:chronos .` on Docker Desktop 29.9.3 (linux/amd64),
Windows laptop, 15.7 GB RAM. It succeeded in 2,524 s (about 42 minutes), mostly downloads.

| Step | Measured |
|---|---|
| Install `requirements-chronos.txt` | 1771.3 s |
| torch | `2.15.0+cpu`, wheel 209.5 MB; `torch.cuda.is_available()` is `False` |
| GPU packages | none installed; no line of the build log mentions nvidia, cuda, cublas or triton |
| Download `amazon/chronos-2` at revision `29ec3766d36d6f73f0696f85560a422f50e8498c` | 587.7 s, 4 files, 457 MB on disk |
| Export and unpack | 154.2 s |
| Image size (`docker images`) | 4.51 GB (Python packages 2.5 GB) |
| Lowest free memory on the laptop, sampled every 20 s | 1,106 MB |

The 70 code and config files compared in the image match the repository. The running image has `HF_HUB_OFFLINE=1`.
An earlier build on 2026-11-26 was stopped for low memory while unpacking.

The two opt-in tests in `ordi/tests/test_chronos_real.py` passed in the image (pytest installed into a temporary
folder of that container only).

## Memory and time

1 CPU. "Cold" means the Docker engine was restarted just before, so the model files were not already cached.

| Run | Container | Settings | Result | Seconds per job | Job peak, MB | Container peak, MB |
|---|---|---|---|---:|---:|---:|
| one forecast, cold | 2 GB | **defaults** (768 MB, 120 s) | **failed: `memory_limit_exceeded`** | 14.5 | 1051 | 1,748 |
| one forecast | 4 GB | 3500 MB, 900 s | succeeded | 14.4 | 1052 | 440 |
| six samples, 2 at once | 4 GB | 3500 MB, 900 s | 6 of 6 | 17.9 to 23.0 | 1052 to 1053 | 832 |
| two forecasts at once, cold | 2 GB | 3500 MB, 900 s | 2 of 2, no OOM kill | 22.9, 24.9 | 1049 to 1050 | **2,048 (the limit, hit 1,031 times)** |
| six samples, **1 at once**, cold | 2 GB | 1536 MB, 120 s | 6 of 6, limit never hit | 8.0 to 13.9 | 1050 to 1052 | 1,768 |
| 20,000 hourly periods, horizon 168 | 4 GB | 3500 MB, 900 s | succeeded | **143.1** | 1090 | 552 |
| the same **without** Chronos-2 | 4 GB | 3500 MB, 900 s | succeeded | **136.2** | 295 | 639 |

- Each job is a new process, so each one loads the model. The times include that.
- Under the default memory limit the job **fails**; it does not fall back to the baseline. One sample was run this
  way; all six peak at the same figure.
- The long series is slow because of the statistical baselines (136 s without the model). Both figures are over the
  default 120 s limit; neither was run with that limit.
- Container peaks of 440 to 832 MB are not usable for sizing: the model files were already cached and counted
  elsewhere. Use the cold runs. The worker's own process used 38 to 43 MB.

## The backtest gate

Error is MASE over the backtest windows; lower is better. Chronos-2 is used only if strictly lower than the best
statistical baseline. Synthetic sample data: this says the gate works, not how well Chronos-2 will do on real data.

| Sample | Rows | seasonal_naive | auto_ets | chronos | Returned | `fallback_used` | `chronos.status` |
|---|---:|---:|---:|---:|---|---|---|
| ecommerce_retail/demand_forecast | 140 | 0.7583 | 0.6990 | **0.6718** | chronos | false | used |
| financial_services/revenue_forecast | 48 | 0.9745 | 1.5478 | **0.8185** | chronos | false | used |
| healthcare_operations/admissions_forecast | 150 | 0.8835 | **0.6175** | 0.6453 | auto_ets | true | not_beaten |
| logistics_supply_chain/shipment_forecast | 126 | 0.8285 | **0.6133** | 0.6869 | auto_ets | true | not_beaten |
| marketing_advertising/leads_forecast | 104 | 0.8808 | 0.6944 | **0.6553** | chronos | false | used |
| energy_utilities/load_forecast | 504 | 1.0250 | 0.8001 | **0.7989** | chronos | false | used |
| 20,000 hourly periods | 20,000 | 1.0566 | **0.7390** | 0.7427 | auto_ets | true | not_beaten |

- Against the seasonal baseline alone, Chronos-2 was better in all seven. The gate rejected it three times because
  `auto_ets` was better still.
- The energy win is very narrow (0.7989 against 0.8001).
- `fallback_used` was right every time: `true` exactly when Chronos-2 was not returned, and the reason gave both
  errors. The 1-at-once run repeated the same choices and errors.

## Without the model

In the image without torch (`ordi-worker:p4` with the repository's `ordi/worker`), the six samples took 7.5 to 11 s
and 273 to 276 MB. Every result had `fallback_used: true` and `chronos.status: unavailable`, with the reason.

## Running it again

    docker build -f ordi/worker/Dockerfile.chronos -t ordi-worker:chronos .
    python -m ordi.benchmarks.realmodel_report ordi-worker:chronos chronos_one_default_limits \
        chronos_one_raised_limits chronos_all_samples chronos_two_at_once_2gb chronos_long_series \
        chronos_samples_one_job_2gb

Set `DOCKER` to the full path of `docker` if it is not on `PATH`.

## Not verified

Render; real data; the Supabase queue; causal and forecast jobs sharing one Chronos worker; series longer than
20,000 periods; a deployment of this image.
