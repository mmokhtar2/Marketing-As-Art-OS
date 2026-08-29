<#
.SYNOPSIS
  MAA OS pre-launch audit pipeline.
.EXAMPLE
  pwsh scripts/maa-audit.ps1 -Full
  pwsh scripts/maa-audit.ps1 -Phases 1,11        # fast MAA-gates-only pass
  pwsh scripts/maa-audit.ps1 -Full -Serve        # boot the app first so perf/a11y can run
#>
[CmdletBinding()]
param(
  [switch]$Full,
  [string]$Phases,
  [switch]$Serve,
  [switch]$SetupCheck,
  [string]$Config = "config/audit.config.json"
)

$ErrorActionPreference = "Continue"
$repo = (Get-Location).Path
Write-Host "`nMAA OS audit — $repo" -ForegroundColor Cyan

function Test-Tool($name, $install) {
  if (Get-Command $name -ErrorAction SilentlyContinue) {
    Write-Host ("  [ok]      {0}" -f $name) -ForegroundColor Green
  } else {
    Write-Host ("  [missing] {0}  ->  {1}" -f $name, $install) -ForegroundColor Yellow
  }
}

if ($SetupCheck -or $Full) {
  Write-Host "`nTool availability (missing tools are recorded as NOT_TESTED, not PASS):" -ForegroundColor Cyan
  Test-Tool "node"     "https://nodejs.org (v20+)"
  Test-Tool "npm"      "ships with node"
  Test-Tool "gitleaks" "winget install gitleaks"
  Test-Tool "semgrep"  "pip install semgrep"
  Test-Tool "lhci"     "npm i -g @lhci/cli"
  Test-Tool "osv-scanner" "winget install Google.osv-scanner"
  if ($SetupCheck) { return }
}

$server = $null
if ($Serve) {
  Write-Host "`nStarting app for runtime phases..." -ForegroundColor Cyan
  $server = Start-Process -FilePath "npm" -ArgumentList "run","start" -PassThru -WindowStyle Hidden
  Start-Sleep -Seconds 20
}

$argsList = @("scripts/run.mjs", "--config", $Config)
if ($Phases) { $argsList += @("--phases", $Phases) }

& node @argsList
$code = $LASTEXITCODE

if ($server) { Stop-Process -Id $server.Id -Force -ErrorAction SilentlyContinue }

if ($code -eq 0) {
  Write-Host "`nGate passed. Read audit/reports/AUDIT_REPORT.md before treating this as launch approval." -ForegroundColor Green
} else {
  Write-Host "`nNO-GO. Hand audit/skill/maa-defect-remediation/ to Claude Cowork, then re-run this script." -ForegroundColor Red
}
exit $code
