@echo off
cd /d "C:\Users\Momok\Desktop\marketing-as-art"

echo Removing stale git lock files...
if exist .git\index.lock del /f .git\index.lock
if exist .git\HEAD.lock del /f .git\HEAD.lock

echo Staging all changes...
git add -A

echo Committing...
git commit -m "feat: add auth middleware + stage all local changes"

echo Pulling remote changes...
git pull origin main --no-rebase

echo Pushing to GitHub...
git push origin main

echo.
echo DONE - check Vercel for deployment
pause
