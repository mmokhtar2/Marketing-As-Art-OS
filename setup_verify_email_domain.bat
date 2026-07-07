@echo off
echo ============================================================
echo  MAA OS -- Verify Email Domain in Resend
echo  Run this AFTER adding the DNS records in Namecheap
echo ============================================================
echo.

set BACKEND=https://marketing-as-art-backend.onrender.com

echo Triggering verification...
curl -s -X POST "%BACKEND%/api/email/domain/verify?domain=marketingasart.art"

echo.
echo ============================================================
echo Checking domain status...
curl -s "%BACKEND%/api/email/domain/records?domain=marketingasart.art"

echo.
echo ============================================================
echo [TEST] Sending a test email from mmokhtar@marketingasart.art...
curl -s -X POST "%BACKEND%/api/email/send" ^
  -H "Content-Type: application/json" ^
  -d "{\"to\":\"mohamedwafaey02@gmail.com\",\"subject\":\"MAA OS Email Test\",\"html\":\"<h1>Email working!</h1><p>Sent from mmokhtar@marketingasart.art via Resend.</p>\",\"from_address\":\"mmokhtar@marketingasart.art\",\"from_name\":\"Mohamed - Marketing As Art\",\"reply_to\":\"mmokhtar@marketingasart.art\"}"

echo.
echo ============================================================
echo Done! Check mohamedwafaey02@gmail.com for the test email.
echo ============================================================
pause
