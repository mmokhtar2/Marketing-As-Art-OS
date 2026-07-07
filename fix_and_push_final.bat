@echo off
cd /d "C:\Users\Momok\Desktop\marketing-as-art"
echo Adding GitHub to known hosts...
ssh-keyscan -H github.com >> "%USERPROFILE%\.ssh\known_hosts" 2>nul
echo Pushing to GitHub...
git push origin main 2>&1
echo.
echo Return code: %ERRORLEVEL%
pause
