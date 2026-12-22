$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$ExtSrc = Join-Path $Root "extension"
$CepDest = Join-Path $env:APPDATA "Adobe\CEP\extensions\X"

Write-Host "Installing X CEP extension..." -ForegroundColor Cyan

if (-not (Test-Path (Join-Path $ExtSrc "CSXS\manifest.xml"))) {
  throw "extension\CSXS\manifest.xml not found."
}

# Enable Adobe CEP unsigned extension debug mode for CSXS 9..25
foreach ($n in 9..25) {
  $reg = "HKCU:\Software\Adobe\CSXS.$n"
  if (-not (Test-Path $reg)) { New-Item -Path $reg -Force | Out-Null }
  Set-ItemProperty -Path $reg -Name "PlayerDebugMode" -Value "1" -Type String
}

if (Test-Path $CepDest) { Remove-Item $CepDest -Recurse -Force }
New-Item -ItemType Directory -Force -Path $CepDest | Out-Null
Copy-Item -Path (Join-Path $ExtSrc "*") -Destination $CepDest -Recurse -Force

Write-Host "Installed to: $CepDest" -ForegroundColor Green

# Environment readiness check
$nodeOk = [bool](Get-Command node -ErrorAction SilentlyContinue)
$ffmpegOk = [bool](Get-Command ffmpeg -ErrorAction SilentlyContinue)
$pyOk = [bool](Get-Command python -ErrorAction SilentlyContinue)
Write-Host "Checks: node=$nodeOk  ffmpeg=$ffmpegOk  python=$pyOk"

$mcpPath = (Join-Path $Root "mcp-server\dist\index.js").Replace("\", "/")
Write-Host ""
Write-Host "Open in Premiere Pro: Window > Extensions > X" -ForegroundColor Yellow
Write-Host ""
Write-Host "MCP Setup (Claude Code):"
Write-Host "  claude mcp add x -- node `"$mcpPath`""
Write-Host ""
Write-Host "MCP Setup (Antigravity / Codex JSON):"
Write-Host "  `"x`": { `"command`": `"node`", `"args`": [`"$mcpPath`"] }"
