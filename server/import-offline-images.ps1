$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$file = Join-Path $PSScriptRoot "offline-images.tar"
if (-not (Test-Path $file)) { throw "offline-images.tar not found. Copy the image bundle into server first." }

docker load -i $file
if ($LASTEXITCODE -ne 0) { throw "Docker image import failed." }

Write-Host "Offline images loaded. Run ./start-server.ps1 to start the stack."
