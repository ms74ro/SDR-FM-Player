// SDR Radio Player – Copyright (c) 2026 ms74ro – licență MIT (vezi LICENSE)
//
// Traduceri. Cheile sunt textele în română (limba în care e scris codul), ca la ShareWatch;
// T('text {0}', x) întoarce traducerea în limba curentă, cu {0}, {1}… înlocuite.
// Pentru o limbă nouă: adaugă un dicționar ca EN și o opțiune în selectorul „Limbă” din player.html.

const EN = {
  // ---- player.html ----
  'Conectează RTL-SDR': 'Connect RTL-SDR',
  'Conectează Airspy': 'Connect Airspy',
  'Oprește': 'Stop',
  '🔊 Pe boxă': '🔊 Cast to speaker',
  'Cum trimiți sunetul pe o boxă Google Nest sau pe Chromecast': 'How to send the sound to a Google Nest speaker or a Chromecast',
  'Sunet pe boxa Google Nest / Chromecast': 'Sound on a Google Nest speaker / Chromecast',
  'Chrome poate trimite sunetul playerului pe o boxă, un grup de boxe sau un televizor:': 'Chrome can send the player sound to a speaker, a speaker group or a TV:',
  'Click dreapta oriunde în player → <b>{0}</b> (sau meniul ⋮ al Chrome → <b>{0}</b>).': 'Right-click anywhere in the player → <b>{0}</b> (or the Chrome ⋮ menu → <b>{0}</b>).',
  'La <b>{0}</b>, alege <b>{1}</b>.': 'Under <b>{0}</b>, choose <b>{1}</b>.',
  'Alege boxa sau grupul de boxe.': 'Choose the speaker or speaker group.',
  'Pentru oprire: click dreapta → <b>{0}</b> și alege <b>Stop</b> la boxă sau la grup.': 'To stop: right-click → <b>{0}</b> and choose <b>Stop</b> next to the speaker or group.',
  'Sunetul ajunge pe boxă cu 1–2 secunde întârziere. Lasă playerul deschis cât asculți.': 'The sound reaches the speaker with a 1–2 second delay. Keep the player open while listening.',
  'Fereastra proprie a extensiei nu are meniul ⋮ și uneori nici opțiunea din click dreapta. Pornește comutatorul „Deschide în tab”, închide fereastra și redeschide playerul din iconiță.': 'The extension\'s own window has no ⋮ menu and sometimes no right-click option either. Turn on the "Open in tab" switch, close the window and reopen the player from the icon.',
  'Nicio sursă conectată': 'No source connected',
  'Anunț de trafic în curs': 'Traffic announcement in progress',
  'Post cu informații de trafic': 'Station with traffic information',
  'Semnal RDS decodat': 'RDS signal decoded',
  'Frecvență (MHz)': 'Frequency (MHz)',
  'Caută în jos (Shift+←)': 'Search down (Shift+←)',
  'Pas în jos (←)': 'Step down (←)',
  'Pas în sus (→)': 'Step up (→)',
  'Caută în sus (Shift+→)': 'Search up (Shift+→)',
  'Rotița mouse-ului: ±5% (cu Shift: ±1%)': 'Mouse wheel: ±5% (with Shift: ±1%)',
  'Volum': 'Volume',
  'Mut (M)': 'Mute (M)',
  'Rotița mouse-ului: un pas de câștig': 'Mouse wheel: one gain step',
  'Câștig': 'Gain',
  'AGC automat': 'Automatic AGC',
  'Deemfază': 'De-emphasis',
  '50 µs (Europa)': '50 µs (Europe)',
  '75 µs (SUA)': '75 µs (USA)',
  'oprită': 'off',
  'Pas': 'Step',
  'Bandă': 'Band',
  '76–95 MHz (Japonia)': '76–95 MHz (Japan)',
  'Corecție ppm': 'ppm correction',
  'Inversează spectrul': 'Invert spectrum',
  'Oprit: playerul se deschide în fereastră proprie. Pornit: într-un tab. Se aplică la următorul click pe iconița extensiei.':
    'Off: the player opens in its own window. On: in a tab. Applies the next time you click the extension icon.',
  'Deschide în tab': 'Open in tab',
  'Limbă': 'Language',
  'Automat': 'Automatic',
  'Posturi salvate': 'Saved stations',
  'Încarcă posturi dintr-un fișier .json': 'Load stations from a .json file',
  'Salvează posturile într-un fișier .json': 'Save the stations to a .json file',
  '★ Salvează postul curent': '★ Save current station',
  'Click pe spectru pentru acord · rotița mouse-ului schimbă frecvența': 'Click the spectrum to tune · the mouse wheel changes the frequency',
  'Conectează un RTL-SDR sau Airspy pentru a începe.': 'Connect an RTL-SDR or Airspy to start.',

  // ---- player.js ----
  'Dispozitivul nu a răspuns la o comandă USB. Scoate stick-ul din port, reintrodu-l și reconectează. Dacă eroarea persistă, reinstalează driverul WinUSB cu Zadig pe „Bulk-In, Interface (Interface 0)”.':
    'The device did not answer a USB command. Unplug the stick, plug it back in and reconnect. If the error persists, reinstall the WinUSB driver with Zadig on "Bulk-In, Interface (Interface 0)".',
  'Pe Windows dispozitivul trebuie să folosească driverul WinUSB (instalat cu Zadig). Închide și alte programe SDR (SDR#, SDR++, SDR Console) care țin dispozitivul ocupat.':
    'On Windows the device must use the WinUSB driver (installed with Zadig). Also close other SDR programs (SDR#, SDR++, SDR Console) that keep the device busy.',
  'mut': 'muted',
  'Niciun post salvat. Acordează un post și apasă „Salvează”.': 'No saved stations. Tune to a station and press "Save".',
  'Șterge': 'Delete',
  'Nu există posturi salvate de exportat.': 'There are no saved stations to export.',
  'posturi-sdr-radio-{0}.json': 'stations-sdr-radio-{0}.json',
  'Exportate {0} posturi în {1}.': 'Exported {0} stations to {1}.',
  'Fișierul nu este un JSON valid.': 'The file is not valid JSON.',
  'Fișierul nu conține o listă de posturi.': 'The file does not contain a list of stations.',
  'Import: {0} posturi noi, {1} redenumite': 'Import: {0} new stations, {1} renamed',
  ', {0} ignorate (invalide)': ', {0} skipped (invalid)',
  'Atenție: PLL-ul tunerului nu s-a sincronizat la {0} MHz — tunerul nu e acordat corect.':
    'Warning: the tuner PLL did not lock at {0} MHz — the tuner is not tuned correctly.',
  'Eroare la acord: {0}': 'Tuning error: {0}',
  'Caut posturi…': 'Searching for stations…',
  'Post găsit: {0} MHz': 'Station found: {0} MHz',
  'Căutare oprită.': 'Search stopped.',
  'Niciun post găsit.': 'No station found.',
  '{0} · {1} MS/s · demodulare la {2} kHz · audio {3} Hz': '{0} · {1} MS/s · demodulation at {2} kHz · audio {3} Hz',
  'WebUSB nu este disponibil în acest browser.': 'WebUSB is not available in this browser.',
  'Niciun dispozitiv selectat.': 'No device selected.',
  'Se inițializează dispozitivul…': 'Initializing the device…',
  'Eroare DSP: {0}': 'DSP error: {0}',
  'Flux USB întrerupt: {0}': 'USB stream interrupted: {0}',
  'Atenție: {0}': 'Warning: {0}',
  'Eroare [pas: {0}; dispozitiv: {1}]: {2}': 'Error [step: {0}; device: {1}]: {2}',
  'Eroare: {0}': 'Error: {0}',
  'Oprit.': 'Stopped.',
  'Nume pentru {0} MHz (opțional):': 'Name for {0} MHz (optional):',
  'Dispozitivul a fost deconectat.': 'The device was disconnected.',
  'Este disponibilă o versiune nouă a aplicației — oprește și reîncarcă pagina (F5).':
    'A new version of the app is available — stop and reload the page (F5).',
  'Acest browser nu suportă WebUSB. Folosește Google Chrome sau Edge pe desktop.':
    'This browser does not support WebUSB. Use Google Chrome or Edge on a desktop computer.',

  'Acum: Artist Demo – Melodie Demo': 'Now playing: Demo Artist – Demo Song',

  'Apasă „{0}” și alege dispozitivul din lista afișată de Chrome. Permisiunea se dă o singură dată; după aceea playerul merge și în fereastra proprie.':
    'Press "{0}" and choose the device from the list Chrome shows. The permission is given only once; after that the player also works in its own window.',

  'Test DAB+ local: apasă „{0}” ca să redai înregistrarea de test (fără dispozitiv). „{1}” o oprește.':
    'Local DAB+ test: press "{0}" to play the test recording (no device needed). "{1}" stops it.',
  'Se încarcă înregistrarea de test…': 'Loading the test recording…',
  'Înregistrare de test (11D, Bayern)': 'Test recording (11D, Bayern)',

  'Conectează HackRF': 'Connect HackRF',
  'Conectează un RTL-SDR, Airspy sau HackRF pentru a începe.': 'Connect an RTL-SDR, Airspy or HackRF to start.',
  'ID USB HackRF (opțional)': 'HackRF USB ID (optional)',
  'Opțional: ID-ul USB (VID:PID) al HackRF-ului, dacă modelul tău nu apare în lista de dispozitive': 'Optional: the USB ID (VID:PID) of your HackRF, if your model does not appear in the device list',
  'Nu a fost ales niciun HackRF. Dacă ai un model care nu apare în listă (de ex. HackRF Pro), introdu ID-ul lui USB (VID:PID, ex. 1d50:6089). Îl găsești în Manager dispozitive → proprietățile HackRF-ului → Detalii → ID-uri hardware (USB\\VID_xxxx&PID_xxxx). Lasă gol ca să renunți; te voi întreba din nou la următoarea încercare, până introduci un ID (îl poți scrie și în câmpul „ID USB HackRF”).':
    'No HackRF was chosen. If you have a model that is not in the list (e.g. HackRF Pro), enter its USB ID (VID:PID, e.g. 1d50:6089). You can find it in Device Manager → the HackRF properties → Details → Hardware Ids (USB\\VID_xxxx&PID_xxxx). Leave empty to skip; I will ask again on the next attempt until an ID is entered (you can also type it in the "HackRF USB ID" field).',
  'ID USB salvat ({0}). Apasă din nou „{1}”.': 'USB ID saved ({0}). Press "{1}" again.',
  'ID USB salvat ({0}).': 'USB ID saved ({0}).',
  'ID USB personalizat șters.': 'Custom USB ID removed.',
  'ID USB invalid. Format: patru cifre hex, două puncte, patru cifre hex (de ex. 1d50:6089).': 'Invalid USB ID. Format: four hex digits, a colon, four hex digits (e.g. 1d50:6089).',
  'Amplificator RF (+14 dB)': 'RF amplifier (+14 dB)',
  'Amplificatorul RF al HackRF (+14 dB), util doar la semnale foarte slabe': 'The HackRF RF amplifier (+14 dB), only useful for very weak signals',
  'citire identificare dispozitiv': 'reading the device identification',
  'Acesta nu este un HackRF (ID USB {0}). Folosește butonul potrivit.': 'This is not a HackRF (USB ID {0}). Use the matching button.',

  // ---- DAB+ ----
  'Canal DAB': 'DAB channel',
  'Scanează canalele': 'Scan channels',
  'Caută ansamblurile DAB pe toate canalele din Banda III (circa 1–2 minute)': 'Search all Band III channels for DAB ensembles (about 1–2 minutes)',
  'Posturi DAB+': 'DAB+ stations',
  'Niciun post DAB+. Alege un canal sau apasă „Scanează canalele”.': 'No DAB+ stations. Pick a channel or press "Scan channels".',
  'Se încarcă lista de posturi…': 'Loading the station list…',
  'Caut semnal DAB…': 'Looking for a DAB signal…',
  'Ansamblu': 'Ensemble',
  '{0} · DAB+ · {1} MS/s · audio {2} Hz': '{0} · DAB+ · {1} MS/s · audio {2} Hz',
  'Browserul nu are decodorul audio necesar (WebCodecs).': 'The browser lacks the required audio decoder (WebCodecs).',
  'Eroare audio DAB+: {0}': 'DAB+ audio error: {0}',
  '{0} folosește DAB clasic (MP2), care nu e suportat încă. Doar DAB+.': '{0} uses classic DAB (MP2), which is not supported yet. Only DAB+.',
  'Conectează întâi un dispozitiv.': 'Connect a device first.',
  'Scanez {0} ({1}/{2})… posturi găsite: {3}': 'Scanning {0} ({1}/{2})… stations found: {3}',
  'Scanare oprită.': 'Scan stopped.',
  'Scanare terminată: {0} posturi DAB în listă.': 'Scan finished: {0} DAB stations in the list.',

  // tipuri de program RDS (PTY)
  'Știri': 'News', 'Actualități': 'Current affairs', 'Informații': 'Information', 'Sport': 'Sport',
  'Educație': 'Education', 'Teatru': 'Drama', 'Cultură': 'Culture', 'Știință': 'Science',
  'Divertisment': 'Varied', 'Muzică pop': 'Pop music', 'Muzică rock': 'Rock music',
  'Muzică ușoară': 'Easy listening', 'Clasică ușoară': 'Light classical', 'Muzică clasică': 'Serious classical',
  'Altă muzică': 'Other music', 'Meteo': 'Weather', 'Finanțe': 'Finance', 'Copii': "Children's programmes",
  'Social': 'Social affairs', 'Religie': 'Religion', 'Emisiuni interactive': 'Phone-in', 'Călătorii': 'Travel',
  'Timp liber': 'Leisure', 'Jazz': 'Jazz music', 'Country': 'Country music', 'Muzică națională': 'National music',
  'Oldies': 'Oldies music', 'Folk': 'Folk music', 'Documentar': 'Documentary', 'Test alarmă': 'Alarm test',
  'ALARMĂ': 'ALARM',

  // ---- rtlsdr.js ----
  'pas': 'step',
  'Cipul RTL2832U nu a acceptat deschiderea repeater-ului I2C.': 'The RTL2832U chip did not accept opening the I2C repeater.',
  'Cipul RTL2832U nu a acceptat închiderea repeater-ului I2C.': 'The RTL2832U chip did not accept closing the I2C repeater.',
  'deschidere USB': 'opening USB',
  'primul transfer de control': 'first control transfer',
  'inițializare RTL2832U': 'RTL2832U initialization',
  'detectare tuner': 'tuner detection',
  'Tuner nesuportat: playerul funcționează cu stick-uri RTL-SDR cu R820T/R820T2/R828D.':
    'Unsupported tuner: the player works with RTL-SDR sticks with an R820T/R820T2/R828D tuner.',
  'configurare demodulator': 'demodulator setup',
  'inițializare tuner {0}': '{0} tuner initialization',
  'setare rată de eșantionare': 'setting the sample rate',
  'filtru IF tuner': 'tuner IF filter',
  'acord: repeater I2C': 'tuning: I2C repeater',
  'setare câștig': 'setting the gain',
  'pornire flux': 'starting the stream',
  'flux de date': 'data stream',
  '(I2C {0}, reg {1}, {2} octeți)': '(I2C {0}, reg {1}, {2} bytes)',
  '{0} / registre inițiale': '{0} / initial registers',
  '{0} / calibrare filtru': '{0} / filter calibration',
  '{0} / configurare LNA': '{0} / LNA setup',
  'Configurarea LNA a tunerului a eșuat ({0}); recepția poate fi mai slabă.': 'The tuner LNA setup failed ({0}); reception may be weaker.',
  'Frecvență în afara domeniului tunerului ({0} Hz)': 'Frequency outside the tuner range ({0} Hz)',
  'acord: mux': 'tuning: mux',
  'acord: PLL': 'tuning: PLL',
  'acord: intrare/notch': 'tuning: input/notch',
  'acord: GPIO 5': 'tuning: GPIO 5',
  'acord: intrare V4': 'tuning: V4 input',
};

const DICTS = { en: EN };
export const LANGS = ['ro', 'en'];
let lang = 'ro';

// pref: 'auto' | 'ro' | 'en'. „auto” urmează limba browserului (română → ro, altfel en).
export function resolveLang(pref) {
  if (LANGS.includes(pref)) return pref;
  const list = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ''];
  return list.some((l) => /^ro\b/i.test(l)) ? 'ro' : 'en';
}

export function setLang(l) {
  lang = LANGS.includes(l) ? l : 'ro';
  document.documentElement.lang = lang;
}

export function getLang() { return lang; }

export function T(text, ...args) {
  const d = DICTS[lang];
  const s = d && d[text] != null ? d[text] : text;
  return args.length ? s.replace(/\{(\d+)\}/g, (m, i) => (args[i] !== undefined ? args[i] : m)) : s;
}

// Traduce textele statice din pagină (noduri text, title, aria-label). Textul original (română)
// se reține, ca pagina să poată fi tradusă din nou în altă limbă. Elementele marcate cu
// data-no-i18n (nume de posturi, RDS etc.) nu se ating.
const origText = new WeakMap();
export function translateDom(root = document.body) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement && n.parentElement.closest('[data-no-i18n],script,style')
      ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!origText.has(n)) origText.set(n, n.nodeValue);
    const o = origText.get(n), key = o.trim();
    if (!key) continue;
    const tr = T(key);
    n.nodeValue = tr === key ? o : o.replace(key, tr);
  }
  for (const el of root.querySelectorAll('[title],[aria-label]')) {
    if (el.closest('[data-no-i18n]')) continue;
    for (const a of ['title', 'aria-label']) {
      if (!el.hasAttribute(a)) continue;
      const k = 'data-i18n-' + a;
      if (!el.hasAttribute(k)) el.setAttribute(k, el.getAttribute(a));
      el.setAttribute(a, T(el.getAttribute(k)));
    }
  }
}
