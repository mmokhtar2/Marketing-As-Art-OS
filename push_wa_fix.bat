@echo off
cd /d "C:\Users\Momok\Desktop\marketing-as-art"
git add Backend/main.py
git commit -m "fix(whatsapp): align DB queries to actual schema (phone/body/direction/sent_at)"
git push origin main
echo PUSH COMPLETE
pause
