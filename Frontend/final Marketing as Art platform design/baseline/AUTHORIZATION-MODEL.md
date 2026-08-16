# Marketing As Art — Authorization model

**Status: MODEL PREPARATION. Nothing connected, nothing implemented in the frozen platform.**
This is the inspection-and-design document for CONNECT 02. The platform was read, not changed.

Two states are kept strictly apart throughout:

- **LOCAL PERMISSION SIMULATION** — what exists today: a role the user picks, held in the browser.
  It is a testing mechanism for the gate chain. It is not security.
- **PRODUCTION AUTHORIZATION** — what must exist: capabilities resolved by an identity/authorization
  service and enforced server-side. **NOT CONNECTED.**

---

## 1. Current model, as read from the code

| Aspect | Actual implementation |
|---|---|
| Identity | No provider. `session()` returns an object persisted at `maa.session.v1` in `localStorage` |
| Roles | `editRoles = { owner: 3, editor: 2, viewer: 1 }` — an ordered rank, not a capability set |
| Permission check | `can(name)` compares the session rank against `screenPerms[name]`, defaulting to 1 |
| Scope of the check | **Screen-level only.** Eight screens are gated: `brand-dna`, `audience`, `swot`, `ecosystem`, `strategy`, `campaigndetail`, `payment` at rank 2; `admin` at rank 3 |
| Where enforced | `show()` on navigation, `applyScreenState()` (renders a PERMISSION DENIED state block), `hydrateForms()` (read-only fields), and `gatedAction()` |
| Gate chain | `gatedAction(label)`: permission → connectivity (`online()`) → destructive confirmation → audit → `backendSheet()`. No action can skip it |
| Destructive detection | Regex on the action label: delete, remove, disconnect, reset, clear, revoke, stop, pause, archive, unlock, lock, restore, wipe, purge, terminate |
| Execution | Never claimed. Every gated action audits `HELD AT EXECUTION GATE · NO BACKEND` and writes no change |
| Audit of decisions | `ACTION BLOCKED · PERMISSION` / `BLOCKED AT PERMISSION GATE`, `ACTION BLOCKED · OFFLINE`, `ACTION CANCELLED`, `ACTION ATTEMPTED` — all with role, object, before, after, result, context, origin, timestamp |
| Role changeable by user | **Yes** — Settings, `setRole()`, audited. Labelled in the UI as a local session simulation |
| Governance surface | Transparency screen, `EXECUTION PERMISSIONS` tab, lists the three roles and shows `IDENTITY PROVIDER · UNAVAILABLE` |
| Bypass found | None. Every consequential path routes through `gatedAction()` |

### Verified behaviour of the current model (run locally, this session)

| Role | brand-dna | admin | payment | war room | passes gate (rank ≥ 2) |
|---|---|---|---|---|---|
| viewer | denied | denied | denied | allowed | no |
| editor | allowed | denied | allowed | allowed | yes |
| owner | allowed | allowed | allowed | allowed | yes |

Source: LOCAL SIMULATION. This is a correctness test of the local gate, **not** a security test.

### The gap, stated precisely

1. **APPROVE and EXECUTE do not exist.** Anything above viewer that reaches a screen can attempt every
   consequential action on it. Approval authority and execution authority are the same authority today.
2. **Permissions are screen-scoped, not action-scoped.** `can('campaigndetail')` is one answer for
   editing a campaign, approving it and launching it.
3. **No organisation/brand/workspace dimension.** `can()` takes a screen name and nothing else.
4. **No approved-version binding.** Nothing ties an approval to the version that was approved.
5. **Client-authoritative.** The role lives in `localStorage` and the user can change it.

Because of 1 and 2, the product **must not** claim enterprise separation of approval and execution until
CONNECT 02 is implemented against a real authorization service.

---

## 2. Production target — capability model

Capabilities, not ranks. A rank forces `EXECUTE` to imply `APPROVE`, which is exactly what must not
happen.

| Capability | Grants |
|---|---|
| `VIEW` | Read a resource |
| `EDIT` | Create, change, submit for approval |
| `APPROVE` | Approve a submitted version. **Does not grant execution** |
| `EXECUTE` | Request execution of an already-approved version. **Does not grant approval** |
| `ADMIN` | Manage users, roles, integrations, billing, governance policy, audit retention |

Resolution order: `ORGANIZATION → BRAND → WORKSPACE → RESOURCE → ACTION`. The most specific grant wins,
and an organisation-level grant must never silently override a brand-level restriction. A user may hold
`EDIT` on brand A and only `VIEW` on brand B in the same session.

Governed workflow, replacing "edit then run":

```
CREATE / EDIT → SUBMIT FOR APPROVAL → APPROVAL → EXECUTION AUTHORIZATION → EXECUTE
```

Three interface states that must stay visually distinct:
`APPROVAL REQUIRED` ≠ `EXECUTION AUTHORIZED` ≠ `EXECUTION CONFIRMED`.
The first two say nothing has happened yet. Only the third may follow an external confirmation.

Separation of duties, to be a backend policy flag: whether the same identity may both approve and
execute the same object. Default should be **no** for destructive and spend-bearing actions.

---

## 3. Proposed production role mapping — REQUIRES BACKEND / IDENTITY CONFIRMATION

Derived from the behaviour the frozen product actually describes (the governance screen states owner as
"full edit, approve, activate, governance", editor as "edit and submit for approval", viewer as
"read-only across governed screens"). Not yet confirmed by any identity provider.

| Prototype role | Proposed capabilities |
|---|---|
| `viewer` | VIEW |
| `editor` | VIEW, EDIT |
| `owner` | VIEW, EDIT, APPROVE, EXECUTE, ADMIN |

Two roles have no prototype equivalent and exist only in the target model:

| Target role | Proposed capabilities |
|---|---|
| `approver` | VIEW, APPROVE |
| `executor` | VIEW, EXECUTE |

`owner` holding both APPROVE and EXECUTE is what the current product implies, but it is also the exact
combination separation-of-duties policy usually forbids. **Open question for the identity owner:** should
`owner` be able to approve and execute the same object, or must a second identity always execute what an
owner approved? Recorded as unresolved rather than assumed.

---

## 4. Governed action matrix — target

`—` = not granted. Read as the *minimum* capability required.

| Domain | Action | Required |
|---|---|---|
| Brand DNA | View | VIEW |
| | Edit fields / upload assets | EDIT |
| | Submit for approval | EDIT |
| | Approve | APPROVE |
| | Activate (propagate as context) | EXECUTE |
| | Restore a previous version | EXECUTE |
| Strategy | Create / edit | EDIT |
| | Approve | APPROVE |
| | Execute | EXECUTE |
| Campaign | Create / edit | EDIT |
| | Approve | APPROVE |
| | Launch | EXECUTE |
| | Pause / stop | EXECUTE |
| Forecast | Enter assumptions, save scenario | EDIT |
| | Apply a scenario to a plan | APPROVE |
| KPI | Enter actuals / targets | EDIT |
| | Publish as reported figures | APPROVE |
| SWOT · Personas · Competitors | Edit records | EDIT |
| | Delete a record | EDIT + destructive confirmation |
| Integrations | View state | VIEW |
| | Connect | ADMIN |
| | Disconnect | ADMIN |
| | Trigger sync | EXECUTE |
| Payments | View plan and invoices | VIEW |
| | Change plan / payment method | ADMIN |
| Users | View | VIEW |
| | Invite / remove user | ADMIN |
| | Change a user's role | ADMIN |
| Memory | View | VIEW |
| | Add / correct an entry | EDIT |
| | Delete an entry | ADMIN |
| Governance | View policy | VIEW |
| | Change policy | ADMIN |
| Audit | View | VIEW |
| | Export | VIEW |
| | Clear the log | ADMIN |
| Execution | Any external write | EXECUTE, on an APPROVED version |
| Exports | Export a report | VIEW |
| Brand data | Reset brand data | ADMIN + destructive confirmation |

No permission was invented beyond the five capabilities; each action takes the minimum.

---

## 5. Approval and execution integrity — backend requirements

An approval record must carry: who approved, what object, **which version**, when, under which policy
version, and current status. If the object changes after approval, the prior approval no longer
authorises the new version — re-approval is required. Execution must reference the approved version id;
a request naming `v1.5` against an approval for `v1.4` must be rejected by the server, not by the browser.

Approval and execution status must be unforgeable from browser state. A client that edits
`localStorage` must not be able to change role, capabilities, approval status, execution status or
subscription status. The server re-checks every one of them.

---

## 6. Audit requirements for permission decisions

Every governed attempt, allowed or denied, records: USER, ROLE / CAPABILITIES, ACTION, OBJECT,
**REQUIRED CAPABILITY**, DECISION, RESULT, CONTEXT, ORIGIN, TIMESTAMP. The current audit writes all of
these except `REQUIRED CAPABILITY` and an explicit `DECISION` field — those two are the additions CONNECT
02 must make. Existing result vocabulary stays: `ACTION BLOCKED · PERMISSION`,
`BLOCKED AT PERMISSION GATE`, `ACTION CANCELLED`, `HELD AT EXECUTION GATE · NO BACKEND`. A successful
execution is recorded only on external confirmation. Audit write failure stays visible
(`NOT RECORDED · LOCAL AUDIT WRITE FAILED`), never silent.

---

## 7. Identity provider contract

Authoritative values required per session: USER ID, ORGANIZATION ID, BRAND / WORKSPACE ID, ROLE,
CAPABILITIES (per scope), SESSION (issue, expiry, revocation), ACCOUNT STATUS. No provider is connected
and no provider response is simulated: the truthful state is **IDENTITY PROVIDER · NOT CONNECTED**.

When identity is connected: the Settings role switch must stop controlling authorization, and users must
not be able to change their own role. Until then it stays, labelled as a local session simulation,
because it is the only way to exercise the gates.

---

## 8. CRM authority — blocker unchanged

The `/crm` copy is untouched and remains an **UNVERIFIED PRODUCTION CONTENT BLOCKER**. When vendors are
reachable, CRM authority must distinguish READ, WRITE, SYNC and ADMIN according to each vendor's actual
scopes — not according to a model assumed here.

---

## 9. Negative test matrix

Rows marked LOCAL SIMULATION were exercised against the current three-role model this session. Rows
marked NOT TESTABLE cannot be exercised because the capability or the backend does not exist.

| # | Attempt | Expected | Actual | Result | Source |
|---|---|---|---|---|---|
| 1 | Viewer opens a gated screen | PERMISSION DENIED state | denied on all 8 gated screens | PASS | LOCAL SIMULATION |
| 2 | Viewer edits fields | Read-only | fields read-only via `hydrateForms` | PASS | LOCAL SIMULATION |
| 3 | Viewer runs a governed action | Blocked, audited | blocked at permission gate | PASS | LOCAL SIMULATION |
| 4 | Editor opens admin | Denied | denied (rank 2 < 3) | PASS | LOCAL SIMULATION |
| 5 | Editor approves | Should be denied | **no APPROVE capability exists — not distinguished** | GAP | LOCAL SIMULATION |
| 6 | Editor executes | Should be denied | **no EXECUTE capability exists — not distinguished** | GAP | LOCAL SIMULATION |
| 7 | Approver executes | Should be denied | role does not exist | NOT TESTABLE | — |
| 8 | Executor approves | Should be denied | role does not exist | NOT TESTABLE | — |
| 9 | Non-admin manages users | Denied | admin screen gated at rank 3 | PASS | LOCAL SIMULATION |
| 10 | Unauthorised destructive action | Blocked before confirmation | permission precedes confirmation in `gatedAction` | PASS | LOCAL SIMULATION |
| 11 | Expired session acts | Denied | no session expiry exists | NOT TESTABLE | — |
| 12 | Disconnected identity acts | Denied | no identity to disconnect | NOT TESTABLE | — |
| 13 | Modified browser state acts | Denied server-side | **succeeds locally — role is client-owned** | KNOWN LIMITATION | LOCAL SIMULATION |
| 14 | Cross-brand access (EDIT on A, VIEW on B) | Denied on B | no brand dimension in `can()` | NOT TESTABLE | — |
| 15 | Execute an unapproved version | Rejected | no approval state exists | NOT TESTABLE | — |

Rows 5, 6 and 13 are the substance of the blocker. Rows 7, 8, 11, 12, 14 and 15 become testable only
when the authorization service exists.

---

## 10. Security scan

Re-run over the platform, website, User Guide, shared dictionary and QA harness after this pass: no API
keys, tokens, payment secrets, webhook secrets or service credentials. Nothing was introduced. Local
stores hold user content, UI state, the simulated session and the audit log — no secrets.

---

## 11. Status

```
LOCAL AUTHORIZATION MODEL          VERIFIED (gate chain, screen gating, denial audit, destructive order)
APPROVE / EXECUTE SEPARATION       NOT IMPLEMENTED · production blocker, documented above
PRODUCTION AUTHORIZATION           NOT CONNECTED
IDENTITY PROVIDER                  NOT CONNECTED
SERVER-SIDE ENFORCEMENT            NOT CONNECTED
MULTI-BRAND AUTHORIZATION          NOT IMPLEMENTED
APPROVED-VERSION BINDING           NOT IMPLEMENTED
ROLE MAPPING                       PROPOSED · REQUIRES BACKEND / IDENTITY CONFIRMATION
PLATFORM CHANGES THIS PASS         NONE
```

**Next step, not taken here:** implement the capability structure locally — a capability set on the
simulated session, action-scoped checks in `gatedAction`, `REQUIRED CAPABILITY` and `DECISION` in the
audit record, and the three-state approval/execution vocabulary in the governance surface — so rows 5–8
of the negative matrix become testable. That touches the frozen platform's logic class and needs an
explicit go-ahead plus a governance and localization regression, since new strings mean new dictionary
entries.


---

## 12. CONNECT 03 preparation — governance decision and local capability layer

Date: 2026-08-15 · Platform logic changed. No visual redesign, no new screens, no route change, no
localization mechanism change.

### 12.1 Governance decision, recorded

An owner **may** approve and execute the same object when the authorization policy explicitly grants both
`APPROVE` and `EXECUTE` to that owner. Mandatory separation is **not** hard-coded.

```
DEFAULT POLICY              A user may APPROVE and EXECUTE if both capabilities are explicitly granted
OPTIONAL POLICY             SEPARATION OF DUTIES · REQUIRED — execution needs a different authorized user
INVARIANT                   APPROVE ≠ EXECUTE, EXECUTE ≠ APPROVE, always two distinct checks
```

The system never infers one capability from the other, even when one identity holds both.

### 12.2 What was implemented — LOCAL AUTHORIZATION SIMULATION · QA ONLY

This is a test harness for the gate chain. It is **not** production security: the profile lives in the
browser and the browser is never the security authority. Production authorization remains
**NOT CONNECTED** and must be enforced server-side.

| Piece | Implementation |
|---|---|
| Capabilities | `VIEW` `EDIT` `APPROVE` `EXECUTE` `ADMIN` — a set, not a rank |
| QA profiles | `qaProfiles` maps profile → capability set |
| Resolver | `caps()` / `hasCap()` — the single place a production provider replaces |
| Required capability | `requiredCap(label)` — action-scoped, from the action label |
| Central gate | `authorize(label, {required, object, approvedBy, screen})` — one path, no per-button logic |
| Policy | `sodRequired()`, toggled by `setSod()`, persisted with the simulated session |
| Scope | `scopeOf()` returns a single local scope — see 12.7 |
| Audit | every decision records profile, capabilities, required capability, decision, scope, simulation flag |

`gatedAction()` now calls `authorize()` first; Brand DNA governance actions and clearing the audit log
call it directly. No consequential path bypasses it.

### 12.3 QA profiles — LOCAL QA PROFILE, not the production role mapping

| Profile | Capabilities |
|---|---|
| `viewer` | VIEW |
| `editor` | VIEW EDIT |
| `approver` | VIEW EDIT APPROVE |
| `executor` | VIEW EDIT EXECUTE |
| `owner` | VIEW EDIT APPROVE EXECUTE ADMIN |

Surfaced in Settings with the profile, its capability set, the separation-of-duties switch and a standing
notice: **LOCAL SESSION SIMULATION · NOT PRODUCTION AUTHORIZATION** and **PRODUCTION AUTHORIZATION · NOT
CONNECTED · ENFORCED SERVER-SIDE**. When identity connects, this selector is removed from production
behaviour and the provider becomes authoritative.

### 12.4 Required-capability mapping — implemented and verified

| Action | Required | Verified |
|---|---|---|
| View / open / inspect / export | VIEW | yes |
| Edit record · submit for approval · save workspace | EDIT | yes |
| Approve · reject · request changes · unapprove · activate | APPROVE | yes |
| Execute · launch · pause · resume · stop · trigger sync · restore | EXECUTE | yes |
| Manage users · change permissions · connect/disconnect integration · change plan · clear audit log · reset brand data · governance policy | ADMIN | yes |
| Delete a content record (persona, SWOT item, competitor, KPI) | EDIT + destructive confirmation | yes |

Deleting a content record is deliberately **not** ADMIN: it is resource management inside a workspace the
editor already owns, and the destructive confirmation gate still applies. Organisation-level destruction
(audit log, brand data, users, integrations) is ADMIN.

### 12.5 Approval state and version binding

`DRAFT → REVIEW → APPROVED → EXECUTED`, with `APPROVED ≠ EXECUTED` enforced as two capabilities and two
gates. Approval is recorded against a specific version (`approvedVersion`, `approvedBy`). Verified on
Brand DNA:

| Step | Result |
|---|---|
| owner approves v1.2 | `status APPROVED`, `approvedVersion 1.2`, `approvedBy owner` |
| activate v1.2 | allowed — approved version matches |
| create v1.3 | approval invalidated, status returns to DRAFT, audit `APPROVAL INVALIDATED · VERSION CHANGED` |
| activate v1.3 | blocked, audit `ACTIVATION BLOCKED · APPROVAL REQUIRED · NO APPROVED VERSION` |
| editor approves | blocked at permission gate, required APPROVE |
| approver approves v1.3 | allowed, bound to v1.3 |

An edited version never inherits approval from an earlier one.

### 12.6 Negative authorization tests — re-run 15 August 2026

Source: LOCAL SIMULATION. Correctness tests of the local gate, not security tests.

| Attempt | Expected | Actual | Result |
|---|---|---|---|
| viewer → EDIT | blocked | blocked, required EDIT | PASS |
| viewer → APPROVE | blocked | blocked, required APPROVE | PASS |
| viewer → EXECUTE | blocked | blocked, required EXECUTE | PASS |
| editor → APPROVE | blocked | blocked, required APPROVE | PASS |
| editor → EXECUTE | blocked | blocked, required EXECUTE | PASS |
| approver → EXECUTE | blocked | blocked, required EXECUTE | PASS |
| executor → APPROVE | blocked | blocked, required APPROVE | PASS |
| editor → MANAGE USERS | blocked | blocked, required ADMIN | PASS |
| owner → APPROVE | allowed locally | allowed | PASS |
| owner → EXECUTE | reaches execution gate | `HELD AT EXECUTION GATE · NO BACKEND` | PASS |
| owner approves then executes, policy off | both allowed as separate checks | approve allowed; execute reaches gate; nothing executed | PASS |
| approver approves then executes, policy on | blocked | blocked at permission gate (approver holds no EXECUTE at all) | PASS |
| owner approves then executes, policy on | blocked by policy | `ACTION BLOCKED · SEPARATION OF DUTIES` | PASS |
| executor executes what approver approved, policy on | authorized, then held | reaches gate, `HELD AT EXECUTION GATE · NO BACKEND` | PASS |
| unapproved version activated | blocked | `ACTIVATION BLOCKED · APPROVAL REQUIRED` | PASS |

Every blocked attempt changed nothing, wrote an audit event, and stated the required capability, the
current capabilities and that this is a local simulation. **No path records `EXECUTED`.** Rows still
untestable without infrastructure: expired session, disconnected identity, modified client state
(succeeds locally by design — the browser owns the profile), cross-brand scope.

### 12.7 Resource scope — RESOURCE SCOPE · NOT TESTABLE LOCALLY

The prototype carries one organisation, one brand and one workspace. There is no second brand to deny
access to, so a Brand A / Brand B isolation test cannot be run and no result is claimed. `scopeOf()`
records the single local scope on every audit event so the field exists when a real scope arrives. The
production check must resolve `ORGANIZATION → BRAND → WORKSPACE → RESOURCE → ACTION` with the most
specific grant winning.

### 12.8 Audit record

Every authorization decision now records: actor · profile · capabilities · action · object · required
capability · decision · resource scope · timestamp · origin · result · simulation flag. Vocabulary:
`ACTION BLOCKED · PERMISSION`, `ACTION BLOCKED · SEPARATION OF DUTIES`, `ACTION BLOCKED · OFFLINE`,
`ACTION CANCELLED`, `ACTION ATTEMPTED / HELD AT EXECUTION GATE · NO BACKEND`.

### 12.9 Production identity contract — prepared, not connected

Authoritative per session: USER ID · ORGANIZATION ID · BRAND / WORKSPACE ID · ROLE · CAPABILITIES per
scope · SESSION (issue, expiry, revocation) · ACCOUNT STATUS. Production flow:

```
IDENTITY PROVIDER → AUTHENTICATED USER → SERVER-SIDE AUTHORIZATION → CAPABILITIES → RESOURCE SCOPE → ACTION GATE
```

The local resolver is confined to `qaProfiles` + `caps()` + `scopeOf()`; replacing those three with
provider responses requires no UI change. No credentials, tokens, secrets or external calls were added.

### 12.10 Status

```
CAPABILITY MODEL                      IMPLEMENTED · LOCAL QA ONLY
APPROVE / EXECUTE                     SEPARATED · TWO DISTINCT CAPABILITIES AND GATES
SAME-USER APPROVAL + EXECUTION        SUPPORTED WHEN BOTH CAPABILITIES ARE GRANTED
SEPARATION-OF-DUTIES POLICY           SUPPORTED AS AN EXPLICIT GOVERNANCE POLICY
APPROVED-VERSION BINDING              IMPLEMENTED · RE-APPROVAL REQUIRED ON CHANGE
RESOURCE SCOPE                        NOT TESTABLE LOCALLY
PRODUCTION AUTHORIZATION              NOT CONNECTED
IDENTITY PROVIDER                     NOT CONNECTED
SERVER-SIDE ENFORCEMENT               NOT CONNECTED
CONNECT 03                            NOT STARTED
```
