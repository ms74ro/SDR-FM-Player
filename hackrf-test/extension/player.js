// SDR Radio Player – Copyright (c) 2026 ms74ro – licență MIT (vezi LICENSE)
import { RtlSdr, RTL_GAINS } from './rtlsdr.js';
import { Airspy } from './airspy.js';
import { HackRf, splitGain } from './hackrf.js';
import { T, setLang, resolveLang, translateDom } from './i18n.js';

// La schimbarea versiunii: actualizează APP_VERSION, "version" din manifest.json ȘI CHANGELOG.md.
export const APP_VERSION = '0.7.5-hackrf.2';

const $ = (id) => document.getElementById(id);
const IS_EXT = !!(globalThis.chrome && chrome.runtime && chrome.runtime.id);
// ?demo: date fictive (posturi, RDS, spectru simulat) pentru capturi de ecran; nu citește și nu salvează setări.
const DEMO = new URLSearchParams(location.search).has('demo');

const BANDS = {
  eu: [87.5e6, 108e6],
  jp: [76e6, 95e6],
  oirt: [65.8e6, 74e6],
};
const OFFSET = { rtl: 250000, hackrf: 250000, airspy: 0 }; // RTL: acord decalat ca să evităm vârful DC
const FREQ_MIN = 24e6, FREQ_MAX = 1700e6;
const SEEK_SNR = 12; // dB
// canalele DAB din Banda III (MHz)
const DAB_CHANNELS = [
  ['5A', 174.928], ['5B', 176.64], ['5C', 178.352], ['5D', 180.064], ['6A', 181.936], ['6B', 183.648], ['6C', 185.36],
  ['6D', 187.072], ['7A', 188.928], ['7B', 190.64], ['7C', 192.352], ['7D', 194.064], ['8A', 195.936], ['8B', 197.648],
  ['8C', 199.36], ['8D', 201.072], ['9A', 202.928], ['9B', 204.64], ['9C', 206.352], ['9D', 208.064], ['10A', 209.936],
  ['10N', 210.096], ['10B', 211.648], ['10C', 213.36], ['10D', 215.072], ['11A', 216.928], ['11N', 217.088], ['11B', 218.64],
  ['11C', 220.352], ['11D', 222.064], ['12A', 223.936], ['12N', 224.096], ['12B', 225.648], ['12C', 227.36], ['12D', 229.072],
  ['13A', 230.784], ['13B', 232.496], ['13C', 234.208], ['13D', 235.776], ['13E', 237.488], ['13F', 239.2],
];
const DAB_FREQ = Object.fromEntries(DAB_CHANNELS);
const isDab = () => cfg.mode === 'dab';
const PTY_NAMES = ['', 'Știri', 'Actualități', 'Informații', 'Sport', 'Educație', 'Teatru', 'Cultură', 'Știință',
  'Divertisment', 'Muzică pop', 'Muzică rock', 'Muzică ușoară', 'Clasică ușoară', 'Muzică clasică', 'Altă muzică',
  'Meteo', 'Finanțe', 'Copii', 'Social', 'Religie', 'Emisiuni interactive', 'Călătorii', 'Timp liber', 'Jazz',
  'Country', 'Muzică națională', 'Oldies', 'Folk', 'Documentar', 'Test alarmă', 'ALARMĂ'];

const cfg = {
  freq: 100.0e6, volume: 0.3, muted: false, stereo: true, deemph: 50, step: 100000,
  band: 'eu', ppm: 0, invert: false,
  rtlAuto: false, rtlGainIdx: 16, airspyAuto: false, airspyGain: 12, hackrfGain: 18, hackrfAmp: false, hackrfUsbId: '', hackrfIdAsked: false,
  presets: [],
  openInTab: false, win: null, lang: 'auto',
  mode: 'fm', dabChannel: '12C', dabSid: null, dabList: [],
};

// ---------------- stare runtime ----------------
let radio = null, kind = null, worker = null;
let ctx = null, node = null, gainNode = null;
let hwFreq = null, tuneChain = Promise.resolve(), tuneSeq = 0;
let inRateCur = 0, dab = null, dabWantSid = null, dabScan = null;
const seqCenter = new Map();
let lastSpec = null, specWaiters = [], floorS = null;
let seekState = null;
let rds = null;

// ---------------- persistență ----------------
async function loadCfg() {
  try {
    const r = await chrome.storage.local.get('cfg');
    if (r && r.cfg) Object.assign(cfg, r.cfg);
  } catch (e) {
    try { Object.assign(cfg, JSON.parse(localStorage.getItem('cfg') || '{}')); } catch (e2) { /* ignore */ }
  }
}
let saveTimer = 0;
function saveCfg() {
  if (DEMO) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { chrome.storage.local.set({ cfg }); } catch (e) { localStorage.setItem('cfg', JSON.stringify(cfg)); }
  }, 300);
}

// ---------------- UI helpers ----------------
function setStatus(msg, cls = '') {
  const s = $('status');
  s.textContent = msg;
  s.title = msg;
  s.className = 'status ' + cls;
}

function explain(e) {
  const msg = (e && e.message) || String(e);
  if (/transfer error/i.test(msg)) {
    return msg + ' — ' + T('Dispozitivul nu a răspuns la o comandă USB. Scoate stick-ul din port, reintrodu-l și reconectează. Dacă eroarea persistă, reinstalează driverul WinUSB cu Zadig pe „Bulk-In, Interface (Interface 0)”.');
  }
  if ((e && (e.name === 'SecurityError' || e.name === 'NetworkError')) || /access denied|claim|unable to open/i.test(msg)) {
    return msg + ' — ' + T('Pe Windows dispozitivul trebuie să folosească driverul WinUSB (instalat cu Zadig). Închide și alte programe SDR (SDR#, SDR++, SDR Console) care țin dispozitivul ocupat.');
  }
  return msg;
}

function fmtMHz(f) { return (f / 1e6).toFixed(f % 100000 === 0 ? 1 : 2); }

function updateFreqDisplay() {
  const inp = $('freqInput');
  if (isDab()) {
    inp.value = cfg.dabChannel;
    inp.readOnly = true;
    $('freqUnit').textContent = `${DAB_FREQ[cfg.dabChannel].toFixed(3)} MHz`;
    updateDabUI();
    for (const el of document.querySelectorAll('.chip')) el.classList.toggle('current', el.dataset.key === `${cfg.dabChannel}:${cfg.dabSid}`);
    return;
  }
  inp.readOnly = false;
  $('freqUnit').textContent = 'MHz';
  if (document.activeElement !== inp) inp.value = (cfg.freq / 1e6).toFixed(2);
  updateRdsUI();
  for (const el of document.querySelectorAll('.chip')) el.classList.toggle('current', +el.dataset.f === cfg.freq);
}

function updateDabUI() {
  const d = dab || {};
  const sv = d.services && d.services.find((s) => s.sid === cfg.dabSid);
  const saved = cfg.dabList.find((s) => s.ch === cfg.dabChannel && s.sid === cfg.dabSid);
  const ps = $('psText');
  const label = (sv && sv.label) || (saved && saved.label) || '';
  ps.textContent = label || (radio ? (d.sync === 'locked' ? T('Se încarcă lista de posturi…') : T('Caut semnal DAB…')) : '\u00a0');
  ps.classList.toggle('preset', !label);
  $('rtText').textContent = d.ensemble ? `${T('Ansamblu')}: ${d.ensemble}` : (saved && saved.ens ? `${T('Ansamblu')}: ${saved.ens}` : '\u00a0');
  $('rtText').title = '';
  const br = (sv && sv.bitrate) || (saved && saved.br);
  const f = d.stats && d.stats.fmt;
  const codec = f ? (f.ps ? 'HE-AAC v2' : f.sbr ? 'HE-AAC' : 'AAC-LC') : '';
  $('ptyText').textContent = [sv && sv.mp2 ? 'DAB (MP2)' : 'DAB+', br ? `${br} kbit/s` : '', codec].filter(Boolean).join(' · ');
  $('ctText').textContent = '';
  $('piText').textContent = cfg.dabSid != null ? 'SId ' + cfg.dabSid.toString(16).toUpperCase() : '';
  $('rdsBadge').classList.toggle('on', d.sync === 'locked' && d.fic > 0.5);
  $('tpBadge').classList.remove('on');
  $('taBadge').classList.remove('on');
  if (radio || DEMO) {
    const q = Math.round((d.fic || 0) * 100);
    $('meterBar').style.width = q + '%';
    $('snrText').textContent = `FIC ${q}%`;
  }
}

function updateRdsUI() {
  if (isDab()) { updateDabUI(); return; }
  const r = rds || {};
  const p = cfg.presets.find((x) => Math.abs(x.f - cfg.freq) < 1000);
  const ps = $('psText');
  if (r.ps && r.ps.trim()) { ps.textContent = r.ps; ps.classList.remove('preset'); }
  else { ps.textContent = p && p.name ? p.name : ' '; ps.classList.add('preset'); }
  $('rtText').textContent = r.rt || ' ';
  $('rtText').title = r.rt || '';
  $('ptyText').textContent = r.pty > 0 ? T(PTY_NAMES[r.pty]) : '';
  $('ctText').textContent = r.ct ? '🕒 ' + r.ct : '';
  $('piText').textContent = r.pi != null ? 'PI ' + r.pi.toString(16).toUpperCase().padStart(4, '0') : '';
  $('rdsBadge').classList.toggle('on', !!r.synced);
  $('tpBadge').classList.toggle('on', !!(r.synced && r.tp));
  $('taBadge').classList.toggle('on', !!(r.synced && r.tp && r.ta));
}

function updateGainUI() {
  const g = $('gain'), auto = $('gainAuto');
  if (kind === 'hackrf') {
    const sp = splitGain(2 * cfg.hackrfGain);
    g.max = 51; g.value = cfg.hackrfGain; auto.checked = false;
    $('gainText').textContent = `${2 * cfg.hackrfGain} dB`;
    $('gainText').title = `LNA ${sp.lna} dB · VGA ${sp.vga} dB${cfg.hackrfAmp ? ' · AMP 14 dB' : ''}`;
    $('hackrfAmp').checked = cfg.hackrfAmp;
  } else if (kind === 'airspy') {
    g.max = 21; g.value = cfg.airspyGain; auto.checked = cfg.airspyAuto;
    $('gainText').textContent = cfg.airspyAuto ? T('auto') : `${cfg.airspyGain}/21`;
  } else {
    g.max = RTL_GAINS.length - 1; g.value = cfg.rtlGainIdx; auto.checked = cfg.rtlAuto;
    $('gainText').textContent = cfg.rtlAuto ? T('auto') : `${(RTL_GAINS[cfg.rtlGainIdx] / 10).toFixed(1)} dB`;
  }
  g.disabled = auto.checked;
}

function applyVolume() {
  $('muteBtn').textContent = cfg.muted ? '🔇' : '🔊';
  $('volumeText').textContent = cfg.muted ? T('mut') : `${Math.round(cfg.volume * 100)}%`;
  if (!gainNode) return;
  const v = cfg.muted || seekState || dabScan ? 0 : cfg.volume * cfg.volume;
  gainNode.gain.setTargetAtTime(v, ctx.currentTime, 0.03);
}

// Rotița mouse-ului pe un rând cu slider: un pas în sus/jos, ca și cum ar fi tras sliderul.
function wheelSlider(row, input, stepFn) {
  row.addEventListener('wheel', (e) => {
    if (input.disabled) return;
    e.preventDefault();
    const dir = e.deltaY < 0 ? 1 : -1;
    const step = stepFn(e);
    const v = Math.min(+input.max, Math.max(+input.min, +input.value + dir * step));
    if (v === +input.value) return;
    input.value = Math.round(v * 1000) / 1000;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, { passive: false });
}

function renderPresets() {
  if (isDab()) renderDabList(); else renderFmPresets();
}

function dabKey(s) { return `${s.ch}:${s.sid}`; }
function renderDabList() {
  const list = $('presetList');
  list.textContent = '';
  const items = [...cfg.dabList].sort((a, b) => (a.label || '').localeCompare(b.label || '') || a.ch.localeCompare(b.ch));
  if (!items.length) {
    const s = document.createElement('span');
    s.className = 'empty';
    s.textContent = T('Niciun post DAB+. Alege un canal sau apasă „Scanează canalele”.');
    list.append(s);
    return;
  }
  for (const p of items) {
    const chip = document.createElement('div');
    chip.className = 'chip' + (p.plus ? '' : ' muted');
    chip.dataset.key = dabKey(p);
    const b = document.createElement('b');
    b.textContent = p.ch;
    const s = document.createElement('span');
    s.textContent = p.label || p.sid.toString(16).toUpperCase();
    chip.title = [p.ens, p.br ? `${p.br} kbit/s` : '', p.plus ? 'DAB+' : 'DAB (MP2)'].filter(Boolean).join(' · ');
    chip.append(b, s);
    const x = document.createElement('button');
    x.className = 'x'; x.title = T('Șterge'); x.textContent = '×';
    x.onclick = (ev) => {
      ev.stopPropagation();
      cfg.dabList = cfg.dabList.filter((q) => q !== p);
      saveCfg(); renderPresets();
    };
    chip.append(x);
    chip.onclick = () => selectDab(p.ch, p.sid);
    list.append(chip);
  }
  updateFreqDisplay();
}

function renderFmPresets() {
  const list = $('presetList');
  list.textContent = '';
  if (!cfg.presets.length) {
    const s = document.createElement('span');
    s.className = 'empty';
    s.textContent = T('Niciun post salvat. Acordează un post și apasă „Salvează”.');
    list.append(s);
    return;
  }
  for (const p of [...cfg.presets].sort((a, b) => a.f - b.f)) {
    const chip = document.createElement('div');
    chip.className = 'chip';
    chip.dataset.f = p.f;
    const b = document.createElement('b');
    b.textContent = fmtMHz(p.f);
    chip.append(b);
    if (p.name) { const s = document.createElement('span'); s.textContent = p.name; chip.append(s); }
    const x = document.createElement('button');
    x.className = 'x'; x.title = T('Șterge'); x.textContent = '×';
    x.onclick = (ev) => {
      ev.stopPropagation();
      cfg.presets = cfg.presets.filter((q) => q !== p);
      saveCfg(); renderPresets();
    };
    chip.append(x);
    chip.onclick = () => setFreq(p.f);
    list.append(chip);
  }
  updateFreqDisplay();
}

// ---------------- export / import posturi ----------------
function exportPresets() {
  if (!cfg.presets.length) { setStatus(T('Nu există posturi salvate de exportat.')); return; }
  const data = {
    app: 'SDR Radio Player', version: 1, exported: new Date().toISOString(),
    presets: [...cfg.presets].sort((a, b) => a.f - b.f).map((p) => ({ mhz: +(p.f / 1e6).toFixed(3), name: p.name || '' })),
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = T('posturi-sdr-radio-{0}.json', new Date().toISOString().slice(0, 10));
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  setStatus(T('Exportate {0} posturi în {1}.', data.presets.length, a.download), 'ok');
}

// Acceptă formatul exportat de player, o listă simplă [{mhz|f|freq, name}] sau [101.4, ...].
function importPresets(text) {
  let data;
  try { data = JSON.parse(text); } catch (e) { setStatus(T('Fișierul nu este un JSON valid.'), 'err'); return; }
  const list = Array.isArray(data) ? data : Array.isArray(data && data.presets) ? data.presets : null;
  if (!list) { setStatus(T('Fișierul nu conține o listă de posturi.'), 'err'); return; }
  let added = 0, updated = 0, skipped = 0;
  for (const it of list) {
    let v = typeof it === 'number' ? it : it && (it.mhz ?? it.f ?? it.freq ?? it.frequency);
    v = parseFloat(v);
    if (!Number.isFinite(v)) { skipped++; continue; }
    const f = Math.round(v < 2000 ? v * 1e6 : v < 2e6 ? v * 1e3 : v); // MHz, kHz sau Hz
    if (f < FREQ_MIN || f > FREQ_MAX) { skipped++; continue; }
    const name = (it && typeof it === 'object' && typeof it.name === 'string' ? it.name : '').trim().slice(0, 40);
    const ex = cfg.presets.find((p) => Math.abs(p.f - f) < 1000);
    if (ex) { if (name && name !== ex.name) { ex.name = name; updated++; } }
    else { cfg.presets.push({ f, name }); added++; }
  }
  saveCfg();
  renderPresets();
  setStatus(T('Import: {0} posturi noi, {1} redenumite', added, updated) + (skipped ? T(', {0} ignorate (invalide)', skipped) : '') + '.', added || updated ? 'ok' : '');
}

function dspSettings() {
  return { stereo: cfg.stereo, deemph: cfg.deemph, invert: cfg.invert };
}

// ---------------- sunet pe boxă (Google Cast) ----------------
// Butonul e informativ: Chrome nu lasă paginile să deschidă „Proiectează fila”, așa că arătăm pașii.
function showCastHelp() {
  const en = document.documentElement.lang === 'en';
  const menu = en ? 'Cast…' : 'Proiectează…';
  const sources = en ? 'Sources' : 'Surse';
  const castTab = en ? 'Cast tab' : 'Proiectează fila';
  const body = $('castBody');
  body.textContent = '';
  const h = document.createElement('h3');
  h.textContent = T('Sunet pe boxa Google Nest / Chromecast');
  const p = document.createElement('p');
  p.textContent = T('Chrome poate trimite sunetul playerului pe o boxă, un grup de boxe sau un televizor:');
  const ol = document.createElement('ol');
  const step = (html) => { const li = document.createElement('li'); li.innerHTML = html; ol.append(li); };
  const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  step(T('Click dreapta oriunde în player → <b>{0}</b> (sau meniul ⋮ al Chrome → <b>{0}</b>).', esc(menu)));
  step(T('La <b>{0}</b>, alege <b>{1}</b>.', esc(sources), esc(castTab)));
  step(T('Alege boxa sau grupul de boxe.'));
  step(T('Pentru oprire: click dreapta → <b>{0}</b> și alege <b>Stop</b> la boxă sau la grup.', esc(menu)));
  const n1 = document.createElement('p');
  n1.className = 'note';
  n1.textContent = T('Sunetul ajunge pe boxă cu 1–2 secunde întârziere. Lasă playerul deschis cât asculți.');
  body.append(h, p, ol, n1);
  const finish = () => $('castDlg').showModal();
  if (IS_EXT && chrome.windows) {
    chrome.windows.getCurrent().then((w) => {
      if (w.type === 'popup') {
        const n2 = document.createElement('p');
        n2.className = 'note warn';
        n2.textContent = T('Fereastra proprie a extensiei nu are meniul ⋮ și uneori nici opțiunea din click dreapta. Pornește comutatorul „Deschide în tab”, închide fereastra și redeschide playerul din iconiță.');
        body.append(n2);
      }
      finish();
    }).catch(finish);
  } else finish();
}

// ---------------- acord ----------------
function setFreq(f, { snap = false } = {}) {
  if (!Number.isFinite(f)) return;
  if (snap) f = Math.round(f / cfg.step) * cfg.step;
  f = Math.round(Math.min(FREQ_MAX, Math.max(FREQ_MIN, f)));
  cfg.freq = f;
  updateFreqDisplay();
  saveCfg();
  return tuneHardware();
}

function tuneHardware(force = false) {
  tuneChain = tuneChain.then(async () => {
    if (!radio) return;
    const f = isDab() ? Math.round(DAB_FREQ[cfg.dabChannel] * 1e6) : cfg.freq;
    const key = cfg.mode + f;
    if (key === hwFreq && !force) return;
    force = false;
    const center = f + (isDab() ? 0 : OFFSET[kind]);
    const res = await radio.setFrequency(center);
    if (res && res.locked === false) setStatus(T('Atenție: PLL-ul tunerului nu s-a sincronizat la {0} MHz — tunerul nu e acordat corect.', fmtMHz(f)), 'err');
    hwFreq = key;
    tuneSeq++;
    rds = null;
    dab = null;
    updateRdsUI();
    seqCenter.set(tuneSeq, center);
    if (seqCenter.size > 20) seqCenter.delete(seqCenter.keys().next().value);
    if (worker) worker.postMessage({ type: 'tune', seq: tuneSeq });
  }).catch((e) => setStatus(T('Eroare la acord: {0}', explain(e)), 'err'));
  return tuneChain;
}

function nextSpectrum() {
  return new Promise((res) => {
    const w = { seq: tuneSeq, res };
    specWaiters.push(w);
    setTimeout(() => { specWaiters = specWaiters.filter((x) => x !== w); res(null); }, 2500);
  });
}

// ---------------- analiză spectru ----------------
function specMedian(db) {
  const N = db.length, a = Math.floor(N * 0.1), b = Math.floor(N * 0.9);
  const arr = Array.from(db.subarray(a, b)).sort((x, y) => x - y);
  // în DAB+ blocul de 1,5 MHz ocupă majoritatea benzii: zgomotul e mai bine estimat de percentila 10%
  return arr[isDab() ? Math.floor(arr.length * 0.1) : arr.length >> 1];
}

function powAt(spec, f, bw) {
  const N = spec.db.length, bin = spec.rate / N;
  const c = (f - spec.center) / bin + N / 2;
  const a = Math.round(c - bw / bin), b = Math.round(c + bw / bin);
  if (a < 0 || b >= N) return null;
  let s = 0;
  for (let k = a; k <= b; k++) s += Math.pow(10, spec.db[k] / 10);
  return 10 * Math.log10(s / (b - a + 1));
}

function isStation(spec, f) {
  const p0 = powAt(spec, f, 50000);
  if (p0 == null) return false;
  if (p0 - spec.floor < SEEK_SNR) return false;
  for (const nb of [f - cfg.step, f + cfg.step]) {
    const pn = powAt(spec, nb, 50000);
    if (pn != null && pn > p0 + 0.5) return false;
  }
  return true;
}

function visible(spec, f) {
  const d = f - spec.center;
  return Math.abs(d) < spec.rate * 0.4 && Math.abs(d) > 120000;
}

async function seek(dir) {
  if (!radio) return;
  if (seekState) { seekState.cancel = true; return; }
  const st = (seekState = { cancel: false });
  applyVolume();
  setStatus(T('Caut posturi…'));
  const [lo, hi] = BANDS[cfg.band];
  const step = cfg.step;
  const K = Math.floor((hi - lo) / step);
  let f = Math.round(cfg.freq / step) * step;
  let found = false;
  try {
    for (let k = 1; k <= K && !st.cancel; k++) {
      f += dir * step;
      if (f > hi) f = Math.ceil(lo / step) * step;
      if (f < lo) f = Math.floor(hi / step) * step;
      let spec = lastSpec && lastSpec.seq === tuneSeq ? lastSpec : null;
      if (!spec || !visible(spec, f)) {
        await setFreq(f);
        spec = await nextSpectrum();
        if (st.cancel || !spec) break;
      }
      if (isStation(spec, f)) { await setFreq(f); found = true; break; }
    }
  } finally {
    seekState = null;
    applyVolume();
    setStatus(found ? T('Post găsit: {0} MHz', fmtMHz(cfg.freq)) : (st.cancel ? T('Căutare oprită.') : T('Niciun post găsit.')), found ? 'ok' : '');
  }
}

// ---------------- desen spectru / waterfall ----------------
const specCv = $('spectrum'), wfCv = $('waterfall');
const COLORMAP = (() => {
  const stops = [[0, 18, 24, 32], [0.2, 10, 20, 90], [0.4, 0, 120, 200], [0.6, 40, 210, 160], [0.8, 255, 200, 40], [1, 255, 60, 30]];
  const lut = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let j = 0;
    while (j < stops.length - 2 && t > stops[j + 1][0]) j++;
    const [t0, r0, g0, b0] = stops[j], [t1, r1, g1, b1] = stops[j + 1];
    const u = (t - t0) / (t1 - t0);
    lut[i * 3] = r0 + (r1 - r0) * u; lut[i * 3 + 1] = g0 + (g1 - g0) * u; lut[i * 3 + 2] = b0 + (b1 - b0) * u;
  }
  return lut;
})();
let wfRow = null;

function resizeCanvases() {
  for (const cv of [specCv, wfCv]) {
    const r = cv.getBoundingClientRect();
    const w = Math.max(100, Math.round(r.width * devicePixelRatio));
    const h = Math.max(50, Math.round(r.height * devicePixelRatio));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  }
}

function drawSpectrum(spec) {
  resizeCanvases();
  const W = specCv.width, H = specCv.height, g = specCv.getContext('2d');
  const db = spec.db, N = db.length, dpr = devicePixelRatio;
  const col = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    const a = Math.floor((x * N) / W), b = Math.max(a + 1, Math.floor(((x + 1) * N) / W));
    let m = -300;
    for (let k = a; k < b; k++) if (db[k] > m) m = db[k];
    col[x] = m;
  }
  floorS = floorS == null ? spec.floor : floorS * 0.9 + spec.floor * 0.1;
  const lo = floorS - 10, hi = lo + 70;
  const yOf = (v) => H - ((v - lo) / (hi - lo)) * H;

  g.fillStyle = '#121820';
  g.fillRect(0, 0, W, H);

  // grilă
  g.strokeStyle = '#263040'; g.lineWidth = 1;
  g.fillStyle = '#7f8b99'; g.font = `${11 * dpr}px Consolas, monospace`;
  for (let v = Math.ceil(lo / 10) * 10; v < hi; v += 10) {
    const y = Math.round(yOf(v)) + 0.5;
    g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
  }
  const span = spec.rate, f0 = spec.center - span / 2;
  const tick = span <= 1.2e6 ? 100000 : span <= 2.6e6 ? 200000 : 500000;
  for (let f = Math.ceil(f0 / tick) * tick; f < f0 + span; f += tick) {
    const x = Math.round(((f - f0) / span) * W) + 0.5;
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke();
    g.fillText((f / 1e6).toFixed(1), x + 3 * dpr, H - 4 * dpr);
  }

  // postul acordat
  const mf = isDab() ? DAB_FREQ[cfg.dabChannel] * 1e6 : cfg.freq;
  const xs = ((mf - f0) / span) * W, bw = ((isDab() ? 768000 : 100000) / span) * W;
  g.fillStyle = '#ffb43a22';
  g.fillRect(xs - bw, 0, 2 * bw, H);
  g.strokeStyle = '#ffb43a'; g.beginPath(); g.moveTo(Math.round(xs) + 0.5, 0); g.lineTo(Math.round(xs) + 0.5, H); g.stroke();

  // curba
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#3ad1ffaa'); grad.addColorStop(1, '#3ad1ff08');
  g.beginPath(); g.moveTo(0, H);
  for (let x = 0; x < W; x++) g.lineTo(x, yOf(col[x]));
  g.lineTo(W, H); g.closePath();
  g.fillStyle = grad; g.fill();
  g.beginPath();
  for (let x = 0; x < W; x++) x ? g.lineTo(x, yOf(col[x])) : g.moveTo(x, yOf(col[x]));
  g.strokeStyle = '#3ad1ff'; g.lineWidth = dpr; g.stroke();

  // waterfall
  const wg = wfCv.getContext('2d'), WW = wfCv.width, WH = wfCv.height;
  if (!wfRow || wfRow.width !== WW) wfRow = wg.createImageData(WW, 1);
  wg.drawImage(wfCv, 0, 0, WW, WH - 1, 0, 1, WW, WH - 1);
  const d = wfRow.data;
  for (let x = 0; x < WW; x++) {
    const v = col[Math.min(W - 1, Math.floor((x * W) / WW))];
    const i = Math.max(0, Math.min(255, Math.round(((v - lo) / (hi - lo)) * 255))) * 3;
    d[x * 4] = COLORMAP[i]; d[x * 4 + 1] = COLORMAP[i + 1]; d[x * 4 + 2] = COLORMAP[i + 2]; d[x * 4 + 3] = 255;
  }
  wg.putImageData(wfRow, 0, 0);
}

function updateMeter(spec) {
  if (isDab()) return; // în DAB+ indicatorul arată calitatea FIC
  const p = powAt(spec, cfg.freq, 60000);
  if (p == null) return;
  const snr = Math.max(0, p - spec.floor);
  $('meterBar').style.width = Math.min(100, (snr / 45) * 100) + '%';
  $('snrText').textContent = `SNR ${snr.toFixed(0)} dB`;
}

function freqFromCanvasX(cv, clientX) {
  if (!lastSpec) return null;
  const r = cv.getBoundingClientRect();
  return lastSpec.center + ((clientX - r.left) / r.width - 0.5) * lastSpec.rate;
}

// ---------------- worker ----------------
function onWorkerMsg(e) {
  const m = e.data;
  if (m.type === 'info') {
    if (m.dab) setStatus(T('{0} · DAB+ · {1} MS/s · audio {2} Hz', radio ? radio.info : '', (m.Fw / 1e6).toFixed(3), ctx.sampleRate), 'ok');
    else setStatus(T('{0} · {1} MS/s · demodulare la {2} kHz · audio {3} Hz', radio ? radio.info : '', (m.Fw / 1e6).toFixed(3), (m.Fm / 1e3).toFixed(1), ctx.sampleRate), 'ok');
    return;
  }
  if (m.type === 'dab') { onDabStatus(m); return; }
  if (m.type === 'error') { setStatus(m.msg === 'webcodecs' ? T('Browserul nu are decodorul audio necesar (WebCodecs).') : T('Eroare audio DAB+: {0}', m.msg), 'err'); return; }
  if (m.type !== 'spectrum') return;
  const center = seqCenter.get(m.seq);
  if (center == null) return;
  const spec = { db: m.db, rate: m.rate, center, seq: m.seq };
  spec.floor = specMedian(m.db);
  lastSpec = spec;
  $('stereoBadge').classList.toggle('on', !!m.stereo);
  if (m.rds && m.seq === tuneSeq) { rds = m.rds; updateRdsUI(); }
  drawSpectrum(spec);
  updateMeter(spec);
  const ready = specWaiters.filter((w) => w.seq === m.seq);
  specWaiters = specWaiters.filter((w) => w.seq !== m.seq);
  for (const w of ready) w.res(spec);
}

// ---------------- conectare ----------------
async function ensureAudio() {
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: 'playback' });
    await ctx.audioWorklet.addModule('audio-worklet.js');
    node = new AudioWorkletNode(ctx, 'fm-player', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
    gainNode = ctx.createGain();
    node.connect(gainNode).connect(ctx.destination);
  }
  if (ctx.state !== 'running') await ctx.resume();
  node.port.postMessage({ flush: true });
  applyVolume();
}

function currentGain() {
  if (kind === 'hackrf') return { ...splitGain(2 * cfg.hackrfGain), amp: cfg.hackrfAmp };
  if (kind === 'airspy') return cfg.airspyAuto ? null : cfg.airspyGain;
  return cfg.rtlAuto ? null : RTL_GAINS[cfg.rtlGainIdx];
}

// Pornește workerul potrivit modului (FM sau DAB+) și îl leagă de ieșirea audio.
function startWorker() {
  if (worker) worker.terminate();
  worker = new Worker(isDab() ? 'dab-worker.js' : 'dsp-worker.js');
  worker.onmessage = onWorkerMsg;
  worker.onerror = (e) => setStatus(T('Eroare DSP: {0}', e.message), 'err');
  const ch = new MessageChannel();
  node.port.postMessage({ port: ch.port2, flush: true, target: isDab() ? 0.6 : 0.25 }, [ch.port2]);
  worker.postMessage({ type: 'audioPort', port: ch.port1 }, [ch.port1]);
  worker.postMessage({ type: 'config', kind, inRate: inRateCur, audioRate: ctx.sampleRate, shift: OFFSET[kind], settings: dspSettings() });
  lastSpec = null; dab = null;
}

// ---------------- DAB+ ----------------
function onDabStatus(m) {
  dab = m;
  // lista de posturi a ansamblului curent intră în lista salvată (o actualizăm doar cu etichete complete)
  if (m.sync === 'locked' && m.services.length) {
    let changed = false;
    for (const s of m.services) {
      if (!s.label || !(s.dabPlus || s.mp2)) continue;
      const ex = cfg.dabList.find((q) => q.ch === cfg.dabChannel && q.sid === s.sid);
      const rec = { ch: cfg.dabChannel, sid: s.sid, label: s.label, ens: m.ensemble, br: s.bitrate, plus: s.dabPlus };
      if (!ex) { cfg.dabList.push(rec); changed = true; }
      else if (ex.label !== rec.label || ex.ens !== rec.ens || ex.br !== rec.br) { Object.assign(ex, rec); changed = true; }
    }
    if (changed) { saveCfg(); if (isDab()) renderPresets(); }
  }
  // alegerea serviciului
  if (worker && !dabScan && m.sync === 'locked') {
    const playable = m.services.filter((s) => s.dabPlus && s.bitrate);
    let want = dabWantSid != null ? playable.find((s) => s.sid === dabWantSid) : null;
    if (!want && dabWantSid == null && m.selected == null) want = playable.find((s) => s.sid === cfg.dabSid) || playable.find((s) => s.label) || null;
    if (want && m.selected !== want.sid) {
      worker.postMessage({ type: 'select', sid: want.sid });
      cfg.dabSid = want.sid; dabWantSid = null; saveCfg();
      renderPresets();
    }
    if (dabWantSid != null) {
      const s = m.services.find((q) => q.sid === dabWantSid);
      if (s && s.mp2) { setStatus(T('{0} folosește DAB clasic (MP2), care nu e suportat încă. Doar DAB+.', s.label), 'err'); dabWantSid = null; }
    }
  }
  updateDabUI();
}

function selectDab(ch, sid) {
  const rec = cfg.dabList.find((q) => q.ch === ch && q.sid === sid);
  if (rec && !rec.plus) { setStatus(T('{0} folosește DAB clasic (MP2), care nu e suportat încă. Doar DAB+.', rec.label), 'err'); return; }
  cfg.dabSid = sid;
  saveCfg();
  if (ch !== cfg.dabChannel) {
    cfg.dabChannel = ch;
    $('dabChannel').value = ch;
    dabWantSid = sid;
    updateFreqDisplay();
    tuneHardware();
  } else if (worker && isDab()) {
    dabWantSid = sid;
    worker.postMessage({ type: 'select', sid });
    dabWantSid = null;
  }
  renderPresets();
}

function stepDabChannel(dir) {
  const i = DAB_CHANNELS.findIndex(([c]) => c === cfg.dabChannel);
  const n = DAB_CHANNELS[(i + dir + DAB_CHANNELS.length) % DAB_CHANNELS.length][0];
  cfg.dabChannel = n; $('dabChannel').value = n; dabWantSid = null; cfg.dabSid = null;
  saveCfg(); updateFreqDisplay(); renderPresets(); tuneHardware();
}

function stepDabService(dir) {
  const list = [...cfg.dabList].filter((s) => s.plus).sort((a, b) => (a.label || '').localeCompare(b.label || '') || a.ch.localeCompare(b.ch));
  if (!list.length) return;
  let i = list.findIndex((s) => s.ch === cfg.dabChannel && s.sid === cfg.dabSid);
  i = i < 0 ? 0 : (i + dir + list.length) % list.length;
  selectDab(list[i].ch, list[i].sid);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function scanDab() {
  if (!radio) { setStatus(T('Conectează întâi un dispozitiv.'), 'err'); return; }
  if (dabScan) { dabScan.cancel = true; return; }
  const st = (dabScan = { cancel: false });
  const back = { ch: cfg.dabChannel, sid: cfg.dabSid };
  $('dabScan').classList.add('active');
  applyVolume();
  let found = 0;
  try {
    for (let i = 0; i < DAB_CHANNELS.length && !st.cancel; i++) {
      const ch = DAB_CHANNELS[i][0];
      setStatus(T('Scanez {0} ({1}/{2})… posturi găsite: {3}', ch, i + 1, DAB_CHANNELS.length, found));
      cfg.dabChannel = ch; $('dabChannel').value = ch; updateFreqDisplay();
      await tuneHardware();
      // până la 1,5 s pentru sincronizare, apoi până la 5 s pentru etichetele posturilor
      let t = 0;
      while (t < 1500 && !st.cancel && !(dab && dab.sync === 'locked')) { await sleep(100); t += 100; }
      if (!(dab && dab.sync === 'locked')) continue;
      let stable = 0, lastN = -1;
      for (t = 0; t < 5000 && !st.cancel; t += 250) {
        await sleep(250);
        const labeled = dab ? dab.services.filter((s) => s.label).length : 0;
        if (dab && labeled && labeled === dab.services.length && labeled === lastN) { if (++stable >= 4) break; } else stable = 0;
        lastN = labeled;
      }
      found = cfg.dabList.length;
    }
  } finally {
    dabScan = null;
    $('dabScan').classList.remove('active');
    applyVolume();
    setStatus(st.cancel ? T('Scanare oprită.') : T('Scanare terminată: {0} posturi DAB în listă.', cfg.dabList.length), st.cancel ? '' : 'ok');
    // revenim la postul de dinainte (sau la primul găsit)
    const first = cfg.dabList.find((s) => s.plus);
    const target = cfg.dabList.find((s) => s.ch === back.ch && s.sid === back.sid) || first;
    if (target) selectDab(target.ch, target.sid);
    else { cfg.dabChannel = back.ch; $('dabChannel').value = back.ch; updateFreqDisplay(); tuneHardware(); }
  }
}

function setMode(mode) {
  if (mode === cfg.mode) return;
  if (seekState) seekState.cancel = true;
  if (dabScan) dabScan.cancel = true;
  cfg.mode = mode;
  saveCfg();
  applyMode();
  if (radio) { startWorker(); tuneHardware(true); }
}

function applyMode() {
  document.body.classList.toggle('mode-dab', isDab());
  document.body.classList.toggle('mode-fm', !isDab());
  for (const b of document.querySelectorAll('.mode-btn')) b.classList.toggle('active', b.dataset.mode === cfg.mode);
  $('presetsTitle').textContent = T(isDab() ? 'Posturi DAB+' : 'Posturi salvate');
  $('rdsBadge').textContent = isDab() ? 'DAB+' : 'RDS';
  $('stereoBadge').classList.remove('on');
  if (!isDab()) $('snrText').textContent = '— dB';
  renderPresets();
  updateFreqDisplay();
}

// Test fără dispozitiv (doar pe localhost): ?dabtest=URL redă o înregistrare IQ u8 la 2,048 MS/s în timp real.
const TEST_FILE = ['localhost', '127.0.0.1'].includes(location.hostname) ? new URLSearchParams(location.search).get('dabtest') : null;
async function connectTestFile(url) {
  await disconnect();
  await ensureAudio();
  kind = 'rtl';
  document.body.classList.remove('kind-airspy'); document.body.classList.add('kind-rtl');
  setStatus(T('Se încarcă înregistrarea de test…'));
  const data = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let pos = 0, timer = 0;
  radio = {
    info: T('Înregistrare de test (11D, Bayern)'), dev: {}, step: '',
    setFrequency: async () => ({ locked: true }), setGain: async () => {}, setPpm: async () => {},
    async close() { clearInterval(timer); },
    async startStream(cb) {
      timer = setInterval(() => {
        for (let k = 0; k < 2; k++) { cb(data.slice(pos, pos + 65536).buffer); pos += 65536; if (pos + 65536 > data.length) pos = 0; }
      }, 32);
    },
  };
  inRateCur = 2048000;
  startWorker();
  hwFreq = null;
  await tuneHardware(true);
  const r = radio;
  await radio.startStream((buf) => { if (worker && radio === r) worker.postMessage({ type: 'data', buf }, [buf]); });
  $('devInfo').textContent = radio.info;
  $('btnStop').disabled = false;
}

// ID-ul USB (VID:PID, hex) introdus manual pentru un HackRF care nu apare în listă (de ex. un model nou)
const USB_ID_RE = /^\s*([0-9a-f]{4}):([0-9a-f]{4})\s*$/i;
function hackrfFilters() {
  const f = [...HackRf.filters];
  const m = USB_ID_RE.exec(cfg.hackrfUsbId || '');
  if (m) f.push({ vendorId: parseInt(m[1], 16), productId: parseInt(m[2], 16) });
  return f;
}

async function connect(which) {
  if (TEST_FILE) { connectTestFile(TEST_FILE); return; }
  if (!navigator.usb) { setStatus(T('WebUSB nu este disponibil în acest browser.'), 'err'); return; }
  await disconnect();
  const Drv = which === 'rtl' ? RtlSdr : which === 'hackrf' ? HackRf : Airspy;
  const filters = which === 'hackrf' ? hackrfFilters() : Drv.filters;
  const match = (d) => filters.some((f) => f.vendorId === d.vendorId && (f.productId == null || f.productId === d.productId))
    && !(Drv.exclude || []).includes(d.productId);
  let device;
  try {
    const known = (await navigator.usb.getDevices()).filter(match);
    // Fereastra proprie a extensiei (fără bară de adrese) nu poate afișa alegerea dispozitivului USB:
    // prima autorizare se face într-un tab, apoi playerul merge și în fereastra proprie.
    if (!known.length && IS_EXT && chrome.windows && chrome.tabs) {
      const w = await chrome.windows.getCurrent().catch(() => null);
      if (w && w.type === 'popup') {
        await chrome.tabs.create({ url: chrome.runtime.getURL(`player.html?authorize=${which}`) });
        window.close();
        return;
      }
    }
    await ensureAudio();
    device = known[0] || (await navigator.usb.requestDevice({ filters }));
    if ((Drv.exclude || []).includes(device.productId)) throw new Error(T('Acesta nu este un HackRF (ID USB {0}). Folosește butonul potrivit.', `${device.vendorId.toString(16)}:${device.productId.toString(16)}`));
  } catch (e) {
    setStatus(e.name === 'NotFoundError' ? T('Niciun dispozitiv selectat.') : explain(e), e.name === 'NotFoundError' ? '' : 'err');
    // HackRF negăsit: la prima încercare cerem ID-ul USB (VID:PID), pentru modele pe care playerul nu le cunoaște încă
    // (întrebarea revine la fiecare încercare eșuată, până când se introduce un ID)
    if (which === 'hackrf' && e.name === 'NotFoundError' && !cfg.hackrfUsbId) {
      const v = prompt(T('Nu a fost ales niciun HackRF. Dacă ai un model care nu apare în listă (de ex. HackRF Pro), introdu ID-ul lui USB (VID:PID, ex. 1d50:6089). Îl găsești în Manager dispozitive → proprietățile HackRF-ului → Detalii → ID-uri hardware (USB\\VID_xxxx&PID_xxxx). Lasă gol ca să renunți; te voi întreba din nou la următoarea încercare, până introduci un ID (îl poți scrie și în câmpul „ID USB HackRF”).'), '');
      if (v && USB_ID_RE.test(v)) {
        cfg.hackrfUsbId = v.trim().toLowerCase(); saveCfg();
        $('hackrfId').value = cfg.hackrfUsbId;
        setStatus(T('ID USB salvat ({0}). Apasă din nou „{1}”.', cfg.hackrfUsbId, $('btnHackrf').textContent), 'ok');
      } else if (v) setStatus(T('ID USB invalid. Format: patru cifre hex, două puncte, patru cifre hex (de ex. 1d50:6089).'), 'err');
    }
    return;
  }

  try {
    setStatus(T('Se inițializează dispozitivul…'));
    kind = which;
    document.body.classList.remove('kind-rtl', 'kind-airspy', 'kind-hackrf');
    document.body.classList.add('kind-' + which);
    radio = new Drv(device);
    await radio.open();
    const { inRate } = await radio.configure();

    inRateCur = inRate;
    startWorker();

    if (kind === 'rtl' && cfg.ppm) await radio.setPpm(cfg.ppm);
    await radio.setGain(currentGain());
    hwFreq = null;
    await tuneHardware(true);

    const r = radio;
    await radio.startStream(
      (buf) => { if (worker && radio === r) worker.postMessage({ type: 'data', buf }, [buf]); },
      (err) => { if (radio === r) { setStatus(T('Flux USB întrerupt: {0}', explain(err)), 'err'); disconnect(false); } },
    );
    $('devInfo').textContent = radio.info;
    if (radio.warning) setTimeout(() => setStatus(T('Atenție: {0}', radio.warning), 'err'), 1500);
    $('btnStop').disabled = false;
    $('btnRtl').classList.toggle('active', kind === 'rtl');
    $('btnAirspy').classList.toggle('active', kind === 'airspy');
    $('btnHackrf').classList.toggle('active', kind === 'hackrf');
    updateGainUI();
  } catch (e) {
    console.error(e);
    const msg = explain(e);
    const text = radio && radio.step
      ? T('Eroare [pas: {0}; dispozitiv: {1}]: {2}', radio.step, `${radio.dev.manufacturerName || '?'} / ${radio.dev.productName || '?'}`, msg)
      : T('Eroare: {0}', msg);
    await disconnect(false);
    setStatus(text, 'err');
  }
}

async function disconnect(resetStatus = true) {
  const r = radio;
  radio = null;
  if (seekState) seekState.cancel = true;
  if (worker) { worker.terminate(); worker = null; }
  if (r) await r.close();
  if (node) node.port.postMessage({ flush: true });
  hwFreq = null; lastSpec = null; rds = null; dab = null;
  updateRdsUI();
  $('btnStop').disabled = true;
  $('btnRtl').classList.remove('active');
  $('btnAirspy').classList.remove('active');
  $('btnHackrf').classList.remove('active');
  $('devInfo').textContent = T('Nicio sursă conectată');
  $('stereoBadge').classList.remove('on');
  $('meterBar').style.width = '0';
  $('snrText').textContent = '— dB';
  if (resetStatus) setStatus(T('Oprit.'));
}

// ---------------- evenimente ----------------
function bindUI() {
  $('btnRtl').onclick = () => connect('rtl');
  $('btnAirspy').onclick = () => connect('airspy');
  $('btnHackrf').onclick = () => connect('hackrf');
  $('btnStop').onclick = () => disconnect();
  $('btnCast').onclick = showCastHelp;
  $('castClose').onclick = () => $('castDlg').close();

  $('stepUp').onclick = () => (isDab() ? stepDabChannel(1) : setFreq(cfg.freq + cfg.step, { snap: true }));
  $('stepDown').onclick = () => (isDab() ? stepDabChannel(-1) : setFreq(cfg.freq - cfg.step, { snap: true }));
  $('seekUp').onclick = () => (isDab() ? stepDabService(1) : seek(1));
  $('seekDown').onclick = () => (isDab() ? stepDabService(-1) : seek(-1));

  const fi = $('freqInput');
  fi.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      let v = parseFloat(fi.value.replace(',', '.'));
      if (v < 2000) v *= 1e6; else if (v < 2e6) v *= 1e3;
      fi.blur();
      setFreq(v);
    } else if (e.key === 'Escape') { fi.blur(); updateFreqDisplay(); }
  });
  fi.addEventListener('blur', updateFreqDisplay);
  fi.addEventListener('focus', () => fi.select());
  fi.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (isDab()) stepDabChannel(e.deltaY < 0 ? 1 : -1);
    else setFreq(cfg.freq + (e.deltaY < 0 ? 1 : -1) * cfg.step, { snap: true });
  }, { passive: false });

  for (const b of document.querySelectorAll('.mode-btn')) b.onclick = () => setMode(b.dataset.mode);
  const dsel = $('dabChannel');
  for (const [c, f] of DAB_CHANNELS) { const o = document.createElement('option'); o.value = c; o.textContent = `${c} · ${f.toFixed(3)} MHz`; dsel.append(o); }
  dsel.value = cfg.dabChannel;
  dsel.onchange = () => { cfg.dabChannel = dsel.value; cfg.dabSid = null; dabWantSid = null; saveCfg(); updateFreqDisplay(); renderPresets(); tuneHardware(); };
  $('dabScan').onclick = scanDab;

  $('volume').value = cfg.volume;
  $('volume').oninput = (e) => { cfg.volume = +e.target.value; cfg.muted = false; applyVolume(); saveCfg(); };
  $('muteBtn').onclick = (e) => { e.preventDefault(); cfg.muted = !cfg.muted; applyVolume(); saveCfg(); };
  wheelSlider($('volumeRow'), $('volume'), (e) => (e.shiftKey ? 0.01 : 0.05));
  wheelSlider($('gainRow'), $('gain'), () => 1);
  applyVolume();

  $('gain').oninput = (e) => {
    if (kind === 'hackrf') cfg.hackrfGain = +e.target.value;
    else if (kind === 'airspy') cfg.airspyGain = +e.target.value; else cfg.rtlGainIdx = +e.target.value;
    updateGainUI(); saveCfg();
    if (radio) radio.setGain(currentGain()).catch((err) => setStatus(explain(err), 'err'));
  };
  $('hackrfId').value = cfg.hackrfUsbId || '';
  $('hackrfId').onchange = (e) => {
    const v = e.target.value.trim();
    if (v && !USB_ID_RE.test(v)) { setStatus(T('ID USB invalid. Format: patru cifre hex, două puncte, patru cifre hex (de ex. 1d50:6089).'), 'err'); return; }
    cfg.hackrfUsbId = v.toLowerCase(); saveCfg();
    setStatus(v ? T('ID USB salvat ({0}).', cfg.hackrfUsbId) : T('ID USB personalizat șters.'), 'ok');
  };
  $('hackrfAmp').onchange = (e) => {
    cfg.hackrfAmp = e.target.checked; updateGainUI(); saveCfg();
    if (radio) radio.setGain(currentGain()).catch((err) => setStatus(explain(err), 'err'));
  };
  $('gainAuto').onchange = (e) => {
    if (kind === 'airspy') cfg.airspyAuto = e.target.checked; else cfg.rtlAuto = e.target.checked;
    updateGainUI(); saveCfg();
    if (radio) radio.setGain(currentGain()).catch((err) => setStatus(explain(err), 'err'));
  };

  const pushSettings = () => { saveCfg(); if (worker) worker.postMessage({ type: 'settings', settings: dspSettings() }); };
  $('stereo').checked = cfg.stereo;
  $('stereo').onchange = (e) => { cfg.stereo = e.target.checked; pushSettings(); };
  $('deemph').value = String(cfg.deemph);
  $('deemph').onchange = (e) => { cfg.deemph = +e.target.value; pushSettings(); };
  $('invert').checked = cfg.invert;
  $('invert').onchange = (e) => { cfg.invert = e.target.checked; pushSettings(); };
  $('step').value = String(cfg.step);
  $('step').onchange = (e) => { cfg.step = +e.target.value; saveCfg(); };
  $('band').value = cfg.band;
  $('band').onchange = (e) => {
    cfg.band = e.target.value; saveCfg();
    const [lo, hi] = BANDS[cfg.band];
    if (cfg.freq < lo || cfg.freq > hi) setFreq(lo + 0.5e6);
  };
  $('ppm').value = cfg.ppm;
  $('ppm').onchange = async (e) => {
    cfg.ppm = Math.max(-200, Math.min(200, Math.round(+e.target.value || 0)));
    e.target.value = cfg.ppm; saveCfg();
    if (radio && kind === 'rtl') { await radio.setPpm(cfg.ppm); tuneHardware(true); }
  };

  $('lang').value = cfg.lang;
  $('lang').onchange = (e) => {
    cfg.lang = e.target.value; saveCfg();
    applyLanguage();
    setStatus(cfg.lang === 'auto' ? T('Automat') : e.target.selectedOptions[0].textContent);
  };

  $('openInTab').checked = cfg.openInTab;
  $('openInTab').onchange = (e) => { cfg.openInTab = e.target.checked; saveCfg(); };

  // ține minte dimensiunea/poziția ferestrei proprii (folosite de background.js)
  if (IS_EXT && chrome.windows) {
    chrome.windows.getCurrent().then((w) => {
      if (w.type !== 'popup') return;
      const remember = () => {
        cfg.win = { left: window.screenX, top: window.screenY, width: window.outerWidth, height: window.outerHeight };
        saveCfg();
      };
      let t = 0;
      window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(remember, 500); });
      setInterval(() => { if (!cfg.win || cfg.win.left !== window.screenX || cfg.win.top !== window.screenY) remember(); }, 3000);
    }).catch(() => {});
  }

  $('exportPresets').onclick = exportPresets;
  $('importPresets').onclick = () => $('importFile').click();
  $('importFile').onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) importPresets(await file.text());
  };

  $('savePreset').onclick = () => {
    const existing = cfg.presets.find((p) => Math.abs(p.f - cfg.freq) < 1000);
    const name = prompt(T('Nume pentru {0} MHz (opțional):', fmtMHz(cfg.freq)),
      (existing && existing.name) || (rds && rds.ps ? rds.ps.trim() : ''));
    if (name === null) return;
    if (existing) existing.name = name.trim();
    else cfg.presets.push({ f: cfg.freq, name: name.trim() });
    saveCfg(); renderPresets();
  };

  for (const cv of [specCv, wfCv]) {
    cv.addEventListener('click', (e) => {
      if (isDab()) return;
      const f = freqFromCanvasX(cv, e.clientX);
      if (f != null) setFreq(f, { snap: true });
    });
    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      setFreq(cfg.freq + (e.deltaY < 0 ? 1 : -1) * cfg.step, { snap: true });
    }, { passive: false });
  }

  document.addEventListener('keydown', (e) => {
    const t = e.target;
    if (t && (t.tagName === 'INPUT' && t.type !== 'range' && t.type !== 'checkbox' || t.tagName === 'SELECT')) return;
    if (isDab() && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      e.preventDefault();
      const dir = e.key === 'ArrowRight' ? 1 : -1;
      if (e.shiftKey) stepDabService(dir); else stepDabChannel(dir);
      return;
    }
    if (e.key === 'ArrowRight') { e.preventDefault(); e.shiftKey ? seek(1) : setFreq(cfg.freq + cfg.step, { snap: true }); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); e.shiftKey ? seek(-1) : setFreq(cfg.freq - cfg.step, { snap: true }); }
    else if (e.key === 'm' || e.key === 'M') { cfg.muted = !cfg.muted; applyVolume(); saveCfg(); }
  });

  if (navigator.usb) {
    navigator.usb.addEventListener('disconnect', (e) => {
      if (radio && e.device === radio.dev) { disconnect(false); setStatus(T('Dispozitivul a fost deconectat.'), 'err'); }
    });
  }
  window.addEventListener('resize', resizeCanvases);
  window.addEventListener('beforeunload', () => { if (radio) radio.close(); });
}

// Aplică limba aleasă: textele statice din pagină plus părțile generate din cod.
function applyLanguage() {
  setLang(resolveLang(cfg.lang));
  translateDom();
  applyMode();
  renderPresets();
  updateGainUI();
  applyVolume();
  updateRdsUI();
  if (!radio) $('devInfo').textContent = T('Nicio sursă conectată');
}

// ---------------- mod demo (capturi de ecran) ----------------
function demoConfig() {
  const q = new URLSearchParams(location.search);
  cfg.lang = q.get('lang') || 'auto';
  cfg.freq = 98.6e6;
  cfg.presets = [
    { f: 88.9e6, name: 'Radio Aurora' }, { f: 91.4e6, name: 'Delta FM' }, { f: 94.2e6, name: 'Nova Jazz' },
    { f: 96.7e6, name: 'Orion FM' }, { f: 98.6e6, name: 'Vega Radio' }, { f: 101.3e6, name: 'Lumina FM' },
    { f: 103.8e6, name: 'Info Radio 24' }, { f: 106.5e6, name: 'Radio Pixel' },
  ];
  // DAB+: ansambluri și posturi fictive
  cfg.mode = q.get('mode') === 'dab' ? 'dab' : 'fm';
  cfg.dabChannel = '12C';
  cfg.dabSid = 0xd1e5;
  const s12 = (sid, label, br) => ({ ch: '12C', sid, label, ens: 'Demo Mux 1', br, plus: true });
  const s11 = (sid, label, br, plus = true) => ({ ch: '11B', sid, label, ens: 'Demo Mux 2', br, plus });
  cfg.dabList = [
    s12(0xd1a1, 'Radio Aurora', 96), s12(0xd1b2, 'Delta FM', 80), s12(0xd1c3, 'Nova Jazz', 64),
    s12(0xd1d4, 'Orion News', 48), s12(0xd1e5, 'Vega Radio', 128),
    s11(0xd2a1, 'Lumina FM', 96), s11(0xd2b2, 'Info Radio 24', 64), s11(0xd2c3, 'Radio Pixel', 72),
    s11(0xd2d4, 'Classic Demo', 128, false),
  ];
}

function startDemo() {
  kind = 'rtl';
  document.body.classList.add('kind-rtl');
  const info = 'RTL-SDR Blog V4 · R828D';
  $('devInfo').textContent = info;
  $('btnStop').disabled = false;
  $('btnRtl').classList.add('active');
  const dabMode = isDab();
  const rate = 2048000, N = 2048, center = dabMode ? DAB_FREQ[cfg.dabChannel] * 1e6 : cfg.freq + OFFSET.rtl;
  tuneSeq = 1;
  seqCenter.set(1, center);
  const peaks = [[cfg.freq, 44], [cfg.freq + 400000, 30], [cfg.freq + 900000, 24], [cfg.freq - 600000, 20]];
  if (dabMode) {
    const services = cfg.dabList.filter((x) => x.ch === cfg.dabChannel)
      .map((x) => ({ sid: x.sid, label: x.label, dabPlus: x.plus, mp2: !x.plus, bitrate: x.br }));
    onWorkerMsg({ data: { type: 'dab', sync: 'locked', quality: 0.9, fic: 1, ensemble: 'Demo Mux 1', eid: 0xd100, services,
      selected: cfg.dabSid, playing: true, stats: { aus: 1, fmt: { dac: 1, sbr: 1, stereo: 1, ps: 0 } } } });
  }
  const rt = T('Acum: Artist Demo – Melodie Demo');
  let t = 0;
  const ripple = Float32Array.from({ length: N }, (_, k) => 2.2 * Math.sin(k / 23) + 1.6 * Math.sin(k / 7.3 + 1) + (Math.random() - 0.5) * 2);
  const frame = () => {
    t++;
    const db = new Float32Array(N);
    for (let k = 0; k < N; k++) {
      const f = center + ((k - N / 2) * rate) / N;
      let v = -78 + Math.random() * 3.5;
      if (dabMode) {
        // bloc OFDM DAB de 1,536 MHz: plat, cu margini abrupte și ondulații mici
        const d = Math.abs(f - center);
        const edge = 1 / (1 + Math.exp((d - 770000) / 9000));
        db[k] = v + edge * (36 + ripple[k] + (Math.random() - 0.5) * 4);
        continue;
      }
      for (const [fc, a] of peaks) {
        const d = (f - fc) / 85000;
        const mod = 1 + 0.08 * Math.sin(t * 0.07 + fc / 1e5) + 0.05 * (Math.random() - 0.5);
        v = Math.max(v, -78 + a * mod * Math.exp(-Math.pow(Math.abs(d), 3)) + Math.random() * 2);
      }
      db[k] = v;
    }
    onWorkerMsg({ data: { type: 'spectrum', db, rate, seq: 1, stereo: true,
      rds: dabMode ? undefined : { synced: true, pi: 0xC0DE, ps: 'VEGA FM ', rt, pty: 10, tp: true, ta: false, ct: '28.11.2026 18:30' } } });
  };
  // textul de stare întâi: schimbarea lui poate redimensiona canvas-ul, iar asta ar șterge waterfall-ul
  if (dabMode) setStatus(T('{0} · DAB+ · {1} MS/s · audio {2} Hz', info, '2.048', 48000), 'ok');
  else setStatus(T('{0} · {1} MS/s · demodulare la {2} kHz · audio {3} Hz', info, '2.048', '256.0', 48000), 'ok');
  const fill = () => { resizeCanvases(); for (let i = 0; i < 500; i++) frame(); };
  fill();
  if (new URLSearchParams(location.search).has('static')) {
    // pentru capturi headless: spectrul și waterfall-ul devin imagini fixe
    for (const cv of [specCv, wfCv]) {
      const img = new Image();
      img.src = cv.toDataURL();
      img.id = cv.id;
      img.style.cssText = 'display:block;width:100%;';
      img.style.height = cv.getBoundingClientRect().height + 'px';
      cv.replaceWith(img);
    }
    return;
  }
  let w = wfCv.width, h = wfCv.height;
  setInterval(() => {
    if (wfCv.width !== w || wfCv.height !== h) { fill(); w = wfCv.width; h = wfCv.height; } else frame();
  }, 60);
}

(async function main() {
  if (DEMO) demoConfig(); else await loadCfg();
  if (TEST_FILE) { cfg.mode = 'dab'; cfg.dabChannel = '11D'; } // testul DAB+ local pornește direct pe DAB+
  setLang(resolveLang(cfg.lang));
  translateDom();
  kind = 'rtl';
  document.body.classList.add('kind-rtl');
  bindUI();
  applyMode();
  updateGainUI();
  renderPresets();
  updateFreqDisplay();
  resizeCanvases();
  kind = null;
  window.__sdrDebug = { onWorkerMsg, seqCenter, state: () => ({ dab, mode: cfg.mode, hwFreq, tuneSeq }) }; // pentru depanare din consolă
  $('appVersion').textContent = APP_VERSION;
  document.title = `SDR Radio Player ${APP_VERSION}`;
  if (IS_EXT) document.body.classList.add('is-ext');
  else if ('serviceWorker' in navigator) {
    // Când se instalează o versiune nouă a aplicației: reîncarcă (sau anunță, dacă un dispozitiv e conectat).
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController) return;
      if (radio) setStatus(T('Este disponibilă o versiune nouă a aplicației — oprește și reîncarcă pagina (F5).'), 'ok');
      else location.reload();
    });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
      .then((reg) => reg.update())
      .catch(() => {});
  }
  if (TEST_FILE) {
    $('btnRtl').classList.add('pulse');
    $('btnRtl').addEventListener('click', () => $('btnRtl').classList.remove('pulse'), { once: true });
    setStatus(T('Test DAB+ local: apasă „{0}” ca să redai înregistrarea de test (fără dispozitiv). „{1}” o oprește.', $('btnRtl').textContent, $('btnStop').textContent), 'ok');
  }
  const auth = new URLSearchParams(location.search).get('authorize');
  if (auth === 'rtl' || auth === 'airspy' || auth === 'hackrf') {
    const btn = $({ rtl: 'btnRtl', airspy: 'btnAirspy', hackrf: 'btnHackrf' }[auth]);
    btn.classList.add('pulse');
    btn.addEventListener('click', () => btn.classList.remove('pulse'), { once: true });
    setStatus(T('Apasă „{0}” și alege dispozitivul din lista afișată de Chrome. Permisiunea se dă o singură dată; după aceea playerul merge și în fereastra proprie.', btn.textContent), 'ok');
  }
  if (!navigator.usb) setStatus(T('Acest browser nu suportă WebUSB. Folosește Google Chrome sau Edge pe desktop.'), 'err');
  if (DEMO) startDemo();
})();
