---
name: maa-prelaunch-verification
description: Runs the Marketing As Art (MAA) OS pre-launch Verification, Validation, Testing & Production Readiness Program — a 25-deliverable, evidence-driven audit derived from the MAA architecture (14 systems, 70 routes, 114 features, 17 AI models, SKB gates, 5-loop RLHF, 17 integrations). Use whenever the user asks to test, verify, audit, QA, security-review, or assess launch/production readiness for MAA OS or any named page/feature (e.g. /strategy-engine, /campaigns, /crm, Brand DNA, Nemotron gate, RLHF, SKB, multi-tenant isolation, /war-room). Also trigger for requests to build a test matrix, traceability matrix, risk register, release gates, or a Go/No-Go decision for this product — even without the word "MAA," if it references its features (Brand Brain, 90-day strategy generation, WhatsApp lead scoring, AED attribution, NeMo fine-tuning). Do NOT use for generic/unrelated software QA with no connection to this architecture.
---

# MAA OS Pre-Launch Verification & Release Readiness

This skill turns a claim like *"is MAA OS ready to launch?"* into an evidence-backed, launch-blocking-aware answer, using the actual MAA architecture as the only source of truth — never inventing components, targets, or SLAs the architecture doesn't state.

## Why this skill exists

Generic QA checklists are useless for this system because MAA OS's real risk lives in three places a generic checklist would never find:
1. A shared **Brand Brain** injected into every AI call across 24+ pages ([F71]) — one bad write corrupts everything downstream.
2. An explicit **3-phase SKB validation gate** (Authority Validation → Constrained Generation → Decision Validation) with hard numeric thresholds (KCS<0.70, Nemotron 0.35, drift 15%, composite-score bands) that must be tested at their exact boundaries, not just "does it look reasonable."
3. **Multi-tenant isolation** across 11 distinct data surfaces (DB, API, Redis cache, vector store, logs, exports, background jobs, etc.) — a leak on any one of them is a P0 breach.

This skill exists to keep every test grounded in those specifics instead of drifting into generic SaaS QA advice.

## When to use this skill

Trigger on any request to test, verify, audit, pressure-test, security-review, or judge launch-readiness for MAA OS or any component named in `references/architecture-facts.md` — even indirectly (e.g. "does the Nemotron scoring actually block bad output?", "can one workspace see another's leads?", "are we ready for beta?").

## How to run the program

Work through these steps in order. Do not skip straight to writing a checklist — the value of this skill is in grounding every test in the real architecture, not in producing generic QA prose.

### Step 1 — Load architecture facts

Read `references/architecture-facts.md` before writing a single test. It is the extracted, structured summary of the MAA architecture (systems, pages, features, AI models, validation-gate thresholds, integrations). Never invent a feature, threshold, or component that isn't in this file or in material the user has supplied directly — if something necessary is missing, say so explicitly using the label `ARCHITECTURE GAP — TESTABILITY UNKNOWN` rather than assuming an implementation.

### Step 2 — Identify what's actually being asked

Most requests will be a *slice* of the full program, not the whole thing — e.g. "review our tenant isolation," "is the quality gate solid," "give me a Go/No-Go." Scope to what's asked, but always check whether the answer depends on an upstream stage of the closed loop (Brand DNA → Audience → Intelligence → Strategy → Campaigns → Execution → Leads/CRM → Analytics → RLHF) and flag it if so. Only build the *entire* 25-deliverable program end to end when the user explicitly asks for the full pre-launch program.

### Step 3 — Pull the right reference file(s)

| Need | Reference file |
|---|---|
| Architecture facts, thresholds, feature IDs | `references/architecture-facts.md` |
| Test matrix rows, functional/E2E/data-flow tests | `references/test-matrix-and-journeys.md` |
| AI governance, SKB validation gates, security, tenant isolation, integrations | `references/ai-governance-security-integrations.md` |
| Performance, reliability, observability, backup, DevOps, frontend, negative/privacy testing | `references/ops-quality-plans.md` |
| Traceability matrix, evidence rules, severity model, risk register, release gates, Go/No-Go, checklist | `references/gates-and-tracking.md` |
| Aug 2026 UI migration & production-fix regressions (4 unconnected intelligence screens, `/war-room` WebSocket contract, data-truthfulness/disclosure-chip contract, canvas token fix, build/route verification) | `references/platform-update-regression-tests.md` |

Load only what the current task needs — these are reference-tier files, not always-loaded context.

### Step 4 — Build the deliverable using the required row shape

Every test, wherever it appears, must carry this shape (never abbreviate it away):

```
ID · Domain · System Area · Component · Objective · Precondition · Input →
Expected Result · Failure Condition · Severity (P0–P3, with a stated reason) →
Evidence Required · Owner · Status
```

Severity is never assigned arbitrarily — always state *why* a test is P0 (data corruption / tenant leak / auth bypass / broken revenue attribution / broken closed loop) vs. P1/P2/P3.

### Step 5 — Apply the evidence bar

For any P0 or P1 item, "looks good" or "tested manually" with no artifact is not acceptable evidence. Require one of: automated test result, screenshot/recording, raw API response, DB query confirming state, log entry with correlation ID, trace, performance numbers, security scan output, code inspection with file/line, deployment record, or a reproducible test case. See `references/gates-and-tracking.md` for the full evidence rules and the four-state tracking model (`UNKNOWN` vs `FAILED` vs `NOT TESTED` vs `NOT APPLICABLE` — never conflate these).

### Step 6 — Never assume readiness

A system with a failed P0 security or data-integrity test is **NO-GO**, no matter how many other tests pass. Passing-test count never overrides a single failed P0. If asked for a Go/No-Go call, apply the exact framework in `references/gates-and-tracking.md` §Go/No-Go — don't soften it.

## Output standards

- Default to Markdown tables for matrices (ID / Objective / Expected / Failure / Severity / Evidence columns) — this is what a QA team will actually execute against.
- Only produce a `.docx`/file deliverable if the user asks to save/export it; otherwise answer inline in the conversation, scoped to what was asked.
- Preserve the architecture's own terminology exactly (e.g. `KCS`, `IKP`, `Nemotron`, `RLHF Loop 1–5`, `Brand DNA`, `AED Revenue Attribution`) — do not paraphrase technical terms into generic QA jargon, since that breaks traceability back to the source architecture.
- When a target/threshold isn't in the architecture, write `PERFORMANCE TARGET REQUIRED` or `ARCHITECTURE GAP — TESTABILITY UNKNOWN` inline rather than inventing a number.

## Quick-reference: hard thresholds to always test at their exact boundary

These recur across almost every deliverable in this skill — keep them close:

| Threshold | Rule | Boundary values to test |
|---|---|---|
| KCS (Knowledge Coverage Score) | <0.70 → LLM never runs, IKP returned | 0.69 / 0.70 / 0.71 |
| Nemotron quality gate | <0.35 → auto-regenerate once | 0.34 / 0.35 / 0.36 |
| Composite score bands | ≥85 pass · 70–84 flag · 50–69 regenerate once · <50 IKP | 49/50, 69/70, 84/85 |
| Drift monitoring | ≤15% auto-promote · >15% quarantine | 14% / 15% / 16% |
| Hot-lead alert | Score ≥75 fires WhatsApp alert | 74 / 75 |
| Persona cap | Max 5 personas per workspace | 5 / 6 |
| NeMo fine-tuning eligibility | ≥500 scored examples | 499 / 500 |
| Freshness | Intelligence ≤90d · Market ≤180d · Pricing ≤365d | at and past each boundary |
| Disclosure-chip states (data-truthfulness contract) | Any unsourced value must render one of exactly 5 states | Any 6th wording, or a plausible number with no chip, is a P0 defect |

## Data-truthfulness contract — check this on every screen, not just new ones

As of the Aug 2026 release this is a platform-wide, explicit product commitment: **no screen may show a specific, plausible-looking number that isn't traceable to a live source.** Unsourced values must render an em dash plus exactly one of `NOT CONNECTED · LOCAL DEMO · LOCAL SIMULATION · FORECAST INPUT · NOT COMPUTED`. This applies with special force to four Intelligence-system screens (`/what-changed`, `/customer-intelligence`, `/voice-of-customer`, `/competitor-radar`) that are frontend-complete but have no connected backend yet — see `references/platform-update-regression-tests.md` for the exact per-screen tests, and `references/architecture-facts.md` §9–§12 for the full contract, the two named fabricated-data defects already fixed once, and the `/war-room` WebSocket contract that must not regress.

## Scope discipline

Stay inside the MAA architecture as documented. If asked to test something with no basis in `references/architecture-facts.md` and not supplied by the user, say so plainly and offer to treat it as a new architecture input rather than guessing at an implementation.
