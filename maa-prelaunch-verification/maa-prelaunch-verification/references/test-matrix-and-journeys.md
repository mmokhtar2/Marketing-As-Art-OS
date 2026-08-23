# Test Matrix, Functional Verification Pattern & E2E Journeys

## 1. Master test matrix — seed rows (extend to all 114 features using this exact shape)

Row shape: `ID · Domain · System Area · Component · Objective · Precondition · Input → Expected Result · Failure Condition · Severity`

| ID | Domain | System Area | Component | Objective | Input → Expected Result | Failure Condition | Sev |
|---|---|---|---|---|---|---|---|
| T-001 | Functional | Onboarding | Brand DNA [F01/F71] | Brand JSON structures and injects system-wide | Brand inputs → structured JSON persisted, visible in strategy/campaigns/chat/leads/crm/vision-lab same session | JSON malformed or missing in a downstream page's AI context | P0 |
| T-002 | Functional | Onboarding | Personas [F02] | Up to 5 personas generate, persist, reused downstream | Audience form → persona set stored, reused without re-entry | Persona missing downstream, or >5 accepted | P1 |
| T-003 | Functional | Intelligence | SWOT/Competitor [F04/F05] | 8-dim analysis + confidence-scored SWOT | Competitor domains → SWOT quadrants with confidence scores | Generic content unrelated to submitted URLs | P1 |
| T-004 | Functional | Intelligence | Strategy Gen [F61–F65] | Full 90-day plan with budgets/timelines/KPIs | Timeframe selection → structured JSON w/ Nemotron score attached | Missing budget split/KPI targets/score | P0 |
| T-005 | Data flow | Strategy→Campaigns | "Forward to Campaigns" | Strategy JSON transfers intact | Click forward → campaign pre-populated from strategy | Fields dropped/mismatched | P0 |
| T-006 | Functional | Execution | Campaign Creation [C01–C04] | Multi-platform bilingual, quality-gated | Brief + qty (1/3/5/10) → every variant carries Nemotron score ≥0.35 or was regenerated | Delivered variant with no score or <0.35 unregenerated | P0 |
| T-007 | Functional | Execution | Bilingual gen [C03/F15] | Arabic is native (GLM4.7), not MT | Same brief AR+EN → culturally distinct outputs | AR is literal MT of EN | P1 |
| T-008 | Functional | Landing Pages | RTL/LTR [LP1/LP2] | Correct RTL, not mirrored LTR | Generate AR+EN page → AR true RTL, WhatsApp form present [LP4] | Broken RTL layout or missing WhatsApp form | P0 |
| T-009 | Data integrity | Pipeline | Lead scoring [F37/F38] | 5-dim 0–100 score, Arabic intent extracted | WhatsApp AR conversation → score + breakdown + extracted intent | Score out of range, dims missing, extraction silent-fails | P0 |
| T-010 | Functional | Pipeline | Hot lead alert [F40] | Alert fires at score ≥75 | Lead crosses 75 → WhatsApp alert within SLA | No alert or wrong threshold | P0 |
| T-011 | Data integrity | CRM | AED Attribution [F46] | Spend traces to close in AED | Won deal from tracked campaign → full traceable chain | Chain breaks at any hop, wrong amount/currency | P0 |
| T-019 | Security | Multi-tenant | Workspace isolation | No cross-tenant read/write on any of the 11 surfaces | Attempt cross-tenant fetch per surface (see architecture-facts §7) | Any data returned across boundary | P0 |
| T-023 | Payments | Acquisition | DODO Payments [F91] | Correct plan on confirmed payment only | Success / decline / retry → no unlock without confirmation, no double-charge | Feature unlocked pre-confirmation or duplicate charge | P0 |
| T-024 | Compliance | Control | GDPR export/delete [F100/F101] | Full export/wipe across all systems incl. caches | Request export then delete → data gone from every store, incl. Redis/archive/vector store | Partial export/delete, data survives anywhere | P0 |

**Rule:** every remaining feature ID (F01–F114, C-, CR-, LP-, AU-, W- prefixed) needs a row in this exact shape before the matrix counts as complete for a full-program run. Track completion status in `gates-and-tracking.md` §Traceability.

## 2. Functional verification pattern (apply to every feature, not just happy path)

```
INPUT → PROCESS → EXPECTED OUTPUT → VALIDATION → FAILURE BEHAVIOR
```

Run this class list against every feature under test:
happy path · alternate path · invalid/missing input · boundary conditions (use the exact thresholds in `architecture-facts.md` §5) · duplicate/repeated actions · concurrent actions · interrupted actions · retry behavior · cancellation/rollback · state recovery · permissions (plan-tier gating) · expired sessions · unavailable dependencies.

## 3. End-to-end journeys (test the full loop, not screens in isolation)

- **J-01 First-time user, full loop (P0).** Signup → payment → brand-dna → audience → swot-workspace → ecosystem-connect → auto-route `/war-room` → generate strategy → forward to campaigns → publish to a connected platform → receive webhook → confirm RLHF Loop 3 delta recorded → confirm Loop 4 scheduled. Verify each stage's output is exactly what the next stage consumes.
- **J-02 Returning user, zero cold start (P0).** Login → Gateway preloads brand memory [F71] before first paint → no re-entry of brand/audience data anywhere.
- **J-03 Interrupted onboarding (P1).** Abandon after `/brand-dna`, return later → resumes correctly, no duplicate Brand DNA record.
- **J-04 Failed payment (P0).** Decline → no feature access granted, no orphaned "pending" subscription state.
- **J-05 AI generation failure + retry (P1).** Force model timeout mid-strategy-generation → user-facing retry, no partial/corrupt strategy JSON persisted.
- **J-06 Dependency outage recovery (P1).** Simulate Supabase/model outage mid-journey → graceful fallback routing, not full page failure.
- **J-07 Permission-restricted journey (P0).** Creator-tier user hits Pro-tier NeMo flow → blocked with upgrade prompt, not silently degraded output.
- **J-08 Lead-to-revenue loop (P0).** WhatsApp message → capture [F36] → score [F37] → hot-lead alert @75+ [F40] → deal created [F42] → win probability updates [F43] → won → AED attribution [F46] → RLHF signal fires back into the learning loop.

## 4. Data flow and integrity testing

Trace each critical object **source → ingestion → validation → transformation → storage → processing → intelligence → output → user presentation → downstream system**, for: Brand DNA JSON, Persona set, Strategy JSON, Campaign object, Lead record, Webhook payload (any of the 17 platforms), RLHF delta record.

Test per object: completeness · accuracy (destination value == source value or an explainable transform) · consistency (same object read from two different pages is identical) · freshness (against the thresholds in architecture-facts §5) · schema/type correctness · null handling · duplicate handling (webhook dedup — must not double-count RLHF corpus or double-attribute revenue) · missing/stale/corrupted records · partial/failed writes and idempotency (multi-platform publish that fails mid-fan-out must not leave orphaned platforms) · ordering (Loop 3 must not process before Loop 2's prediction persists) · race conditions (concurrent CRM sync writes resolve deterministically without data loss).

**Evidence-traceback requirement:** for any AI output claiming to be evidence-based (SWOT confidence, Customer Voice Intelligence, Revenue Impact Simulator, Opportunity Prioritization), confirm the displayed claim traces to actually-ingested source data — not the model's general knowledge.
