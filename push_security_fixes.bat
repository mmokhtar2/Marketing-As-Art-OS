@echo off
REM ============================================================
REM  MAA — push the pre-launch security fixes
REM  Written by Claude. Safe to delete after use.
REM
REM  Pushes to MAIN explicitly, because a bare `git push` has
REM  previously gone to a wip branch and Vercel never saw it.
REM ============================================================
cd /d "%~dp0"

echo.
echo === current branch ===
git branch --show-current
echo.

echo === staging changes ===
if exist ".git\index.lock" del /f /q ".git\index.lock"
git add -A

echo.
echo === committing ===
git commit -m "security: tenant isolation, auth gating, data-truthfulness fixes" -m "- scope zone_pipeline/leads/revenue/landing-pages to the verified user (were unscoped; service-role bypasses RLS)" -m "- fix 4 IDOR handlers fetching records by id with no owner check" -m "- scope WhatsApp inbox reads to the caller; attribute outbound messages" -m "- log_event no longer trusts client-supplied user_id (cross-tenant log write)" -m "- remove fabricated sample_leads PII fallback" -m "- require auth on 31 previously-open endpoints incl. Neural OS API"

echo.
echo === pushing to main ===
git push origin HEAD:main

echo.
echo === done. verify above that the push targeted main. ===
pause
