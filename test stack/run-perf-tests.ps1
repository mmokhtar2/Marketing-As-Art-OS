# run-perf-tests.ps1
# Loads .env.test and runs every k6 script in perf/ with the right env vars
# passed automatically. Just fill in .env.test once, then run:
#
#   .\run-perf-tests.ps1
#
# Runs a single script instead:
#
#   .\run-perf-tests.ps1 -Only strategy-generation.js

param(
  [string]$Only
)

$envFile = Join-Path $PSScriptRoot ".env.test"

if (-not (Test-Path $envFile)) {
    Write-Error "Missing .env.test — copy the template and fill in your values first."
    exit 1
}

# Parse .env.test into a hashtable, skipping comments/blank lines
$envVars = @{}
Get-Content $envFile | ForEach-Object {
    $line = $_.Trim()
    if ($line -and -not $line.StartsWith("#") -and $line.Contains("=")) {
        $parts = $line.Split("=", 2)
        $key = $parts[0].Trim()
        $val = $parts[1].Trim()
        if ($val) { $envVars[$key] = $val }
    }
}

$required = @("BACKEND_URL", "TEST_TOKEN", "BRAND_ID")
$missing = $required | Where-Object { -not $envVars.ContainsKey($_) -or -not $envVars[$_] }
if ($missing) {
    Write-Error "Missing required values in .env.test: $($missing -join ', ')"
    exit 1
}

# Build the --env argument list once, reused for every script
$k6EnvArgs = @()
foreach ($key in $envVars.Keys) {
    $k6EnvArgs += "--env"
    $k6EnvArgs += "$key=$($envVars[$key])"
}

$perfDir = Join-Path $PSScriptRoot "perf"
$scripts = if ($Only) {
    @(Join-Path $perfDir $Only)
} else {
    Get-ChildItem -Path $perfDir -Filter "*.js" | Select-Object -ExpandProperty FullName
}

foreach ($script in $scripts) {
    Write-Host "`n=== Running $script ===" -ForegroundColor Cyan
    & k6 run @k6EnvArgs $script
    if ($LASTEXITCODE -ne 0) {
        Write-Warning "$script exited with code $LASTEXITCODE"
    }
}
