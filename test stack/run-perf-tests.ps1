# run-perf-tests.ps1
param(
    [string]$Only
)

$envFile = Join-Path $PSScriptRoot ".env.test"

if (-not (Test-Path $envFile)) {
    Write-Error "Missing .env.test file in script directory: $envFile"
    exit 1
}

# Parse .env.test into hashtable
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

# Build k6 environment parameters array
$k6EnvArgs = @()
foreach ($key in $envVars.Keys) {
    $k6EnvArgs += "--env"
    $k6EnvArgs += "$key=$($envVars[$key])"
}

$scripts = if ($Only) {
    @(Join-Path $PSScriptRoot $Only)
} else {
    Get-ChildItem -Path $PSScriptRoot -Filter "*.js" | Select-Object -ExpandProperty FullName
}

foreach ($script in $scripts) {
    Write-Host ""
    Write-Host "=== Running $script ===" -ForegroundColor Cyan
    & k6 run @k6EnvArgs $script
    if ($LASTEXITCODE -ne 0) {
        Write-Warning "$script exited with code $LASTEXITCODE"
    }
}