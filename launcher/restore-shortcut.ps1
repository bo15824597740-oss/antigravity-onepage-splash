$ErrorActionPreference = "Stop"
$backup = Join-Path $PSScriptRoot "backup\Antigravity.lnk"
$desktop = Join-Path $env:USERPROFILE "Desktop\Antigravity.lnk"
if (-not (Test-Path $backup)) {
  throw "Backup shortcut not found: $backup"
}
Copy-Item -Path $backup -Destination $desktop -Force
Write-Host "Restored original Desktop shortcut from $backup -> $desktop"
