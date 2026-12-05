# Run PowerShell as Administrator.
$ErrorActionPreference = 'Stop'
$ruleName = 'Smart Warehouse API (Private LAN)'

# Recreate the rule so its port and source subnet cannot remain stale from an older setup.
Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue | Remove-NetFirewallRule

New-NetFirewallRule -DisplayName $ruleName -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8000 -RemoteAddress LocalSubnet -Profile Private -Enabled True

Write-Host 'Allowed TCP/8000 only from the local subnet on the Private firewall profile.'
