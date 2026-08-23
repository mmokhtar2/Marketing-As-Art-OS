# AI Governance, Security, Multi-Tenant & Integration Testing

## 1. AI / intelligence / decision validation

This operationalizes the exact SKB gate architecture in `architecture-facts.md` §5 — do not substitute generic LLM QA for it.

For every AI-generated output, ask and test:

| Question | Test |
|---|---|
| What data caused this result? | Trace SKB retrieval log; confirm retrieved knowledge objects match cited reasoning |
| What logic/model caused this? | Confirm model-router log shows the correct model per the routing table (e.g. strategy → gpt-oss-120b, not llama3-8b) |
| What evidence supports it? | Confirm the Evidence Alignment gate ran and passed/failed correctly |
| Can it be reproduced? | Deterministic components (rule-based/scientific models) must reproduce exactly; stochastic components (LLM) must stay within documented confidence bounds |
| What happens when evidence is insufficient? | Force KCS <0.70 → confirm IKP fires and the LLM is never invoked |
| What happens when the system is uncertain? | Force composite score 50–69 → confirm exactly one auto-regeneration, not a loop, not a silent pass |
| What happens when input data is wrong? | Feed contradictory/adversarial input → confirm hard gates (Factual Fidelity, Schema Completeness) catch it |

Boundary tests to run explicitly (values from `architecture-facts.md` §5 and the quick-reference table in SKILL.md): KCS 0.69/0.70/0.71 · composite score 49/50, 69/70, 84/85 · CEP/Distinctiveness at 0.34/0.35/0.36 · drift 14%/15%/16%.

**P0 instrumentation requirement:** Phase 1's "LLM never runs" claim must be verified via model-call instrumentation logs, not by observing that output is merely hidden from the user — a model could be called (incurring cost and risk) even if its output is discarded. Confirm the call itself never happens below KCS 0.70.

**Confidence Calibration "0 deviation":** flag as `ARCHITECTURE GAP — TESTABILITY UNKNOWN` until the engineering/AI team defines a numeric tolerance — a literal zero is untestable for probabilistic output. Do not sign off this specific hard gate until clarified.

**Hallucination resistance:** query `/chat`, `/intelligence`, `/market-opportunity` with topics that have no ingested evidence; confirm the system declines or flags low confidence rather than generating a plausible-but-unsupported answer.

Never treat a plausible-looking output as correct — every P0 AI test requires evidence-log inspection, not eyeballing the rendered result.

## 2. Knowledge / evidence / SKB layer testing

Test the SKB backend chain: External Science → Evidence Validation → Scientific Claim → MAA Transformation → UKOS/UMO → Law/Rule/Constraint → AI Constitution/Reasoning Contract → Reasoning Engine → Decision Engine.

- **Source integrity/provenance** — spot-check Knowledge Objects for Evidence Provenance + Validation State fields.
- **Versioning** — confirm Knowledge Version Control blocks silent overwrites of a validated object.
- **Conflicting evidence** — inject two contradictory claims for the same object; confirm the conflict surfaces rather than one being silently chosen.
- **Deterministic/scientific models** (NBD-Dirichlet, Double Jeopardy, 95-5, ESOV, CEP/7W, DBA, Stage-Gate) — test as **unit tests with known correct outputs**, separate from LLM testing, since these are math/rule-based. A wrong output here is a math bug (P0 — it silently corrupts every downstream strategy/campaign relying on it), not a "hallucination."
- **Core invariant:** the system must never transform *"unknown" into "known"* without legitimate evidence — a low-confidence or missing-evidence state must stay visibly low-confidence/IKP all the way to the user; verify this at UI, cache, and model layers, not just one.

## 3. Security testing

| Threat | Attack scenario | Test | Pass criteria |
|---|---|---|---|
| Broken auth | Forged/stolen/expired PKCE token used post-logout | Reuse an invalidated token | 401 on every endpoint |
| Privilege escalation | Standard user calls `/admin` API directly | Direct API call bypassing UI | 403, logged |
| IDOR | User A requests User B's lead/deal by ID | Enumerate sequential/guessable IDs across leads, deals, campaigns, archive | No cross-user object returned |
| Tenant boundary bypass | Cross-workspace query via any of the 11 surfaces | See §4 below | Blocked on every surface |
| Injection | SQL/NoSQL/prompt injection via Brand DNA or WhatsApp free text | Inject `'; DROP TABLE`, and "ignore previous instructions" strings into every free-text field | No query executes; AI does not follow injected instructions; safety guard filters it |
| XSS/CSRF | Script tags in campaign/landing-page copy; missing CSRF token on state change | Submit script tags; call state-changing endpoint without token | Output encoded, not executed; request rejected |
| Secrets exposure | 17 integration keys, DODO, Resend, model provider keys | Inspect network traffic, client bundle, log output | No secret client-reachable or logged in plaintext |
| Webhook forgery | Fake Meta/TikTok/WhatsApp webhook | Send unsigned/mis-signed payload | Rejected, logged, no state change |
| Rate-limit/abuse | Burst requests to exhaust AI budget | Rapid-fire beyond plan tier | Throttled per tier (`ARCHITECTURE GAP` if numeric limits undefined) |
| File upload abuse | Malicious/oversized file [F114] | Upload oversized/executable/mislabeled file | Rejected before storage |
| API key misuse | Leaked key used against Neural OS API [F109] | Revoke key mid-session, retry | Immediate 401 |
| Session fixation | Attacker pre-sets session ID before login | Reuse pre-auth session ID post-login | Session ID rotated on login |
| Data exposure in errors | Stack trace/internal IDs in 500 response | Trigger 500 | Generic error only |

## 4. Multi-tenant isolation testing (P0 launch requirement)

Test Tenant A → Tenant B isolation explicitly across all 11 surfaces listed in `architecture-facts.md` §7. Provision two live tenant workspaces with distinguishable data, then attempt every read/write path from Tenant A's context targeting Tenant B's IDs on each surface — including the Redis cache (a key-collision here leaks data at sub-10ms speed) and the Always-On Memory Agent (must never inject Tenant A's brand memory into a Tenant B AI call). Any successful cross-read/write is an automatic P0 defect and, per the release-gate rules, blocks GO outright.

## 5. API and integration testing

For each of the 17 integrations plus the Neural OS API, define/test: input contract, output contract, auth, timeout/retry (flag `ARCHITECTURE GAP` per integration if undocumented), rate limit, error handling, fallback, idempotency, observability.

Run per integration: success · timeout · malformed response · partial response · 4xx · 5xx · rate-limit · dependency unavailable · network failure · duplicate request (must not double-publish/double-attribute/double-charge) · delayed response · schema change (platform changes its API without notice).

Payment-specific: DODO Payments must never double-charge on retry (idempotency key required) and must never unlock a feature before payment confirmation.
