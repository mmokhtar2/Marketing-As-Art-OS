# Marketing As Art — Pre-CONNECT readiness

**Status: PRE-CONNECT RELEASE CANDIDATE.** Nothing is connected. This document is an audit of what
CONNECT will require; it makes no claim that any dependency is available, and it names no API, endpoint,
credential or capability that is not already present in this project.

Vocabulary used throughout, with no ambiguity:

- **VERIFIED** — exercised in this environment and passed.
- **NOT VERIFIED** — not exercised; no claim either way.
- **NOT CONNECTED** — no authentication and no data exchange exists.
- **BLOCKED** — a specific, named obstacle prevents progress.
- **REQUIRES INFRASTRUCTURE** — cannot begin until credentials or services exist outside this project.

---

## 1. Frozen baseline — PRE-CONNECT RELEASE CANDIDATE

Frozen 15 August 2026. SHA-256 over the exact bytes on disk at freeze time.

| File | Size | SHA-256 |
|---|---|---|
| `Marketing As Art Website.dc.html` | 88,230 B | `da832b6e230c86fba1af34a06558a0cd209f97f9fac492e8f175d64f737ecc30` |
| `Marketing As Art Platform.dc.html` | 574,920 B | `b8817a2c545305929f18e04236d8df923912b964a61dd513d660d02143c94877` |
| `Marketing As Art User Guide.dc.html` | 93,994 B | `fcab1b4f631bd6570f1a30fc35b9daf1ff32115d9955b02fa4f3013026c09a6f` |
| `baseline/ARABIC-TERMINOLOGY.md` | 7,129 B | `36d832528ab1936b080fd8e62e5e8bbd3a0b78181a1fabe9fe568bcb64fa0e55` |
| `baseline/ar-dictionary.js` | 27,862 B | `d3b8966ae47b8f7ac1dd17d745bd11e79159b327c3c4edd1afb48218da372b10` |
| `baseline/HARDENING.md` | 48,752 B | `8f6c2c9a21d1396963b741d4d9079880bcda7af4772b5380e92585bdbb072dea` |
| `qa/user-guide-viewports.html` | 2,567 B | `a94885dc0a8aba2c67b9cd516bcf12c87a49a838b96206f234cbc280c90cfe54` |
| `brand/logo-mark.png` | 1,991,093 B | `e8ae897535f46952187af25ed2dff8c8aeb035fa4d0fe08ec5f2b11b2592b213` |

`baseline/HARDENING.md` changes when this pass is recorded in it; its hash above is the value at the
moment of freezing and is expected to move. Every other hash must not change without a recorded blocker.

**Platform dictionary: FROZEN.** The 35-screen platform keeps its synchronous in-file dictionary. It is
not migrated to `baseline/ar-dictionary.js` in this phase. The User Guide alone consumes the shared
module. Any future unification is a controlled migration gated on a complete 35-screen EN → AR → EN
regression.

---

## 2. The three open QA limitations — still NOT VERIFIED

| # | Item | Status | Exact limitation |
|---|---|---|---|
| A | Physical iOS / Android device behaviour | NOT VERIFIED | No mobile hardware or device farm reachable from this environment. Real touch input, on-device font scaling, browser chrome insets and non-zero safe-area values were never exercised. Browser viewport emulation is not a substitute and is not being counted as one. |
| B | Screen-reader testing with real assistive technology | NOT VERIFIED | No VoiceOver, NVDA, JAWS or TalkBack available. Roles, tab order, focus rings and the live region were verified structurally in the DOM only. Announcement order and quality are unknown. |
| C | OS-level `prefers-reduced-motion` | NOT VERIFIED | The OS setting cannot be toggled here. The guard rule exists and no element depends on animation to become visible, but the media query was never evaluated in its true state. |

None of these may be promoted to PASS on the basis of browser simulation.

---

## 3. CONNECT readiness matrix

Facts only. Every "required credential / API" below is stated as a *requirement to be determined from the
vendor's own documentation when access exists* — none is asserted as known.

### IDENTITY — NOT CONNECTED · REQUIRES INFRASTRUCTURE

| Field | Current fact |
|---|---|
| Purpose | Real user, organisation, workspace, brand and session context |
| Present implementation | `maa.session.v1` in `localStorage`; role chosen by the user in Settings |
| Required credential | Identity provider not selected. No provider, tenant or client credential exists in this project |
| Required API | To be determined from the chosen provider |
| Required env var | None exists; no server component exists to hold one |
| Required webhook | Session revocation / logout propagation, if the provider supports it |
| Required permission | Read user profile, organisation membership, role assignment |
| Blocker | No provider chosen, no credentials, no server |
| Validation test | Sign in as three distinct users in different roles; confirm role, organisation and workspace come from the provider and cannot be altered client-side |
| Rollback | Provider disabled → application returns to the local session simulation, which must then be labelled as such |

**Production rule, recorded now:** once identity is connected, the Settings role switch must be removed
or disabled in production builds. Users must not be able to change their own role. It stays only while it
is honestly labelled a local session simulation. Do not remove it before the provider exists — that would
leave the prototype with no way to exercise the permission gates.

### PERMISSIONS — NOT CONNECTED · REQUIRES INFRASTRUCTURE

Current model in code: `editRoles = { owner: 3, editor: 2, viewer: 1 }`, with per-screen minimums
`brand-dna, audience, swot, ecosystem, strategy, campaigndetail, payment: 2` and `admin: 3`. The five
production levels (VIEW, EDIT, APPROVE, EXECUTE, ADMIN) are a superset of this and must be mapped, not
replaced: APPROVE and EXECUTE do not exist as distinct levels today.

| Field | Current fact |
|---|---|
| Blocker | Permissions resolve from a locally-stored role the user controls. Advisory only |
| Validation test | Each role attempts every gated action; every denial must be enforced server-side, not only hidden in the UI |
| Rollback | Authorisation service unavailable → deny by default, never allow by default |

The existing local gate chain remains the fallback and must not be weakened.

### DATABASE / PERSISTENCE — NOT CONNECTED · REQUIRES INFRASTRUCTURE

Everything persists in the browser today. Complete inventory of what must migrate:

| Local store | Key / name | Holds | Migrates to |
|---|---|---|---|
| localStorage | `maa.brand.v1` | Brand DNA fields and version snapshots | Authenticated workspace record |
| localStorage | `maa.ws.v1` | Workspace state across screens | Authenticated workspace record |
| localStorage | `maa.forms.v1` | Screen form drafts | Server draft store |
| localStorage | `maa.audit.v1` | Audit events, capped at 500 | Server-side append-only audit log |
| localStorage | `maa.notif.v1` | Notification read state | Server notification state |
| localStorage | `maa.session.v1` | Simulated session and role | Identity provider session |
| localStorage | `maa.lang` | Language preference | May legitimately stay device-local |
| IndexedDB | `maa-assets` v1 | Uploaded brand and competitor asset blobs | Production object storage |

For each: owner is the organisation; schema is whatever the current record shape defines and must be
formalised before migration; validation must reject partial or corrupted payloads (the existing corruption
guards stay); failure behaviour is to keep the local copy and surface the failure; rollback is to continue
reading the local copy. **No migration without real infrastructure, and none without a rollback path.**

### STORAGE — NOT CONNECTED · REQUIRES INFRASTRUCTURE

Blob storage is IndexedDB with reference-counted reaping across live records and version snapshots.
Production needs object storage with signed access, retention and per-brand scoping. Local versioning
behaviour stays untouched until a production equivalent exists.

### AUDIT — NOT CONNECTED · BLOCKED for compliance use

Device-local, capped at 500 events, sheds to the last 100 under storage pressure, and surfaces
`NOT RECORDED · LOCAL AUDIT WRITE FAILED` with a toast when a write fails. That failure-visible behaviour
is correct and must be preserved server-side. Record shape already captures WHO, ROLE, ACTION, OBJECT,
BEFORE, AFTER, RESULT, CONTEXT, ORIGIN, TIMESTAMP. Blocker: no durable server-side log exists, so the
audit trail is not usable as compliance evidence today.

### INTELLIGENCE — NOT CONNECTED · REQUIRES INFRASTRUCTURE

The highest-value dependency and the one most easily faked. It must not be.

Interface contract each intelligence operation must satisfy before its result may be shown as
intelligence rather than as user input or local calculation:

```
INPUT (brand / audience / market context, explicitly scoped)
  → MODEL / ENGINE     identifier supplied by the backend, never assumed
  → EVIDENCE           the records the answer rests on, countable and openable
  → CONFIDENCE         computed by the backend, or absent
  → OUTPUT
  → PROVENANCE         SOURCE · DATA WINDOW · TIMESTAMP · MODEL/ENGINE · EVIDENCE · CONFIDENCE · LAST UPDATED
  → AUDIT              written before the result is displayed
```

Any field the backend does not supply renders `UNAVAILABLE`. Nothing is inferred. Until the backend
exists, the three-way distinction USER INPUT / LOCAL SIMULATION / MARKETING AS ART INTELLIGENCE ·
NOT CONNECTED stays exactly as implemented.

### MODEL ROUTING — NOT CONNECTED

Model identifiers already visible in the frozen UI: `llama-3.3-70b`, `llama-3.1-8b`, `deepseek-v4-pro`,
`glm4.7`, `nemotron-safety-guard`, `PARAKEET ASR`, `MAGPIE TTS`. These are named in the interface as the
intended routing set. **No latency, quality, cost, success-rate or last-used value is real**, and none may
be populated until the router reports it. The columns stay empty or `UNAVAILABLE` rather than showing a
placeholder that looks like a production metric.

### BUSINESS DATA — NOT CONNECTED

Brand, audience, customer, competitor, campaign and KPI data are user-entered or absent. Platforms named
in the frozen integration cards: SHOPLINE, Meta, Google Ads, GA4, TikTok, Snapchat, LinkedIn, WhatsApp.
An integration card existing in the UI is not a reason to connect a service. Each remains NOT CONNECTED
until authentication succeeds **and** data actually moves.

### CRM — UNVERIFIED PRODUCTION CONTENT BLOCKER · copy unchanged

The `/crm` card claims two-way sync with HubSpot, Zoho and Salesforce, with stage changes writing back
"within seconds". Nothing in this build authenticates, reads or writes to any of the three. Per instruction
the copy is untouched.

Validation required per vendor before a single word of that claim may be treated as verified:
authentication method and scopes; read permission; write permission; webhook support; sync direction
actually available; sync frequency; retry behaviour; conflict handling on simultaneous edits; failure
handling; auditability of each write; and **measured** end-to-end latency. "Within seconds" stands or
falls on the measurement, not on the vendor's marketing.

### PAYMENTS (DODO) — UNVERIFIED · REQUIRES INFRASTRUCTURE

The platform states billing runs through DODO Payments in AED. The current payment screen is a UI state
sequence, not a transaction. Full lifecycle to validate when credentials exist: checkout → payment →
provider confirmation → webhook → signature/authenticity validation → subscription state → access
activation. Failure matrix to test: success, failure, cancelled, expired, duplicate webhook, replay,
refund, reversal where applicable, network failure, webhook delay, webhook failure, retry.

**Non-negotiable:** entitlement is never activated from a client-side success screen. Server-verified
transaction state is the only authority.

### NOTIFICATIONS — NOT CONNECTED

Device-local read state only. No delivery channel, no push, no email.

### EXECUTION — NOT CONNECTED

Gate chain stays PERMISSION → CONNECTIVITY → DESTRUCTIVE CONFIRMATION → EXECUTION with no shortcut and no
optimistic state. `EXECUTED` appears only on external confirmation; otherwise
`HELD AT EXECUTION GATE · NO BACKEND` or the real state.

### MONITORING — NOT CONNECTED

No error reporting, uptime, latency or usage telemetry exists. Required before launch so that a failing
integration is observed rather than reported by a customer.

---

## 4. Security scan — VERIFIED clean for this baseline

Scanned `Marketing As Art Platform.dc.html`, `Marketing As Art Website.dc.html`,
`Marketing As Art User Guide.dc.html`, `baseline/ar-dictionary.js` and `qa/user-guide-viewports.html` for
API keys, secrets, bearer tokens, live payment keys and credential-shaped literals: **none found**. No
secret is embedded in HTML, JavaScript, CSS or any public asset. Nothing secret is written to
localStorage or IndexedDB — the stores hold only user-entered content, UI state and the audit log.

This stays true only if it stays true: production secrets belong server-side, never in browser-visible
code, and no webhook secret or payment key may enter this repository.

---

## 5. Environment separation — NOT ESTABLISHED

Development, staging and production do not exist as separate environments; there is one prototype.
Before CONNECT, each needs its own credentials, database, storage bucket, webhook endpoints, payment
environment and integration environment where the vendor supports it. Production credentials must never
be pointed at the prototype.

---

## 6. Multi-brand isolation — NOT VERIFIED against a backend

Locally, workspace and brand scoping exist in the record shape. Nothing has been tested across real
tenants because there are none. Before backend connection, verify that organisation A cannot reach
brand B, and that brand A memory cannot leak into brand B intelligence, across: brand context, memory,
assets, audience, competitors, campaigns, KPIs, audit and integrations.

---

## 7. Backup, restore, rollback — NOT DEFINED

No backup, restore, retention or recovery procedure exists, because there is no server-side data. Define
all of them before any destructive migration. Existing local versioning stays untouched until a
production equivalent is live.

---

## 8. CONNECT order — fixed

```
01 IDENTITY → 02 PERMISSIONS → 03 BACKEND PERSISTENCE → 04 STORAGE → 05 AUDIT →
06 INTELLIGENCE → 07 BUSINESS DATA → 08 CRM / EXTERNAL SYSTEMS → 09 PAYMENTS →
10 EXECUTION → 11 MONITORING → 12 END-TO-END VALIDATION
```

Execution is never connected before governance and audit work. Payments are never connected before
server-side entitlement verification exists. Intelligence is never connected before provenance is
implemented.

Every integration is tested failure-first: success, failure, timeout, unauthorised, forbidden, malformed
response, rate limit, network loss, duplicate event, stale data, partial data, service unavailable — and
in every one of those the interface must return to an honest state.

---

## 9. Data integrity at cutover

When real data arrives it must be identifiable as real. Local simulation records are never silently
promoted to production intelligence, and demo, sample and simulated records never mix with real ones.
The USER INPUT / LOCAL SIMULATION / MARKETING AS ART INTELLIGENCE distinction survives the migration.

---

## 10. Status

| Area | Status |
|---|---|
| Homepage | FROZEN · READY FOR INFRASTRUCTURE |
| Platform, 35 screens | FROZEN · LOCALIZATION COMPLETE |
| User Guide, 18 scenes | FROZEN · HARDENED |
| Responsive QA | VERIFIED (live viewport harness, 11 sizes × 18 scenes × EN/AR) |
| Touch targets | VERIFIED |
| EN / AR | VERIFIED |
| RTL | VERIFIED |
| Accessibility | VERIFIED at browser level only |
| Physical device testing | NOT VERIFIED |
| Real assistive technology | NOT VERIFIED |
| OS-level reduced motion | NOT VERIFIED |
| Identity | NOT CONNECTED |
| Permissions | NOT CONNECTED |
| Production persistence | NOT CONNECTED |
| Storage | NOT CONNECTED |
| Audit durability | BLOCKED · device-local only |
| Backend intelligence | NOT CONNECTED |
| Model routing metrics | NOT CONNECTED · no real values |
| Business data sources | NOT CONNECTED |
| CRM | UNVERIFIED PRODUCTION CONTENT BLOCKER |
| DODO Payments | UNVERIFIED |
| Execution | NOT CONNECTED |
| Monitoring | NOT CONNECTED |
| Environment separation | NOT ESTABLISHED |
| Multi-brand isolation | NOT VERIFIED |
| Backup / restore / rollback | NOT DEFINED |

**PRE-CONNECT READINESS COMPLETE.** The product is HARDENED → FROZEN → PRE-CONNECT READY. It is not
production ready, and must not be described as such until real infrastructure is connected and validated.


---

## 11. CONNECT 01 + CONNECT 02 outcome — 15 August 2026

| Item | State |
|---|---|
| CONNECT 01 · CRM claim | **BLOCKED BY INFRASTRUCTURE** — no credentials, sandbox, webhook access or write path. Claim UNVERIFIED, copy unchanged. `baseline/CONNECT-01-CRM.md` |
| CONNECT 02 · local authorization | Inspected and locally verified: gate chain, screen gating, denial audit, destructive ordering |
| CONNECT 02 · APPROVE / EXECUTE separation | **NOT IMPLEMENTED** — production blocker, modelled in `baseline/AUTHORIZATION-MODEL.md` |
| CONNECT 02 · production enforcement | **BLOCKED BY INFRASTRUCTURE** — no identity provider, no server-side check |
| Permission matrix | Defined across all twenty domains, least privilege, REQUIRES BACKEND CONFIRMATION |
| Negative authorization tests | 6 PASS · 2 GAP · 1 KNOWN LIMITATION · 6 NOT TESTABLE without a backend |
| Multi-brand authorization scope | **NOT IMPLEMENTED** — `can()` has no organisation, brand or workspace dimension |
| Device QA (iOS, Android, safe area, font scaling, assistive technology, OS reduced motion) | **NOT VERIFIED** — requires physical devices |
| Security regression | CLEAN — no keys, tokens or secrets; nothing introduced |
| Platform and User Guide | FROZEN · unchanged by this pass |

Work stops here. CONNECT 03 (identity) does not start until credentials and backend infrastructure exist.


---

## 12. Authorization QA revision — 15 August 2026

| Item | State |
|---|---|
| Capability model (VIEW, EDIT, APPROVE, EXECUTE, ADMIN) | **IMPLEMENTED · LOCAL QA ONLY** |
| APPROVE / EXECUTE | **SEPARATED** — two distinct capabilities and two distinct gates |
| Same-user approval + execution | **SUPPORTED** when both capabilities are explicitly granted |
| Separation-of-duties policy | **SUPPORTED** as an explicit governance policy, not hard-coded |
| Approved-version binding | **IMPLEMENTED** — a changed version requires re-approval |
| Negative authorization matrix | 15 / 15 pass locally; expired session, disconnected identity, modified client state and cross-brand remain NOT TESTABLE |
| Resource scope | **NOT TESTABLE LOCALLY** — one organisation, one brand, one workspace |
| Production authorization | **NOT CONNECTED** — server-side enforcement required |
| Identity provider | **NOT CONNECTED** — contract prepared, no credentials added |
| CRM · payments · intelligence · execution · backend | unchanged — NOT CONNECTED / UNVERIFIED |
| 35-route + EN → AR → EN regression | **CLEAN** |
| Security scan | **CLEAN** — zero credential-shaped literals |
| Baseline | PRE-CONNECT RELEASE CANDIDATE preserved; new AUTHORIZATION QA REVISION hashed in `HARDENING.md` |

The local capability layer is a QA harness. It is not production authorization and must never be
described as one.


---

## 13. Pre-launch governance cleanup — 15 August 2026

| Area | State |
|---|---|
| Superseded website draft | **REMOVED** — deleted from the active project; approved homepage `Marketing As Art Website.dc.html` unchanged |
| Feature-count claim | **VERIFIED ZERO** across all active files |
| "Arabic Native" | **VERIFIED ZERO** |
| Named scientific institution / institutional validation | **VERIFIED ZERO** |
| Brand abbreviation in user-facing copy | **VERIFIED ZERO** |
| 35 platform routes | **VERIFIED** — 35 / 35, no dead routes, no console errors |
| 18 User Guide scenes + controls | **VERIFIED** |
| EN → AR → EN, platform and guide | **VERIFIED** — English restored exactly, RTL/LTR correct, zero unintended English |
| Responsive, 10 viewports | **VERIFIED** — 0 px horizontal overflow at every width |
| Authorization matrix, policy off and on | **VERIFIED** (LOCAL SIMULATION) |
| Storage, audit, truthfulness | **VERIFIED** |
| Security scan | **VERIFIED CLEAN** |
| CRM | **UNVERIFIED · CONNECT 01 BLOCKED BY INFRASTRUCTURE** |
| Identity, backend, intelligence, payments, execution | **NOT CONNECTED** |
| Production authorization | **NOT CONNECTED** — server-side enforcement required |
| iOS / Android devices, assistive technology, OS reduced motion | **NOT VERIFIED** — requires physical devices |
