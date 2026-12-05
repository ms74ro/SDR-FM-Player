# HackRF test (experimental)

[Română](README.ro.md)

A **separate, experimental copy** of SDR Radio Player with **HackRF** support (One, Pro, Jawbreaker, rad1o).
The main app (`sdr-radio-player/`, `sdr-radio-player-web/`) is untouched. If HackRF works, these changes get merged into it.

## Try it

Open **https://ms74ro.github.io/SDR-Radio-Player/hackrf-test/** in Chrome or Edge. It can also be installed as an app, separate from the main one.

1. Press **Connect HackRF** and pick the device in Chrome's list. The filter accepts any device from the HackRF vendor (`1d50`), so newer models show up too.
2. The status bar shows what the player found, for example `HackRF One (1d50:6089, board 2, 2024.02.1)`. **Please send me that line**, whether it works or not.
3. If no HackRF shows up in the list, the player asks for the **USB ID** (VID:PID) — again on every failed attempt until one is entered. You can find it in Device Manager → HackRF → Details → *Hardware Ids* (`USB\VID_xxxx&PID_xxxx`). The **HackRF USB ID (optional)** field is always visible, even before connecting, so you can also type it there directly.
4. Try FM (tune to a strong station) and DAB+ (the **DAB+** button, then **Scan channels**).

On Windows the HackRF must use the **WinUSB** driver (Zadig → *HackRF* → WinUSB). Close SDR#, SDR++ and similar programs first.

## Gain

The **Gain** slider sets the total in dB (0–102) and splits it automatically between VGA (0–62 dB) and LNA (0–40 dB). The 14 dB RF amplifier is a separate checkbox
(only for very weak signals). HackRF has no AGC. It starts at 36 dB; adjust by ear and lower it if you hear ghost stations or distortion.

## What differs from the main app

| File | Change |
|---|---|
| `extension/hackrf.js` | **new**: WebUSB HackRF driver (libhackrf commands, BSD-3-Clause) |
| `extension/dsp-worker.js`, `dab-worker.js` | signed 8-bit (int8) samples for HackRF |
| `extension/player.*`, `i18n.js` | button, LNA/VGA/AMP gain, USB ID field |
| `extension/manifest.json`, `_locales` | name "SDR Radio Player (HackRF test)", version `0.7.5.2` |
| `build-web.ps1` | builds `web/` from `extension/`, separately from the main build |

`web/` is published automatically on GitHub Pages at `/hackrf-test/`. The extension in `extension/` loads as usual (*Load unpacked*), but it is not required.

## Test status

Tested only with a **simulated HackRF** (USB commands checked byte by byte, DAB+ decoded from int8 samples). **Not tested on real hardware yet.**
