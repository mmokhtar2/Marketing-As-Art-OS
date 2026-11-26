# OR/DI dependency licenses

Every pin below was re-verified for Phase 4 on 2026-11-26: the version and metadata on PyPI, and the license
file on the default branch of each project's repository (not the file inside the released tag). New pins: `dowhy`,
`econml`; changed: `scipy`. Re-verify whenever a pin changes (plan section 0).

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
| pandas | 2.3.3 (`statsforecast` requires below 3) | 3.x | BSD-3-Clause | github.com/pandas-dev/pandas `LICENSE` |
| SciPy | 1.15.3 (`dowhy` allows nothing newer below Python 3.13) | 1.18.1, which needs Python 3.12 | BSD-3-Clause | github.com/scipy/scipy `LICENSE.txt` |
| statsforecast | 2.1.1 | 2.1.1 | Apache-2.0 | github.com/Nixtla/statsforecast `LICENSE` |
| xgboost-cpu | 3.2.0 | 3.4.1, which needs Python 3.12 | Apache-2.0 | github.com/dmlc/xgboost `LICENSE` |
| DoWhy | 0.14 | 0.14 | MIT | github.com/py-why/dowhy `LICENSE` |
| EconML | 0.17.1 | 0.17.1 | MIT (the file also carries BSD-style notices) | github.com/py-why/EconML `LICENSE` |

Notes
- `xgboost-cpu` is the XGBoost project's own CPU-only distribution: the same library, imported as `xgboost`. The full
  `xgboost` 3.2.0 Linux wheel is 131.7 MB and also requires `nvidia-nccl-cu12`; the CPU wheel is 5.6 MB and requires
  only NumPy and SciPy. Its Linux wheel bundles `libgomp`, which is distributed under the GCC runtime license; review
  it with the other bundled notices before redistributing the image.
- `psutil` and `PyYAML` are not in the plan's dependency list (section 10): memory guard, and reading packs.
- `pandas` is required by OR-Tools and statsforecast; no OR/DI code imports it.
- Installed with statsforecast, license files read: coreforecast (Apache-2.0), statsmodels (BSD-3-Clause), pyarrow (Apache-2.0), fugue (Apache-2.0).
- The OR-Tools wheel bundles other solver libraries under their own licenses. Only CP-SAT is used here. Review the
  bundled notices before redistributing the image.
- Gurobi and cuOpt are not installed.

Only direct dependencies are pinned; their own dependencies are resolved by pip at build time.

### Installed with DoWhy and EconML

Repository license file read: scikit-learn (BSD), causal-learn (MIT), cvxpy (Apache-2.0), Clarabel (Apache-2.0), SCS
(MIT), OSQP and qdldl (Apache-2.0), sparsediffpy (Apache-2.0), numba (BSD), llvmlite (BSD; PyPI adds Apache-2.0 with
the LLVM exception), shap (MIT), LightGBM (MIT), sparse (BSD), SymPy (BSD), NetworkX (BSD), momentchi2 (MIT),
matplotlib (its own PSF-based license). Declared in package metadata only: cffi, pycparser, Jinja2, MarkupSafe,
Cython, contourpy, cycler, fonttools, kiwisolver, pillow, pyparsing, pydot, graphviz, mpmath, joblib, slicer,
setuptools (all MIT, BSD, Apache-2.0, MIT-CMU or similar permissive terms).

### Not purely permissive (review before redistributing the image)

| Package | Terms | Note |
|---|---|---|
| certifi | MPL-2.0 | weak, file-level copyleft; present since Phase 0 through httpx |
| tqdm | MPL-2.0 and MIT | same; present since Phase 2 |
| NumPy, SciPy wheels | bundle the GCC runtime library: GPL-3.0 **with the GCC runtime exception** | present since Phase 1 |
| matplotlib, pillow wheels | bundle FreeType: FreeType License **or** GPL-2.0-or-later | new in Phase 4 (matplotlib through causal-learn); the FreeType License is the permissive choice |

Package license texts were searched in the **Windows** wheels. Linux wheels bundle different compiled libraries and
were not inspected. No package declares GPL, AGPL or LGPL as its own license. ECOS (GPL) is not installed. Nothing
installs torch or CUDA.

## Tests only, never deployed (`ordi/tests/requirements.txt`)

| Library | Pinned | License | Source of the license text |
|---|---|---|---|
| pytest | 9.2.0 | MIT | github.com/pytest-dev/pytest `LICENSE` |
| pgserver | 0.1.4 | Apache-2.0 | github.com/orm011/pgserver `LICENSE` |
| PostgreSQL (bundled in pgserver) | bundled | PostgreSQL License | github.com/postgres/postgres `COPYRIGHT` |
| psycopg, psycopg-binary | 3.3.9 | LGPL-3.0-only | github.com/psycopg/psycopg `LICENSE.txt` |

## Optional, only in the Chronos image, which is not deployed (`ordi/worker/requirements-chronos.txt`)

| Item | Pinned | License | Source |
|---|---|---|---|
| `amazon/chronos-2` model weights | revision `29ec3766d36d6f73f0696f85560a422f50e8498c` | apache-2.0 | the model card's metadata on huggingface.co at that revision |
| chronos-forecasting | 2.3.2 | Apache-2.0 | github.com/amazon-science/chronos-forecasting `LICENSE` |
| torch (CPU) | 2.15.0 | PyPI declares a compound expression: Apache-2.0, BSD, BSL-1.0, ISC, MIT, Zlib parts | github.com/pytorch/pytorch `LICENSE` (BSD-style notices) |
| transformers | 5.24.1 | Apache-2.0 | github.com/huggingface/transformers `LICENSE` |
| accelerate | 1.16.0 | Apache-2.0 | github.com/huggingface/accelerate `LICENSE` |
| einops | 0.8.2 | MIT | github.com/arogozhnikov/einops `LICENSE` |

The model card states the license in its metadata and has no separate license text. Read the notices again before
shipping the image.

## Not yet added

Nothing is pending. Optional solver adapters (Gurobi, cuOpt) are not installed.
