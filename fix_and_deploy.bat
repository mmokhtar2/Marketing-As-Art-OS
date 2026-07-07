@echo off
cd /d "C:\Users\Momok\Desktop\marketing-as-art"
echo Removing git index.lock if exists...
if exist ".git\index.lock" del /f ".git\index.lock"
echo Committing verification file + settings fix...
git add Frontend/public/google9e0feb984166905f.html
git add "Frontend/app/(dashboard)/settings/page.tsx"
git commit -m "fix: settings page syntax error + add GSC verification file"
git push origin main
echo Done! Press any key to close.
pause
