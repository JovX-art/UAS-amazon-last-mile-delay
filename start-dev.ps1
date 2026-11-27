# Jalankan Backend FastAPI (port 8000) & Frontend Next.js (port 3000) secara bersamaan
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$py   = Join-Path $env:USERPROFILE "anaconda3\python.exe"
if (-not (Test-Path $py)) { $py = "python" }

Write-Host "=== Memulai Amazon Last-Mile Prescriptive Engine ===" -ForegroundColor Cyan
Write-Host "1. Menjalankan Backend FastAPI di http://localhost:8000 ..." -ForegroundColor Yellow
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\backend'; & '$py' -m uvicorn main:app --host 0.0.0.0 --port 8000 --reload"

Write-Host "2. Menjalankan Frontend Next.js di http://localhost:3000 ..." -ForegroundColor Yellow
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\frontend'; npm run dev"

Write-Host "`nBuka browser ke: http://localhost:3000" -ForegroundColor Green
Write-Host "Dokumentasi Swagger API: http://localhost:8000/docs" -ForegroundColor Green
