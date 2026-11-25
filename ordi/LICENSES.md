# OR/DI dependency licenses

Verified 2026-11-25 against PyPI (current release) and the license file in each project's repository.
Re-verify whenever a pin changes (plan section 0).

## Shipped in the worker (`ordi/worker/requirements.txt`)

| Library | Pinned | License | Source of the license text |
|---|---|---|---|
| pydantic | 2.14.4 | MIT | github.com/pydantic/pydantic `LICENSE` |
| httpx | 0.28.1 | BSD-3-Clause | github.com/encode/httpx `LICENSE.md` |
| psutil | 7.2.2 | BSD-3-Clause | github.com/giampaolo/psutil `LICENSE` |

`psutil` is not in the plan's dependency list (section 10). It measures job memory for the memory guard.

Only direct dependencies are pinned; their own dependencies are resolved by pip at build time.

## Tests only, never deployed (`ordi/tests/requirements.txt`)

| Library | Pinned | License | Source of the license text |
|---|---|---|---|
| pytest | 9.2.0 | MIT | github.com/pytest-dev/pytest `LICENSE` |
| pgserver | 0.1.4 | Apache-2.0 | github.com/orm011/pgserver `LICENSE` |
| PostgreSQL (bundled in pgserver) | bundled | PostgreSQL License | github.com/postgres/postgres `COPYRIGHT` |
| psycopg, psycopg-binary | 3.3.9 | LGPL-3.0-only | github.com/psycopg/psycopg `LICENSE.txt` |

## Not yet added

Solver, forecasting, prediction and causal libraries arrive with their phases and are verified then.
