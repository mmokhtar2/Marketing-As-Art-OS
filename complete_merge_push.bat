@echo off
cd /d "C:\Users\Momok\Desktop\marketing-as-art"
echo === Completing merge and pushing ===

git add Backend/main.py Backend/app/engines/strategy.py Backend/app/api/v1/api_gateway.py
git commit -m "resolve merge conflicts — keep local MAA fixes"
git push origin main

echo.
echo === Done! Check above for SUCCESS or errors ===
pause
