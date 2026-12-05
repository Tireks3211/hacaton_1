# Smart Warehouse LAN server launcher
param([switch]$Rebuild)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  throw "Docker CLI not found. Install Docker Desktop and enable its WSL 2 backend."
}

if (-not (Test-Path ".env")) {
  Write-Host "Creating a local .env with generated secrets..."
  $content = Get-Content ".env.example" -Raw
  $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
  try {
    $dbBytes = New-Object byte[] 48
    $keyBytes = New-Object byte[] 64
    $rng.GetBytes($dbBytes)
    $rng.GetBytes($keyBytes)
  } finally {
    $rng.Dispose()
  }
  $dbPassword = [Convert]::ToBase64String($dbBytes).TrimEnd('=').Replace('+','-').Replace('/','_')
  $secretKey = [Convert]::ToBase64String($keyBytes).TrimEnd('=').Replace('+','-').Replace('/','_')
  $content = $content.Replace('REPLACE_WITH_A_LONG_RANDOM_DATABASE_PASSWORD', $dbPassword)
  $content = $content.Replace('REPLACE_WITH_AT_LEAST_32_RANDOM_BYTES', $secretKey)
  Set-Content -Path ".env" -Value $content -Encoding ASCII
}

if ($Rebuild) {
  docker compose up -d --build
} else {
  docker compose up -d
}
if ($LASTEXITCODE -ne 0) { throw "Docker Compose failed. See the error above." }

Write-Host ""
Write-Host "Smart Warehouse API is starting. Local health check:"
try { Invoke-RestMethod "http://127.0.0.1:8000/health" | Format-List } catch { Write-Host "API is still starting; run: docker compose logs -f api" }

Write-Host "LAN IPv4 addresses:"
Get-NetIPConfiguration |
  Where-Object { $_.NetAdapter.Status -eq 'Up' } |
  ForEach-Object { $_.IPv4Address.IPAddress } |
  Where-Object { $_ -and $_ -notmatch '^(127\.|169\.254\.)' } |
  Sort-Object -Unique

Write-Host ""
Write-Host "On client devices enter: http://<SERVER-LAN-IP>:8000"
Write-Host "Logs: docker compose logs -f api"
