# SDR Radio Player – test DAB+ local, fără dispozitiv și fără semnal DAB în zonă.
# Pornește un server web local și deschide playerul care redă o înregistrare DAB+ reală
# (ansamblul „Bayern”, canalul 11D) ca și cum ar veni de la un RTL-SDR.
# Pornire: dublu-click pe test-dab.cmd din folderul proiectului.

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$dir  = Join-Path $root 'test-dab'
$file = Join-Path $dir 'dab11D.u8'
$zipUrl = 'https://github.com/williamyang98/DAB-Radio/releases/download/raw-iq-data/heisensoppings_baseband_11D.zip'

function Stop-WithMessage($msg) {
  Write-Host ''
  Write-Host $msg -ForegroundColor Red
  Read-Host 'Apasă Enter pentru a închide'
  exit 1
}

Write-Host 'SDR Radio Player – test DAB+ local' -ForegroundColor Yellow
Write-Host ''

# 1. Înregistrarea de test (u8 IQ, 2,048 MS/s). Dacă lipsește, o descărcăm (circa 89 MB) și scoatem antetul QIRX.
if (-not (Test-Path -LiteralPath $file)) {
  New-Item -ItemType Directory -Force $dir | Out-Null
  $zip = Join-Path $dir 'baseband_11D.zip'
  Write-Host "Descarc înregistrarea de test (circa 89 MB) de la:`n  $zipUrl"
  try {
    $ProgressPreference = 'SilentlyContinue'
    Invoke-WebRequest -Uri $zipUrl -OutFile $zip -UseBasicParsing
  } catch { Stop-WithMessage "Descărcarea a eșuat: $($_.Exception.Message)" }
  $tmp = Join-Path $dir 'extract'
  Expand-Archive -LiteralPath $zip -DestinationPath $tmp -Force
  $raw = Get-ChildItem $tmp -Filter *.raw -Recurse | Select-Object -First 1
  if (-not $raw) { Stop-WithMessage 'Arhiva nu conține fișierul .raw așteptat.' }
  # antetul XML conține Count="…" = numărul de octeți de date; datele sunt la sfârșitul fișierului
  $fs = [IO.File]::OpenRead($raw.FullName)
  try {
    $head = New-Object byte[] 4096
    [void]$fs.Read($head, 0, $head.Length)
    $text = [Text.Encoding]::ASCII.GetString($head)
    $m = [regex]::Match($text, 'Count="(\d+)"')
    $offset = if ($m.Success) { $fs.Length - [int64]$m.Groups[1].Value } else { 0 }
    $fs.Position = $offset
    $out = [IO.File]::Create($file)
    try { $fs.CopyTo($out) } finally { $out.Close() }
  } finally { $fs.Close() }
  Remove-Item -LiteralPath $tmp -Recurse -Force
  Remove-Item -LiteralPath $zip -Force
  Write-Host "Gata: $file"
}

# 2. Python pentru serverul web local
$py = Get-Command python -ErrorAction SilentlyContinue
if (-not $py) { $py = Get-Command py -ErrorAction SilentlyContinue }
if (-not $py) { Stop-WithMessage 'Nu am găsit Python. Instalează-l de pe https://www.python.org/ și rulează din nou.' }

# 3. Un port liber
$port = 0
foreach ($p in 8790..8810) {
  $c = New-Object Net.Sockets.TcpClient
  try { $c.Connect('127.0.0.1', $p); $c.Close() } catch { $port = $p; break }
}
if (-not $port) { Stop-WithMessage 'Nu am găsit un port liber între 8790 și 8810.' }

$server = Start-Process -FilePath $py.Source -ArgumentList @('-m', 'http.server', "$port", '--bind', '127.0.0.1', '--directory', "`"$root`"") -WindowStyle Hidden -PassThru
Start-Sleep -Milliseconds 800
if ($server.HasExited) { Stop-WithMessage 'Serverul web local nu a pornit.' }

$url = "http://127.0.0.1:$port/sdr-radio-player/player.html?dabtest=/test-dab/dab11D.u8"
Write-Host ''
Write-Host "Server pornit: http://127.0.0.1:$port/"
Write-Host 'Deschid playerul în browser. Apasă „Conectează RTL-SDR” ca să pornești înregistrarea.'
Start-Process $url

Write-Host ''
Read-Host 'Apasă Enter aici pentru a opri testul (închide și tabul din browser)'
try { Stop-Process -Id $server.Id -Force } catch { }
Write-Host 'Test oprit.'
