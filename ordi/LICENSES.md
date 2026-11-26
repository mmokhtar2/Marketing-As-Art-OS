# OR/DI dependency licenses

Verified against PyPI (version) and the license file in each project's repository: Phase 0 libraries on
2026-11-25, Phase 1 libraries on 2026-11-26. Re-verify whenever a pin changes (plan section 0).

## Shipped in the worker (`ordi/worker/requirements.txt`)

| Library | Pinned | Latest at check | License | Source of the license text |
|---|---|---|---|---|
| pydantic | 2.14.4 | 2.14.4 | MIT | github.com/pydantic/pydantic `LICENSE` |
| httpx | 0.28.1 | 0.28.1 | BSD-3-Clause | github.com/encode/httpx `LICENSE.md` |
| psutil | 7.2.2 | 7.2.2 | BSD-3-Clause | github.com/giampaolo/psutil `LICENSE` |
| PyYAML | 6.0.4 | 6.0.4 | MIT | github.com/yaml/pyyaml `LICENSE` |
| Pyomo | 6.11.0 | 6.11.0 | BSD-3-Clause | github.com/Pyomo/pyomo `LICENSE.md` |
| highspy (HiGHS) | 1.16.0 | 1.16.0 | MIT | github.com/ERGO-Code/HiGHS `LICENSE.txt` |
| OR-Tools | 9.15.6755 | 9.15.6755 | Apache-2.0 | github.com/google/or-tools `LICENSE` |
| NumPy | 2.4.6 | 2.5.5, which needs Python 3.12 | BSD-3-Clause (wheel also lists 0BSD, MIT, Zlib, CC0-1.0 parts) | github.com/numpy/numpy `LICENSE.txt` |
| pandas | 3.1.1 | not compared | BSD-3-Clause | github.com/pandas-dev/pandas `LICENSE` |

Notes
- `psutil` and `PyYAML` are not in the plan's dependency list (section 10): memory guard, and reading packs.
- `pandas` is required by OR-Tools; no OR/DI code imports it.
- The OR-Tools wheel bundles other solver libraries under their own licenses. Only CP-SAT is used here. Review the
  bundled notices before redistributing the image.
- Gurobi and cuOpt are not installed.

Only direct dependencies are pinned; their own dependencies are resolved by pip at build time.

## Tests only, never deployed (`ordi/tests/requirements.txt`)

| Library | Pinned | License | Source of the license text |
|---|---|---|---|
| pytest | 9.2.0 | MIT | github.com/pytest-dev/pytest `LICENSE` |
| pgserver | 0.1.4 | Apache-2.0 | github.com/orm011/pgserver `LICENSE` |
| PostgreSQL (bundled in pgserver) | bundled | PostgreSQL License | github.com/postgres/postgres `COPYRIGHT` |
| psycopg, psycopg-binary | 3.3.9 | LGPL-3.0-only | github.com/psycopg/psycopg `LICENSE.txt` |
| SciPy | 1.17.1 (1.18.1 needs Python 3.12) | BSD-3-Clause | github.com/scipy/scipy `LICENSE.txt` |

## Not yet added

Forecasting, prediction and causal libraries arrive with their phases and are verified then.
