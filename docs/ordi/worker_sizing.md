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
| forecast with Chronos-2, six samples, 1 at once, 2 GB (2026-11-27) | 1,050 to 1,052 | 1,768 | 8 to 14 |
| forecast with Chronos-2, two at once in 2 GB | 1,049 to 1,050 | 2,048 (the limit) | 23 to 25 |
| forecast with Chronos-2, 20,000 hourly periods | 1,090 | not usable | 143 |

The Chronos-2 rows come from the image `ordi-worker:chronos`;
[`phase2_chronos_verified.md`](phase2_chronos_verified.md) has all its runs.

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

**Forecast with Chronos-2: 2 GB, 1 CPU, `ORDI_MAX_CONCURRENT=1`, `ORDI_MAX_MEMORY_MB=1536`.**

- The default 768 MB per job **fails every Chronos-2 forecast** (about 1.05 GB each). The two settings are required.
- With them, all six samples ran in a 2 GB container, peak 1,768 MB: about 280 MB to spare.
- For 2 jobs at once use **4 GB**. Two at once in 2 GB finished, but the container sat at its limit. 4 GB with 2 at
  once was run with a 3500 MB job limit; with 1536 MB the limits add up to about 3.1 GB.
- 1 GB cannot run it.
- Very long series: 20,000 hourly periods took 143 s (136 s without Chronos-2), over the default 120 s. **Changed in
  phase 5C**: above 4,000 periods AutoETS fits one model, and the same job took 44 to 62 s without Chronos-2 on a
  Windows laptop that needed 367 to 391 s for the earlier code
  ([`phase5c_engine.md`](phase5c_engine.md)). Not timed again in this image, nor with Chronos-2.
- Causal jobs were not run in the Chronos image. Their measured peaks (up to 563 MB) are within 1536 MB.

Measured on a laptop, not on Render. The default image, without the model, is unchanged.
