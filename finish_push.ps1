Set-Location "C:\Users\Momok\Desktop\marketing-as-art"

# Remove stale git lock files
if (Test-Path ".git\index.lock") { Remove-Item ".git\index.lock" -Force }
if (Test-Path ".git\HEAD.lock")  { Remove-Item ".git\HEAD.lock"  -Force }

# Fix git author
git config user.email "mmokhtarr@outlook.com"
git config user.name  "Mohamed Mokhtar"

# Delete middleware.ts (conflicts with proxy.ts in Next.js 16)
if (Test-Path "Frontend\middleware.ts") { Remove-Item "Frontend\middleware.ts" -Force }

# Stage the deletions + proxy.ts update
git add Frontend/proxy.ts
git rm --cached Frontend/middleware.ts 2>$null
git add -A

git commit -m "fix: remove middleware.ts, merge auth into proxy.ts (Next.js 16 conflict)"
git push origin main
