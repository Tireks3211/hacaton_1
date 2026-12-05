# Run PowerShell as Administrator.
$ErrorActionPreference = 'Stop'
$ruleName = 'Smart Warehouse API (Private LAN)'
$existing = Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue
if ($existing) {
  Set-NetFirewallRule -DisplayName $ruleName -Enabled True -Profile Private -Direction Inbound -Action Allow
} else {
  New-NetFirewallRule -DisplayName $ruleName -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8000 -RemoteAddress LocalSubnet -Profile Private
}
Write-Host 'Allowed TCP/8000 only from the local subnet on the Private firewall profile.'
