# Marketing As Art — CONNECT status

Standing vocabulary: **VERIFIED · CONNECTED · PARTIALLY CONNECTED · NOT CONNECTED · BLOCKED · UNVERIFIED ·
NOT TESTABLE · FAILED**. Nothing else is used, and no unavailable state is ever recorded as a pass.

---

## CONNECT 01 — CRM integration · ACCESS ASSESSMENT

| Field | Value |
|---|---|
| System | CRM integration — HubSpot, Zoho, Salesforce |
| Status | **BLOCKED** |
| Date | 15 August 2026 |
| Environment | Frozen pre-connect release candidate. Browser-only, no server, no service environment |
| Credential state | **NONE AVAILABLE FOR ANY VENDOR** |
| Tests run | Infrastructure access assessment only |
| Tests not testable | All 15 functional tests and the entire latency protocol |
| Failures | None — nothing was attempted |
| Latency | **NOT TESTABLE** — no end-to-end path exists to measure |
| Security result | **CLEAN** — no credential-shaped literal anywhere; nothing was introduced by this assessment |
| Governance result | Frozen CRM copy unchanged; claim remains UNVERIFIED |
| Next action | Provision real vendor access, then run the protocol in `baseline/CONNECT-01-CRM.md` |

### Method

The active project was inspected directly — 61 files walked. Checked for configuration or environment
files, vendor endpoints, outbound HTTP calls, OAuth flows, token stores and webhook receivers. Nothing was
simulated and no vendor was contacted.

Findings: **zero** configuration or environment files. **Zero** vendor endpoints. **Zero** outbound calls
from the platform — the only `fetch` calls in the project belong to the runtime's own template loader.
The word "OAuth" appears in interface copy and in these governance documents only; it is not an
implementation. There is no server, so there is no address a vendor webhook could reach.

### Per-vendor infrastructure

Identical for all three vendors, because none of the shared prerequisites exists.

| Requirement | HubSpot | Zoho | Salesforce |
|---|---|---|---|
| Credentials available | MISSING | MISSING | MISSING |
| Sandbox / developer org | MISSING | MISSING | MISSING |
| OAuth flow | MISSING | MISSING | MISSING |
| Token storage | MISSING | MISSING | MISSING |
| Webhook receiver | MISSING | MISSING | MISSING |
| Read path | MISSING | MISSING | MISSING |
| Write path | MISSING | MISSING | MISSING |
| Sync clock / latency instrumentation | MISSING | MISSING | MISSING |
| Permission scopes | **NOT TESTABLE** — to be read from each vendor's own documentation once access exists | same | same |

### Test protocol status

| # | Test | Status |
|---|---|---|
| 1 | Authentication | NOT TESTABLE |
| 2 | OAuth | NOT TESTABLE |
| 3 | Token persistence | NOT TESTABLE |
| 4 | Permission scopes | NOT TESTABLE |
| 5 | Read operation | NOT TESTABLE |
| 6 | Create operation | NOT TESTABLE |
| 7 | Update operation | NOT TESTABLE |
| 8 | Write-back | NOT TESTABLE |
| 9 | Webhook reception | NOT TESTABLE |
| 10 | Synchronization | NOT TESTABLE |
| 11 | Failure handling | NOT TESTABLE |
| 12 | Retry handling | NOT TESTABLE |
| 13 | Duplicate handling | NOT TESTABLE |
| 14 | Disconnect handling | NOT TESTABLE |
| 15 | Reconnect handling | NOT TESTABLE |

Latency evidence standard (unchanged, unmet): minimum 100 end-to-end wall-clock samples per vendor,
reporting successful syncs, failed syncs, timeouts, retries and **p95** — never an average alone. Samples
collected: **0**.

### Claim decision

| Field | Value |
|---|---|
| BEFORE | "Two-way with HubSpot, Zoho and Salesforce. Stage changes made here write back within seconds." |
| MEASURED RESULT | **NONE** — no measurement was possible |
| DECISION | **NO CHANGE.** A copy correction requires evidence just as much as a copy confirmation does; correcting on no evidence would be as unfounded as confirming on no evidence |
| AFTER | unchanged |
| EVIDENCE | none — recorded as absent, not as negative |

The claim stays visible and stays marked **UNVERIFIED**. It must be resolved by measurement or by
correction before launch.

### What would unblock this

Per vendor, in this order: a developer account and sandbox; a registered application with the scopes the
integration needs; a server able to complete an OAuth authorization-code exchange and hold tokens
securely; a publicly reachable, signature-verifying webhook endpoint; and latency instrumentation that
timestamps the request, the source write and the destination write independently. Until all five exist for
a given vendor, that vendor's tests stay NOT TESTABLE.

---

## CONNECT 02–15 — NOT STARTED

Not begun, and not begun automatically. Each requires real infrastructure and explicit authorization.

| # | System | Status |
|---|---|---|
| 02 | Identity + server-side authorization | **NOT CONNECTED** |
| 03 | Backend persistence | **NOT CONNECTED** |
| 04 | Real intelligence layer + model routing | **NOT CONNECTED** |
| 05 | CRM (functional, post-foundation) | **BLOCKED** — depends on CONNECT 01 access |
| 06 | DODO Payments | **NOT CONNECTED · NOT PRODUCTION VERIFIED** |
| 07 | Webhooks | **NOT CONNECTED** |
| 08 | Execution services | **NOT CONNECTED** |
| 09 | Governance (production) | **NOT CONNECTED** — local model verified as simulation only |
| 10 | Audit (server-authoritative) | **NOT CONNECTED** — audit remains device-local |
| 11 | Real-world data | **NOT CONNECTED** — disconnected-state language stays, per domain |
| 12 | Provenance | **NOT CONNECTED** |
| 13 | Memory (provenance-classified) | **NOT CONNECTED** |
| 14 | Device + accessibility QA | **NOT VERIFIED** — requires physical devices and real assistive technology |
| 15 | Production regression | pending — re-run after any integration |

Resource isolation (Brand A vs Brand B, Workspace A vs Workspace B) remains **NOT TESTABLE LOCALLY**: the
environment contains one organisation, one brand and one workspace. It becomes a critical CONNECT test the
moment a real multi-brand environment exists, and any isolation failure is a critical production blocker.

---

## Platform state

**Unchanged.** No artifact was reopened, modified or re-hashed by this assessment. The PRE-LAUNCH RELEASE
CANDIDATE hashes in `baseline/PRE-LAUNCH-RELEASE.md` remain current and valid. The execution gate still
terminates at `HELD AT EXECUTION GATE · NO BACKEND`, and no surface claims a connection, a sync, a
payment or an execution that has not happened.

## Stop conditions

None triggered. No credential leak, authorization bypass, cross-brand access, false execution, false
payment confirmation, false synchronization, invalid webhook acceptance, audit tampering, data loss,
duplicate transaction, unverified production claim, fabricated intelligence or fabricated provenance —
because nothing was connected and nothing was simulated.
