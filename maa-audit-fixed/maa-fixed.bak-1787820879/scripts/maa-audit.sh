#!/usr/bin/env bash
# MAA OS pre-launch audit pipeline (Linux / macOS / WSL / CI)
# FIX: Explicitly require bash; never relies on sh/dash array syntax.
# FIX: Added -Serve support, -SetupCheck-only mode, and app health-check before perf phase.
set -uo pipefail

CONFIG="${CONFIG:-config/audit.config.json}"
PHASES="${PHASES:-}"
SERVE="${SERVE:-0}"
SETUP_ONLY="${SETUP_ONLY:-0}"

have() { command -v "$1" >/dev/null 2>&1; }
ok()   { echo -e "  \033[32m[ok]     \033[0m $1"; }
miss() { echo -e "  \033[33m[missing]\033[0m $1  ->  $2"; }

echo ""
echo "MAA OS audit — $(pwd)"
echo ""
echo "Tool availability (missing = NOT_TESTED in report, never PASS):"
have node      && ok "node ($(node --version))"   || miss "node"      "https://nodejs.org (v20+)"
have npm       && ok "npm"                         || miss "npm"       "ships with node"
have gitleaks  && ok "gitleaks"                    || miss "gitleaks"  "brew install gitleaks  OR  winget install gitleaks"
have semgrep   && ok "semgrep"                     || miss "semgrep"   "pip install semgrep  OR  brew install semgrep"
have lhci      && ok "lhci"                        || miss "lhci"      "npm i -g @lhci/cli"
have psql      && ok "psql"                        || miss "psql"      "brew install libpq  OR  apt install postgresql-client"
have osv-scanner && ok "osv-scanner"              || miss "osv-scanner" "https://github.com/google/osv-scanner/releases"

[ "$SETUP_ONLY" = "1" ] && exit 0

# ------ Optional: boot app for perf/a11y phase ------
SERVER_PID=""
if [ "$SERVE" = "1" ]; then
  echo ""
  echo "Starting app server for perf/a11y phase…"
  npm run start &
  SERVER_PID=$!
  # FIX: poll until the app responds, up to 30s, instead of a fixed sleep
  APP_URL=$(node -e "try{const c=JSON.parse(require('fs').readFileSync('$CONFIG','utf8'));console.log(c.appUrl||'http://localhost:3000')}catch{console.log('http://localhost:3000')}")
  WAITED=0
  until curl -sf --max-time 2 "$APP_URL" -o /dev/null 2>/dev/null; do
    sleep 2; WAITED=$((WAITED+2))
    [ $WAITED -ge 30 ] && { echo "  App did not respond within 30s — perf/a11y phase will be NOT_TESTED"; break; }
  done
  echo "  App ready at $APP_URL"
fi

# ------ Run pipeline ------
ARGS=("scripts/run.mjs" "--config" "$CONFIG")
[ -n "$PHASES" ] && ARGS+=("--phases" "$PHASES")

node "${ARGS[@]}"
code=$?

# ------ Cleanup ------
if [ -n "$SERVER_PID" ]; then
  kill "$SERVER_PID" 2>/dev/null || true
fi

if [ $code -eq 0 ]; then
  echo ""
  echo -e "\033[32mGate passed.\033[0m Read audit/reports/AUDIT_REPORT.md before treating this as launch approval."
else
  echo ""
  echo -e "\033[31mNO-GO.\033[0m Hand audit/skill/maa-defect-remediation/SKILL.md to Claude Cowork, then re-run."
fi
exit $code
