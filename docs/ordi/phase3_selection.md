# Why `predict` can return `ordi-linear-baseline` on a table with a clear signal

Question: on a synthetic table of 900 labelled rows with about 244 positives, a job returned `fallback_used: true`
from `ordi-linear-baseline`. Is XGBoost never selected, or did it lose on the time split?

**The table from that run was not available.** What follows shows how this happens, not what happened in that run.

## Findings

- XGBoost loads and trains in the worker image (`xgboost-cpu` 3.2.0 in `ordi-worker:p4`, real worker loop).
- It is selected: all five industry prediction samples chose it in the image, as did the non-linear table below.
- When the log-odds are a straight-line mix of the columns, the linear model is the right model and usually wins.
  XGBoost learns the same signal and comes slightly behind. That is the selection rule working, not a defect.
- No defect was found and `predict` was not changed.

## Two tables of 900 labelled rows with exactly 244 positives

`ordi.tests.tabular.signal_244`, strong signal in both. In the image (Linux), seed 0. The model is chosen on the
tuning period only; the test period is later and unseen.

| Signal | Model | Tuning log loss | Test AUC | Test PR-AUC | Test log loss | Test Brier |
|---|---|---:|---:|---:|---:|---:|
| straight line | xgboost | 0.2671 | 0.979 | 0.964 | 0.198 | 0.059 |
| straight line | **linear (chosen)** | **0.2216** | 0.980 | 0.964 | 0.192 | 0.058 |
| straight line | average | 0.5624 | 0.500 | 0.339 | 0.657 | 0.231 |
| non-linear (`a * b > 0.14`) | **xgboost (chosen)** | **0.2272** | 0.975 | 0.958 | 0.145 | 0.036 |
| non-linear | linear | 0.5950 | 0.527 | 0.238 | 0.548 | 0.181 |
| non-linear | average | 0.5961 | 0.500 | 0.233 | 0.549 | 0.181 |

The result of the first table says: `XGBoost did not beat the linear baseline on the tuning period`.

## Over 20 seeds (Windows)

| Signal | Chosen | Mean tuning log loss: xgboost / linear | Mean test AUC: xgboost / linear |
|---|---|---:|---:|
| straight line | linear 19, xgboost 1 | 0.242 / 0.224 | 0.960 / 0.965 |
| non-linear | xgboost 20 | 0.162 / 0.585 | 0.968 / 0.506 |

Linux and Windows XGBoost figures differ in the third decimal; the choice was the same for seed 0.

Tests: `ordi/tests/test_predict_selection.py` (seeds 0 to 4 for each shape). A first version of the non-linear table
had fewer rows in its positive region than there were positives, which capped any model near AUC 0.85 and failed the
test's 0.9 line. The table was corrected; the assertions were not changed.

## How to read your own result

| In the result | Meaning |
|---|---|
| `outputs.selection.values` lists `xgboost` | it was fitted and measured; compare the tuning errors |
| `fallback_reason`: `XGBoost did not beat the linear baseline on the tuning period` | it lost |
| `fallback_reason` starts `XGBoost could not be loaded` | an installation fault; report it |
