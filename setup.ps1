# One-click installer (Windows PowerShell): npm install + Desktop/Startup shortcuts + launch.
# Idempotent: re-running recreates the same shortcuts and restarts the server.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    throw 'Node.js not found. Install Node.js >= 20 from https://nodejs.org first.'
}

npm install

# Stop any running server (CIM: Get-Process has no CommandLine property)
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'server\.js' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep -Seconds 1

$ws = New-Object -ComObject WScript.Shell
foreach ($p in @("$env:USERPROFILE\Desktop\手机传文件.lnk",
                 "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Startup\手机传文件.lnk")) {
    $s = $ws.CreateShortcut($p)
    $s.TargetPath = "$env:SystemRoot\System32\wscript.exe"
    $s.Arguments = "`"$PSScriptRoot\start-hidden.vbs`""
    $s.WorkingDirectory = $PSScriptRoot
    $s.Description = '手机扫码上传到 D:\手机传文件（隐藏运行）'
    $s.Save()
}

Start-Process wscript.exe -ArgumentList "`"$PSScriptRoot\start-hidden.vbs`""
Start-Sleep -Seconds 3
Get-Content "$PSScriptRoot\server.log" -Tail 3
Write-Host 'Done. Scan the QR code on your Desktop (手机传文件-扫码上传.png).'
