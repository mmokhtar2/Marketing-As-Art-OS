@echo off
echo ============================================================
echo  MAA OS -- Email Domain Setup via Resend API
echo  This script registers marketingasart.art for sending
echo  and shows the DNS records to add in Namecheap.
echo ============================================================
echo.

set RESEND_KEY=re_Buqro4Uf_3qpBVNg3ZtkMA8EV4gne8eXY
set DOMAIN=marketingasart.art
set BACKEND=https://marketing-as-art-backend.onrender.com

echo [1] Registering domain in Resend...
echo.

curl -s -X POST "%BACKEND%/api/email/domain/add?domain=%DOMAIN%" ^
  -H "Content-Type: application/json" > "%TEMP%\resend_domain.json"

echo Domain registration response:
type "%TEMP%\resend_domain.json"

echo.
echo ============================================================
echo [2] Getting DNS records to add in Namecheap...
echo ============================================================
echo.

curl -s "%BACKEND%/api/email/domain/records?domain=%DOMAIN%" > "%TEMP%\resend_records.json"
type "%TEMP%\resend_records.json"

echo.
echo ============================================================
echo NEXT STEPS:
echo 1. Go to namecheap.com -> Domain List -> marketingasart.art -> Manage -> Advanced DNS
echo 2. Add ALL the DNS records shown above (TXT and CNAME records)
echo 3. Wait 5-30 minutes for DNS propagation
echo 4. Then run: setup_verify_email_domain.bat  (or call /api/email/domain/verify)
echo ============================================================
echo.
echo [3] Also setting up inbound email routing in ImprovMX...
echo NOTE: ImprovMX forwards inbound to your Gmail.
echo       Log into app.improvmx.com and add:
echo       - mmokhtar@marketingasart.art -> mohamedwafaey02@gmail.com
echo       - contact@marketingasart.art  -> mohamedwafaey02@gmail.com
echo.
pause
