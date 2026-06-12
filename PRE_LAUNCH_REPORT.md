# MAA OS — Pre-Launch Fix Report
**Date:** June 12, 2026  
**Status:** 14 fixes complete ✅

---

## What Was Fixed

### Critical Infrastructure
| Fix | File | Change |
|-----|------|--------|
| BACKEND_URL hardcoded to localhost | `Frontend/lib/supabase.ts` | Changed to `process.env.NEXT_PUBLIC_BACKEND_URL \|\| 'https://marketing-as-art-backend.onrender.com'` |
| Duplicate `.env.local` key | `Frontend/.env.local` | Renamed second `NEXT_PUBLIC_BACKEND_URL` to `NEXT_PUBLIC_SITE_URL` |
| Missing `x-maa-access-key` header | All dashboard pages | Added to every backend fetch call |

**Root cause of ALL "Failed to fetch" errors**: The `BACKEND_URL` in `lib/supabase.ts` was hardcoded to `http://127.0.0.1:8000`. Every single API call was hitting localhost. This is now fixed.

---

### Fix #1 — Pricing Page (`plan-selection/page.tsx`)
- Prices corrected: AED 149/399/799 → **USD $199/$499/$1,299**
- Product IDs corrected to verified live DodoPay IDs
- Added **dual buttons** per plan: "Start Free Trial →" (hits DodoPay trial product) + "Subscribe Now (No Trial)" (hits paid product)
- Free trial now goes through DodoPay trial checkout instead of bypassing payment

### Fix #2 — Brand DNA (`brand-dna/page.tsx`)
- Added 7-platform social media section: Facebook, Instagram, LinkedIn, Twitter/X, TikTok, Snapchat, YouTube
- Payload now includes `social_media_links` and `creator_type`/`platform` fields

### Fix #3 — `useUserProfile` Hook (`hooks/useUserProfile.ts`)
- **New file** — global hook that loads from `user_profiles`, falls back to `brand_profiles`
- Returns: `brand_name`, `industry`, `plan_tier`, `monthly_budget`, `target_market`, `social_media_links`, `product_service`, `tone`, `slogan`

### Fix #4 — Intelligence Hub (`intelligence/page.tsx`)
- Auto-loads `brand_name` and `industry` from user profile (shown as "auto-loaded")
- Fixed `x-maa-access-key` header on all fetch calls

### Fix #5 — Strategy Engine (`strategy-engine/page.tsx`)
- Auto-loads `brand_name`, `industry`, `budget`, `target_market` from profile
- Fields are `readOnly` when loaded from profile (locked)
- Fixed `x-maa-access-key` header

### Fix #6 — Vision Lab (`vision-lab/page.tsx`)
- Fixed `x-maa-access-key` headers on both `/api/vision/analyze` and `/api/image/generate`
- Added detailed per-dimension improvement feedback (Attention Capture, Brand Consistency, Text Readability, CTA Effectiveness) showing how to reach 100% on each axis

### Fix #7 — War Room (`the-war-room/page.tsx`)
- Replaced hardcoded "0" KPI counts with real Supabase queries to `strategies`, `content_posts`, `leads` tables
- Shows real counts with live update capability

### Fix #8 — Landing Page (`app/page.tsx`)
- Complete rewrite — was a broken redirect to `/dashboard`
- New landing page: nav bar, hero with background `maa-images/25.jpg`, feature cards, pricing tease, CTA buttons to signup/login

### Fix #9 — Automation (`automation/page.tsx`)
- Added `x-maa-access-key` header to automation/rules and automation/logs fetches
- Fallback rules data works correctly when backend is unavailable

### Fix #10 — Live Stream (`live-stream/page.tsx`)
- Complete rewrite replacing all hardcoded static placeholders
- Now queries `logs` or `mission_logs` tables for real activity
- Falls back to aggregate counts from `strategies` + `content_posts` + `leads`
- Supabase Realtime subscription on `logs`, `mission_logs`, `strategies`, `leads` tables
- Shows event color-coded by type (strategy: teal, content: purple, lead: orange, etc.)

### Fix #11 — CRM + Leads Backgrounds
- CRM page: background `maa-images/20.jpg` with `bg-black/65` overlay
- Leads page: background `maa-images/22.jpg` with `bg-black/65` overlay

### Fix #12 — Auth Middleware (`middleware.ts`)
- Was only protecting `/dashboard` — the actual route group uses paths like `/intelligence`, `/strategy-engine`, etc.
- Now protects all 10 dashboard routes: `/intelligence`, `/strategy-engine`, `/war-room`, `/vision-lab`, `/automation`, `/live-stream`, `/crm`, `/leads`, `/whatsapp-inbox`, `/auth/signup/plan-selection`

### Fix #13 — WhatsApp Inbox (`whatsapp-inbox/page.tsx`)
- **New file** — full WhatsApp Business inbox UI
- Phone Number ID: `1130281840172135` | WABA ID: `1883731068950523`
- Two-panel layout: contact list (with search, unread badges, AI sentiment dots) + chat window
- Supabase Realtime subscription on `whatsapp_messages` table for incoming messages
- Send messages via `POST /api/whatsapp/send` with `x-maa-access-key` header
- Fallback demo data when backend unavailable
- Background: `maa-images/21.jpg`

### Fix #14 — Supabase Tables (`supabase_migration.sql`)
- Mapped all 11 tables referenced across the frontend
- Created migration SQL with `IF NOT EXISTS` guards — safe to run on existing DBs
- All tables include RLS policies with user ownership
- Realtime enabled on: `logs`, `mission_logs`, `strategies`, `leads`, `whatsapp_messages`

**Tables covered:**
`user_profiles`, `brand_profiles`, `brand_dna`, `strategies`, `content_posts`, `leads`, `campaigns`, `campaign_assets`, `logs`, `mission_logs`, `whatsapp_messages`

---

## Manual Actions Required Before Launch

### 1. Run Supabase Migration
Open [Supabase SQL Editor](https://supabase.com/dashboard/project/ftqbsvzwcwnvonyobgmn/sql) and paste + run `supabase_migration.sql`. This creates any missing tables.

### 2. Enable Supabase Realtime
In Supabase dashboard → Database → Replication, enable these tables for realtime:
- `logs`, `mission_logs`, `strategies`, `leads`, `whatsapp_messages`

### 3. Set Vercel Environment Variables
In [Vercel → Settings → Environment Variables](https://vercel.com/), ensure these are set:

```
NEXT_PUBLIC_SUPABASE_URL=https://ftqbsvzwcwnvonyobgmn.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
NEXT_PUBLIC_BACKEND_URL=https://marketing-as-art-backend.onrender.com
```

### 4. DodoPay Webhook
In DodoPay dashboard, set the webhook URL to:
```
https://marketing-as-art-os.vercel.app/api/webhooks/dodo
```
This tells DodoPay to call your backend after a successful payment to activate the user's plan tier.

### 5. WhatsApp Webhook (Meta)
In Meta Business Manager → WhatsApp → Configuration, set:
- Webhook URL: `https://marketing-as-art-backend.onrender.com/api/whatsapp/webhook`
- Verify Token: (set in your backend env vars)
- Subscribe to: `messages`, `message_status`

### 6. Commit and Deploy
Double-click `commit_all_fixes.bat` to commit all changes, then Vercel auto-deploys from GitHub.

### 7. Google OAuth (if using Google sign-in)
In Supabase → Authentication → Providers → Google, ensure the callback URL is:
```
https://marketing-as-art-os.vercel.app/auth/callback
```

---

## Architecture Notes

- All backend calls now include `x-maa-access-key` header (required by FastAPI)
- `MAA_CONSTANTS` in `lib/supabase.ts` is the single source of truth for `BACKEND_URL` and `MAA_ACCESS_KEY`
- `useUserProfile` hook can be added to any page to get the current user's profile data
- The `(dashboard)` route group in Next.js App Router creates routes at the root level (e.g., `/intelligence`) — the middleware has been updated to match this correctly
- Scale transform `scale(0.78)` is used on all dashboard pages for viewport fit — do not remove

---

*Report generated by MAA OS Pre-Launch Audit — June 12, 2026*
