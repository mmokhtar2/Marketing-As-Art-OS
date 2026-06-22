@echo off
cd /d "C:\Users\Momok\Desktop\marketing-as-art"
set GIT_SSH_COMMAND=ssh -o StrictHostKeyChecking=no
echo Pushing to GitHub (skipping host key check)...
git push origin main 2>&1
echo.
echo Done! Return code: %ERRORLEVEL%
pause
