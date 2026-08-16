# CONNECT 01 — CRM sync claim

**Status: BLOCKED BY INFRASTRUCTURE. Claim remains UNVERIFIED. No product copy was changed.**
Date: 2026-08-15 · Platform: frozen, not modified by this pass.

---

## 1. The claim under audit

Verbatim, from the `/crm` screen of the frozen platform:

> Two-way with HubSpot, Zoho and Salesforce. Stage changes made here write back within seconds.

Three separable assertions:

| # | Assertion | Status |
|---|---|---|
| C1 | Two-way sync exists with HubSpot, Zoho and Salesforce | NOT VERIFIED |
| C2 | Stage changes made in the product write back to the vendor | NOT VERIFIED |
| C3 | Write-back completes "within seconds" | NOT VERIFIED |

---

## 2. Credential and access availability assessment

Checked before any test was designed. Nothing was inferred from the UI.

| Requirement | Available | Evidence |
|---|---|---|
| HubSpot credentials / app | NO | No client id, token, app registration or config file exists in the project |
| Zoho credentials / app | NO | Same |
| Salesforce credentials / connected app | NO | Same |
| Sandbox or developer org for any vendor | NO | None provisioned |
| OAuth flow in the product | NO | No authorization code, token exchange or refresh path exists in the platform |
| Token store | NO | Local stores hold user content, UI state, simulated session and the audit log only |
| Webhook receiver endpoint | NO | No server exists; there is no address a vendor could call |
| Outbound write path | NO | Every consequential action terminates at `gatedAction()` → `HELD AT EXECUTION GATE · NO BACKEND` |
| Sync clock / latency instrumentation | NO | No timestamp pair is recorded anywhere for a vendor round trip |
| Required vendor scopes | UNKNOWN | To be read from each vendor's own documentation when access exists; none assumed here |

**Conclusion: real CRM access is not available.** Authentication, read, write, two-way sync, webhook
delivery, record creation, record update, write-back, conflict handling, duplicate events, retry,
failure, network interruption, rate limit, permission denied and latency are therefore all
**NOT TESTABLE** in this build. No test was simulated and no result was fabricated.

---

## 3. Recorded state

```
CRM SYNC                    STATUS · NOT VERIFIED
WRITE-BACK                  NOT VERIFIED
LATENCY                     NOT VERIFIED
PRODUCTION CONNECTIVITY     NOT CONNECTED
CREDENTIALS                 NOT AVAILABLE
SANDBOX ACCESS              NOT AVAILABLE
WEBHOOK ACCESS              NOT AVAILABLE
VENDOR PERMISSIONS          NOT DETERMINED
CONNECT 01                  BLOCKED BY INFRASTRUCTURE
```

---

## 4. Test protocol to run when access exists

Not run. Recorded so the verification is reproducible rather than improvised.

Per vendor, independently — a pass on one vendor is not a pass on the others.

1. **Authentication** — authorization, token exchange, refresh, revocation, expired token.
2. **Read** — fetch a known record; compare field-by-field against the vendor UI.
3. **Write** — create a record; confirm in the vendor UI, not from the API response.
4. **Update** — change a stage in the product; confirm the vendor record changed.
5. **Write-back** — change a stage in the vendor; confirm the product record changed.
6. **Webhook / event delivery** — verify signature, delivery, ordering, and behaviour when
   delivery is delayed or fails.
7. **Duplicate events** — same event twice must produce one state change.
8. **Conflict** — both sides edit the same field inside the same window; the resolution rule must
   be defined before the test, not decided by whichever write lands last.
9. **Retry / failure / network interruption** — no partial write, no silent success.
10. **Rate limit** — behaviour at and beyond the vendor's published limit.
11. **Permission denied** — a scope the token does not hold must fail visibly and be audited.

### Latency measurement for C3

End-to-end wall clock only. An API acknowledgement is not a completion.

Record per sample: REQUEST TIMESTAMP · SOURCE TIMESTAMP · DESTINATION TIMESTAMP (observed at the
vendor, not inferred) · ROUND-TRIP TIME. Report: SAMPLE SIZE · SUCCESS RATE · FAILURE RATE ·
median · p95 · maximum.

Minimum evidence for "within seconds": at least 100 samples per vendor across a normal working
window, p95 under 10 seconds, and no sample class excluded from the count. Failures count as
failures, not as excluded outliers.

---

## 5. Copy correction, if the measurement does not support the claim

Recommended in order of least change. **Not applied** — the frozen copy stands until real
measurement exists.

| Measured outcome | Minimum factual copy |
|---|---|
| Two-way works, p95 within seconds | Claim stands unchanged |
| Two-way works, latency longer or variable | State the direction and drop the timing: "Two-way with HubSpot, Zoho and Salesforce. Stage changes made here are written back to the CRM." |
| One direction only | "Reads deals and contacts from HubSpot, Zoho and Salesforce." |
| Per-vendor differences | Name the capability per vendor; no blanket claim across three vendors |
| Nothing connected | "Not connected." — the current, honest state |

No copy stronger than the measured capability, in either language. Any change requires a matching
Arabic entry from `baseline/ARABIC-TERMINOLOGY.md`, since the string is dictionary-keyed.

---

## 6. Governance

The claim stays visible and untouched, recorded here as an unverified production claim. It must be
resolved — by measurement or by correction — before launch. It is not a defect in the prototype; it
is a promise the infrastructure has not yet been asked to keep.
