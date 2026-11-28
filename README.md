# SDR Radio Player

[Română](README.ro.md)

Current version: **0.7.5** – see [CHANGELOG.md](CHANGELOG.md).

Stereo FM radio with RDS and **DAB+** digital radio, right in Chrome, using an **RTL-SDR** (V3 / V4, R820T/R820T2/R828D tuners) or an **Airspy** (R2 / Mini)
over WebUSB. All processing (FM demodulation, stereo and RDS decoding, spectrum) runs locally in the browser – there is
nothing else to install.

**Web app:** https://ms74ro.github.io/SDR-Radio-Player/

| FM with RDS | DAB+ |
|---|---|
| ![SDR Radio Player – FM: spectrum, waterfall, RDS and saved stations (demo data)](docs/screenshot-en.png) | ![SDR Radio Player – DAB+: ensemble, station list and the DAB block in the spectrum (demo data)](docs/screenshot-dab-en.png) |

*Screenshots with demo data (fictitious stations): open the player with `?demo` (FM) or `?demo&mode=dab` (DAB+), e.g. https://ms74ro.github.io/SDR-Radio-Player/?demo&mode=dab*

The interface is available in English and Romanian (automatic from the browser language, or chosen in the player).

## Features

- Mono/stereo FM with a PLL on the 19 kHz pilot, 50 µs (Europe) or 75 µs (USA) de-emphasis
- **DAB+** (Band III, channels 5A–13F): channel scan, station list with ensemble and bitrate, HE-AAC audio decoded by the browser. Classic DAB (MP2) stations are listed but not playable yet.
- RDS: station name (PS), RadioText, programme type (PTY), PI code, clock time (CT), TP/TA indicators
- Live spectrum and waterfall: click to tune, mouse wheel changes the frequency
- Automatic station search (⏮ / ⏭, or Shift+← / Shift+→)
- Saved stations with names, export and import as a `.json` file
- Manual gain or AGC, ppm correction (RTL-SDR)
- Bands: 87.5–108 MHz, 76–95 MHz (Japan), 65.8–74 MHz (OIRT)
- Keys: ← / → step, Shift+← / Shift+→ search, M = mute
- Mouse wheel: on the frequency/spectrum changes station, on Volume ±5% (Shift: ±1%), on Gain one step
- **🔊 Cast to speaker**: shows how to send the sound to a Google Nest speaker, speaker group or Chromecast with Chrome's *Cast tab*

## Project layout

| Folder / file | What it is |
|---|---|
| `sdr-radio-player/` | Chrome extension (the source code – make changes here) |
| `sdr-radio-player-web/` | Installable web app (PWA), **generated** from the extension |
| `build-web.ps1` | Regenerates `sdr-radio-player-web/` after any change to the extension |
| `.github/workflows/pages.yml` | Publishes the web app to GitHub Pages on every push to `main` |

## 1. Chrome extension

`chrome://extensions` → *Developer mode* → *Load unpacked* → the `sdr-radio-player` folder.
Clicking the icon opens the player in its own window. The **Open in tab** switch in the player opens it in a tab instead.

## 2. Web app (PWA)

Open https://ms74ro.github.io/SDR-Radio-Player/ in Chrome or Edge and click **Install** in the address bar.
The app gets its own window and a Start menu entry, and it starts without internet after the first visit.

To host it yourself, copy the contents of `sdr-radio-player-web/` to any **HTTPS** server (static files, any subfolder).

### After changes

```powershell
powershell -ExecutionPolicy Bypass -File .\build-web.ps1
```

then `git push` (GitHub Pages) and/or upload the contents of `sdr-radio-player-web/` to your own server again.

## Local DAB+ test (no device, no DAB+ coverage needed)

Double-click **`test-dab.cmd`**. It starts a small local web server (Python required) and opens the player in DAB+ mode
with a real DAB+ recording (ensemble "Bayern", channel 11D, 26 s, looped). Press **Connect RTL-SDR** to play it and
**Stop** to stop it; press Enter in the script window to shut the server down. The first run downloads the recording
(about 89 MB) from the [DAB-Radio](https://github.com/williamyang98/DAB-Radio/releases/tag/raw-iq-data) project into
`test-dab/` (not tracked by git).

## USB driver (Windows)

Chrome can only use the device if it runs on the **WinUSB** driver:

- **RTL-SDR**: run [Zadig](https://zadig.akeo.ie/), choose *Options → List All Devices*, select
  `Bulk-In, Interface (Interface 0)` and install **WinUSB**. If SDR# or SDR++ already work with the stick,
  the driver is most likely installed.
- **Airspy**: the official driver (or Zadig → WinUSB) is enough.

Close other SDR programs before connecting: only one program can use the device at a time.
On Linux you may need a udev rule that gives your user access to the device, and the `dvb_usb_rtl28xxu`
module must be blacklisted.

## Technical details

| Device | USB rate | Displayed band | Demodulation |
|---|---|---|---|
| RTL-SDR | 2.048 MS/s IQ (u8) | 2.048 MHz | 256 kHz |
| Airspy Mini | 6 MS/s real (12-bit) → 3 MS/s IQ | 3 MHz | 375 kHz |
| Airspy R2 | 5 MS/s real (12-bit) → 2.5 MS/s IQ | 2.5 MHz | 312.5 kHz |

- On the RTL-SDR the tuner is offset by 250 kHz so the DC spike does not land on the station.
- If the Airspy spectrum appears mirrored (stations on the wrong side), tick **Invert spectrum**.
- Files: `rtlsdr.js` / `airspy.js` (WebUSB drivers), `dsp-worker.js` (DSP), `audio-worklet.js` (audio output),
  `dab-worker.js` (DAB+ receiver), `i18n.js` (translations), `player.*` (user interface).

## License

[MIT](LICENSE) © 2026 ms74ro. A Romanian translation, for information only, is in [LICENTA.md](LICENTA.md).

Exception: the RTL-SDR driver (`sdr-radio-player/rtlsdr.js`) is derived from [librtlsdr](https://osmocom.org/projects/rtl-sdr)
and the [RTL-SDR Blog](https://github.com/rtlsdrblog/rtl-sdr-blog) driver and is distributed under
[GPL-2.0-or-later](LICENSES/GPL-2.0.txt). The Airspy command codes and gain tables come from
[libairspy](https://github.com/airspy/airspyone_host) (BSD-3-Clause).
