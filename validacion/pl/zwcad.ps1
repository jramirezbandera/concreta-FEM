<# Traza cada presentación de un DXF con ZWCAD, tal como viene en el fichero (sin tocar su hoja ni su
   tabla de plumas, sólo la impresora): powershell validacion/pl/zwcad.ps1 -In plano.dxf -Out carpeta
   Abre ZWCAD y lo cierra sólo si lo ha arrancado él. #>
param([Parameter(Mandatory = $true)][string]$In, [Parameter(Mandatory = $true)][string]$Out, [string]$Device = 'ZWCAD PDF(High Quality Print).pc5')
$ErrorActionPreference = 'Stop'
$mio = $false
try { $zw = [Runtime.InteropServices.Marshal]::GetActiveObject('ZWCAD.Application') } catch { $zw = New-Object -ComObject ZWCAD.Application; $mio = $true; Start-Sleep -Seconds 6 }
$doc = $zw.Documents.Open((Resolve-Path $In).Path, $false)
Start-Sleep -Seconds 1
try {
  New-Item -ItemType Directory -Force $Out | Out-Null
  $carpeta = (Resolve-Path $Out).Path
  try { $doc.SetVariable('BACKGROUNDPLOT', 0) } catch {}
  foreach ($l in @($doc.Layouts | Where-Object { $_.Name -ne 'Model' } | Sort-Object { $_.TabOrder })) {
    $papel = $l.CanonicalMediaName
    $plumas = $l.StyleSheet
    $tipo = $l.PlotType
    $doc.ActiveLayout = $l
    $l.ConfigName = $Device
    try { $l.CanonicalMediaName = $papel } catch { Write-Warning "hoja $papel" }
    if ($plumas) { try { $l.StyleSheet = $plumas } catch { Write-Warning "plumas $plumas" } }
    $f = Join-Path $carpeta "$($l.Name).pdf"
    if (Test-Path $f) { Remove-Item $f }
    $ok = $doc.Plot.PlotToFile($f, $Device)
    "$($l.Name): hoja $papel, plumas $plumas, tipo $tipo -> $($l.PlotType), $ok"
  }
}
finally {
  try { $doc.Close($false) } catch {}
  if ($mio) { try { $zw.Quit() } catch {} }
}
