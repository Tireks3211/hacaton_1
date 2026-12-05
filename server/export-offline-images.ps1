$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw "Docker CLI not found." }

$createdEnv = $false
if (-not (Test-Path ".env")) {
  Copy-Item ".env.example" ".env"
  $createdEnv = $true
}

try {
  Write-Host "Building API image (requires internet or a prepared pip cache on this build machine)..."
  docker compose build api
  if ($LASTEXITCODE -ne 0) { throw "API image build failed." }

  Write-Host "Pulling PostgreSQL image..."
  docker pull postgres:16-alpine
  if ($LASTEXITCODE -ne 0) { throw "PostgreSQL image pull failed." }

  $file = Join-Path $PSScriptRoot "offline-images.tar"
  docker save -o $file postgres:16-alpine smart-warehouse-api:local
  if ($LASTEXITCODE -ne 0) { throw "Docker image export failed." }

  Write-Host "Offline image bundle created: $file"
  Write-Host "Copy offline-images.tar and the repository to the offline server PC using USB."
} finally {
  if ($createdEnv -and (Test-Path ".env")) { Remove-Item ".env" }
}
