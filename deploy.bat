@echo off
echo ============================================
echo  MAA OS - Deploy to Vercel
echo ============================================
echo.

cd /d "%~dp0"

REM Remove git lock if it exists
if exist ".git\index.lock" (
    echo Removing stale git lock...
    del /f ".git\index.lock"
)

REM Check git status
echo Current git status:
git status --short
echo.

REM Stage all changes
echo Staging all changes...
git add -A

REM Commit
echo Committing...
git commit -m "feat: ecosystem page updates, WhatsApp integration, sidebar nav, settings/integrations rewrite"

REM Push
echo Pushing to main...
git push origin main

echo.
echo ============================================
echo  Push complete! Vercel will auto-deploy.
echo ============================================
echo.

REM Check if Vercel CLI is available
where vercel >nul 2>&1
if %errorlevel% == 0 (
    echo Vercel CLI found. Checking login...
    vercel whoami
    echo.
    echo Adding env var to Vercel...
    echo 1537446044697971 | vercel env add NEXT_PUBLIC_FACEBOOK_APP_ID production --force
    echo 1537446044697971 | vercel env add NEXT_PUBLIC_FACEBOOK_APP_ID preview --force
    echo 1537446044697971 | vercel env add NEXT_PUBLIC_FACEBOOK_APP_ID development --force
    echo Env var added!
) else (
    echo.
    echo NOTE: Vercel CLI not found in PATH.
    echo Please add the env var manually at:
    echo https://vercel.com/dashboard -^> Your Project -^> Settings -^> Environment Variables
    echo.
    echo Variable: NEXT_PUBLIC_FACEBOOK_APP_ID
    echo Value:    1537446044697971
    echo Environments: Production, Preview, Development
)

echo.
pause
