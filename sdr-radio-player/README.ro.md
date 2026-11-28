# SDR Radio Player – extensie Chrome

[English](README.md)

Radio FM stereo direct în Chrome, cu **RTL-SDR** (R820T/R820T2/R828D, inclusiv RTL-SDR Blog V3/V4)
sau **Airspy** (R2 / Mini). Comunicarea cu dispozitivul se face prin WebUSB, iar toată procesarea
(demodulare FM, decodare stereo, spectru) rulează local, în browser. Nu trebuie instalat niciun program separat.

## Instalare

1. Deschide `chrome://extensions`.
2. Activează **Developer mode** (dreapta sus).
3. Apasă **Load unpacked** și alege folderul `sdr-radio-player`.
4. Apasă iconița extensiei: playerul se deschide într-o fereastră proprie (sau într-un tab, dacă pornești comutatorul „Deschide în tab” din player).

## Driver USB (Windows)

Chrome poate accesa dispozitivul doar dacă acesta folosește driverul **WinUSB**:

- **RTL-SDR**: rulează [Zadig](https://zadig.akeo.ie/), alege *Options → List All Devices*, selectează
  `Bulk-In, Interface (Interface 0)` și instalează **WinUSB**. Dacă SDR# sau SDR++ merg deja cu stick-ul,
  driverul e probabil instalat.
- **Airspy**: driverul oficial (sau Zadig → WinUSB) e suficient.

Închide alte programe SDR înainte de conectare: un singur program poate folosi dispozitivul la un moment dat.

Pe Linux s-ar putea să fie nevoie de o regulă udev care dă acces utilizatorului la dispozitiv, iar modulul
`dvb_usb_rtl28xxu` trebuie pus pe blacklist.

## Funcții

- FM mono/stereo cu PLL pe pilotul de 19 kHz, deemfază de 50 µs (Europa) sau 75 µs (SUA)
- DAB+ (Banda III): comutare FM / DAB+, scanare de canale, listă de posturi, audio HE-AAC prin WebCodecs (fără DAB clasic/MP2 deocamdată)
- RDS: numele postului (PS), RadioText, tipul programului (PTY), cod PI, ora transmisă de post (CT),
  indicatori TP/TA. Numele din RDS e propus automat când salvezi postul.
- Spectru și waterfall în timp real: click pe spectru pentru acord, rotița mouse-ului schimbă frecvența
- Căutare automată de posturi (⏮ / ⏭, sau Shift+← / Shift+→), oprită la un nou click
- Posturi salvate, cu nume; export și import într-un fișier .json (butoanele ⤓ Export / ⤒ Import)
- Câștig manual sau AGC, corecție ppm (RTL-SDR)
- Benzi: 87.5–108 MHz, 76–95 MHz (Japonia), 65.8–74 MHz (OIRT)
- Taste: ← / → pas, Shift+← / Shift+→ căutare, M = mut
- Rotița mouse-ului: pe frecvență/spectru schimbă postul, pe Volum ±5% (Shift: ±1%), pe Câștig un pas
- Interfață în română și engleză (automat după limba browserului sau din selectorul Limbă)

## Detalii tehnice

| Dispozitiv | Rată USB | Bandă afișată | Demodulare |
|---|---|---|---|
| RTL-SDR | 2.048 MS/s IQ (u8) | 2.048 MHz | 256 kHz |
| Airspy Mini | 6 MS/s real (12 biți) → 3 MS/s IQ | 3 MHz | 375 kHz |
| Airspy R2 | 5 MS/s real (12 biți) → 2.5 MS/s IQ | 2.5 MHz | 312.5 kHz |

- La RTL-SDR, acordul e decalat cu 250 kHz ca vârful DC să nu cadă peste post.
- Dacă la Airspy spectrul apare în oglindă (posturile sunt pe partea greșită), bifează „Inversează spectrul”.
- Fișiere: `rtlsdr.js` / `airspy.js` (drivere WebUSB), `dsp-worker.js` (DSP), `audio-worklet.js` (redare audio),
  `dab-worker.js` (DAB+), `i18n.js` (traduceri), `player.*` (interfața).

## Licență

MIT © 2026 ms74ro (vezi `LICENSE`, traducere în `LICENTA.md`). Excepție: `rtlsdr.js` este derivat din
librtlsdr / RTL-SDR Blog și este distribuit sub GPL-2.0-or-later (`LICENSES/GPL-2.0.txt`).
