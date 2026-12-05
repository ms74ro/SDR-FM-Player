# SDR Radio Player – Chrome extension

[Română](README.ro.md)

Stereo FM radio with RDS right in Chrome, using an **RTL-SDR** (R820T/R820T2/R828D, including RTL-SDR Blog V3/V4)
or an **Airspy** (R2 / Mini). The device is accessed over WebUSB and all processing (FM demodulation, stereo and RDS
decoding, spectrum) runs locally in the browser. Nothing else needs to be installed.

## Installation

1. Open `chrome://extensions`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and select the `sdr-radio-player` folder.
4. Click the extension icon: the player opens in its own window (or in a tab, if you turn on the **Open in tab** switch in the player).

## USB driver (Windows)

Chrome can only use the device if it runs on the **WinUSB** driver:

- **RTL-SDR**: run [Zadig](https://zadig.akeo.ie/), choose *Options → List All Devices*, select
  `Bulk-In, Interface (Interface 0)` and install **WinUSB**. If SDR# or SDR++ already work with the stick,
  the driver is most likely installed.
- **Airspy**: the official driver (or Zadig → WinUSB) is enough.

Close other SDR programs before connecting: only one program can use the device at a time.

On Linux you may need a udev rule that gives your user access to the device, and the `dvb_usb_rtl28xxu`
module must be blacklisted.

## Features

- Mono/stereo FM with a PLL on the 19 kHz pilot, 50 µs (Europe) or 75 µs (USA) de-emphasis
- DAB+ (Band III): FM / DAB+ switch, channel scan, station list, HE-AAC audio via WebCodecs (classic DAB/MP2 not yet)
- RDS: station name (PS), RadioText, programme type (PTY), PI code, clock time (CT), TP/TA indicators.
  The RDS name is suggested automatically when you save a station.
- Live spectrum and waterfall: click the spectrum to tune, the mouse wheel changes the frequency
- Automatic station search (⏮ / ⏭, or Shift+← / Shift+→), stopped by another click
- Saved stations with names; export and import as a .json file (⤓ Export / ⤒ Import buttons)
- Manual gain or AGC, ppm correction (RTL-SDR)
- Bands: 87.5–108 MHz, 76–95 MHz (Japan), 65.8–74 MHz (OIRT)
- Keys: ← / → step, Shift+← / Shift+→ search, M = mute
- Mouse wheel: on the frequency/spectrum changes station, on Volume ±5% (Shift: ±1%), on Gain one step
- Interface in English and Romanian (automatic from the browser language, or from the Language selector)

## Technical details

| Device | USB rate | Displayed band | Demodulation |
|---|---|---|---|
| RTL-SDR | 2.048 MS/s IQ (u8) | 2.048 MHz | 256 kHz |
| Airspy Mini | 6 MS/s real (12-bit) → 3 MS/s IQ | 3 MHz | 375 kHz |
| Airspy R2 | 5 MS/s real (12-bit) → 2.5 MS/s IQ | 2.5 MHz | 312.5 kHz |

- On the RTL-SDR the tuner is offset by 250 kHz so the DC spike does not land on the station.
- If the Airspy spectrum appears mirrored (stations on the wrong side), tick **Invert spectrum**.
- Files: `rtlsdr.js` / `airspy.js` (WebUSB drivers), `dsp-worker.js` (DSP), `audio-worklet.js` (audio output),
  `dab-worker.js` (DAB+), `i18n.js` (translations), `player.*` (user interface).

## License

MIT © 2026 ms74ro (see `LICENSE`, Romanian translation in `LICENTA.md`). Exception: `rtlsdr.js` is derived from
librtlsdr / RTL-SDR Blog and is distributed under GPL-2.0-or-later (`LICENSES/GPL-2.0.txt`).
