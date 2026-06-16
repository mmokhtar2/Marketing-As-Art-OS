@echo off
cd /d "C:\Users\Momok\Desktop\marketing-as-art"
if exist .git\index.lock del /f .git\index.lock
git add Frontend/app/page.tsx Frontend/app/marketing/page.tsx
git commit -m "feat(landing): add Coming Soon page with social icons"
git push origin main
echo.
echo DONE - Vercel will redeploy in ~1 min
pause
