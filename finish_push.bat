@echo off
cd /d "C:\Users\Momok\Desktop\marketing-as-art"

echo Adding resolved conflict and all changes...
git add -A

echo Committing merge + all changes...
git commit -m "feat: auth middleware, resolve merge conflict, stage all changes"

echo Pushing to GitHub...
git push origin main

echo.
echo DONE
pause
