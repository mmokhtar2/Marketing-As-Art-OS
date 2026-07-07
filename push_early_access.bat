@echo off
cd /d "C:\Users\Momok\Desktop\marketing-as-art"
echo Removing git lock if exists...
if exist ".git\index.lock" del /f ".git\index.lock"
echo Staging all changes...
git add Frontend/app/login/actions.ts
git add Frontend/app/auth/signup/swot-workspace/page.tsx
git add Frontend/app/(dashboard)/market-opportunity/page.tsx
git add Frontend/components/Sidebar.tsx
echo Committing...
git commit -m "feat: fix auth bugs + SWOT tabs + AI Market Opportunity Engine

- Bug fix: signupEarlyAccess returns existing users to /dashboard (not brand-dna)
- Bug fix: remove auto-signIn after signUp so verification email flows correctly
- Bug fix: SWOT workspace Competitor Map and Insights tabs now fully rendered
- New feature: AI Market Opportunity and Innovation Engine (/market-opportunity)
  - Opportunity Scanner with filtering + action steps
  - Innovation Ideas with market readiness bars
  - Trend Signals with momentum tracking
  - 3-year Market Forecast with strategic roadmap
  - NVIDIA LLaMA-3.3-70b powered with rich demo fallback
- Sidebar: Market Opportunity added to Intelligence System section"
echo Pushing to GitHub...
git push origin main
echo.
echo Done! Press any key to close.
pause
