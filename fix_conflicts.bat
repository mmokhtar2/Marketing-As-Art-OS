@echo off
cd /d "C:\Users\Momok\Desktop\marketing-as-art"
echo === Resolving merge conflicts (keeping our fixed versions) ===

REM Take our (local) version for all conflicted files
git checkout --ours Backend/app/api/v1/api_gateway.py
git checkout --ours Backend/app/engines/strategy.py
git checkout --ours Backend/main.py

REM Mark as resolved
git add Backend/app/api/v1/api_gateway.py
git add Backend/app/engines/strategy.py
git add Backend/main.py

REM Commit the merge
git commit -m "fix: resolve merge conflicts — keep local MAA fixes"

REM Push
git push origin main

echo.
echo === Done! Check above for push confirmation ===
pause
