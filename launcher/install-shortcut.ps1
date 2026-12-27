$ErrorActionPreference = "Stop"
$launcherDir = $PSScriptRoot
$rootDir = Split-Path -Parent $launcherDir
$exePath = Join-Path $launcherDir "OnepageHelloLauncher.exe"
$csPath = Join-Path $launcherDir "Launcher.cs"
$agExe = Join-Path $env:LOCALAPPDATA "Programs\antigravity\Antigravity.exe"
$icoPath = Join-Path $env:LOCALAPPDATA "Programs\antigravity\resources\app.asar.unpacked\icon.ico"
$desktopLnk = Join-Path $env:USERPROFILE "Desktop\Antigravity.lnk"
$backupDir = Join-Path $launcherDir "backup"
$backupLnk = Join-Path $backupDir "Antigravity.lnk"

if (Get-Command node -ErrorAction SilentlyContinue) {
  node (Join-Path $launcherDir "build-splash.mjs")
}

$csc = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $csc)) {
  throw ".NET Framework csc.exe not found at $csc"
}
$iconFlag = if (Test-Path $icoPath) { "/win32icon:`"$icoPath`"" } else { "" }
& $csc /nologo /target:winexe /optimize+ "/out:$exePath" $iconFlag /r:System.Windows.Forms.dll /r:System.Drawing.dll $csPath
if ($LASTEXITCODE -ne 0) {
  throw "Failed to compile Launcher.cs"
}

& $exePath --self-test
if ($LASTEXITCODE -ne 0) {
  throw "Self-test failed with exit code $LASTEXITCODE"
}

New-Item -ItemType Directory -Force $backupDir | Out-Null
if ((Test-Path $desktopLnk) -and -not (Test-Path $backupLnk)) {
  Copy-Item -Path $desktopLnk -Destination $backupLnk
  Write-Host "Backed up original Desktop shortcut -> $backupLnk"
}

$wsh = New-Object -ComObject WScript.Shell
$s = $wsh.CreateShortcut($desktopLnk)
$s.TargetPath = $exePath
$s.WorkingDirectory = $launcherDir
$s.Arguments = ""
if (Test-Path $agExe) {
  $s.IconLocation = "$agExe,0"
}
$s.Save()

Write-Host "Updated Desktop shortcut -> $exePath"
