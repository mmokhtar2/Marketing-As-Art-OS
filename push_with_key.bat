@echo off
cd /d "C:\Users\Momok\Desktop\marketing-as-art"
echo ==========================================
echo Trying ed25519 key...
set GIT_SSH_COMMAND=ssh -i "%USERPROFILE%\.ssh\id_ed25519" -o StrictHostKeyChecking=no -o BatchMode=yes
git push origin main 2>&1
if %ERRORLEVEL% equ 0 goto :success

echo.
echo Trying rsa key...
set GIT_SSH_COMMAND=ssh -i "%USERPROFILE%\.ssh\id_rsa" -o StrictHostKeyChecking=no -o BatchMode=yes
git push origin main 2>&1
if %ERRORLEVEL% equ 0 goto :success

echo.
echo Trying ecdsa key...
set GIT_SSH_COMMAND=ssh -i "%USERPROFILE%\.ssh\id_ecdsa" -o StrictHostKeyChecking=no -o BatchMode=yes
git push origin main 2>&1
if %ERRORLEVEL% equ 0 goto :success

echo.
echo ==========================================
echo All key types failed. Listing .ssh folder:
dir "%USERPROFILE%\.ssh\" 2>&1
echo.
echo ==========================================
echo Return code: %ERRORLEVEL%
pause
exit /b 1

:success
echo.
echo ==========================================
echo PUSH SUCCESSFUL!
echo ==========================================
pause
