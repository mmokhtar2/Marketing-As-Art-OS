@echo off
cd /d "C:\Users\Momok\Desktop\marketing-as-art"

echo Removing git lock files...
if exist .git\index.lock del /f .git\index.lock
if exist .git\HEAD.lock del /f .git\HEAD.lock

echo Setting git identity to mmokhtar2...
git config user.email "mmokhtarr@outlook.com"
git config user.name "Mohamed Mokhtar"

echo Staging changes...
git rm Frontend/middleware.ts
git add Frontend/proxy.ts Frontend/next.config.ts

echo Committing...
git commit -m "fix: merge middleware into proxy.ts, remove eslint from next.config (Next.js 16 compat)"

echo Pushing to GitHub...
git push origin main

echo.
echo DONE - check Vercel for the new deployment
pause
