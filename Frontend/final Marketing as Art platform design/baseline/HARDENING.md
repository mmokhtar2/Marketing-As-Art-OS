# Production blocker inventory — hardening pass 1

Date: 2026-08-13 · Baseline: see BASELINE.md · No visual redesign performed.

## Fixed in this pass

| # | Severity | Area | Blocker | Fix |
|---|---|---|---|---|
| H1 | High | Persistence | Corrupted `localStorage` payload (partial write, quota kill, manual edit) could return a non-object and propagate `undefined` through workspace/brand state | All reads routed through `lsJSON()`: type-checked, corrupt payload quarantined once to `<key>.corrupt` (an existing backup is the original corruption and is never overwritten), the bad key is **removed** (not blanked), defaults returned. Empty string is treated as absent, so a recovered key never re-enters the failure path. Verified across two consecutive reads: key absent, backup intact, no write amplification |
| H2 | High | Persistence | `localStorage.setItem` called unguarded in 5 paths (notifications, session role, audit) — throws in private mode / on quota, killing the handler mid-action | Single `lsSet()` wrapper; every write path returns a boolean and surfaces failure |
| H3 | High | Governance | Audit write failure was silently swallowed (`catch (err) {}`) — governance events could vanish with no signal | Audit now sheds to last 100 and retries; if still failing the event is marked `NOT RECORDED · LOCAL AUDIT WRITE FAILED` and a red toast fires. Audit can no longer fail silently |
| H4 | High | Data loss | A rejected IndexedDB open was cached forever on `this._idb` — one failure (private mode, blocked by another tab) permanently broke every asset read, write and orphan reap for the session | Rejection is no longer cached; adds `onblocked`, `onversionchange`/`onclose` handle invalidation, store-existence guard on upgrade, and an `IDB_UNAVAILABLE` path that sets `assetsUnavailable` instead of throwing |
| H5 | Medium | Data loss | `reapAssets()` was fired from `setTimeout` on every save — an IDB failure became an unhandled promise rejection on each persist | Wrapped; reap failures degrade silently to `assetsUnavailable` and never reject |
| H6 | Medium | Storage feedback | "SAVE FAILED · STORAGE FULL" did not state whether anything was written | Messages now state the outcome explicitly (nothing written / draft in memory only) |
| H7 | Medium | RTL | Platform language was not persisted — reload always returned to English | `maa.lang` persisted; restored on boot. Verified: AR survives reload, `dir=rtl`, both toggles reflect state |
| H8 | Medium | Homepage | Language selection not persisted (state only) | Persisted to the same `maa.lang` key, read at construction |
| H9 | Medium | Accessibility | Homepage ignored `prefers-reduced-motion` — reveal animation and transitions ran regardless | Reveal is skipped entirely under reduced motion, plus a CSS guard matching the platform's |
| H10 | Low | Robustness | `audit()` dereferenced `this.rootRef.current` without a null check | Guarded |

## Verified sound — no change needed

- **Routing.** All 35 screens present; drawer nav at tablet width exposes every route with zero missing entries and zero dead links. Transition cost measured at ~0.1 ms synchronous; DOM stays ~300 nodes because lazy mounting is working.
- **No false execution.** Every backend-dependent action (`swotai`, `cscan`, `pstrategy`, `kpilearn`, `fcapply`, `prefresh`, `cintel`, persona generation) routes through `wsUnavailable()`, which audits `UNAVAILABLE · NO INTELLIGENCE BACKEND · NOTHING GENERATED` and writes no placeholder result.
- **Provenance tiering.** `USER INPUT` / `LOCAL SIMULATION` / `MARKETING AS ART INTELLIGENCE · NOT CONNECTED` is applied consistently, including inside search results and the assistant's answers.
- **Destructive gates.** Deletes, restores and audit clearing pass through `bdConfirm` with explicit "no backend copy to recover from" language.
- **Blob hygiene.** `reapAssets()` walks live records *and every version snapshot* before deleting, so no stored file outlives a reference held only by a historical version.
- **Console.** Zero errors and zero unhandled rejections across boot, corruption recovery, login, payment screen, onboarding chain and the sampled route sweep.

## Open blockers — decision required, not fixed

| # | Severity | Blocker |
|---|---|---|
| B1 | **In progress** | **Arabic copy coverage.** Register approved: **MSA**. Terminology dictionary established in `ARABIC-TERMINOLOGY.md` and is the source of truth. Rollout pending — no screen counts as localized until every visible string carries a `data-ar` value from the dictionary. Original finding:  RTL mechanics are real — direction flips, fonts swap, nav mirrors, state persists — but only 2 nodes in the mounted DOM carry `data-ar`. In AR the product renders right-to-left in English. For an Arabic-language positioning this is a content project across 35 screens, not a patch. Needs a translation pass and your sign-off on dialect (MSA vs Gulf) before CONNECT. |
| B2 | ~~High~~ Resolved | **Homepage adaptation shipped in two layers.** The inline `min-width:1280px` is gone from the root, so nothing below the desktop width can force horizontal scroll. 901–1279px keeps the approved two-column composition and only makes it fluid (section padding 28px, fixed 440px columns become `minmax(0,1fr)`, rows wrap; nav anchors collapse below 1100px). Below 900px a second layer restacks the approved composition below 900px and 600px: grids collapse to one column, flex rows wrap, section padding drops to 20/16px, headings scale down, the five nav anchors collapse (logo, language toggle and both CTAs stay), and the closed-loop stage tightens to a 240px instrument. No element removed, no new colour, no new component, desktop composition untouched. Verified: root fills the viewport, `scrollWidth === clientWidth` (no horizontal scroll), hero, loop, systems, pricing and Founding Circle all read correctly stacked. Original finding:  The root is pinned `min-width:1280px`; below that it scrolls horizontally. Fixing it means authoring a mobile composition for the homepage — a layout change, which the freeze forbids without your approval. The platform already has a real responsive layer and a working drawer; the homepage does not. |
| B3 | Medium | **Audit log is device-local and capped at 500 events.** Acceptable while nothing is connected; becomes a compliance gap the moment real actions exist. Needs a server-side append-only log in CONNECT. |
| B4 | Medium | **Permissions are advisory.** `can()` gates the UI against a locally-stored role that the user can change themselves in Settings. Correct as a local prototype, unsafe the moment a backend exists — enforcement must move server-side in CONNECT. |
| B5 | Medium | **DODO payments is a UI state, not a transaction.** Not production-confirmed until transaction, webhook verification, subscription state and failure/recovery are tested against the real environment. Unchanged from your standing note. |

## Review round 2

The first cut of H1 blanked the key with `lsSet(k, '')` instead of removing it. `''` never parses, so every later read re-entered the catch and overwrote the quarantine with an empty string — the backup destroyed itself after one read, with two redundant writes per read on a hot path. Corrected as described above and re-tested.

## Review round 3

The first mobile layer fixed ≤900px but left a dead band from 901–1279px: the root's inline `min-width:1280px` was only lifted inside the 900px query, so every tablet-landscape and small-laptop width still forced a 1280px canvas and horizontal scroll. The verification was also unsound — the breakpoint had been mutated via CSSOM to 1000px before measuring, so the band was never exercised. Corrected by removing the min-width at the source and adding a fluid intermediate layer; re-measured at 924px with no query patching: `scrollWidth === clientWidth === 906`, computed `min-width: 0px`, header and hero composition intact.

## Localization Tranche 1 — shared chrome + navigation

**Mechanism.** Localization is a dictionary keyed by exact English string plus a small set of count-aware patterns, applied by a DOM walker. A `MutationObserver` on the component root (childList + characterData) and on `document.body` re-applies it to anything rendered later, so JS-generated chrome — toasts, overlays, state blocks, confirmation dialogs, audit rows — localizes without editing each render site. Every mutated text node keeps its original English on the node, so switching back to EN restores the source string exactly rather than reverse-translating.

Two bugs found and fixed while building it:
- The observer watched `childList` only, so elements inserted empty and given text afterwards (demo badge, notification counters, mobile screen title) never localized. Fixed by observing `characterData` and re-walking the parent.
- My first coverage reading was wrong: dictionary additions are class fields, which a hot reload does not re-initialize, so I was measuring a stale dictionary and reported nav items as translated when they were not. Corrected by measuring only after a full reload.

**Covered.** Sidebar (9 group headers, 35 nav items), mobile top bar, mobile bottom tabs, mobile drawer, screen-title breadcrumb, demo-data badge, global search overlay (label, placeholder, empty state, body copy), notification centre (6 category tabs, counts, actions, empty states), universal state labels (11 kinds incl. `PERMISSION DENIED`, `APPROVAL REQUIRED`, `UNAVAILABLE`), all three provenance tiers, governance and audit vocabulary, common buttons, form save/discard copy, and all system toasts including every storage-failure message added in the hardening pass.

**Count composites** localize with the number preserved: `NOTIFICATIONS · 0 UNREAD` → `الإشعارات · 0 غير مقروء`, `EVIDENCE · 3 RECORD(S) USED`, `FIX 2 INVALID FIELDS`.

```
ARABIC LOCALIZATION COVERAGE · TRANCHE 1

Translated:                          58 chrome strings (dictionary: 168 entries + 7 patterns)
Remaining English:                   0 unintended
Intentional Latin:                   6 (Marketing As Art, EN, AR, ESC, ⌘K, SWOT)
Screens complete:                    0 / 35
Screens containing unintended English: 35  (content not yet in scope)
```

`Screens complete: 0 / 35` is deliberate. Tranche 1 localized what every screen shares, not any screen's own content, so no screen qualifies as complete under the rule. Screens begin completing in Tranche 2.

**Open decision — brand slogans.** The 18 rotating slogans are held in Latin script pending your sign-off, not decided. Recommendation: author Arabic slogans natively rather than translate them. Options are written up in `ARABIC-TERMINOLOGY.md`.

## Review round 4 — bidi defect in RTL metric runs

Tranche 1's review found a genuine legibility defect, not a cosmetic one. Under `dir="rtl"` a metric run inherits an RTL base direction, so mixed Latin+numeric runs render reordered: `+12.4% VS FORECAST` displayed as `VS FORECAST 12.4%+`, `4.28×` as `×4.28`, `87/100 TRACES AGREE` reversed, and English sentences ended with a leading period. A leading growth `+` becoming a trailing `+` changes how the number reads — squarely inside the forecast and confidence copy the QA rule singles out. `unicode-bidi: isolate` was already present and does not help; the run needs its own LTR **base direction**.

Fixed at the shared level rather than per string: `arBidi()` walks leaf elements whose text mixes digits with Latin or a sign/symbol and carries no Arabic, and gives each `direction: ltr` with `unicode-bidi: isolate`. It runs inside `applyAr`, so the mutation observer applies it to every screen and every dynamically rendered instrumentation strip automatically. `arRevert` clears the marks, so the English view is untouched.

Verified per character with `Range.getBoundingClientRect`, comparing DOM order against visual left-to-right order: war room 8/8 runs now match (`+12.4% VS FORECAST`, `4.28×`, `+0.42 WoW`, `87/100 TRACES AGREE`, `AED 3.42M`), the `20:00–23:00 GST.` sentence reads correctly, KPI matrix reports 0 mismatches across all candidate runs, 18 elements corrected on entry. Arabic text remains `rtl`, no horizontal overflow, and the AR→EN round-trip leaves 0 bidi marks and 0 Arabic leakage.

## Regression run

`LOGIN → PLAN → PAYMENT → BRAND DNA → AUDIENCE → SWOT → ECOSYSTEM → INITIALIZE → WAR ROOM` plus drawer navigation across the intelligence, decision, execution, learning and control groups. Repeated after corruption injection and after the Arabic reload. No console errors, no dead routes, no stranded screens, no state lost across route changes.


## Tranche 2 — gateway + onboarding (localized)

Screens: login · plan · payment + activation · brand DNA · audience · SWOT / market · ecosystem · initialization.

ARABIC LOCALIZATION COVERAGE
- Translated: 219 string slots across the eight screens (dictionary entries added to the Tranche 2 block).
- Remaining English: 0 unintended user-facing strings.
- Intentional Latin: 35 — Marketing As Art, brand and competitor names (Maison Levant, Studio Harith,
  Nomad Interiors, Atelier Nine) and their domains, platform names (SHOPLINE, Meta, Google Ads, HubSpot,
  LinkedIn, TikTok), model ids (deepseek-v4-pro), route paths (/plan-selection, /payment-confirm,
  /brand-dna, /audience, /swot-workspace, /ecosystem-connect, /strategy-engine, /campaigns, /leads,
  /chat, /WAR-ROOM), metric and currency codes (ROAS, AED, SAR, USD, JSON, GA4, Redis, Supabase, NeMo,
  3D Secure, DODO Payments), iOS, EN / AR.
- Screens complete: 8 of 8.
- Screens containing unintended English: 0.

Counts inside composites keep their numerals (workspace counts, step numbers, 18,402 events,
17 platform formats, 40 ms, VAT 5%, persona cycle days).

## Brand slogans

18 Arabic lines authored as original MSA copy and paired with the English set; `slogansAr` mirrors
`slogans` by index. `sloganAt()` picks by active language, `syncSlogans()` re-renders every mounted
slogan node on language switch keeping its rotation slot, and slogan nodes carry `data-no-ar` so the
DOM walker never touches brand copy.

## Content governance scan (both files)

- No feature count anywhere; "114" absent.
- The prohibited Arabic-language capability phrase absent.
- No university, laboratory, research institute or named scientific body appears as authority,
  citation or sample content.
- Marketing As Art never abbreviated in user-facing copy (internal CSS class/keyframe prefixes only).
- `brand/logo-mark.png` unchanged and the sole mark.
- No fabricated evidence, model claims, ROI, revenue lift or performance percentages introduced;
  disconnected capabilities still state their disconnection plainly in both locales.


## Tranche 3 — war room + shared intelligence / decision layer (localized)

Screens: command hub (war room) · AI CMO advisor / ARIA · intelligence instrumentation · what changed,
plus the shared layer they render: decision panels, evidence, confidence, recommendations, actions,
approval and execution-gate states, provenance, governance indicators, in-war-room notifications, and
the loading / processing / empty / partial / error / unavailable state blocks.

ARABIC LOCALIZATION COVERAGE · TRANCHE 3
- Translated: 104 static string slots on the four screens + 190 shared dictionary entries covering the
  decision, evidence, gate, provenance and state layer rendered by JS.
- Remaining English: 0 unintended user-facing strings.
- Intentional Latin: 11 — Marketing As Art, Atelier Nine, Maison Levant, ARIA, ROAS, CPL, AED figures,
  Meta, PARAKEET ASR, MAGPIE TTS, model ids (llama-3.3-70b, deepseek-v4-pro, nemotron-safety-guard),
  route paths (/war-room, /chat, /intelligence, /what-changed).
- Screens complete: 4 of 4.
- Screens containing unintended English: 0.

Truthfulness preserved in Arabic: EVIDENCE UNAVAILABLE → «الدليل غير متاح»، ROOT CAUSE unavailable →
«السبب الجذري · غير متاح — لا توجد بيانات أعمال متصلة»، NOT ROUTED → «لم يُوجَّه»، HELD AT EXECUTION
GATE · NO BACKEND → «مُوقَف عند بوابة التنفيذ · لا خادم»، APPROVAL IS NOT EXECUTION → «الاعتماد ليس
تنفيذًا». USER INPUT → «إدخال المستخدم»، LOCAL SIMULATION → «محاكاة محلية»، and the intelligence tier
keeps its not-connected statement. No Arabic wording implies an operation ran, a model answered, or a
backend acknowledged a write.

ARIA behaviour unchanged: the same local-record reasoning, the same known-facts / unavailable-inference
split, the same governance gates. Only the interface and its response scaffolding are localized; the
echoed query renders in Arabic when the question came from a dictionary suggestion, otherwise it keeps
the user's own wording verbatim.

REGRESSION · EN → AR → EN
- Arabic characters remaining after the switch back: 0; English source strings restored exactly.
- Document direction returns to ltr.
- The 18 approved slogans are never touched by the DOM walker (`data-no-ar`); they swap by rotation
  index between the English and Arabic sets and return to English on switch-back.

GOVERNANCE SCAN · BOTH FILES
- No feature count; "114" absent.
- Prohibited Arabic-language capability phrase absent.
- No university, laboratory, research institute or named scientific body anywhere.
- Marketing As Art never abbreviated in user-facing copy (internal CSS prefixes only).
- No fabricated intelligence, evidence or performance claims; no false execution; no false backend
  connection introduced by this tranche.


## Arabic layer performance fix (post-Tranche 3)

Reported symptom: after switching to Arabic and navigating several screens the main thread wedged.

Causes and fixes:
1. Observer feedback. Each localization write was handed back by `_arObs` / `_arObsBody` as a fresh
   mutation record after the busy flag had already been released, and every record triggered a walk.
   Observer work is now coalesced into ONE rAF pass (`_arQueue`), deduped to outermost nodes, and the
   records produced by the pass are discarded via `takeRecords()`.
2. Guard scope. `applyAr` now holds `_arBusy` across its whole pass (`_applyArPass`) and clears the
   observer queue on exit, so a walk can never schedule another walk.
3. Lookup cost. The case-insensitive fallback scanned all dictionary keys per text node
   (O(keys) × O(text nodes)). It now uses a prebuilt uppercase index (`_arUp`).
4. Walk breadth. `setLang` walked all 35 screen shells on every navigation, and `navigate` ran a
   second full-root pass. It now walks only mounted screens, once per Arabic session
   (`data-ar-live`, cleared by `arRevert`), plus the mobile drawer; the duplicate pass is removed.
5. Slogan writes. No runtime attribute writes on React-managed nodes: `data-no-ar` is static in the
   template and the rotation index lives in a WeakMap. Text is written only when it actually changes.

VERIFICATION STATUS: NOT YET EXERCISED. The preview environment could not load any page during this
session (a 92-byte control page failed identically), so the Arabic navigation batch, the EN→AR→EN round
trip, and the toast / confirmation dialog / notification-centre localization paths still need to be run
in a working preview before Tranche 3 is signed off. No content changed in this fix.


## Tranche 3 status

**TRANCHE 3 — IMPLEMENTED, VERIFICATION PENDING.** Not complete. Coverage figures stand as measured,
but the hot-path fix has not been exercised: the preview environment is unavailable (a control page
fails identically), and no verification claim is made without a run.

### Required checklist (run in full when the preview loads, before Tranche 4 starts)

- [ ] Clean platform load
- [ ] Switch EN → AR
- [ ] Navigate through 10 screens (dashboard, chat, intel, changed, plan, payment, brand-dna, audience, swot, ecosystem)
- [ ] No localization hang
- [ ] No visible UI freeze
- [ ] No runaway observer / rAF activity
- [ ] No duplicate localization
- [ ] No horizontal overflow
- [ ] Toast localized
- [ ] Confirmation dialog localized
- [ ] Notification centre localized
- [ ] ARIA remains functional
- [ ] Switch AR → EN
- [ ] 0 Arabic characters remaining
- [ ] English restored exactly
- [ ] English slogan restored by rotation index
- [ ] Direction restored to LTR
- [ ] 18 slogans remain outside DOM localization
- [ ] No console errors
- [ ] No prohibited content introduced

Specific loop check: navigation → localization → observer → new dynamic content must settle, not
repeat. Instrument by counting `_arQueue` passes across a navigation batch — the count must stay
bounded per navigation rather than growing, and a bare expression must evaluate immediately after the
batch.


## TRANCHE 3 FINAL VERIFICATION — RUN AND PASSED

Executed in a live preview after the hot-path fix, implementation unchanged before the run except for
gaps the run itself exposed (listed below).

- [x] Clean platform load
- [x] Switch EN → AR (dir=rtl, Arabic slogan, no overflow)
- [x] Navigate through 10 screens (dashboard, chat, intel, changed, plan, payment, brand-dna, audience, swot, ecosystem) — plus initialize, kpi, swot, transparency in follow-up passes
- [x] No localization hang — 10-screen batch completed in ~2.7 s
- [x] No visible UI freeze
- [x] No runaway observer/rAF activity — passes per navigation: batch 1 = 1–2, batch 2 (identical route) = 1 per screen; queue not armed and busy flag clear afterwards
- [x] No duplicate localization
- [x] No horizontal overflow (scrollWidth − clientWidth = 0 throughout)
- [x] Toast localized («اطرح سؤالاً أولاً»)
- [x] Confirmation dialog localized («تأكيد الحذف» + body, cancel, delete) and the gated-action dialog fully Arabic
- [x] Notification centre localized — 0 residual English after the fixes below
- [x] ARIA remains functional — answers in Arabic, known-facts / unavailable-inference split intact
- [x] Switch AR → EN
- [x] 0 Arabic characters remaining
- [x] English restored exactly
- [x] English slogan restored by rotation index (index 1 both sides: THE ART OF THE RIGHT MOVE ⇄ «فنّ الخطوة الصحيحة»)
- [x] Direction restored to LTR; no residual data-ar-bidi or data-ar-live flags
- [x] 18 slogans remain outside DOM localization (static `data-no-ar`, WeakMap rotation index)
- [x] No console errors
- [x] No prohibited content introduced (both files: no feature count, no "114", no prohibited Arabic-language claim, no named institution, no abbreviation in user-facing copy)

Loop check specifically: navigation → localization → observer → new dynamic content settles. Repeating
the same route does not increase pass count, and a bare expression evaluates immediately after each batch.

### Two defects the run exposed, both fixed

1. **Queue stalled while the page was backgrounded.** The coalescing pass was scheduled with
   `requestAnimationFrame`, which never fires on a hidden page, leaving `_arFrame` armed forever and
   every later mutation unlocalized (overlays opened in English). Now scheduled with `setTimeout(…, 0)`.
2. **Legitimate pending mutations were discarded.** The pass drained observer records wholesale, which
   also threw away nodes mounted from outside the pass in the same tick. It now re-queues added nodes
   that are not inside an already-processed root, and drops only the pass's own records.

### Dictionary additions found by the run

Notification/audit composites (`SYSTEM · LOW`, `ANSWERED FROM LOCAL DATA ONLY · NO MODEL CALL`,
`SOURCE · LOCAL SYSTEM RECORD`, `OPEN … →`, `all categories`), the advisor suggestion chips, the
empty-state and confidence bodies, and the gated-action descriptions (SWOT / persona / competitor /
KPI-deviation / scenario handoffs). Two general patterns were added: dot-separated composites localize
segment by segment, and `OPEN <object> →` localizes the verb while leaving user text verbatim.

ARABIC LOCALIZATION COVERAGE · CUMULATIVE
- Tranche 1 shared chrome + navigation: complete.
- Tranche 2 gateway + onboarding: 219 slots translated, 0 unintended English, 35 intentional Latin, 8/8 screens.
- Tranche 3 war room + shared decision layer: 104 static slots + the shared JS layer, 0 unintended English, 11 intentional Latin, 4/4 screens.
- Dictionary: 761 entries.

**TRANCHE 3 — COMPLETE.**


## Tranche 4 — customer / voice / competitor / strategy / opportunity / creative (localized)

Screens: customer intelligence · voice of customer · competitive intelligence · strategy system ·
market opportunity (+ opportunity detail, the same screen's evidence view) · vision lab.
No visual change, no content change, no new claims. Dictionary-driven, same DOM walker and observer.

ARABIC LOCALIZATION COVERAGE · TRANCHE 4
- Translated: 152 new dictionary entries covering all static copy on the seven mounted views, plus the
  competitor-records user-input state block reachable from the competitor screen.
- Remaining English: 0 unintended, all seven views.
- Intentional Latin (by policy, unchanged from tranches 1–3): route paths (/customer-intelligence,
  /voice-of-customer, /competitor-radar, /strategy-engine, /market-opportunity, /market-opportunity/01,
  /vision-lab, /competitor), the EN / AR toggle labels, currency codes (AED), platform names
  (Instagram, WhatsApp, SHOPLINE), competitor brand names (Atelier Nine, Maison Levant, Studio Harith,
  Nomad Interiors), concept letters A / B, and numeric scores.
- Screens complete: 7 / 7.
- Screens containing unintended English: 0.

Measured per screen after localization (non-sidebar text nodes / Latin-bearing nodes, all intentional):
customer 32 / 8 · voc 25 / 4 · competitor 31 / 11 · strategy 47 / 5 · opportunity 36 / 9 ·
opportunity detail 41 / 6 · vision lab 30 / 9.

### Defect found and fixed during Tranche 4 verification

| # | Severity | Area | Defect | Fix |
|---|---|---|---|---|
| L12 | High | Arabic layer | Screens are lazily mounted from parked English markup. `setLang` skips any screen already flagged `data-ar-live`, and a large screen mounts in two phases (loading shell first). The shell got walked and flagged, then the real English content replaced it and was never walked — every heavy screen displayed English while in Arabic | `mount()` now clears `data-ar-live` on the screen it (re)mounts and on each screen it empties, so freshly written markup is always re-walked by the `setLang` pass |
| L13 | High | Dictionary | The tranche 4 block was appended after a final entry that carried no trailing comma, producing a `SyntaxError: Unexpected string`; the whole logic class failed to evaluate and the platform rendered as a template with props only (no navigation, no localization) | Comma added; the full `AR` object now parses. Confirmed by re-running the class through a parser before reload |

### EN → AR → EN regression — run and passed

Per screen: navigate → AR → EN, then walk the mounted screen.
- Arabic residue after returning to English: 0 on all seven views. The single Arabic string that remains
  on voice of customer is source content (the customer's own Arabic verbatim), which must not translate.
- `dir` returns to `ltr`; original English restored verbatim (spot-checked on strategy: headline,
  "IF THE ASSUMPTION BREAKS", "Open the evidence"), no reverse translation.
- Sidebar, mobile chrome, provenance strips and state blocks localize through the observer path.
- Console: no errors, no warnings, no runaway walk after seven navigations plus fourteen language switches.

Truthfulness held: no unavailable capability reads as operational in Arabic; the competitor-records
state block still states that records are local and that scan areas stay empty until a scan runs.

**TRANCHE 4 — COMPLETE.**


## Tranche 5 — execution + operations (localized)

Screens: campaigns · campaign builder · landing pages · automation · live stream · leads · WhatsApp · CRM.
No visual change, no content change, no new claims. Same dictionary, walker and observer.

### Content classification used in this tranche

Coverage separates three classes. Only the first is a localization obligation.

1. **UI localization** — chrome, labels, headers, governance wording, recommendations, state and
   provenance strings. Must be fully Arabic in AR mode.
2. **User / customer-generated content** — lead names (Nouf A., Faisal M., Studio Meem, Layla H.,
   Omar T.), and the customers' own Arabic WhatsApp messages and quoted phrases. Left exactly as
   recorded in both languages. The quoted Arabic phrase inside a lead descriptor is preserved verbatim
   while the surrounding descriptor localizes.
3. **Business-source deliverable content** — the English landing-page preview (the page a customer
   actually sees) and the Arabic creative asset. The English preview panel is now marked `data-no-ar`
   so the walker can never translate a customer-facing deliverable. The Arabic asset stays Arabic in
   English mode for the same reason.

ARABIC LOCALIZATION COVERAGE · TRANCHE 5
- Translated: 141 new dictionary entries across the eight views.
- Remaining English (UI): 0 unintended, all eight views.
- Intentional Latin: route paths (/campaigns, /campaigns/riyadh-committed-date, /landing-pages,
  /automation, /live-stream, /leads, /whatsapp, /crm), EN / AR toggle labels, currency amounts
  (AED …), metric identifiers (ROAS, CPL), platform names (Instagram, Meta, WhatsApp, Google Ads),
  CRM vendor names (HubSpot, Zoho, Salesforce), and CRM as an acronym.
- Business-source / user-generated content deliberately not localized: 4 lead-record names, 3 customer
  WhatsApp messages, 1 quoted customer phrase, 1 English landing-page preview (3 strings), 1 Arabic
  creative asset, 1 Arabic landing page (3 strings).
- Screens complete: 8 / 8.
- Screens containing unintended English: 0.

Measured per screen after localization (non-sidebar text nodes / Latin-bearing nodes, all accounted for
as intentional Latin or the classes above): campaigns 36 / 9 · campaign builder 33 / 13 ·
landing pages 25 / 9 · automation 33 / 5 · live stream 24 / 4 · leads 32 / 11 · WhatsApp 34 / 8 ·
CRM 38 / 14.

### EN → AR → EN regression — run and passed

Per screen: navigate → AR → EN, then walk the mounted screen.
- Arabic residue after returning to English: 0 on campaigns, automation, live stream and CRM.
  Campaign builder (1), landing pages (3), leads (1) and WhatsApp (3) retain Arabic — every instance is
  class 2 or class 3 content that must not revert. No UI string reverse-translated.
- `dir` returns to `ltr` on all eight.
- Console: no errors after eight navigations and sixteen language switches.

### Governance / truthfulness scan

- Autonomy tiers keep their exact force in Arabic: autonomous, asks-first, and never-autonomous read as
  hard boundaries; "money moves always require a human decision" is preserved without softening.
- No execution claim was introduced. No integration, delivery, send or publish is described as having
  happened. Unattributed revenue stays unattributed (`420 ألف AED · غير مُسند`).
- One pre-existing English claim carried over unchanged and flagged for the owner rather than edited:
  the CRM **SYNC** card states two-way sync with named CRM vendors and write-back "within seconds".
  That is a live-integration claim in frozen copy. Localization translated it faithfully; whether it
  survives the CONNECT stage is a content decision, not a localization one.

**TRANCHE 5 — COMPLETE.**


## Tranche 6 — administration + analytics + governance (localized)

Screens: KPI matrix · forecast · evolution · memory / archive · governance log · settings (workspace,
language, team, access role) · admin (system health, model operations, integration health) · upgrade.
No visual change, no content change. Same dictionary, walker and observer.

ARABIC LOCALIZATION COVERAGE · TRANCHE 6
- Translated: 143 dictionary entries for the eight views, plus 11 entries for the KPI / forecast
  user-input state blocks and 12 for the governance policy list and session-role switch.
- Remaining English (UI): 0 unintended on all eight views.
- Intentional Latin: route paths, EN / AR labels, currency amounts, metric identifiers (ROAS, CPL),
  model identifiers (llama-3.3-70b, llama-3.1-8b, glm4.7, deepseek-v4-pro), vendor and platform names
  (Meta, Google, TikTok, Snapchat, SHOPLINE, GA4, Google Ads, Redis), plan names (Growth, Pro), file
  formats (CSV, JSON), and RLHF.
- User-generated content preserved: team member names (Sara K., Hamad R., Mariam D.) and workspace names.
- Screens complete: 8 / 8.

Measured after localization (non-sidebar text nodes / pure-Latin nodes, all intentional):
KPI 49 / 7 · forecast 39 / 7 · evolution 20 / 4 · memory 21 / 4 · governance 47 / 2 · settings 30 / 5 ·
admin 32 / 2 · upgrade 21 / 2.

Truthfulness held: the forecast screen still states that nothing is predicted by a model anywhere in this
build; the KPI screen still states that actuals are manual and model-supplied values are not computed;
the governance policy list still reports router / execution / identity-dependent enforcement as **not
enforced**; the settings role switch still states it is a local session simulation.

### Gap found by the final audit — tranche 2 coverage was overstated

The full 35-screen sweep found 13 unintended English strings on **brand DNA** (8 form labels), **persona
workspace** (route header + 2 state strings) and **SWOT** (state string + "Add" affordance). These were
present before the lazy-mount fix (L12) but were never walked, so the earlier tranche 2 figure of
"0 unintended English" was measured against content the walker never reached. All 13 are now translated
and re-verified. Recorded rather than quietly corrected, since it means tranche 2's original number
was wrong at the time it was reported.

**TRANCHE 6 — COMPLETE.**

## Final EN/AR production audit — RUN AND PASSED

Remaining 21 screens swept in a live preview, driven through the component's own `show()` / `setLang()`
so every screen was mounted from parked markup exactly as a user navigation mounts it: initialize ·
war room (dashboard) · ARIA chat · intel · what-changed · customer · voice of customer · competitor ·
strategy · opportunity · opportunity detail · vision lab · campaigns · campaign builder · landing pages ·
automation · live stream · leads · WhatsApp · CRM · ecosystem. Brand DNA and SWOT re-swept as controls
after the tranche-2 correction.

Per screen: mount in EN → capture EN text → switch to AR → walk every text node of the mounted screen,
excluding `data-no-ar` (business-source deliverables, slogans) and the shared sidebar → switch back to EN
→ compare restored text against the captured EN text and count Arabic residue.

Result: **0 unintended English strings in AR on all 21 screens**, `dir="rtl"` on every screen in AR,
English restored byte-identical on every screen, no reverse translation, direction back to `ltr`,
language persisted to `maa.lang`.

### Defect found and fixed by this audit

| # | Severity | Area | Defect | Fix |
|---|---|---|---|---|
| L14 | Medium | Arabic layer | The **ecosystem** integrations state block (injected by `connNote()`, not present in the parked markup) had three untranslated strings in AR: the unavailable-state body, `CONNECTED SOURCES · 0` and `DATA VOLUME · NO DATA RECEIVED`. Its sibling meta lines were already covered, so the gap was in the dictionary, not the walker. | Three MSA entries added; ecosystem re-verified at 0 unintended English. |

### Residue readings that are correct, not defects

Arabic characters remaining after AR → EN on voice of customer (56), WhatsApp (123), landing pages (73),
campaign builder (40) and leads (14) are **Class 2 customer content** — customer quotes and message
threads recorded in Arabic — present identically in the EN capture. Restored text matched the EN capture
exactly on all five, so nothing was reverse-translated.

Intentional Latin confirmed on this sweep: currency amounts (AED figures), metric identifiers (ROAS, CPL),
channel names (INSTAGRAM, WHATSAPP), vendor and platform names (SHOPLINE, Meta, Google Ads, HubSpot,
LinkedIn, TikTok), model identifiers (PARAKEET ASR, MAGPIE TTS), customer and competitor names
(Nouf A., Layla H., Omar T., Faisal M., Studio Meem, Maison Levant, Studio Harith, Nomad Interiors,
Atelier Nine) with their domains, and `MARKETING AS ART`.

### Dynamic chrome re-verified in AR

Confirmation dialog (title, body, both actions), notification centre (header count composite, all seven
category tabs with counts preserved, mark-all-read, row provenance and `OPEN … →` composites), global
search overlay (label, empty state, body, and the `placeholder` attribute), toasts and state blocks all
render MSA. Numbers inside count composites are preserved. `ESC` and `SWOT` remain Latin by policy.

### Console

Zero errors and zero unhandled rejections from navigation, screen mounting, language switching and the
dialog resolve path. Four unhandled rejections were produced during the sweep by the harness itself
removing overlay nodes out from under their own teardown; re-tested through the dialog's own Cancel
affordance, the promise resolves and nothing is thrown. Not a product defect.

```
MARKETING AS ART — ARABIC LOCALIZATION

FINAL STATUS

Translated:                          917 dictionary entries + 7 count patterns
Remaining English:                   0 unintended
Intentional Latin:                    brand name, route paths, EN/AR labels, currency codes and
                                     amounts, metric identifiers, vendor/platform names, model
                                     identifiers, file formats, SWOT, RLHF, ESC, ⌘K
Customer/user content preserved:     PASS (Class 2 — quotes, threads, names, workspace names)
Business-source content preserved:   PASS (Class 3 — landing-page previews, data-no-ar)
Screens complete:                    35 / 35
Screens containing unintended English: 0
EN → AR:                             PASS
AR → EN:                             PASS (English restored exactly, no reverse translation)
RTL:                                 PASS
Console errors:                      0
Localization loop:                   PASS (observer pass drains its own records)
Lazy-mount verification:             PASS (all 35 mounted from parked markup and re-walked)
Dynamic chrome verification:         PASS (toasts, dialogs, notifications, search, state blocks)
Language persistence:                PASS (maa.lang)

STATUS: COMPLETE
```

**LOCALIZATION PHASE — COMPLETE.**

## Animated User Guide — built (separate deliverable, platform untouched)

`Marketing As Art User Guide.dc.html`. Eighteen scenes in one continuous player: entry · business enters ·
Brand DNA · Understand · Discover · Evidence · Decide · Create · Act · Measure · Learn · closed loop ·
platform map · governance · memory · ARIA · impact · final system view. Controls: back, play/pause,
next, restart, skip-to-stage (Overview + the six loop stages + The System), EN/AR, exit to platform,
arrow-key and space navigation. Progress reads as stage plus `SCENE nn / 18` — no capability count
anywhere.

Motion is applied per scene activation from the logic class (entrance, ring draw, node reveal, signal
pulse, bar growth), so it explains the flow rather than decorating it. `prefers-reduced-motion` disables
all of it through a helmet guard with no content hidden.

Localization: the guide carries its own dictionary keyed by the exact English source, using the approved
terminology from `ARABIC-TERMINOLOGY.md` verbatim, plus the 18 approved slogan pairs (rotating from the
same index in both languages, `data-no-ar`). Verified across all 18 scenes: `dir="rtl"` in AR, horizontal
arrows flipped, English restored byte-identical on every scene, zero Arabic residue after AR → EN, zero
console errors. Remaining Latin in AR is policy-intentional only: Marketing As Art, SWOT, WhatsApp, ARIA.

Truthfulness: every stage shows its real state — sources not connected, evidence unavailable, confidence
not computed, drafts not published, the EXECUTED column empty, `HELD AT EXECUTION GATE · NO BACKEND` on
both the governance and ARIA scenes, memory on the local device, and an explicit note that the illustrative
measure bars are a relationship, not a measured result. Impact is qualitative with a stated line that no
revenue, return or performance figure is claimed. No feature count, no prohibited language, no institution
named, brand never abbreviated, official logo only. The frozen platform was not modified for the guide.

## User Guide — final hardening and verification pass

No redesign, no new scenes, no platform change, CRM copy untouched, CONNECT not started.

### Shared terminology — one source

`baseline/ar-dictionary.js` now holds the single machine-readable dictionary (230 entries + the 18
approved slogan pairs), derived from `baseline/ARABIC-TERMINOLOGY.md`, which stays authoritative. The
User Guide holds **no translations of its own**: it imports the module on mount and merges nothing.
Approved Arabic wording was moved verbatim — no entry was reworded to unify the implementation.

**Platform migration — NOT DONE, deliberately.** The platform's dictionary is a synchronous class field
read during construction across 35 signed-off screens; converting it to an async import would put a
verified file at risk for no user-visible gain. The shared module is the origin of record for the guide
and for any future consumer; migrating the platform onto it is a separate step that must re-run the full
35-screen EN → AR → EN audit. Recorded as an open item, not as done.

### Responsive verification — real viewports, not DOM inspection

Verified through `qa/user-guide-viewports.html`: eleven live instances of the guide, each in an iframe at
a real viewport size, so the media queries evaluate against genuine layout viewports. Every instance was
driven through **all 18 scenes in both languages** (396 scene renders per language pass) while measuring
document scroll width against viewport width, control geometry, and heading type size.

| Viewport | Orientation | Result |
|---|---|---|
| 390 × 844 | portrait | PASS |
| 393 × 852 | portrait | PASS |
| 430 × 932 | portrait | PASS |
| 844 × 390 | landscape | PASS |
| 932 × 430 | landscape | PASS |
| 768 × 1024 | portrait | PASS |
| 1024 × 768 | landscape | PASS |
| 1024 × 1366 | portrait | PASS |
| 1280 × 800 | desktop | PASS |
| 1440 × 900 | desktop | PASS |
| 1920 × 1080 | desktop | PASS |

Zero horizontal overflow at every size (document scroll width ≤ viewport width on all 11), every control
inside the viewport, every control ≥ 44 px tall, every scene heading ≥ 24 px (measured 30 px at 390 px
rising to 56 px at 1920 px). Two-column scenes collapse to a single column below 1024 px with the text
column first, and horizontal journey arrows rotate to vertical so a stacked chain still reads in sequence.

**Defect found and fixed by this pass:** the language toggle (34 px) and the stage-selector chips (36 px)
were below the 44 px touch minimum on mobile. Both are now 46 px. No other responsive defect was found.

**VERIFICATION LIMITATION.** This is real-viewport verification in a browser, not physical-device
verification. No iOS or Android hardware was used; touch input, on-device font scaling, browser chrome
insets and real safe-area values are therefore NOT VERIFIED. `env(safe-area-inset-bottom)` is applied to
the control bar but has no non-zero value to exercise in this environment.

### Mobile composition

Stacking order preserved on every stacked scene: stage → concept → main visual/flow → evidence →
supporting explanation → navigation. No instrumentation was shrunk below legibility and no content was
removed to fit; the provenance table, evidence rows and gate chain keep every line.

### Language regression — re-run after the responsive fixes

All 18 scenes, both directions: Arabic renders from the shared dictionary, `dir="rtl"` correct, horizontal
arrows flip, controls and both navigations remain usable, English restored **byte-identical on all 18**,
zero Arabic residue after AR → EN, no reverse translation, slogans paired from the same rotation index.
Remaining Latin in AR is policy-intentional only: Marketing As Art, SWOT, WhatsApp, ARIA.

### Accessibility

Every control (4 playback, 8 stage jumps, 2 language, 1 restart = 15) now carries `role="button"`,
`tabindex="0"`, Enter/Space activation and a visible amber focus ring. The stage readout is a
`role="status"` live region. Arrow keys step scenes, space toggles play. Verified: 15 of 15 focusable and
tabbable, no dead control, no control that looks interactive without being so. Screen-reader testing with
an actual assistive technology: NOT VERIFIED.

### Reduced motion

Guarded by a helmet rule that kills every animation and transition. No element depends on animation to
become visible — the only `opacity:0` declarations in the file are inside `@keyframes` — so every scene,
including the closed-loop hero, is fully readable with motion disabled. Verified by inspection of the
rule and the absence of animation-dependent visibility; not verified against an OS-level setting toggle.

### Performance

Three full cycles of all 18 scenes in both languages (108 scene transitions, 6 language switches):
**493 ms total**, DOM node count identical before and after (752 → 752), one MutationObserver, no repeated
localization passes, no console errors, no unhandled rejections, no main-thread block.

### Truthfulness and prohibited-content scan

Full text scan of the guide and the shared dictionary: no `114`, no numerical feature or capability count,
no "Arabic Native", no named institution of any kind, no abbreviation of the brand. `EXECUTED` appears
once — as the empty column heading, stating that no external service has confirmed an execution. Every
`CONNECTED` occurrence is `NOT CONNECTED`. `revenue` appears once, in the line stating that no revenue,
return or performance figure is claimed. Nothing shows `PREDICTED`, model confidence, or a business
outcome as real.

```
MARKETING AS ART — ANIMATED USER GUIDE · FINAL VERIFICATION

RESPONSIVE (11 real viewports × 18 scenes × EN/AR)   PASS
  physical device verification                        NOT VERIFIED · VERIFICATION LIMITATION
LANGUAGE (shared dictionary, 18 scenes)              PASS
RTL                                                  PASS
EN → AR → EN                                         PASS
NAVIGATION (back/play/pause/next/restart/jump/exit)  PASS
ACCESSIBILITY (roles, tab order, focus, keyboard)    PASS
  assistive-technology testing                        NOT VERIFIED
REDUCED MOTION                                       PASS (by rule and structure; OS toggle NOT VERIFIED)
PERFORMANCE                                          PASS
TRUTHFULNESS                                         PASS
PROHIBITED CONTENT SCAN                              PASS
BRAND COMPLIANCE (official circular logo only)       PASS
SIX-STAGE ARCHITECTURE                               PASS
PLATFORM MAP ACCURACY                                PASS
GOVERNANCE SEQUENCE                                  PASS
ARIA AS DECISION INTERFACE                           PASS
CONSOLE ERRORS                                       0
CRM SYNC                                             UNVERIFIED PRODUCTION CONTENT BLOCKER · unchanged
CONNECT                                              NOT STARTED

STATUS: READY FOR SIGN-OFF, subject to the recorded verification limitations.
```

## PRE-CONNECT READINESS COMPLETE

Full audit: `baseline/PRE-CONNECT-READINESS.md`. Baseline frozen 15 August 2026 as
**PRE-CONNECT RELEASE CANDIDATE** with SHA-256 recorded for the website, platform, User Guide,
terminology source, shared dictionary, QA harness and the logo mark. No UI work was done in this pass and
no file was changed except this record and the new audit document.

Separated by state, with no ambiguous language:

- **VERIFIED** — responsive behaviour across 11 real viewports × 18 scenes × EN/AR; touch targets;
  EN/AR; RTL; browser-level accessibility; performance; truthfulness and prohibited-content scans;
  security scan for embedded secrets (none found in any client file, none written to local stores).
- **NOT VERIFIED** — physical iOS/Android devices, real assistive technology, OS-level reduced motion,
  multi-brand isolation against a backend. Each carries its exact limitation; none may be promoted to
  PASS on browser simulation.
- **NOT CONNECTED** — identity, permissions, backend persistence, object storage, intelligence, model
  routing values, business data sources, notifications delivery, execution, monitoring.
- **BLOCKED** — audit durability (device-local, capped, not compliance evidence).
- **UNVERIFIED** — CRM two-way write-back "within seconds" (copy unchanged, as instructed); DODO
  Payments lifecycle.
- **NOT ESTABLISHED / NOT DEFINED** — environment separation; backup, restore and rollback.

Platform dictionary stays frozen and synchronous; only the User Guide consumes
`baseline/ar-dictionary.js`. `qa/user-guide-viewports.html` is retained as a permanent QA artifact.

Product state: **HARDENED → FROZEN → PRE-CONNECT READY.** Not production ready.

## CONNECT 01 — CRM SYNC claim: NOT VERIFIED, BLOCKER STANDS

The card on `/crm` still reads: "Two-way with HubSpot, Zoho and Salesforce. Stage changes made here write
back within seconds." Nothing in this build authenticates against HubSpot, Zoho or Salesforce; there is no
OAuth flow, no token store, no write path and no sync clock. The claim is therefore **unverified product
copy**, and the whole CONNECT programme (identity, permissions, backend, intelligence, memory, data
sources, execution, audit persistence, DODO lifecycle) needs infrastructure and credentials that do not
exist in this environment. Recorded as an open production content blocker; not silently accepted, not
rewritten without your decision.


## CONNECT 01 + CONNECT 02 pass — 15 August 2026

Scope: inspection, documentation and regression only. **No platform change, no guide change, no copy
change, no new screens, no redesign.** Stopped at CONNECT 02 as instructed.

**CONNECT 01 · BLOCKED BY INFRASTRUCTURE.** Credential and access assessment run before any test was
designed: no HubSpot, Zoho or Salesforce credentials, no sandbox, no OAuth flow, no token store, no
webhook receiver, no outbound write path, no sync clock. Every functional and latency test is therefore
NOT TESTABLE. Nothing was simulated. The `/crm` claim stands unchanged and unverified. Test protocol,
latency evidence bar and the minimum copy corrections for each measured outcome are recorded in
`baseline/CONNECT-01-CRM.md`.

**CONNECT 02 · PRODUCTION ENFORCEMENT BLOCKED BY INFRASTRUCTURE.** The local model was inspected in
code, not inferred: `editRoles = { owner: 3, editor: 2, viewer: 1 }`, screen-scoped `can()`, eight
gated screens, one gate chain in `gatedAction()` with no bypass. Local behaviour verified; APPROVE and
EXECUTE do not exist as distinct capabilities, permissions are screen-scoped rather than action-scoped,
there is no brand dimension and no approved-version binding, and the role is client-owned. The capability
model, permission matrix across all twenty domains, approval/execution integrity requirements,
identity-provider contract, server-side enforcement requirements, multi-brand scope and the fifteen-row
negative authorization matrix are in `baseline/AUTHORIZATION-MODEL.md`. The Settings switch remains, and
remains labelled a local session simulation; it is not production security.

**Security regression.** Re-scanned platform, both website files, User Guide, shared dictionary and QA
harness for API keys, client secrets, access tokens, webhook secrets, payment and service credentials:
none found. The only vendor strings present are product names in visible copy. Nothing was introduced by
this pass — it added documentation only.

**Content governance.** New documentation carries no feature count, no "Arabic Native" claim, no named
scientific institution, and no abbreviation of Marketing As Art.

```
CONNECT 01 · CRM                         BLOCKED BY INFRASTRUCTURE · CLAIM UNVERIFIED
CONNECT 02 · AUTHORIZATION MODEL         DOCUMENTED
CONNECT 02 · PRODUCTION ENFORCEMENT      BLOCKED BY INFRASTRUCTURE
PLATFORM / USER GUIDE                    FROZEN · UNCHANGED
SECURITY CLIENT SCAN                     CLEAN
NEXT                                     CONNECT 03 · IDENTITY — REQUIRES CREDENTIALS
```


## Authorization QA revision — 15 August 2026

Controlled logic-layer change. No visual redesign, no new screens, no route change, no User Guide change,
no localization mechanism change, CRM copy untouched, nothing connected.

**Implemented (LOCAL AUTHORIZATION SIMULATION · QA ONLY).** Five distinct capabilities (VIEW, EDIT,
APPROVE, EXECUTE, ADMIN) resolved from a QA profile; five profiles (viewer, editor, approver, executor,
owner); one central `authorize()` used by `gatedAction()`, the Brand DNA governance flow and audit-log
clearing; action-scoped required-capability mapping; an explicit separation-of-duties policy switch; and
approval bound to a specific object version. Settings shows the profile, its capability set, the policy
switch and a standing LOCAL SESSION SIMULATION · NOT PRODUCTION AUTHORIZATION notice. Governance →
EXECUTION PERMISSIONS lists the five profiles with their capabilities.

**Tests.** All fifteen negative rows pass (details in `baseline/AUTHORIZATION-MODEL.md` §12.6). Owner may
approve and then execute as two separate checks with the policy off; with the policy on, the approver
cannot execute and a second authorized profile must. No path records EXECUTED — execution always ends at
`HELD AT EXECUTION GATE · NO BACKEND`. Brand DNA approval is invalidated by a new version and activation
of an unapproved version is blocked.

**Regression.** All 35 routes mounted in EN and again in AR with zero errors and zero unhandled
rejections; EN → AR → EN on the changed screens restores the English source exactly; `dir="rtl"` correct;
new strings render MSA from the dictionary, including the permission-denied, separation-of-duties and
approval-required dialogs. 26 dictionary entries added. Capability tokens (VIEW, EDIT, APPROVE, EXECUTE,
ADMIN) are translated in prose and kept Latin only where they appear as identifiers in audit records.
Console clean.

**Security regression.** Platform, both website files, User Guide, shared dictionary and QA harness
re-scanned for API keys, client secrets, access and refresh tokens, bearer values, webhook secrets and
private keys: **zero**. No credentials, no external calls, no backend added.

**Content governance.** No feature count, no "Arabic Native", no named scientific institution, brand name
never abbreviated in the platform, guide or new documentation. **Flagged, outside this pass:** a superseded early website draft still rendered a prohibited feature-count
statistic. It was removed in the PRE-LAUNCH GOVERNANCE CLEANUP recorded below.

### Revision hashes — AUTHORIZATION QA REVISION

SHA-256 over the exact bytes on disk, 15 August 2026. The PRE-CONNECT RELEASE CANDIDATE hashes are **not**
overwritten; that baseline is preserved verbatim at
`baseline/Marketing As Art Platform.preconnect-rc.dc.html.txt`.

| File | Bytes | SHA-256 |
|---|---|---|
| Marketing As Art Platform.dc.html | 589568 | 82a212df938bcf2b742db8f0476fb1fb48dc84e1ff4ccaa99f702c1e9ec537d4 |
| Marketing As Art User Guide.dc.html | 93994 | fcab1b4f631bd6570f1a30fc35b9daf1ff32115d9955b02fa4f3013026c09a6f |
| Marketing As Art Website.dc.html | 88230 | da832b6e230c86fba1af34a06558a0cd209f97f9fac492e8f175d64f737ecc30 |
| baseline/ar-dictionary.js | 27862 | d3b8966ae47b8f7ac1dd17d745bd11e79159b327c3c4edd1afb48218da372b10 |
| qa/user-guide-viewports.html | 2567 | a94885dc0a8aba2c67b9cd516bcf12c87a49a838b96206f234cbc280c90cfe54 |

```
PRE-CONNECT RELEASE CANDIDATE  →  AUTHORIZATION QA REVISION
ORIGINAL BASELINE                 PRESERVED
CONNECT 03                        NOT STARTED · IDENTITY NOT CONNECTED
```


## PRE-LAUNCH GOVERNANCE CLEANUP — 15 August 2026

New controlled revision. The PRE-CONNECT RELEASE CANDIDATE and the AUTHORIZATION QA REVISION hashes above
are **not** overwritten. No product design change, no new features, no new screens, no User Guide change,
no visual identity change, CRM copy untouched, nothing connected.

### Artifact removed

| Field | Value |
|---|---|
| Artifact | `MAA Website.dc.html` |
| Nature | superseded early website draft |
| Approved production homepage | `Marketing As Art Website.dc.html` (unchanged) |
| Dependency check | no route, navigation entry, User Guide reference, platform reference or production asset pointed at it; the only two mentions were in this file and `PRE-CONNECT-READINESS.md`, both documentation |
| Reason | rendered `114` as a headline statistic (a prohibited feature-count claim) and carried an abbreviated brand name in its filename |
| Action | **DELETED** from the active project — not edited to hide the statistic, because a corrected obsolete draft is still mistakable for an approved artifact |
| Verification | project-wide re-scan after removal: zero occurrences in active files |

### Project-wide content governance scan — after removal

Scanned every active source file (HTML, JS, JSON, Markdown, dictionary, harnesses) — not the mounted DOM.

| Check | Result |
|---|---|
| `114` anywhere in active files | **0** |
| Any feature-count claim (`N features`, `100+`, `120+`) | **0** |
| "Arabic Native" or equivalent | **0** |
| Named scientific institution | **0** |
| Institutional endorsement / validation / affiliation wording | **0** |
| Brand abbreviated to "MAA" in user-facing copy | **0** (the string survives only in this project's own rule file) |
| Fabricated evidence, intelligence, performance, revenue or ROAS figures | **0** |
| False execution or backend-connection claim | **0** |

The rule file `CLAUDE.md` quotes the prohibited terms in order to prohibit them. It is internal and never
rendered; recorded here as a known, intentional match.

### Regressions — all run in a live preview

**Routes.** 35 / 35 mount, navigate and return. Zero dead routes, zero console errors, zero unhandled
rejections.

**Localization, platform.** EN → AR → EN across all 35 screens: `dir` flips `ltr` → `rtl` → `ltr`, and
English is restored line-for-line on every screen (the only diff is the rotating slogan line, which is
designed to rotate). Latin runs remaining in Arabic are the documented intentional set only — brand name,
route paths, SWOT, ARIA, CRM, ROAS/CPL/KPI/AED, vendor and platform names, competitor and customer names,
and the deliberately unlocalized English landing-page preview. **Zero unintended English.** No
customer-source content was translated to inflate coverage.

**Localization, User Guide.** 18 / 18 scenes, EN → AR → EN: RTL correct, English restored exactly, Latin
limited to Marketing As Art, SWOT, WhatsApp and ARIA.

**User Guide controls.** next, back, play, pause, skip-to-stage (8 chips), restart, both arrow keys, space
and the progress readout all behave; `SCENE 01 / 18` through `SCENE 18 / 18` track correctly. Zero errors.

**Responsive.** `qa/platform-viewports.html` runs the platform live in ten real viewports (390×844,
393×852, 430×932, 768×1024, 844×390, 932×430, 1024×1366, 1280×800, 1440×900, 1920×1080). Horizontal
overflow **0 px at every width**; no control lands outside the viewport; all 35 screens present in every
instance; mobile bottom navigation renders five 44 px tabs. One 36 px item exists at desktop widths only —
the login screen's text link to the plan page, a pointer-only context, unchanged and pre-existing.

**Authorization.** Full matrix re-run: viewer blocked on EDIT / APPROVE / EXECUTE; editor blocked on
APPROVE / EXECUTE / ADMIN; approver blocked on EXECUTE; executor blocked on APPROVE; owner allowed on
APPROVE and on EXECUTE as two separate checks. Policy off — owner approves and then executes. Policy on —
the owner who approved is blocked with `ACTION BLOCKED · SEPARATION OF DUTIES`, while a different
authorized profile passes authorization. Every execution ends at
`HELD AT EXECUTION GATE · NO BACKEND`; **zero records claim EXECUTED**. Approval stays bound to its
version: a new version invalidates it and activation of an unapproved version is blocked.

**Storage.** Valid read and write; corrupt payload quarantined once and never overwritten on repeat reads;
fallback returned both times; IndexedDB reaping reclaimed orphaned blobs without error; audit, language
and session all persisted. No silent failure, no unhandled rejection.

**Audit.** Permission blocks, separation-of-duties blocks, cancellations, execution-gate holds, Brand DNA
transitions, approval invalidation, version creation, activation blocks and asset reaping all write
records. Every new record carries actor, profile, capabilities, required capability, decision, resource
scope, timestamp, origin, result and the standing simulation flag, and every result states local device or
no backend write. Records written before this revision keep the older schema; they are historical and were
not rewritten.

**Security.** 0 credential-shaped literals across all active client files — zero API keys,
tokens, payment secrets, OAuth secrets, webhook secrets or private keys. Browser storage holds only the
application's own keys: forms, workspace, brand, notifications, audit, language and the simulated session.

**Truthfulness.** Every intelligence surface still resolves to user input, local simulation, a local system
record, or a NOT CONNECTED / UNAVAILABLE / NOT COMPUTED state. Nothing claims received data, a model run, a
computed prediction, generated intelligence, a backend execution, a CRM sync or a completed payment.

### New hashes — PRE-LAUNCH GOVERNANCE CLEANUP

SHA-256 over the exact bytes on disk, 15 August 2026.

| File | Bytes | SHA-256 |
|---|---|---|
| Marketing As Art Platform.dc.html | 589568 | 82a212df938bcf2b742db8f0476fb1fb48dc84e1ff4ccaa99f702c1e9ec537d4 |
| Marketing As Art Website.dc.html | 88230 | da832b6e230c86fba1af34a06558a0cd209f97f9fac492e8f175d64f737ecc30 |
| Marketing As Art User Guide.dc.html | 93994 | fcab1b4f631bd6570f1a30fc35b9daf1ff32115d9955b02fa4f3013026c09a6f |
| baseline/ar-dictionary.js | 27862 | d3b8966ae47b8f7ac1dd17d745bd11e79159b327c3c4edd1afb48218da372b10 |
| qa/user-guide-viewports.html | 2567 | a94885dc0a8aba2c67b9cd516bcf12c87a49a838b96206f234cbc280c90cfe54 |
| qa/platform-viewports.html | 810 | f46b236a5b1309f42b702b92df1e6e2c537f2cbf3052ecaed087b04993b0b240 |
| deck-stage.js | 136293 | f3d3d0a662c08eefb5a8757a6da3139572485f4be32ac33785c5047061926a8a |
| support.js | 69150 | 8fe7df74405f3c55f49b7249c74ea1397e65d07dea2b1bd3b4a489bec2e28cbe |

```
PRE-CONNECT RELEASE CANDIDATE → AUTHORIZATION QA REVISION → PRE-LAUNCH GOVERNANCE CLEANUP
EARLIER BASELINES              PRESERVED · HASHES NOT OVERWRITTEN
CRM                            UNVERIFIED · CONNECT 01 BLOCKED BY INFRASTRUCTURE
IDENTITY / BACKEND / INTELLIGENCE / PAYMENTS / EXECUTION   NOT CONNECTED
CONNECT                        NOT STARTED
```


## PRE-LAUNCH RELEASE CANDIDATE — FROZEN · 15 August 2026

Release manifest, final artifact inventory, final hashes, governance scan, known limitations and the
CONNECT blocker record: `baseline/PRE-LAUNCH-RELEASE.md`. Documentation only — no artifact was modified
in this pass.

```
DECISION      PRE-CONNECT RELEASE CANDIDATE · READY FOR INFRASTRUCTURE CONNECTION
STATE         FROZEN · only a genuine release blocker reopens the artifacts
NOT           PRODUCTION-LIVE · FULLY CONNECTED · BACKEND / CRM / PAYMENT / EXECUTION VERIFIED
NEXT          CONNECT · on explicit authorization, with real infrastructure only
```


## CONNECT 01 access assessment — 15 August 2026

Assessment only; no artifact modified, no hash invalidated. 61 project files inspected for configuration,
vendor endpoints, outbound calls, OAuth flows, token stores and webhook receivers: none exist. Credentials,
sandbox, OAuth, token storage, webhook receiver, read path, write path and sync clock are **MISSING for
HubSpot, Zoho and Salesforce alike**, so all 15 functional tests and the full latency protocol are
**NOT TESTABLE**. The frozen CRM copy is unchanged and stays **UNVERIFIED**; a correction was not applied
because a correction needs evidence exactly as much as a confirmation does.

```
CONNECT 01     BLOCKED · NO VENDOR ACCESS FOR ANY OF THE THREE VENDORS
CONNECT 02-15  NOT STARTED
PLATFORM       FROZEN · UNCHANGED
RECORD         baseline/CONNECT-STATUS.md
```
