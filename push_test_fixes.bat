@echo off
cd /d "C:\Users\Momok\Desktop\marketing-as-art"

if exist .git\index.lock del /f .git\index.lock
if exist .git\HEAD.lock del /f .git\HEAD.lock

echo Pushing test fixes to GitHub...
git push origin main

echo.
echo DONE - Vercel and Render will auto-deploy
pause
