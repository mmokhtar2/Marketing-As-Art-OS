# Worker size, from measurements in the worker image

2026-11-26. Docker Desktop on a Windows laptop, container limited to **1 CPU** and 2 or 4 GB, image `ordi-worker:p4`
(its code matched the repository), real `Worker.run_forever` loop against a throwaway queue. Raw figures:
[`realmodel_measurements.json`](realmodel_measurements.json). **Not measured on Render.**

## A defect found on the way: too many threads

The container is limited to 1 CPU but shows 8, so OpenBLAS and OpenMP each started 8 threads. The worker now sets
one thread per library in each job process unless the operator sets the variables.

| Causal job (default limits) | Before, s | After, s |
|---|---:|---:|
| ecommerce_retail/promotion_lift | 89.1 | 15.0 |
| marketing_advertising/outreach_response | 75.2 | 15.6 |
| financial_services/fee_waiver | 59.2 | 15.7 |
| healthcare_operations/reminder_calls | 75.5 | 16.8 |
| logistics_supply_chain/extra_staff | 22.4 | 6.2 |
| 50,000 rows x 12 covariates | **failed: timeout at 120** | 31.3 |

The five sample estimates and claims were identical before and after. "After" was measured with the repository's
`ordi/worker` mounted over the image's; **the image has not been rebuilt**.

## Memory

| Case (after the fix unless said) | Job peak, MB | Container peak, MB | Seconds per job |
|---|---:|---:|---:|
| causal, five samples of 1,500 rows | 378 to 382 | 515 | 6 to 17 |
| causal, 50,000 x 12, default limits | 563 | 476 | 31.3 |
| causal, 50,000 x 12 and 30,000 x 20 in turn, raised limits | 549 to 558 | 915 | 67 to 76 |
| causal, two 50,000 x 12 **at once** in 2 GB | 550 and 555 | 905 | 76 each |
| forecast without Chronos-2, six samples | 273 to 276 | 343 | 7.5 to 11 |
| predict, seven jobs (before the fix) | 202 to 203 | 261 | 3 to 7 |
| **forecast with Chronos-2** | **not measured** | **not measured** | **not measured** |

The worker's own process used 33 to 111 MB, more after large datasets. Job peak is the kernel's high-water mark as the
worker sampled it; container peak is the cgroup figure, and the two are counted differently, so a job peak can be
the higher one. No out-of-memory kill
occurred in the two-at-once run. The same 50,000 x 12 job took 31 s in one run and 76 s in others; the cause of that
spread was not found.

## Recommendation

**Causal: 2 GB of RAM and at least 1 CPU, with the defaults** (2 jobs at once, 768 MB and 120 s per job).

- At the limits, 111 MB for the worker plus two jobs of 768 MB is 1,647 MB, under 2 GB.
- 1 GB is not recommended. Two large jobs reached a 905 MB container peak, and counted per process they come to
  about 111 + 2 x 563 = 1,237 MB. One at a time (`ORDI_MAX_CONCURRENT=1`, 111 + 768 = 879 MB at the limit) would
  leave little to spare. Nothing was run in a 1 GB container.
- Time is the tighter limit: the slowest large job used 76 of 120 s. A slower CPU than this one may time out.
- Deploy the thread fix first. Without it the largest accepted job did not finish.

**Forecast with Chronos-2: no size can be recommended.** Nothing was measured. Keep it out of the deployed image and
measure it first ([`phase2_chronos_verified.md`](phase2_chronos_verified.md)).
