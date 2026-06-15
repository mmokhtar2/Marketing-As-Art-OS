# GA4 Service Account JSON Key Setup Guide

## Current Status
The GA4 service account `maa-analytics@marketing-as-art-os.iam.gserviceaccount.com` exists in GCP but **no JSON key has been generated yet**.

Until the key is present at `./credentials/maa-analytics-key.json`, the backend returns **mock/empty data** from `/api/google/analytics/report` instead of crashing.

---

## How to Generate the JSON Key (Step by Step)

### Step 1 — Open GCP Console
1. Go to [https://console.cloud.google.com](https://console.cloud.google.com)
2. Select project **`marketing-as-art-os`** from the project dropdown (top bar)

### Step 2 — Navigate to Service Accounts
1. Click the hamburger menu (☰) → **IAM & Admin** → **Service Accounts**
2. Find `maa-analytics@marketing-as-art-os.iam.gserviceaccount.com` in the list

### Step 3 — Create a JSON Key
1. Click the three-dot menu (⋮) on the right of the service account row
2. Select **Manage keys**
3. Click **ADD KEY** → **Create new key**
4. Choose **JSON** format
5. Click **CREATE** — a `.json` file will download automatically to your computer

### Step 4 — Place the Key File
1. Create the credentials directory if it doesn't exist:
   ```
   mkdir Backend/credentials
   ```
2. Move the downloaded file and rename it:
   ```
   mv ~/Downloads/marketing-as-art-os-*.json Backend/credentials/maa-analytics-key.json
   ```
3. **NEVER commit this file to git** — it's already in `.gitignore`

### Step 5 — Grant GA4 Access to the Service Account
1. Go to [https://analytics.google.com](https://analytics.google.com)
2. Click **Admin** (gear icon, bottom left)
3. Under **Account** column → **Account Access Management**
4. Click the **+** button → **Add users**
5. Enter: `maa-analytics@marketing-as-art-os.iam.gserviceaccount.com`
6. Role: **Viewer** (read-only, least privilege)
7. Click **Add**

### Step 6 — Verify in `.env`
Ensure these values are set in `Backend/.env`:
```env
GOOGLE_ANALYTICS_SERVICE_ACCOUNT_EMAIL=maa-analytics@marketing-as-art-os.iam.gserviceaccount.com
GOOGLE_ANALYTICS_KEY_FILE_PATH=./credentials/maa-analytics-key.json
GOOGLE_ANALYTICS_PROPERTY_ID=540479728
```

### Step 7 — Test the Endpoint
```bash
curl -X POST https://marketing-as-art-backend.onrender.com/api/google/analytics/report \
  -H "Content-Type: application/json" \
  -d '{"start_date": "30daysAgo", "end_date": "today"}'
```

Expected: `{"status": "SUCCESS", "rows": [...], ...}`

---

## Render Deployment Note
When deploying to Render, you cannot include the JSON key file in the repo. Instead:
1. Go to Render → your service → **Environment**
2. Add a secret file: path = `./credentials/maa-analytics-key.json`, content = paste the JSON file contents
   **OR**
3. Add an env var `GOOGLE_APPLICATION_CREDENTIALS_JSON` with the raw JSON content, and update the code to read from that env var

---

## What Happens Without the Key
The backend returns this graceful mock response:
```json
{
  "status": "MOCK",
  "note": "GA4 service account key not found. Add ./credentials/maa-analytics-key.json",
  "rows": [],
  "row_count": 0,
  "property_id": "540479728"
}
```
No crash, no 500 error — the app stays healthy.
