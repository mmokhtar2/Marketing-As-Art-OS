Set-Location "C:\Users\Momok\Desktop\marketing-as-art"

# Remove stale git lock files
if (Test-Path ".git\index.lock")               { Remove-Item ".git\index.lock"               -Force }
if (Test-Path ".git\HEAD.lock")                { Remove-Item ".git\HEAD.lock"                -Force }
if (Test-Path ".git\objects\maintenance.lock") { Remove-Item ".git\objects\maintenance.lock" -Force }

# Fix git author
git config user.email "mmokhtarr@outlook.com"
git config user.name  "Mohamed Mokhtar"

# Stage all changes
git add -A

git commit -m "feat: Twitter OAuth 2.0 credentials, posting/scheduling/analytics endpoints, write scopes"
git push origin main
