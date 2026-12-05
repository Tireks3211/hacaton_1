$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
docker compose down
if ($LASTEXITCODE -ne 0) { throw "Docker Compose stop failed." }
Write-Host "Server stopped. PostgreSQL data volume was preserved."
