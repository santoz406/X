$CepDest = Join-Path $env:APPDATA "Adobe\CEP\extensions\X"
if (Test-Path $CepDest) {
  Remove-Item $CepDest -Recurse -Force
  Write-Host "Removed $CepDest"
} else {
  Write-Host "X is not installed at $CepDest"
}
