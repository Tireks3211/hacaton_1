$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (-not (Test-Path ".env")) { throw "server/.env not found. Start the server once first." }

$settings = @{}
Get-Content ".env" | ForEach-Object {
  if ($_ -match '^\s*([^#=]+)\s*=\s*(.*?)\s*$') { $settings[$matches[1]] = $matches[2] }
}
$user = if ($settings.POSTGRES_USER) { $settings.POSTGRES_USER } else { 'wms' }
$db = if ($settings.POSTGRES_DB) { $settings.POSTGRES_DB } else { 'smart_warehouse' }
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$file = Join-Path $PSScriptRoot "backup-$stamp.sql"

$command = 'docker compose exec -T db pg_dump -U ' + $user + ' ' + $db + ' > "' + $file + '"'
cmd.exe /c $command
if ($LASTEXITCODE -ne 0) { Remove-Item $file -ErrorAction SilentlyContinue; throw "Database backup failed." }
Write-Host "Database backup created: $file"
