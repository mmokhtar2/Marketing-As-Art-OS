# T29 — Search: (a) embeddings or (b) keep keyword search

**Decision needed.** Write `a` or `b` into `docs/tracker/founder-inputs/T29-choice.txt`. T29's report half runs without it; the implementation half waits for it.

## Facts

- `/api/archive/search` matches keywords; it does not compare meaning (`docs/screen-inventory.md`, notes).
- T05 renamed "Semantic search" to "Search" on `/archive`. The live product is honest today.
- T29 option (a): embeddings for saved outputs, a similarity query and a backfill script the founder runs. Validation: a paraphrased query finds an output that shares no keyword with it; results scoped to the account; backfill idempotent.
- T29 option (b): keep keyword search under the name "Search". No further work beyond the T05 check.
- T29 will first report what embedding support exists in the code. That report does not exist yet.

## Options

| Option | What it means | Cost | Risk |
|---|---|---|---|
| a. Embeddings | Medium task, a migration, a backfill run by the founder, an embedding model call for every saved output from then on | Build time; a per-output embedding cost; storage for vectors | Another provider or model in the data path (privacy policy lists processors). Account scoping of similarity results must be right: it is a data-isolation surface |
| b. Keep keyword search | Nothing to build | None | Search misses outputs worded differently from the query. No claim is broken because the name is already "Search" |

## Unknown

- Whether the database already has a vector extension enabled and any embedding code (T29's report will say).
- How many saved outputs exist per account. Search quality matters little below a few hundred.
- Which embedding model and its cost. Not chosen.
- Whether any customer has asked for better search. [CONFIRM]

## Recommendation (suggestion)

Write `b` now. It unblocks T29 at zero cost and keeps the security work (T13, T14) ahead of a new data path. Reopen (a) as a new task when an account has enough saved outputs for keyword search to be a real limitation.
