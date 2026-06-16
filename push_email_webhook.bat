@echo off
cd /d "C:\Users\Momok\Desktop\marketing-as-art"
git add Backend/main.py setup_email_domain.bat setup_verify_email_domain.bat
git commit -m "feat(email): add Resend custom domain email endpoints + webhook confirmed"
git push origin main
echo.
echo PUSH COMPLETE - Render will auto-deploy in ~2 minutes
echo After deploy, run: setup_email_domain.bat
pause
