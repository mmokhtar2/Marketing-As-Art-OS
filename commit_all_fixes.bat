@echo off
cd /d "%~dp0"
echo === MAA OS Pre-Launch Fixes — Git Commit ===
git add -A
git commit -m "fix: pre-launch 16-point audit complete

- lib/supabase.ts: BACKEND_URL was localhost, fixed to env var with prod fallback
- .env.local: removed duplicate NEXT_PUBLIC_BACKEND_URL key
- plan-selection: corrected prices USD 199/499/1299 + proper DodoPay product IDs
- plan-selection: dual buttons per plan (free trial via DodoPay + direct subscribe)
- brand-dna: added social media links section (7 platforms)
- brand-dna: now saves to user_profiles + brand_profiles after AI generation
- hooks/useUserProfile.ts: new global hook loading user_profiles -> brand_profiles
- intelligence/page.tsx: profile auto-load + x-maa-access-key header
- strategy-engine/page.tsx: profile auto-load + locked fields + x-maa-access-key
- vision-lab/page.tsx: x-maa-access-key headers + per-dimension scoring feedback
- the-war-room/page.tsx: real Supabase counts (strategies/content/leads)
- app/page.tsx: new landing page (was broken dashboard redirect)
- automation/page.tsx: x-maa-access-key headers added
- live-stream/page.tsx: real Supabase Realtime feed + fixed column name mapping
- crm/page.tsx: background image maa-images/20.jpg added
- leads/page.tsx: background image maa-images/22.jpg added
- middleware.ts: now protects all /(dashboard) routes, not just /dashboard
- whatsapp-inbox/page.tsx: new WhatsApp Inbox UI with Meta WABA integration
- payment-confirm/page.tsx: NEW - handles DodoPay redirect, activates plan in DB
- supabase_migration.sql: schema for all 13 required tables with RLS policies"
echo.
echo Pushing to origin...
git push
echo.
echo === Done! ===
pause
