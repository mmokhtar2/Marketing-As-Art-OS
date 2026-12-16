# BUSINESS INTELLIGENCE AS ART OS

AI marketing operating system: brand DNA, strategy, content, campaigns, CRM,
WhatsApp inbox, forecasting and automation, with bilingual Arabic / English
generation.

| Part | Stack | Hosted on |
|---|---|---|
| `Backend/` | FastAPI (Python 3.11), APScheduler | Render |
| `Frontend/` | Next.js 16 App Router, TypeScript, Tailwind | Vercel |
| Database, auth | Supabase (Postgres, RLS, Auth with TOTP 2FA) | Supabase |
| Payments | Dodo Payments (hosted checkout, signed webhooks) | - |
| Models | NVIDIA NIM, with Groq and OpenRouter as fallbacks; Groq for speech | - |

## Run locally

```bash
# Backend
cd Backend
python -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env            # fill in the values
uvicorn main:app --reload --port 8000

# Frontend
cd Frontend
npm ci
cp .env.example .env.local      # fill in the values
npm run dev
```

## Test

```bash
# Backend: all four suites. --import-mode=importlib is required because
# several directories are named `tests`.
cd Backend
MAA_ENV_STRICT=0 PYTHONPATH=. python -m pytest tests app/skb/tests \
  app/api/webhooks/tests ml_infrastructure/tests -q --import-mode=importlib

# Frontend
cd Frontend
npx tsc --noEmit -p . && npm run lint && npm run test:unit && npm run build
```

CI (`.github/workflows/ci.yml`) runs both on every push and pull request.

## Plans and access

One catalogue defines every plan, limit and price: `Backend/app/services/plans.py`.
It is served at `GET /api/plans`. The pricing cards in `Frontend/lib/plans.ts` and `Frontend/public/landing.html` must be kept in step with it.

| Plan | Price | How it starts |
|---|---|---|
| Early access | free, 3 days, each output once | sign-up, no card |
| Growth | $799 / month | 7-day trial, card required |
| Pro | $1,899 / month | 7-day trial, card required |
| Enterprise | $5,000 to $15,000 / month | sales |

Access is enforced on the server by `AccessControlMiddleware`
(`Backend/app/api/access_middleware.py`). A plan is granted only by a signed
payment webhook, never by the browser.

## Deploy

Order matters: **database, then backend, then frontend.**

1. Run new files in `migrations/` in the Supabase SQL editor, in number order.
   They are idempotent.
2. Set the environment variables listed in `Backend/render.yaml` in Render.
3. Merge to `main`. Render and Vercel deploy from `main`.

See [RUNBOOK.md](RUNBOOK.md) for operations: alerts, failed payments, rollbacks.
