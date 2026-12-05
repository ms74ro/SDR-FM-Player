# HackRF test (experimental)

Copie **separată și experimentală** a SDR Radio Player cu suport pentru **HackRF** (One, Pro, Jawbreaker, rad1o).
Versiunea principală (`sdr-radio-player/`, `sdr-radio-player-web/`) nu a fost modificată. Dacă HackRF merge,
modificările se unesc în aplicația principală.

*A separate, experimental copy of SDR Radio Player with HackRF support. The main app is untouched; if HackRF works, the changes get merged into it.*

## Încearcă-l

Deschide **https://ms74ro.github.io/SDR-Radio-Player/hackrf-test/** în Chrome sau Edge (se poate și instala, ca aplicație separată de cea principală).

1. Apasă **Conectează HackRF** și alege dispozitivul din lista Chrome. Filtrul acceptă orice dispozitiv cu producătorul HackRF (`1d50`), deci și modelele noi.
2. Bara de jos arată ce a găsit playerul, de exemplu `HackRF One (1d50:6089, board 2, 2024.02.1)`. **Trimite-mi acea linie**, indiferent dacă merge sau nu.
3. Dacă nu apare niciun HackRF în listă, playerul te întreabă o dată **ID-ul USB** (VID:PID). Îl găsești în Manager dispozitive → HackRF → Detalii → *ID-uri hardware* (`USB\VID_xxxx&PID_xxxx`). Îl poți introduce oricând și în câmpul **ID USB HackRF (opțional)**.
4. Încearcă FM (acordează pe un post puternic) și DAB+ (butonul **DAB+**, apoi **Scanează canalele**).

Pe Windows, HackRF trebuie să folosească driverul **WinUSB** (Zadig → *HackRF* → WinUSB). Închide SDR#, SDR++ etc. înainte.

## Câștig

Cursorul **Câștig** reglează totalul în dB (0–102) și îl împarte singur între VGA (0–62 dB) și LNA (0–40 dB). Amplificatorul RF de 14 dB e o bifă separată
(doar pentru semnale foarte slabe). HackRF nu are AGC. Pornește cu 36 dB și ajustează după ureche; dacă apar „fantome” sau sunet distorsionat, scade.

## Ce e diferit față de aplicația principală

| Fișier | Schimbare |
|---|---|
| `extension/hackrf.js` | **nou**: driverul WebUSB HackRF (comenzi libhackrf, BSD-3-Clause) |
| `extension/dsp-worker.js`, `dab-worker.js` | eșantioane int8 (cu semn) pentru HackRF |
| `extension/player.*`, `i18n.js` | buton, câștig LNA/VGA/AMP, câmp ID USB |
| `extension/manifest.json`, `_locales` | nume „SDR Radio Player (HackRF test)”, versiune `0.7.5.1` |
| `build-web.ps1` | generează `web/` din `extension/`, separat de build-ul principal |

`web/` se publică automat pe GitHub Pages la `/hackrf-test/`. Extensia din `extension/` se încarcă ca de obicei (*Load unpacked*), dar nu e necesară.

## Starea testelor

Testat doar cu un **HackRF simulat** (comenzi USB verificate octet cu octet, DAB+ decodat din eșantioane int8). **Netestat pe un aparat real.**
