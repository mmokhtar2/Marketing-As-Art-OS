#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# MAA OS — Least-Privilege IAM Service Account Setup (Task 5)
# GCP Project: marketing-as-art-os
# Run: bash scripts/setup_iam.sh
# Requires: gcloud CLI authenticated as project owner
# ─────────────────────────────────────────────────────────────────────────────

set -euo pipefail

PROJECT="marketing-as-art-os"
CREDS_DIR="Backend/credentials"

echo "═══════════════════════════════════════════════════════"
echo "  MAA OS — IAM Service Account Setup"
echo "  Project: ${PROJECT}"
echo "═══════════════════════════════════════════════════════"

# Ensure credentials directory exists
mkdir -p "${CREDS_DIR}"

# ── Helper: create SA if it doesn't exist ───────────────────────────────────
create_sa() {
  local SA_NAME="$1"
  local SA_DISPLAY="$2"
  local SA_EMAIL="${SA_NAME}@${PROJECT}.iam.gserviceaccount.com"

  echo ""
  echo "▶ Checking service account: ${SA_EMAIL}"

  if gcloud iam service-accounts describe "${SA_EMAIL}" --project="${PROJECT}" &>/dev/null; then
    echo "  ✓ Already exists: ${SA_EMAIL}"
  else
    echo "  + Creating: ${SA_EMAIL}"
    gcloud iam service-accounts create "${SA_NAME}" \
      --display-name="${SA_DISPLAY}" \
      --project="${PROJECT}"
    echo "  ✓ Created: ${SA_EMAIL}"
  fi
}

# ── Helper: grant a single role ─────────────────────────────────────────────
grant_role() {
  local SA_EMAIL="$1"
  local ROLE="$2"

  echo "  + Granting ${ROLE} → ${SA_EMAIL}"
  gcloud projects add-iam-policy-binding "${PROJECT}" \
    --member="serviceAccount:${SA_EMAIL}" \
    --role="${ROLE}" \
    --condition=None \
    --quiet
  echo "  ✓ Granted ${ROLE}"
}

# ── Helper: generate and download JSON key ────────────────────────────────
generate_key() {
  local SA_EMAIL="$1"
  local KEY_FILE="$2"

  if [ -f "${KEY_FILE}" ]; then
    echo "  ✓ Key already exists: ${KEY_FILE} (skipping)"
    return
  fi

  echo "  + Generating JSON key → ${KEY_FILE}"
  gcloud iam service-accounts keys create "${KEY_FILE}" \
    --iam-account="${SA_EMAIL}" \
    --project="${PROJECT}"
  echo "  ✓ Key saved to ${KEY_FILE}"
}

# ═══════════════════════════════════════════════════════════════════════════
# 1. GA4 Analytics Service Account
# ═══════════════════════════════════════════════════════════════════════════
echo ""
echo "── 1. GA4 Analytics Service Account ──────────────────────"

create_sa "maa-analytics" "MAA OS — Analytics Read-Only"

SA_ANALYTICS="maa-analytics@${PROJECT}.iam.gserviceaccount.com"

# Only needs service usage consumer — GA4 permission is granted in GA4 UI
grant_role "${SA_ANALYTICS}" "roles/serviceusage.serviceUsageConsumer"

generate_key "${SA_ANALYTICS}" "${CREDS_DIR}/maa-analytics-key.json"

echo ""
echo "  IMPORTANT: Also grant Viewer access in Google Analytics UI:"
echo "  → Admin → Account Access Management → Add ${SA_ANALYTICS} → Viewer"

# ═══════════════════════════════════════════════════════════════════════════
# 2. Indexing API Service Account
# ═══════════════════════════════════════════════════════════════════════════
echo ""
echo "── 2. Indexing API Service Account ───────────────────────"

create_sa "maa-indexing" "MAA OS — Google Indexing API"

SA_INDEXING="maa-indexing@${PROJECT}.iam.gserviceaccount.com"
grant_role "${SA_INDEXING}" "roles/serviceusage.serviceUsageConsumer"
generate_key "${SA_INDEXING}" "${CREDS_DIR}/maa-indexing-key.json"

echo ""
echo "  IMPORTANT: Add ${SA_INDEXING} as site owner in Search Console."

# ═══════════════════════════════════════════════════════════════════════════
# Summary
# ═══════════════════════════════════════════════════════════════════════════
echo ""
echo "═══════════════════════════════════════════════════════"
echo "  ✓ IAM Setup Complete"
echo ""
echo "  Keys generated:"
echo "    ${CREDS_DIR}/maa-analytics-key.json"
echo "    ${CREDS_DIR}/maa-indexing-key.json"
echo ""
echo "  Next steps:"
echo "  1. Add GA4 Viewer: analytics.google.com → Admin → Access"
echo "  2. Update Backend/.env:"
echo "     GOOGLE_ANALYTICS_KEY_FILE_PATH=./${CREDS_DIR}/maa-analytics-key.json"
echo "  3. Add key files as Render secret files for production"
echo "  4. NEVER commit *.json keys to git"
echo "═══════════════════════════════════════════════════════"
