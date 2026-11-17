# ==============================================================================
# DIGITAL MEMORY SEARCH ENGINE — WINDOWS DESKTOP AGENT INSTALLER
# PowerShell Deployment Script with Startup Shortcut and Self-Test
# ==============================================================================

param (
    [switch]$Uninstall,
    [string]$ServerUrl = "http://localhost:3000"
)

$ErrorActionPreference = "Stop"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ProjectDir = Split-Path -Parent $ScriptDir
$StartupFolder = [System.IO.Path]::Combine($env:APPDATA, "Microsoft\Windows\Start Menu\Programs\Startup")
$ShortcutPath = Join-Path $StartupFolder "DigitalMemoryAgent.lnk"
$VbsLauncher = Join-Path $ScriptDir "run-hidden.vbs"

Write-Host "======================================================" -ForegroundColor Cyan
Write-Host "  DIGITAL MEMORY SEARCH ENGINE — DESKTOP INSTALLER    " -ForegroundColor Cyan
Write-Host "======================================================" -ForegroundColor Cyan

if ($Uninstall) {
    Write-Host "[Installer] Uninstalling Windows Desktop Agent..." -ForegroundColor Yellow
    if (Test-Path $ShortcutPath) {
        Remove-Item $ShortcutPath -Force
        Write-Host "  ✔ Removed Windows Startup shortcut" -ForegroundColor Green
    }
    if (Test-Path $VbsLauncher) {
        Remove-Item $VbsLauncher -Force
        Write-Host "  ✔ Removed background launcher script" -ForegroundColor Green
    }
    Write-Host "[Installer] Desktop Agent uninstalled successfully." -ForegroundColor Green
    exit 0
}

# 1. Verify Node.js Environment
Write-Host "`n[Step 1/5] Verifying Node.js runtime..." -ForegroundColor Yellow
try {
    $nodeVersion = node -v
    Write-Host "  ✔ Node.js detected: $nodeVersion" -ForegroundColor Green
} catch {
    Write-Error "Node.js (>=22.0.0) is required. Please install Node.js from https://nodejs.org"
}

# 2. Discover User Folders
Write-Host "`n[Step 2/5] Running directory discovery..." -ForegroundColor Yellow
$HomeDir = $env:USERPROFILE
$DiscoveredFolders = @(
    Join-Path $HomeDir "Desktop",
    Join-Path $HomeDir "OneDrive\Desktop",
    Join-Path $HomeDir "Documents",
    Join-Path $HomeDir "OneDrive\Documents",
    Join-Path $HomeDir "Downloads",
    Join-Path $HomeDir "Pictures",
    Join-Path $HomeDir "OneDrive\Pictures"
) | Where-Object { Test-Path $_ }

Write-Host "  ✔ Discovered accessible folders ($($DiscoveredFolders.Count)):" -ForegroundColor Green
foreach ($folder in $DiscoveredFolders) {
    Write-Host "     - $folder" -ForegroundColor Gray
}

# 3. Create Silent Background Launcher (VBScript prevents console popups)
Write-Host "`n[Step 3/5] Creating silent background runner..." -ForegroundColor Yellow
$AgentJs = Join-Path $ScriptDir "agent.js"
$VbsContent = @"
Set WshShell = CreateObject("WScript.Shell")
WshShell.Run "node """ & "$AgentJs" & """ --start", 0, False
"@
Set-Content -Path $VbsLauncher -Value $VbsContent -Encoding ASCII
Write-Host "  ✔ Created silent launcher: $VbsLauncher" -ForegroundColor Green

# 4. Create Windows Startup Shortcut
Write-Host "`n[Step 4/5] Configuring automatic Windows startup..." -ForegroundColor Yellow
try {
    $WshShell = New-Object -ComObject WScript.Shell
    $Shortcut = $WshShell.CreateShortcut($ShortcutPath)
    $Shortcut.TargetPath = "wscript.exe"
    $Shortcut.Arguments = "`"$VbsLauncher`""
    $Shortcut.WorkingDirectory = "$ScriptDir"
    $Shortcut.Description = "Digital Memory Search Engine Background Desktop Agent"
    $Shortcut.Save()
    Write-Host "  ✔ Startup shortcut registered at: $ShortcutPath" -ForegroundColor Green
} catch {
    Write-Warning "Could not register startup shortcut: $($_.Exception.Message)"
}

# 5. Run Self-Test
Write-Host "`n[Step 5/5] Running Agent verification scan..." -ForegroundColor Yellow
$testResult = node "$AgentJs" --status
Write-Host "  ✔ Agent status response:" -ForegroundColor Green
Write-Host "$testResult" -ForegroundColor Gray

Write-Host "`n======================================================" -ForegroundColor Cyan
Write-Host "  INSTALLATION COMPLETE!                              " -ForegroundColor Green
Write-Host "  The Desktop Agent will now start with Windows.      " -ForegroundColor Green
Write-Host "  To start immediately: wscript `"$VbsLauncher`"      " -ForegroundColor Cyan
Write-Host "======================================================" -ForegroundColor Cyan

