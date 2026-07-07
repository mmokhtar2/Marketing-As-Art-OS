# IAM Least-Privilege Service Accounts Setup

GCP Project: `marketing-as-art-os`  
Owner: mohamedwafaey02@gmail.com

---

## Principle
Each service account gets **only the permissions it needs** — nothing more.  
Run `scripts/setup_iam.sh` to create all service accounts automatically.

---

## Service Accounts Required

### 1. `maa-analytics` — Google Analytics Data API
**Email:** `maa-analytics@marketing-as-art-os.iam.gserviceaccount.com`  
**Key file:** `Backend/credentials/maa-analytics-key.json`

| What it accesses | IAM Role |
|-----------------|----------|
| GA4 Analytics Data API (read reports) | `roles/serviceusage.serviceUsageConsumer` |
| (No GCP role needed — permission granted in GA4 dashboard) | — |

**Additional step:** Grant Viewer access in Google Analytics UI:  
Admin → Account Access Management → Add `maa-analytics@...` → Viewer

---

### 2. `maa-indexing` — Google Indexing API
**Email:** `maa-indexing@marketing-as-art-os.iam.gserviceaccount.com`

| What it accesses | IAM Role |
|-----------------|----------|
| Submit URLs for indexing | `roles/serviceusage.serviceUsageConsumer` |

**Additional step:** Add this SA as an owner of each site in Google Search Console.

---

### 3. `maa-firebase-ml` — Firebase ML (optional)
**Email:** `maa-firebase-ml@marketing-as-art-os.iam.gserviceaccount.com`

| What it accesses | IAM Role |
|-----------------|----------|
| Firebase ML model management | `roles/firebaseml.admin` |
| Cloud Storage (model files) | `roles/storage.objectAdmin` (scoped to ML bucket only) |

---

## Roles NOT Needed (Free API Access via API Keys)
These APIs use simple API keys (not service accounts) and require no IAM roles:
- PageSpeed Insights
- YouTube Data API v3
- Knowledge Graph Search API
- Chrome UX Report API
- Google Translate API
- Gemini API (uses `GEMINI_API_KEY`)

---

## Roles NOT Granted (Security Boundaries)
- ❌ `roles/owner` — never grant to SAs
- ❌ `roles/editor` — too broad
- ❌ `roles/iam.admin` — SAs cannot modify other SAs
- ❌ `roles/billing.*` — no billing access
- ❌ `roles/storage.admin` — only object-level access

---

## OAuth2 Client (not a service account)
The OAuth2 client used for Gmail, Calendar, Sheets, Ads uses:
- **Client ID:** `GOOGLE_CLIENT_ID` in `.env`
- **Client Secret:** `GOOGLE_CLIENT_SECRET` in `.env`
- **Refresh Token:** `GOOGLE_ADS_REFRESH_TOKEN` in `.env`

This is user-delegated auth — no IAM role needed beyond enabling the APIs.

---

## Quick Reference — Key → API → IAM

| Credential | APIs Used | IAM Role |
|-----------|-----------|---------|
| `GEMINI_API_KEY` | Gemini, Translate, KG, CrUX, PageSpeed, YouTube | API key only — no IAM |
| `maa-analytics` SA | GA4 Data API | GA4 Viewer (via GA dashboard) |
| `maa-indexing` SA | Indexing API | GSC Owner (via Search Console) |
| OAuth2 (refresh token) | Gmail, Sheets, Calendar, Ads | User-delegated — no IAM |
| Supabase service key | Supabase DB + Storage | Supabase project admin |

---

## Key Rotation Schedule
- Service account JSON keys: Rotate every **90 days**
- OAuth2 refresh tokens: Valid until revoked; rotate if compromised
- API keys: Rotate every **180 days** or if exposed

For automated rotation, run: `scripts/setup_iam.sh --rotate`
