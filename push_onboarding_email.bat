@echo off
cd /d "C:\Users\Momok\Desktop\marketing-as-art"
git add Backend/main.py
git commit -m "feat(email): add onboarding@marketingasart.art + from_address validation"
git push origin main
echo PUSH COMPLETE - Render will auto-deploy in ~2 minutes
pause
