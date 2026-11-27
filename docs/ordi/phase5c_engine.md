# Phase 5C, engine: computed comparisons, realistic data, refusals, long series

Measured on a Windows 11 laptop (8 logical processors), Python 3.11.16, the pinned `ordi/tests/requirements.txt`,
one maths-library thread per job. **Not measured on Render or in the worker image.** All data is synthetic. No figure
here says anything about accuracy or savings on real data.

## Comparisons

Format and rules: [`ordi/README.md`](../../ordi/README.md#comparisons). Seed 0, as stored in
[`samples/`](samples/).

| Sample | Simple rule | ORDI objective | Rule objective | Better by | % | Conservative / Balanced / Aggressive | Runs with a changed plan | Objective range at ±10% |
|---|---|---:|---:|---:|---:|---|---:|---|
| ecommerce / stock_budget | proportional split | 13,122.8 | 10,922 | 2,200.77 | 20.15 | 11,272.7 / 13,122.8 / 14,908.3 | 4 of 8 | 12,110.1 to 14,116.5 |
| ecommerce / last_mile_routes | nearest-neighbour | 97.061 | 102.152 | 5.091 | 4.98 | 97.061 / 97.061 / 97.061 | 4 of 8 | 93.81 to 104.991 |
| energy / crew_schedule | first-fit | 0 | 120 | 120 | 100 | 0 / 0 / 0 | 6 of 6 | 0 to 0 |
| financial / capital_budget | first-fit | 6,220 | 3,045 | 3,175 | 104.27 | 5,680 / 6,220 / 6,675 | 3 of 6 | 5,745 to 6,307 |
| financial / portfolio | proportional split | 0.048570 | 0.044555 | 0.004015 | 9.01 | 0.033622 / 0.048570 / 0.064388 | 4 of 6 | 0.046501 to 0.050851 |
| financial / adviser_visit_routes | nearest-neighbour | 77.394 | 139.749 | 62.355 | 44.62 | 81.849 / 77.394 / 77.394 | 3 of 8 | 77.394 to 89.664 |
| healthcare / nurse_roster | first-fit | -38 | -5 | 33 | none | -38 / -38 / -38 | 5 of 6 | -42 to -34 |
| healthcare / home_visit_routes | nearest-neighbour | 100.109 | 115.297 | 15.188 | 13.17 | 100.109 / 100.109 / 100.109 | 2 of 8 | 100.109 to 115.45 |
| insurance / adjuster_roster | first-fit | -41 | 10 | 51 | none | -41 / -41 / -41 | 4 of 6 | -45.3 to -36.7 |
| logistics / delivery_jobs | first-fit | 0 | 0 | 0 | none | 16 / 0 / 0 | 6 of 6 | 0 to 72 |
| logistics / delivery_routes | nearest-neighbour | 135.828 | 178.794 | 42.966 | 24.03 | 135.828 / 135.828 / 135.828 | 4 of 8 | 134.063 to 146.163 |
| manufacturing / production_schedule | first-fit | 46 | 313 | 267 | 85.3 | 91.4 / 46 / 39.1 | 6 of 6 | 39.1 to 91.4 |
| manufacturing / product_mix | proportional split | 61,089 | 51,308.5 | 9,780.45 | 19.06 | 54,914.2 / 61,089 / 67,113.4 | 3 of 6 | 57,189.7 to 64,749.7 |
| marketing / media_mix | proportional split | 4,107.5 | 3,104.1 | 1,003.4 | 32.32 | 3,529.8 / 4,107.5 / 4,685.2 | 2 of 8 | 3,773.6 to 4,441.4 |
| marketing / activation_routes | nearest-neighbour | 105.577 | 135.943 | 30.366 | 22.34 | 106.14 / 105.577 / 105.577 | 6 of 8 | 98.833 to 108.287 |
| real estate / maintenance_budget | first-fit | 709 | 554 | 155 | 27.98 | 629 / 709 / 758 | 3 of 8 | 662 to 720 |
| real estate / maintenance_teams | first-fit | 0 | 70 | 70 | 100 | 0 / 0 / 0 | 6 of 6 | 0 to 0 |
| saas / success_capacity | proportional split | 398,013 | 306,692 | 91,321.6 | 29.78 | 344,569 / 398,013 / 451,364 | 6 of 8 | 370,140 to 424,313 |

Minimized objectives (schedules, routes) are better when lower; the others when higher. A percentage is `none` when
the objective is negative or the rule's is zero.

How to read this:

- **The rules are weak on purpose and documented.** They ignore the objective: first-fit rosters ignore preferences
  and balance, nearest-neighbour ignores costs, proportional split ignores value per item. A gap to them is not a
  saving over how anyone works today.
- **Rosters:** part of the gap is the preference and balance terms the rule never looks at.
- **Schedules:** three score 0 late minutes, and for two of them every setting and every sensitivity run also scores 0.
  Their "6 of 6 changed" counts are differences between equally good plans. They are easy examples.
- **Routes:** times only matter through time windows, so slower travel often leaves the cost unchanged. Route plans
  come from a bounded search and are not proven cheapest.
- A stance's objective is not comparable as "better": each stance solves a different problem.

### Solving time

Building one optimisation sample with its comparison, process start included: allocations 3 to 9 s, schedules 4 to
17 s, routes 24 to 35 s. All 45 samples and the refusals took about 9.5 minutes. The worker does not compute
comparisons.

## Realism

| What | Before | After |
|---|---|---|
| Claim triage, AUC on the later period (XGBoost / linear) | 0.927 / 0.861 | **0.765 / 0.722** |
| Energy outage stress, 5th / median / 95th percentile | 0 / 0 / 0 (shortfall) | **-1.9 / 274.6 / 651.7** (reserve margin, MW) |
| Energy outage stress, 1% tail average; share short | not meaningful | **-244.7 MW; 5.1%** |

Claim triage: unexplained spread in the outcome, 2% of outcomes recorded wrongly, and 3,000 labelled claims instead of
1,500 so that the measured accuracy swings less. Over seeds 0 to 11 the chosen model's AUC ran from 0.759 to 0.824.

Treatment studies (planted value, estimate, 95% interval width):

| Study | Planted | Before | After | Rows left out |
|---|---:|---|---|---:|
| ecommerce / promotion_lift | 4 | 3.70, width 1.12 | 3.64 (2.88 to 4.40), width **1.52** | 105 |
| financial / fee_waiver | 150 | 161.3, width 43.4 | 166.2 (137.8 to 194.6), width **56.8** | 105 |
| logistics / extra_staff | 3.5 | 3.44, width 0.386 | 3.42 (3.16 to 3.67), width **0.512** | 105 |
| marketing / outreach_response | 6 | 5.72, width 2.30 | 5.94 (4.27 to 7.60), width **3.33** | 105 |
| saas / success_review | 120 | 122.7, width 19.5 | 123.3 (109.5 to 137.0), width **27.5** | 105 |

All five are still labelled causal (gate and three checks passed) and contain the planted value. `fee_waiver` was and
is graded `limited` because a covariate's name resembles the outcome. The randomized `reminder_calls` study is
unchanged.

Missing values (one dataset per industry, at random, never the outcome or treatment): ecommerce `promotion_lift`,
energy `outage_stress`, financial `fee_waiver`, healthcare `surge_simulation`, insurance `claim_triage`, logistics
`extra_staff`, manufacturing `downtime_stress`, marketing `outreach_response`, real estate `occupancy_forecast` (one
month, so that forecast is graded `limited` and its intervals are widened 1.5 times), saas `success_review`.

## Refusals

| Sample | Given | Gate says |
|---|---|---|
| insurance / claim_triage | 240 labelled claims | at least 500 labelled rows |
| marketing / outreach_response | 380 rows, 352 complete | at least 1,000 complete rows |
| real_estate / occupancy_forecast | 9 months | at least 12 observed periods |

## Long series: 20,000 hourly periods, horizon 168

Whole job in a fresh process, Chronos-2 not installed. The series has a daily shape, a weekend dip, a yearly swing and
noise, and **no trend**.

| Code | Seconds (two runs) | Peak MB (sampled) | AutoETS MAE | MASE | 80% / 95% coverage |
|---|---|---:|---:|---:|---|
| `main` at e2f68ab | 366.9, 390.9 | 228 | 29.93 | 0.933 | 0.867 / 0.985 |
| Rejected: fit on the latest 4,000 periods | 67.6, 53.2 | 219 | 34.01 | 1.060 | 0.701 / 0.946 |
| **Chosen: whole history, one AutoETS model** | **44.2, 62.2** | 221 | 29.93 | 0.933 | 0.867 / 0.985 |

Other options, measured as the six AutoETS fits alone: one model ANA 39.2 s, ZNA 67.1 s, AZA (trend allowed) 111.4 s,
all three with the same error as the full search; latest 6,000 periods 104.8 s, MAE 33.11; latest 8,000 with ZNA
27.7 s, MAE 31.68.

Above 4,000 periods the engine now fits ANA (additive error, no trend, additive season), or ANN when the season is
longer than 24 or absent. **A trend is not modelled on such a series.** The identical error above holds for this
trend-free series only; a trending long series was not measured. The 143 s recorded earlier for the old code was in a
Linux container; this laptop is slower, and the new code was not timed in the container.
