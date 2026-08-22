Write-Host "--- INITIALIZING MARKETING AS ART NEURAL OS v4.2 ---" -ForegroundColor Cyan

# STAGE 1: CLEAR GHOST PROCESSES
Write-Host "[1/4] Clearing Port 8000..." -ForegroundColor Yellow
try {
    $portProcess = Get-NetTCPConnection -LocalPort 8000 -ErrorAction SilentlyContinue
    if ($portProcess) {
        Stop-Process -Id $portProcess.OwningProcess -Force
        Write-Host "SUCCESS: Ghost process terminated." -ForegroundColor Green
    } else {
        Write-Host "SKIP: Port 8000 is already clear." -ForegroundColor Gray
    }
} catch {
    Write-Host "NOTE: No existing process found." -ForegroundColor Gray
}

# STAGE 2: START NEURAL ENGINE (BACKEND)
Write-Host "[2/4] Launching Llama-3.3 Engine..." -ForegroundColor Yellow
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd backend; python main.py"
Start-Sleep -s 3 # Wait for Uvicorn to bind

# STAGE 3: START WAR ROOM (FRONTEND)
Write-Host "[3/4] Launching 60% Density Dashboard..." -ForegroundColor Yellow
# This forces the manual npm path and clears .next cache
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd frontend; Remove-Item -Recurse -Force .next; npm run dev"

# STAGE 4: START INTELLIGENCE TUNNEL (NGROK)
Write-Host "[4/4] Opening Ngrok Tunnel..." -ForegroundColor Yellow
Start-Process powershell -ArgumentList "-NoExit", "-Command", "ngrok http 8000 --authtoken 3Apitc2FHA0XNNU1sDFHMLO1sr2_ozqyaczk9xc59gMjRxD2"

Write-Host "--- SYSTEM DEPLOYED ---" -ForegroundColor Green
Write-Host "War Room: http://marketingasart.art"
Write-Host "Neural Link: http://localhost:8000/api/v1/health"