# SDR Radio Player

[English](README.md)

Versiunea curentă: **0.7.5** – vezi [CHANGELOG.md](CHANGELOG.md).

Radio FM stereo cu RDS și radio digital **DAB+**, direct în Chrome, cu **RTL-SDR** (V3 / V4, tunere R820T/R820T2/R828D) sau **Airspy** (R2 / Mini),
prin WebUSB. Toată procesarea (demodulare FM, decodare stereo și RDS, spectru) rulează local, în browser – nu trebuie
instalat nimic altceva.

**Aplicația web:** https://ms74ro.github.io/SDR-Radio-Player/

| FM cu RDS | DAB+ |
|---|---|
| ![SDR Radio Player – FM: spectru, waterfall, RDS și posturi salvate (date demo)](docs/screenshot-ro.png) | ![SDR Radio Player – DAB+: ansamblu, lista de posturi și blocul DAB în spectru (date demo)](docs/screenshot-dab-ro.png) |

*Capturi cu date demo (posturi fictive): playerul deschis cu `?demo` (FM) sau `?demo&mode=dab` (DAB+), de ex. https://ms74ro.github.io/SDR-Radio-Player/?demo&mode=dab*

Interfața este disponibilă în română și engleză (automat după limba browserului sau aleasă din player).

## Funcții

- FM mono/stereo cu PLL pe pilotul de 19 kHz, deemfază de 50 µs (Europa) sau 75 µs (SUA)
- **DAB+** (Banda III, canalele 5A–13F): scanare de canale, listă de posturi cu ansamblu și debit, audio HE-AAC decodat de browser. Posturile DAB clasic (MP2) apar în listă, dar nu pot fi redate încă.
- RDS: numele postului (PS), RadioText, tipul programului (PTY), cod PI, ora transmisă de post (CT), indicatori TP/TA
- Spectru și waterfall în timp real: click pentru acord, rotița mouse-ului schimbă frecvența
- Căutare automată de posturi (⏮ / ⏭, sau Shift+← / Shift+→)
- Posturi salvate, cu nume, export și import într-un fișier `.json`
- Câștig manual sau AGC, corecție ppm (RTL-SDR)
- Benzi: 87.5–108 MHz, 76–95 MHz (Japonia), 65.8–74 MHz (OIRT)
- Taste: ← / → pas, Shift+← / Shift+→ căutare, M = mut
- Rotița mouse-ului: pe frecvență/spectru schimbă postul, pe Volum ±5% (Shift: ±1%), pe Câștig un pas
- **🔊 Pe boxă**: arată cum trimiți sunetul pe o boxă Google Nest, un grup de boxe sau Chromecast cu *Proiectează fila* din Chrome

## Structură

| Folder / fișier | Ce este |
|---|---|
| `sdr-radio-player/` | Extensia Chrome (sursa codului – aici se fac modificările) |
| `sdr-radio-player-web/` | Versiunea web instalabilă (PWA), **generată** din extensie |
| `build-web.ps1` | Regenerează `sdr-radio-player-web/` după orice modificare a extensiei |
| `.github/workflows/pages.yml` | Publică automat versiunea web pe GitHub Pages la fiecare push pe `main` |

## 1. Extensia Chrome

`chrome://extensions` → *Developer mode* → *Load unpacked* → folderul `sdr-radio-player`.
Click pe iconiță deschide playerul într-o fereastră proprie. Comutatorul **Deschide în tab** din player îl deschide într-un tab.

## 2. Aplicația web (PWA)

Deschide https://ms74ro.github.io/SDR-Radio-Player/ în Chrome sau Edge și apasă **Instalează** din bara de adrese.
Aplicația primește fereastră proprie și intrare în meniul Start și pornește și fără internet după prima deschidere.

Pentru găzduire proprie, copiază conținutul folderului `sdr-radio-player-web/` pe orice server **HTTPS** (fișiere statice, în orice subfolder).

### După modificări

```powershell
powershell -ExecutionPolicy Bypass -File .\build-web.ps1
```

apoi `git push` (GitHub Pages) și/sau se urcă din nou conținutul `sdr-radio-player-web/` pe serverul propriu.

## Test DAB+ local (fără dispozitiv și fără semnal DAB+ în zonă)

Dublu-click pe **`test-dab.cmd`**. Pornește un mic server web local (necesită Python) și deschide playerul în modul DAB+
cu o înregistrare DAB+ reală (ansamblul „Bayern”, canalul 11D, 26 s, în buclă). Apasă **Conectează RTL-SDR** ca s-o
redai și **Oprește** ca s-o oprești; Enter în fereastra scriptului oprește serverul. La prima rulare înregistrarea
(circa 89 MB) se descarcă din proiectul [DAB-Radio](https://github.com/williamyang98/DAB-Radio/releases/tag/raw-iq-data)
în `test-dab/` (neinclus în git).

## Driver USB (Windows)

Chrome poate folosi dispozitivul doar dacă acesta are driverul **WinUSB**:

- **RTL-SDR**: rulează [Zadig](https://zadig.akeo.ie/), alege *Options → List All Devices*, selectează
  `Bulk-In, Interface (Interface 0)` și instalează **WinUSB**. Dacă SDR# sau SDR++ merg deja cu stick-ul,
  driverul e probabil instalat.
- **Airspy**: driverul oficial (sau Zadig → WinUSB) e suficient.

Închide alte programe SDR înainte de conectare: un singur program poate folosi dispozitivul la un moment dat.
Pe Linux s-ar putea să fie nevoie de o regulă udev care dă acces utilizatorului la dispozitiv, iar modulul
`dvb_usb_rtl28xxu` trebuie pus pe blacklist.

## Detalii tehnice

| Dispozitiv | Rată USB | Bandă afișată | Demodulare |
|---|---|---|---|
| RTL-SDR | 2.048 MS/s IQ (u8) | 2.048 MHz | 256 kHz |
| Airspy Mini | 6 MS/s real (12 biți) → 3 MS/s IQ | 3 MHz | 375 kHz |
| Airspy R2 | 5 MS/s real (12 biți) → 2.5 MS/s IQ | 2.5 MHz | 312.5 kHz |

- La RTL-SDR, acordul e decalat cu 250 kHz ca vârful DC să nu cadă peste post.
- Dacă la Airspy spectrul apare în oglindă (posturile sunt pe partea greșită), bifează **Inversează spectrul**.
- Fișiere: `rtlsdr.js` / `airspy.js` (drivere WebUSB), `dsp-worker.js` (DSP), `audio-worklet.js` (redare audio),
  `dab-worker.js` (receptor DAB+), `i18n.js` (traduceri), `player.*` (interfața).

## Licență

[MIT](LICENSE) © 2026 ms74ro. O traducere în română, doar pentru informare, se află în [LICENTA.md](LICENTA.md).

Excepție: driverul RTL-SDR (`sdr-radio-player/rtlsdr.js`) este derivat din [librtlsdr](https://osmocom.org/projects/rtl-sdr)
și din driverul [RTL-SDR Blog](https://github.com/rtlsdrblog/rtl-sdr-blog) și este distribuit sub
[GPL-2.0-or-later](LICENSES/GPL-2.0.txt). Codurile comenzilor și tabelele de câștig Airspy provin din
[libairspy](https://github.com/airspy/airspyone_host) (BSD-3-Clause).
