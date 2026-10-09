@echo off
echo ============================================================
echo  MAA OS -- Verify Email Domain in Resend
echo  Run this AFTER adding the DNS records in Namecheap
echo ============================================================
echo.

set BACKEND=https://marketing-as-art-backend.onrender.com

echo Triggering verification...
curl -s -X POST "%BACKEND%/api/email/domain/verify?domain=biaaai.com"

echo.
echo ============================================================
echo Checking domain status...
curl -s "%BACKEND%/api/email/domain/records?domain=biaaai.com"

echo.
echo ============================================================
echo [TEST] Sending a test email from mmokhtar@biaaai.com...
curl -s -X POST "%BACKEND%/api/email/send" ^
  -H "Content-Type: application/json" ^
  -d "{\"to\":\"mohamedwafaey02@gmail.com\",\"subject\":\"MAA OS Email Test\",\"html\":\"<h1>Email working!</h1><p>Sent from mmokhtar@biaaai.com via Resend.</p>\",\"from_address\":\"mmokhtar@biaaai.com\",\"from_name\":\"Mohamed - Marketing As Art\",\"reply_to\":\"mmokhtar@biaaai.com\"}"

echo.
echo ============================================================
echo Done! Check mohamedwafaey02@gmail.com for the test email.
echo ============================================================
pause
