# Traceability, Evidence, Severity, Risk, Gates & Go/No-Go

## 1. Traceability matrix — seed rows (extend to all 114 features for a full-program run)

Shape: `Architecture Requirement → Component → Risk if Untested → Test ID → Expected Result → Evidence → Status`

| Requirement | Component | Risk if untested | Test ID | Expected result | Status |
|---|---|---|---|---|---|
| Brand Memory Injection (system-wide) | [F71] | Brand-inconsistent or cross-tenant AI output on all 24 pages | T-001, T-019 | Injected every call, never cross-tenant | Not Started |
| Quality gate 0.35 threshold | [F72/F73] | Sub-quality/unsafe content reaches users | T-006, boundary tests | Auto-regenerate below threshold | Not Started |
| Phase 1 Authority Validation / KCS<0.70 | SKB Validation | Ungoverned LLM generation | Boundary tests | LLM never invoked | Not Started |
| Tenant isolation (all 11 surfaces) | Cross-system | Catastrophic data breach | T-019 | No cross-tenant access anywhere | Not Started |
| AED Revenue Attribution | [F46] | Wrong billing/ROAS, trust loss | T-011 | Full traceable chain | Not Started |
| DODO Payments activation | [F91] | Revenue leakage or wrongful lockout | T-023 | Plan activates only on confirmed payment | Not Started |
| GDPR export/delete | [F100/F101] | Legal/compliance exposure | T-024 | Full export/delete incl. caches | Not Started |
| RLHF Loop 3 delta calc | [F74] | Learning system corrupts silently, degrades the product's core moat | Loop 3 test | Correct weighted delta | Not Started |
| NeMo/LoRA promotion | [F76] | Bad checkpoint becomes primary for a brand | Loop 5 test + rollback test | Evaluated before promotion, rollback works | Not Started |
| Bilingual native generation | [C03/F15] | Core differentiator claim is false | T-007, T-008 | AR is native, not MT | Not Started |

**Extend this table to all 114 features before final sign-off.** Any architectural component with no row at final review is an automatic launch-readiness risk.

## 2. Evidence collection rules

Acceptable per test: automated result, screenshot/recording, raw API response, DB query confirming state, log entry with correlation ID, trace, performance numbers, security scan output, code inspection with file/line reference, deployment record, config diff, or a reproducible test case (steps + expected + actual).

**Not acceptable for any P0/P1 item:** "looks good," "tested manually" with no artifact, or a UI screenshot alone as proof of backend correctness (e.g. a campaign "looking scored" is not proof the Nemotron score was computed server-side — require the underlying score log/response).

Four-state tracking model — never conflate these:
- **UNKNOWN** — architecture doesn't specify it.
- **FAILED** — tested, did not pass.
- **NOT TESTED** — no test run yet.
- **NOT APPLICABLE** — architecture explicitly excludes it.

## 3. Defect severity model

- **CRITICAL** — can corrupt data; expose tenant data across the isolation boundary; bypass authorization or a validation-gate hard requirement; cause a materially incorrect AI decision presented as confident/validated; compromise a security control; prevent a critical workflow (onboarding, strategy→campaign, payment, lead capture); cause unrecoverable failure.
- **HIGH** — degrades a core differentiator (bilingual generation, WhatsApp capture, gate accuracy) without full workflow loss; incorrect-but-non-financial data shown; integration failure with a manual workaround.
- **MEDIUM** — feature works with meaningful UX friction, incorrect non-critical metric, missing non-critical observability.
- **LOW** — cosmetic, copy, minor inconsistency with no functional/trust impact.

## 4. Risk register — seed set

| Risk | Cause | Sev | Mitigation | Test | Blocker? |
|---|---|---|---|---|---|
| Cross-tenant leak via Redis cache-key collision | Cache keys not tenant-namespaced | Critical | Enforce `{tenant_id}:{key}` convention | T-019 (Redis surface) | Yes |
| LLM invoked despite KCS<0.70 | Phase 1 implemented as post-hoc filter, not true pre-call gate | Critical | Instrument model-call layer to hard-block | Boundary test | Yes |
| Double-charge on DODO retry | Non-idempotent payment webhook handling | Critical | Idempotency key on payment intents | T-023 | Yes |
| Arabic output is machine-translated | GLM4.7 routing bypassed under load, falls back to English-only model | High | Enforce model-routing assertion; native-speaker QA every release | T-007, T-008 | P1 |
| RLHF corpus polluted by duplicate webhooks | No webhook idempotency key | High | Dedup by platform event ID | Loop 3 test | P1 |
| Undefined performance targets discovered post-launch | No SLAs defined pre-launch | Medium–High | Define targets before GA, load test against them | Performance plan | Conditional |
| Quarantined (>15% drift) model manually bypassed to production | No enforced human-approval gate on override | Critical | Enforce Human Approval Gate node in code; test the bypass path itself | Drift boundary + bypass-path test | Yes |

## 5. Release gates

**P0 blockers (100% green, no exceptions):** all P0-marked matrix rows · full tenant isolation (§4 in ai-governance file) · auth/IDOR items · Phase 1/2 hard-gate tests · payment idempotency · P0 checklist rows below.

**P1 blockers (green, or explicit time-boxed accepted-risk sign-off from engineering + product):** bilingual-generation authenticity · integration resilience for launch-enabled platforms · RLHF Loop 3/4 correctness · observability on every P0 workflow.

**P2 acceptable with approval:** non-critical defects, lower-traffic screen polish, undefined-but-tracked performance targets.

**P3 post-launch:** cosmetic issues, copy fixes, automation refinements.

Proposed stage structure (the architecture doesn't define alpha/beta stages — this is explicitly proposed, not confirmed): **Internal/Alpha** — J-01 functional on staging, P0 security/isolation passing. **Pilot** — live DODO Payments, ≥3 integrations verified end-to-end with real sandbox accounts, RLHF corpus collection confirmed functioning. **Beta** — all P0+P1 green, observability wired, one backup/restore drill done. **GA** — full checklist complete, Go/No-Go returns GO or GO-WITH-ACCEPTED-RISKS with sign-off.

## 6. Final pre-launch checklist

| Category | Check | Blocking? |
|---|---|---|
| Tenant isolation | All 11 surfaces verified with two live tenants | Yes |
| AI Governance | Phase 1/2/3 gates tested at every boundary | Yes |
| Quality gate | 0.35 threshold + auto-regenerate under adversarial input | Yes |
| Closed loop | J-01 executes end-to-end on production-like env | Yes |
| Payments | Success/decline/retry/idempotency verified | Yes |
| Compliance | GDPR export+delete across all systems incl. caches | Yes |
| Security | Full security matrix executed, P0/P1 items closed | Yes |
| Bilingual | Arabic native generation + RTL verified by linguistic review | Yes |
| Integrations | Each launch-enabled platform's OAuth+webhook+idempotency verified | Yes |
| Observability | Correlation-ID trace across full closed loop findable | Yes |
| Backup/Recovery | ≥1 real restore drill completed | Yes |
| Performance | Documented targets verified; undefined ones escalated | Conditional |
| Browser/device matrix | Defined and tested, or explicitly waived with rationale | Conditional |
| RTO/RPO | Defined, or explicitly waived pre-launch with rationale | Conditional |
| Rollback | Deployment rollback drill completed | Yes |
| Risk register | Reviewed by eng + product leadership, all P0 risks mitigated/accepted in writing | Yes |

## 7. Go / No-Go framework

**GO** — every "Blocking: Yes" checklist row is PASS with evidence; no open P0 defect anywhere; risk register has zero unmitigated P0 risks.

**GO WITH EXPLICIT ACCEPTED RISKS** — all P0 items pass, but one or more P1 items remain open, each with a written risk description, business owner sign-off, and a committed remediation date. Undefined performance targets/RTO-RPO may sit here only if explicitly accepted in writing, never silently waived.

**NO-GO** — any of: a failed P0 security or tenant-isolation test · a failed P0 data-integrity test (attribution, payments, GDPR) · a Phase 1/2 validation-gate hard failure (LLM invoked despite KCS<0.70, or a hard gate bypassed) · missing evidence for a P0 test or evidence that is "tested manually" with no artifact. **A system with a failed P0 security/data-integrity test is NO-GO regardless of how many other tests pass** — passing-test count never overrides a single failed P0.

Decision is made jointly by Engineering lead, QA/Security lead, and Product/Business owner, recorded with date, evidence links, and a named accountable owner for any accepted risk.

## 8. Test data & automation notes

Build per-tenant datasets: normal · minimum · maximum (5 personas, full 17-integration set) · empty · invalid (malformed Brand DNA JSON, broken URLs) · corrupted (partial write) · duplicate (repeated webhooks, duplicate leads) · large-scale (`ARCHITECTURE GAP` for exact size) · multi-tenant (≥2 fully populated isolated workspaces) · Arabic/RTL (native-authored, not MT fixtures, across all 12 chat languages) · edge cases at every named threshold. For AI: normal/ambiguous/contradictory/insufficient-evidence/malicious (prompt injection)/out-of-domain/adversarial prompts. Never use real customer production data unless explicitly authorized and access-controlled.

Automate first: unit tests for deterministic/scientific models, integration contract tests, security regression (auth/IDOR/tenant isolation), data integrity, core calculations (attribution/scoring/RLHF delta), API contracts, load tests, layout/RTL regression, and the J-01/J-02/J-08 journeys as a standing regression suite. Keep manual: initial partner-account validation, adversarial prompt review, native-speaker linguistic QA, exploratory testing on Kanban/calendar drag-and-drop.
