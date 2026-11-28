# Generează versiunea web instalabilă (PWA) a playerului din sursele extensiei.
#   Sursă:      .\sdr-radio-player\        (extensia Chrome – aici se editează codul)
#   Rezultat:   .\sdr-radio-player-web\    (se urcă pe orice server HTTPS sau pe GitHub Pages)
# Rulare:  powershell -ExecutionPolicy Bypass -File .\build-web.ps1

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$src  = Join-Path $root 'sdr-radio-player'
$out  = Join-Path $root 'sdr-radio-player-web'
$utf8 = New-Object System.Text.UTF8Encoding $false

# versiunea trebuie să fie aceeași în manifest.json și player.js
$extVer = (Get-Content (Join-Path $src 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version
$jsVer = [regex]::Match([IO.File]::ReadAllText((Join-Path $src 'player.js'), $utf8), "APP_VERSION = '([^']+)'").Groups[1].Value
if ($extVer -ne $jsVer) { throw "Versiuni diferite: manifest.json = $extVer, player.js = $jsVer" }

New-Item -ItemType Directory -Force (Join-Path $out 'icons') | Out-Null

# licențele (din rădăcina proiectului) se copiază și în extensie, și în versiunea web
foreach ($dst in $src, $out) {
  New-Item -ItemType Directory -Force (Join-Path $dst 'LICENSES') | Out-Null
  Copy-Item (Join-Path $root 'LICENSE'), (Join-Path $root 'LICENTA.md') $dst -Force
  Copy-Item (Join-Path $root 'LICENSES\GPL-2.0.txt') (Join-Path $dst 'LICENSES') -Force
}

# fișiere comune, copiate neschimbate
$shared = 'player.css', 'player.js', 'i18n.js', 'rtlsdr.js', 'airspy.js', 'dsp-worker.js', 'dab-worker.js', 'audio-worklet.js'
foreach ($f in $shared) { Copy-Item (Join-Path $src $f) (Join-Path $out $f) -Force }
Copy-Item (Join-Path $src 'icons\*.png') (Join-Path $out 'icons') -Force

# index.html = player.html + manifest + culori pentru bara aplicației
$html = [IO.File]::ReadAllText((Join-Path $src 'player.html'), $utf8)
$head = @'
  <link rel="manifest" href="manifest.webmanifest">
  <meta name="theme-color" content="#161b22">
  <link rel="apple-touch-icon" href="icons/icon192.png">
'@
$html = $html.Replace('  <link rel="stylesheet" href="player.css">', $head + '  <link rel="stylesheet" href="player.css">')
[IO.File]::WriteAllText((Join-Path $out 'index.html'), $html, $utf8)

$manifest = @'
{
  "name": "SDR Radio Player",
  "short_name": "SDR Radio",
  "description": "FM (RDS) and DAB+ radio in the browser, using an RTL-SDR or Airspy over WebUSB.",
  "lang": "en",
  "start_url": "./",
  "scope": "./",
  "display": "standalone",
  "background_color": "#0e1116",
  "theme_color": "#161b22",
  "icons": [
    { "src": "icons/icon192.png", "sizes": "192x192", "type": "image/png" },
    { "src": "icons/icon512.png", "sizes": "512x512", "type": "image/png" },
    { "src": "icons/maskable512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ]
}
'@
[IO.File]::WriteAllText((Join-Path $out 'manifest.webmanifest'), $manifest, $utf8)

# versiunea cache-ului = amprenta fișierelor, ca actualizările să ajungă automat la utilizatori
$files = Get-ChildItem $out -Recurse -File | Where-Object { $_.Name -ne 'sw.js' -and -not $_.Name.StartsWith('.') } | Sort-Object FullName
$sha = [Security.Cryptography.SHA256]::Create()
$ms = New-Object IO.MemoryStream
foreach ($f in $files) { $b = [IO.File]::ReadAllBytes($f.FullName); $ms.Write($b, 0, $b.Length) }
$ver = ([BitConverter]::ToString($sha.ComputeHash($ms.ToArray())) -replace '-', '').Substring(0, 12).ToLower()
$assets = ($files | ForEach-Object { "  './" + ($_.FullName.Substring($out.Length + 1) -replace '\\', '/') + "'," }) -join "`n"

$sw = @"
// Service worker: păstrează aplicația în cache ca să pornească și fără internet.
const CACHE = 'sdr-fm-$ver';
const ASSETS = [
  './',
$assets
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Rețea întâi (versiunea cea mai nouă), cache doar când nu există conexiune.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' })
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
"@
[IO.File]::WriteAllText((Join-Path $out 'sw.js'), $sw, $utf8)

# GitHub Pages: fără procesare Jekyll
[IO.File]::WriteAllText((Join-Path $out '.nojekyll'), '', $utf8)

Write-Host "Versiunea web $extVer a fost generată în $out (cache $ver)"
