# SDR FM Player

Versiunea curentă: **0.5.2** – vezi [CHANGELOG.md](CHANGELOG.md).

Radio FM stereo cu RDS, direct în Chrome, cu **RTL-SDR** (V3 / V4, tunere R820T/R820T2/R828D) sau **Airspy** (R2 / Mini),
prin WebUSB. Spectru, waterfall, căutare automată, posturi salvate.

## Structură

| Folder / fișier | Ce este |
|---|---|
| `sdr-fm-player/` | Extensia Chrome (sursa codului – aici se fac modificările) |
| `sdr-fm-player-web/` | Versiunea web instalabilă (PWA), **generată** din extensie |
| `build-web.ps1` | Regenerează `sdr-fm-player-web/` după orice modificare a extensiei |
| `.github/workflows/pages.yml` | Publică automat versiunea web pe GitHub Pages |

## 1. Extensia Chrome

`chrome://extensions` → *Developer mode* → *Load unpacked* → folderul `sdr-fm-player`.
Click pe iconiță deschide playerul într-o fereastră proprie. Din player, opțiunea
„Deschide în tab, nu în fereastră” revine la vechiul comportament.

## 2. Aplicația web (PWA)

Conținutul folderului `sdr-fm-player-web/` se pune pe orice server **HTTPS** (ca fișiere statice, în orice subfolder).
Se deschide adresa în Chrome sau Edge → iconița **Instalează** din bara de adrese → aplicația apare în meniul Start,
cu fereastră proprie, și pornește și fără internet după prima deschidere.

Versiune publicată: **https://ms74ro.github.io/SDR-FM-Player/** (se actualizează automat la fiecare push pe `main`).

### După modificări

```powershell
powershell -ExecutionPolicy Bypass -File .\build-web.ps1
```

apoi `git push` (GitHub Pages) și/sau se urcă din nou conținutul `sdr-fm-player-web/` pe serverul propriu.

## Driver USB (Windows)

Dispozitivul trebuie să folosească driverul **WinUSB** (Zadig → *Bulk-In, Interface (Interface 0)* → WinUSB).
Închide alte programe SDR înainte de conectare.

## Licență

[MIT](LICENSE) © 2026 ms74ro. O traducere în română, doar pentru informare, se află în [LICENTA.md](LICENTA.md).

Excepție: driverul RTL-SDR (`sdr-fm-player/rtlsdr.js`) este derivat din [librtlsdr](https://osmocom.org/projects/rtl-sdr)
și din driverul [RTL-SDR Blog](https://github.com/rtlsdrblog/rtl-sdr-blog) și este distribuit sub
[GPL-2.0-or-later](LICENSES/GPL-2.0.txt). Codurile comenzilor și tabelele de câștig Airspy provin din
[libairspy](https://github.com/airspy/airspyone_host) (BSD-3-Clause).
