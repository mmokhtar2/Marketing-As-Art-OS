# Marketing As Art — PRE-LAUNCH RELEASE CANDIDATE

| Field | Value |
|---|---|
| Product | Marketing As Art |
| Release | **PRE-CONNECT RELEASE CANDIDATE · PRE-LAUNCH GOVERNANCE CLEANUP** |
| Date | 15 August 2026 |
| Decision | **PRE-CONNECT RELEASE CANDIDATE · READY FOR INFRASTRUCTURE CONNECTION** |
| Not | production-live · fully connected · backend verified · CRM verified · payment verified · execution verified |

---

## 1. Product boundary — read this first

**This is a pre-connect release candidate.** The interface and the local workflows are production-hardened
and verified. Real backend infrastructure is **not connected**. The following are unavailable until
CONNECT, and nothing in the product implies otherwise:

```
IDENTITY                     SERVER-SIDE AUTHORIZATION     BACKEND PERSISTENCE
INTELLIGENCE SERVICES        CRM INTEGRATIONS              PAYMENT PRODUCTION FLOW
WEBHOOK VERIFICATION         EXECUTION SERVICES            REAL BUSINESS DATA
REAL MODEL ROUTING           REAL MODEL OUTPUT             REAL CAMPAIGN EXECUTION
```

---

## 2. Production artifacts and hashes

SHA-256 over the exact bytes on disk, 15 August 2026. Status for every row: **PRE-LAUNCH RELEASE
CANDIDATE**. Historical hashes in `HARDENING.md` (PRE-CONNECT RELEASE CANDIDATE, AUTHORIZATION QA
REVISION, PRE-LAUNCH GOVERNANCE CLEANUP) are preserved and not overwritten.

| File | Role | Bytes | SHA-256 |
|---|---|---|---|
| `Marketing As Art Website.dc.html` | approved production homepage | 88230 | `da832b6e230c86fba1af34a06558a0cd209f97f9fac492e8f175d64f737ecc30` |
| `Marketing As Art Platform.dc.html` | platform · 35 screens | 589568 | `82a212df938bcf2b742db8f0476fb1fb48dc84e1ff4ccaa99f702c1e9ec537d4` |
| `Marketing As Art User Guide.dc.html` | animated User Guide · 18 scenes | 93994 | `fcab1b4f631bd6570f1a30fc35b9daf1ff32115d9955b02fa4f3013026c09a6f` |
| `baseline/ar-dictionary.js` | shared Arabic dictionary | 27862 | `d3b8966ae47b8f7ac1dd17d745bd11e79159b327c3c4edd1afb48218da372b10` |
| `baseline/ARABIC-TERMINOLOGY.md` | authoritative MSA terminology | 7129 | `36d832528ab1936b080fd8e62e5e8bbd3a0b78181a1fabe9fe568bcb64fa0e55` |
| `baseline/HARDENING.md` | hardening + revision history | 63854 | `83c54bf575e6404c4bd3fc6762b196334121b04718f10400c9672aea213b4eb4` |
| `baseline/PRE-CONNECT-READINESS.md` | CONNECT readiness audit | 20662 | `811f63c641f9988f989261b6523f6bc0a52403e48fce46cee6b72533eba4654e` |
| `baseline/AUTHORIZATION-MODEL.md` | authorization model | 22302 | `79432ff202d998dc75fdb7f0d0e37e955b06aa4a2adff03077bea5c4e0122350` |
| `baseline/CONNECT-01-CRM.md` | CRM claim audit | 5693 | `690061e01aa12c16c75ba82ae4bf79760c7136cea4ce0262b1fce4bd11997e84` |
| `qa/platform-viewports.html` | platform viewport harness | 810 | `f46b236a5b1309f42b702b92df1e6e2c537f2cbf3052ecaed087b04993b0b240` |
| `qa/user-guide-viewports.html` | User Guide viewport harness | 2567 | `a94885dc0a8aba2c67b9cd516bcf12c87a49a838b96206f234cbc280c90cfe54` |

**Removed and to remain removed:** `MAA Website.dc.html` — superseded early website draft, deleted for
carrying a prohibited feature-count statistic. The approved homepage is
`Marketing As Art Website.dc.html`.

---

## 3. Verified status

| Area | Status | Evidence |
|---|---|---|
| Local QA | **VERIFIED** | 35 / 35 routes mount, navigate and return; zero dead routes; zero console errors; zero unhandled rejections |
| Localization · platform | **VERIFIED** | EN → AR → EN across all 35 screens; English restored line-for-line (the rotating slogan is designed to rotate); zero unintended English |
| Localization · User Guide | **VERIFIED** | 18 / 18 scenes, EN → AR → EN, English restored exactly |
| RTL / LTR | **VERIFIED** | `dir` flips `ltr` → `rtl` → `ltr` on both artifacts |
| Dynamic chrome | **VERIFIED** | dialogs, toasts, notifications, search, ARIA, state blocks and provenance render MSA |
| Responsive | **VERIFIED** | ten live viewports (390×844, 393×852, 430×932, 768×1024, 844×390, 932×430, 1024×1366, 1280×800, 1440×900, 1920×1080); 0 px horizontal overflow at every width; no control outside the viewport; five 44 px mobile tabs |
| User Guide controls | **VERIFIED** | play, pause, next, back, restart, 8 stage jumps, arrow keys, space, progress readout, language switch |
| Authorization | **VERIFIED · LOCAL SIMULATION ONLY** | full matrix with the policy off and on; APPROVE ≠ EXECUTE; version-bound approval; separation of duties blocks same-user execution |
| Execution gate | **VERIFIED** | every execution ends at `HELD AT EXECUTION GATE · NO BACKEND`; zero records claim EXECUTED |
| Security | **VERIFIED CLEAN** | zero API keys, tokens, payment secrets, OAuth secrets, webhook secrets or private keys in any active client file; browser storage holds only the application's own keys |
| Storage | **VERIFIED** | valid read/write; corrupt payload quarantined once and never overwritten; fallback on repeat reads; blob reaping; audit, language and session persistence |
| Audit | **VERIFIED** | every new record carries actor, profile, capabilities, required capability, decision, resource scope, timestamp, origin, result and the simulation flag |
| Truthfulness | **VERIFIED** | every intelligence surface resolves to user input, local simulation, a local system record, or a NOT CONNECTED / UNAVAILABLE / NOT COMPUTED state |

Nothing above is inferred. Each row was run in a live preview.

---

## 4. Content and brand governance — final scan

Project-wide scan of all active production artifacts (source files, not the mounted DOM).

| Check | Result |
|---|---|
| `114` | **ZERO** |
| Any feature-count claim | **ZERO** |
| "Arabic Native" or equivalent | **ZERO** |
| Named scientific institution | **ZERO** |
| Institutional endorsement / validation / affiliation | **ZERO** |
| Fabricated research, performance, revenue, ROAS, conversion, accuracy or customer results | **ZERO** |
| False backend-connection or execution claim | **ZERO** |
| Brand abbreviated in user-facing copy | **ZERO** — the product and website say Marketing As Art in full |

Scope of the zeros: the three user-facing artifacts (`Marketing As Art Website.dc.html`,
`Marketing As Art Platform.dc.html`, `Marketing As Art User Guide.dc.html`), the shared dictionary, the
terminology reference and both QA harnesses. Every one is clean.

**Recorded distinction — internal, never rendered.** The prohibited strings do occur in three
non-rendered files, always as the record of their own prohibition or absence: `CLAUDE.md` (the project's
rule file), `baseline/HARDENING.md` and `baseline/PRE-CONNECT-READINESS.md` (scan results stating
"absent" / "VERIFIED ZERO"), and this manifest. Separately, `maa.` appears as the localStorage key prefix
(`maa.lang`, `maa.session.v1`, `maa.audit.v1`) — a technical identifier, permitted, and never shown as the
brand name. These matches are intentional and are not user-facing content.

Brand assets unchanged: the official circular logo (`brand/logo-mark.png`), the approved lockup, the 18
approved slogan pairs and the approved visual identity. No alternate or abbreviated mark exists.

Arabic is represented only as the capability actually implemented: MSA, RTL, a localized interface, driven
by the approved terminology dictionary. No stronger claim appears anywhere.

---

## 5. User Guide — release state

Eighteen scenes in one continuous player, EN / AR, RTL / LTR, keyboard and touch controls, responsive,
official logo, approved slogans. It explains what the system does, how it works, how the six intelligence
stages connect and what each contributes, how intelligence becomes decision, decision becomes creation,
creation becomes action, action becomes learning, and how memory improves later decisions — plus
governance, provenance, execution gates and ARIA.

Business impact stays qualitative: better decisions, faster execution, stronger governance, continuous
learning. The guide states **no** revenue, ROAS, conversion, customer-count, performance-percentage or
model-accuracy figure, **no** scientific validation, and **no** feature-count statistic.

---

## 6. CONNECT readiness matrix

| Capability | State |
|---|---|
| Identity | **NOT CONNECTED** |
| Server-side authorization | **NOT CONNECTED** |
| Backend persistence | **NOT CONNECTED** |
| Intelligence | **NOT CONNECTED** |
| CRM | **BLOCKED BY INFRASTRUCTURE · CLAIM UNVERIFIED** |
| DODO Payments | **NOT CONNECTED · NOT PRODUCTION VERIFIED** |
| Webhooks | **NOT CONNECTED** |
| Execution | **NOT CONNECTED** |
| Real business data | **NOT CONNECTED** |
| Resource isolation | **NOT TESTABLE LOCALLY** |
| Device QA | **NOT VERIFIED** |
| Screen reader | **NOT VERIFIED** |
| OS reduced-motion test | **NOT VERIFIED** |

### CRM · CONNECT 01

Claim unchanged and unverified: two-way sync, vendor write-back, "within seconds". No credentials, no
sandbox, no OAuth flow, no token store, no webhook receiver, no write path, no sync clock — therefore **no
functional verification, no latency verification, no production confirmation**. Detail and the test
protocol: `baseline/CONNECT-01-CRM.md`.

### Authorization

Five capabilities (VIEW, EDIT, APPROVE, EXECUTE, ADMIN), APPROVE ≠ EXECUTE, version-bound approval and an
optional separation-of-duties policy are implemented and verified as **LOCAL AUTHORIZATION SIMULATION · QA
ONLY**. The browser is never the security authority. Production authorization is **NOT CONNECTED** and
must be enforced server-side. Detail: `baseline/AUTHORIZATION-MODEL.md`.

---

## 7. Known limitations and NOT VERIFIED items

| Item | State | Why |
|---|---|---|
| iOS physical-device behaviour | **NOT VERIFIED** | requires a physical device |
| Android physical-device behaviour | **NOT VERIFIED** | requires a physical device |
| Real safe-area behaviour | **NOT VERIFIED** | requires a physical device |
| On-device font scaling | **NOT VERIFIED** | requires a physical device |
| Assistive technology / screen reader | **NOT VERIFIED** | requires real assistive technology |
| OS-level reduced-motion setting | **NOT VERIFIED** | requires an OS toggle; the CSS guard exists and is not animation-dependent |
| Resource isolation (Brand A vs Brand B) | **NOT TESTABLE LOCALLY** | one organisation, one brand, one workspace exist |
| Expired session, disconnected identity, modified client state | **NOT TESTABLE** | no identity provider and no server to enforce against |
| Audit as compliance evidence | **BLOCKED** | device-local, capped, no backend copy |
| Environment separation (dev / staging / production) | **NOT ESTABLISHED** | one prototype environment |
| Backup, restore, rollback | **NOT DEFINED** | no server-side data to protect |

None of these is converted to a pass.

---

## 8. Release decision

```
PRE-CONNECT RELEASE CANDIDATE · READY FOR INFRASTRUCTURE CONNECTION

NOT PRODUCTION-LIVE      NOT FULLY CONNECTED      NOT BACKEND VERIFIED
NOT CRM VERIFIED         NOT PAYMENT VERIFIED     NOT EXECUTION VERIFIED
```

**The release candidate is frozen.** No UI, localization, visual, User Guide or architecture edit, and no
new functionality. Only a genuine release blocker reopens these artifacts.

---

## 9. Next phase — CONNECT, on explicit authorization only

Begins only with real infrastructure and credentials. None of it starts automatically.

```
01 IDENTITY / AUTHENTICATION        06 DODO PAYMENT PRODUCTION VERIFICATION
02 SERVER-SIDE AUTHORIZATION        07 WEBHOOKS / SUBSCRIPTION STATE
03 BACKEND PERSISTENCE              08 EXECUTION SERVICES
04 REAL DATA SOURCES / INTELLIGENCE 09 RESOURCE ISOLATION
05 CRM INTEGRATIONS                 10 END-TO-END PRODUCTION VALIDATION
```

Standing rule: if the system has not actually verified it, the system does not claim it. VERIFIED, NOT
VERIFIED, NOT CONNECTED, BLOCKED, UNAVAILABLE and NOT TESTABLE are used as they are, and an unavailable
state is never replaced with simulated success.
