# 1. Pull the latest updates from the remote to prevent conflicts
git pull origin main

# 2. Push all local commits (backend, frontend, and docs) to the remote repository
git push origin main@echo off
cd /d "C:\Users\Momok\Desktop\marketing-as-art"

echo Removing git lock files...
if exist .git\index.lock del /f .git\index.lock
if exist .git\HEAD.lock del /f .git\HEAD.lock

echo Setting git identity to mmokhtar2...
git config user.email "mmokhtarr@outlook.com"
git config user.name "Mohamed Mokhtar"

echo Staging changes...
git rm --cached Frontend/middleware.ts 2>nul
git rm Frontend/middleware.ts 2>nul
git add Frontend/proxy.ts Frontend/next.config.ts Frontend/app/page.tsx

echo Committing...
git commit -m "fix: fullscreen social.jpg page, clickable socials, merge middleware into proxy.ts"

echo Pushing to GitHub...
git push origin main

echo.
echo DONE - check Vercel for the new deployment
pause
