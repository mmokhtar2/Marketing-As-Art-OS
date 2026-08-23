# Performance, Reliability, Observability, Release & Quality Plans

## 1. Performance and scalability

Test only what the architecture states; mark everything else `PERFORMANCE TARGET REQUIRED`:

| Area | Architecture claim | Test |
|---|---|---|
| Redis cache [F93/F113] | "sub-10ms data access" | Measure actual read latency; concurrency level unspecified → `PERFORMANCE TARGET REQUIRED` for load conditions |
| Strategy generation | "60 seconds from brief to full 90-day plan" | Time end-to-end across representative brand complexity; fail if >60s under normal load |
| Campaign creation | "launch-ready in seconds" | Time 1/3/5/10-piece batches; ceiling undefined → `PERFORMANCE TARGET REQUIRED` |
| KPI/forecast computation | GPU-accelerated, "real-time" | Load test with maximum realistic dataset; size undefined → `PERFORMANCE TARGET REQUIRED` |
| Prediction accuracy | ±40%→±10% compounding curve (architecture-facts §6) | Longitudinal tracking test, not a single pre-launch gate — verify the *tracking mechanism* itself is production-ready at launch |

Standard load classes regardless of stated targets: baseline · normal · peak · stress · spike · endurance/soak · degradation · recovery. Numeric thresholds for max concurrent users/workspaces are `ARCHITECTURE GAP` until the business defines expected launch-day concurrency.

## 2. Reliability / resilience

Deliberately fail each dependency and verify detection → containment → fallback → retry → recovery → data integrity → user experience → alerting: Supabase down · Redis down (must fall back to source-of-truth, not stale/wrong-tenant data) · any of the 17 AI models unavailable (confirm Multi-Model Router fails over sensibly, doesn't silently downgrade without disclosure) · **Safety Guard model unavailable — must fail closed (block delivery), verify explicitly, P0** · SKB/knowledge retrieval unavailable (should route to IKP, not proceed ungoverned) · network interruption mid-generation · cron job failure [F35] (must not cascade to block subsequent jobs) · worker crash mid-multi-platform publish · partial deployment · invalid config · expired OAuth credentials · simulated third-party outage.

## 3. Observability

The test for every critical workflow: *"if this breaks at 3 AM, can an engineer determine exactly where and why it failed?"* Verify logs [F104], metrics, traces, alerts, error tracking, audit trails [F112], correlation IDs spanning the full closed loop (one correlation/linked-ID chain should trace strategy→campaign→lead→deal), health checks [F107], AI execution logging (which model, which prompt/context, which validation-gate result — feeds the Audit Logging node), data pipeline monitoring (RLHF webhook ingestion, cron jobs).

Specific test: trigger a Phase-2 hard-gate block, a >15% drift quarantine event, and an IDOR attempt — confirm each produces a distinct, findable log/alert, not silence.

## 4. Backup / recovery / disaster

Run an actual restore-from-backup drill (not just "backup file exists") for Supabase data. Test configuration recovery, deployment rollback (data written during a bad release must not be lost/corrupted), and model rollback (roll back a promoted NeMo checkpoint that underperforms, confirm reversion without breaking in-flight generations). RTO/RPO are `ARCHITECTURE GAP — TESTABILITY UNKNOWN`; require a business decision before this section is complete.

## 5. DevOps / release testing

**Pre-deployment:** migrations dry-run passed · secrets present in target env · feature flags correct per plan tier · rollback plan documented · all P0 tests green · on-call assigned.
**Deployment:** deploy in dependency order · health checks pass per service · webhook endpoints re-verified with each platform · run J-01 (full closed-loop smoke test) against production.
**Post-deployment:** monitor error rate/latency for a defined bake period · verify RLHF corpus still ingesting · re-run T-019 (tenant isolation) and T-023 (payments) as regression.
**Rollback:** trigger criteria defined in advance · data written during the bad release reconciled · stakeholders notified · root cause captured before re-attempt.

## 6. Frontend / UI testing

Every one of the 24+ pages needs: layout, navigation, forms+validation, loading/empty/error/success states, permission-gated visibility, responsive behavior, mobile, desktop, **RTL Arabic as a first-class layout mode** (a differentiator per LP2, not a CSS-flip afterthought), accessibility (keyboard, focus, reduced motion), rendering performance. Give special attention to `/chat` voice UI (ASR/TTS, 12 languages), `/campaigns` calendar drag-and-drop, `/crm` Kanban, `/market-opportunity`'s 9-section experience — these are complex stateful surfaces. The architecture references a "34-screen design registry" not included in the source file — obtain it before UI testing is considered complete (`ARCHITECTURE GAP`).

## 7. Browser / device compatibility

No supported browser/OS/device list is stated in the architecture — this is an `ARCHITECTURE GAP` requiring a product decision before a compatibility matrix can be built. A reasonable proposed default (not architecture-confirmed) given the voice/RTL requirements: latest two versions of Chrome/Safari/Edge/Firefox desktop, iOS Safari + Chrome Android mobile.

## 8. Negative testing

For every critical capability, ask "what happens if everything goes wrong?": bad/missing Brand DNA reaching `/strategy-engine` · wrong permissions attempting a gated NeMo/Pro-tier flow · expired session mid-voice-input · dependency failure mid-multi-platform publish (partial success) · timeout during Deep Research · duplicate WhatsApp webhook during a hot-lead alert window · concurrent deal-stage updates from two CRM sync sources · invalid state (forwarding a strategy that failed validation gates) · partial/corrupted state (interrupted Brand DNA save) · rapid tier downgrade immediately after generating gated content (retention behavior undefined — `ARCHITECTURE GAP`, needs product decision).

## 9. Security + privacy data-leak testing

Verify sensitive data (brand strategy, PII from leads/CRM, WhatsApp content, payment details) cannot leak through UI, API over-fetching, logs, error messages, URLs, browser storage, analytics events, exports, **AI prompts and AI responses** (MAA-specific: confirm Tenant A's brand context never appears in a prompt/response served to Tenant B, and PII isn't echoed inappropriately into generated copy), debug output, notifications.
