# SDR Radio Player – Changelog

All notable changes to SDR Radio Player are listed here, newest first.
The version lives in `APP_VERSION` in `sdr-radio-player/player.js` and in `sdr-radio-player/manifest.json` (`build-web.ps1` checks that they match).

## 0.7.5
- Local DAB+ test with a double-click (`test-dab.cmd`): starts a local server and opens the player in DAB+ mode with a real DAB+ recording, downloaded on first run; the test page starts directly on DAB+ (channel 11D) and explains what to press.

## 0.7.4
- Extension: Chrome cannot show the USB device chooser in the player's own window (no address bar), so the connect buttons seemed to do nothing when the device was not yet authorized (e.g. after reinstalling the extension). Now the first authorization automatically opens the player in a tab, highlights the connect button and explains the step; afterwards the own window works again.

## 0.7.3
- Default volume is now 30% (for a new installation; an already saved volume is kept).

## 0.7.2
- GitHub repository renamed to **ms74ro/SDR-Radio-Player**; the web app moved to https://ms74ro.github.io/SDR-Radio-Player/ (reinstall it from the new address; saved stations stay, same site).
- Folders renamed to `sdr-radio-player/` (extension) and `sdr-radio-player-web/` (web app). Load the extension again from the new folder (*Load unpacked*).

## 0.7.1
- Renamed to **SDR Radio Player**, since it now plays DAB+ as well as FM (interface, window title, extension and web app names, exported file name `stations-sdr-radio-….json`). Saved settings and stations are kept.
- Demo mode for DAB+ (`?demo&mode=dab`) with fictitious ensembles and stations; new FM and DAB+ screenshots in both languages.

## 0.7.0
- **DAB+ reception** (Band III, channels 5A–13F) with RTL-SDR and Airspy: FM / DAB+ switch, channel selector, channel scan, list of DAB+ stations (ensemble, bitrate), service and ensemble labels, FIC quality indicator, stereo indicator.
- DAB receiver written from scratch in JavaScript (`dab-worker.js`): OFDM mode I synchronisation, DQPSK, FIC and MSC decoding (Viterbi, energy dispersal, time de-interleaving), DAB+ superframes (firecode, Reed-Solomon); HE-AAC audio decoded by the browser (WebCodecs).
- Tested on a real DAB+ recording (ensemble "Bayern", 12 services): all audio units decoded without CRC errors, also with a simulated Airspy input.
- Not yet supported: classic DAB (MP2) services, which are listed but cannot be played; DLS text and slideshow.

## 0.6.4
- The "🔊 Cast to speaker" button is now informative only: it shows the steps for Chrome's Cast tab (right-click → Cast… → Sources → Cast tab) and how to stop. It no longer tries to open the Cast dialog itself, which did not work reliably.

## 0.6.3
- Cast button more reliable: device discovery starts when the player opens and the same request is reused, so Chrome's Cast dialog opens more consistently.
- If the Cast dialog cannot open, the status bar says why and the steps are shown; the steps now explain how to stop (press the button again, or right-click → Cast…, then Stop).

## 0.6.2
- New "🔊 Cast to speaker" button: tries to open Chrome's Cast dialog (choose "Cast tab" under Sources) and otherwise shows the short steps to send the sound to a Google Nest speaker, speaker group or Chromecast.

## 0.6.1
- The Language selector keeps the same place for RTL-SDR and Airspy (it sits next to Band; the device-specific options – ppm correction or Invert spectrum – come after it).

## 0.6.0
- English interface, besides Romanian: automatic from the browser language, or chosen with the new Language selector (all versions: extension and web app). Extension name/description localized too.
- README in English (default on GitHub), Romanian in `README.ro.md`; screenshots with demo data in `docs/`.
- Demo mode (`?demo`, optionally `&lang=en|ro`): fictitious stations, RDS and simulated spectrum, without reading or saving settings.

## 0.5.4
- Mouse wheel on the Volume and Gain rows: volume ±5% (±1% with Shift), gain one step; ignored while AGC is on.
- Volume shown as a percentage next to the slider ("mut" when muted).

## 0.5.3
- Slightly lighter theme (background, panels, spectrum and waterfall); copyright line easier to read.
- Extension: the "Open in tab" option is now a left/right toggle switch.

## 0.5.2
- Web app: always loads the newest files when online (cache only offline) and reloads itself when a new version is published.
- Version and copyright shown discreetly in the status bar, with a link to GitHub.

## 0.5.1
- RTL-SDR: clean shutdown (FIFO stop, bulk pipe reset, demodulator power-off, interface release), so the stick can be reconnected without unplugging it, also after closing the window directly.

## 0.5.0
- Export and import of saved stations as a `.json` file. Import adds new stations and updates names of existing ones.

## 0.4.0
- Extension opens the player in its own window by default (size and position remembered); option to open it in a tab instead.
- Installable web app (PWA) in `sdr-radio-player-web/`, generated by `build-web.ps1`, works offline after the first visit.
- Published on GitHub Pages: https://ms74ro.github.io/SDR-Radio-Player/

## 0.3.0
- RTL-SDR Blog V4 (R828D) support: VHF input switch (GPIO 5), IF filter matched to the sample rate, settings from the official RTL-SDR Blog driver.
- Reliable I2C repeater handling and retries for transient USB errors on Windows; error messages name the exact USB command and step.
- Player fits the window without scroll bars.

## 0.2.0
- RDS: station name (PS), RadioText, programme type (PTY), PI code, clock time (CT), TP/TA indicators.

## 0.1.0
- First version: FM stereo player for RTL-SDR (R820T/R820T2/R828D) and Airspy (R2/Mini) over WebUSB, with spectrum, waterfall, seek and saved stations.
