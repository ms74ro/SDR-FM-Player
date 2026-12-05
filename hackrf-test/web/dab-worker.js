// SDR Radio Player – Copyright (c) 2026 ms74ro – licență MIT (vezi LICENSE)
//
// Receptor DAB+ (ETSI EN 300 401, modul I) scris de la zero în JavaScript:
// sincronizare OFDM -> FFT -> DQPSK -> dezintercalare în frecvență -> FIC (Viterbi, CRC, FIG)
// -> MSC (dezintercalare în timp, Viterbi, dispersie) -> superframe DAB+ (firecode, Reed-Solomon)
// -> unități AAC decodate cu WebCodecs (AudioDecoder) -> audio către AudioWorklet.
'use strict';

const host = typeof __DAB_TEST_HOST__ !== 'undefined' ? __DAB_TEST_HOST__ : self; // eslint-disable-line no-undef
const TWO_PI = Math.PI * 2;

// ---------------- parametri modul I ----------------
const FS = 2048000, TU = 2048, TG = 504, TS = TU + TG, TNULL = 2656, NSYM = 76, TF = TNULL + NSYM * TS; // 196608
const K = 1536, BITS_SYM = 2 * K;
const FFT_BACKOFF = 24; // fereastra FFT începe puțin înainte de sfârșitul intervalului de gardă

// tabel de intercalare în frecvență: purtătoarea pe care stă elementul n
const FREQ_MAP = (() => {
  const out = new Int16Array(K);
  let p = 0, n = 0;
  for (let i = 0; i < TU; i++) {
    if (i > 0) p = (13 * p + 511) % TU;
    if (p >= 256 && p <= 1792 && p !== 1024) out[n++] = p - 1024;
  }
  return out;
})();
const BIN = (k) => (k + TU) % TU;
const FREQ_BINS = Int16Array.from(FREQ_MAP, BIN);

// ---------------- FFT 2048 ----------------
const fRev = new Uint16Array(TU), fCos = new Float64Array(TU / 2), fSin = new Float64Array(TU / 2);
(() => {
  for (let i = 0; i < TU; i++) { let r = 0; for (let b = 0; b < 11; b++) if (i & (1 << b)) r |= 1 << (10 - b); fRev[i] = r; }
  for (let k = 0; k < TU / 2; k++) { fCos[k] = Math.cos((TWO_PI * k) / TU); fSin[k] = -Math.sin((TWO_PI * k) / TU); }
})();
function fft(re, im) {
  for (let i = 0; i < TU; i++) { const j = fRev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let size = 2; size <= TU; size <<= 1) {
    const half = size >> 1, step = TU / size;
    for (let i = 0; i < TU; i += size) {
      for (let j = 0, k = 0; j < half; j++, k += step) {
        const l = i + j, r = l + half;
        const tr = re[r] * fCos[k] - im[r] * fSin[k], ti = re[r] * fSin[k] + im[r] * fCos[k];
        re[r] = re[l] - tr; im[r] = im[l] - ti; re[l] += tr; im[l] += ti;
      }
    }
  }
}

// ---------------- cod convoluțional (K=7, 133/171/145/133) + Viterbi ----------------
const G = [0o133, 0o171, 0o145, 0o133];
const parity = (x) => { x ^= x >> 4; x ^= x >> 2; x ^= x >> 1; return x & 1; };
const ENC_OUT = new Uint8Array(128); // (stare<<1 | bit) -> 4 biți de ieșire
for (let s = 0; s < 64; s++) for (let u = 0; u < 2; u++) {
  const reg = (u << 6) | s;
  let o = 0;
  for (let j = 0; j < 4; j++) o |= parity(reg & G[j]) << (3 - j);
  ENC_OUT[(s << 1) | u] = o;
}

let vitDec = new Uint8Array(64 * 4096);
const vitPm = new Float64Array(64), vitNpm = new Float64Array(64), vitBm = new Float64Array(16);
// soft: valori >0 = bit 0, <0 = bit 1, 0 = șters. Întoarce nbits biți decodați (inclusiv coada).
function viterbi(soft, nbits) {
  if (vitDec.length < nbits * 64) vitDec = new Uint8Array(nbits * 64 * 2);
  const dec = vitDec, pm = vitPm, npm = vitNpm, bm = vitBm;
  pm.fill(-1e12); pm[0] = 0;
  for (let t = 0; t < nbits; t++) {
    const s0 = soft[4 * t], s1 = soft[4 * t + 1], s2 = soft[4 * t + 2], s3 = soft[4 * t + 3];
    for (let o = 0; o < 16; o++) {
      bm[o] = (o & 8 ? -s0 : s0) + (o & 4 ? -s1 : s1) + (o & 2 ? -s2 : s2) + (o & 1 ? -s3 : s3);
    }
    const base = t * 64;
    for (let ns = 0; ns < 64; ns++) {
      const u = ns >> 5, a = (ns & 31) << 1, b = a | 1;
      const m0 = pm[a] + bm[ENC_OUT[(a << 1) | u]];
      const m1 = pm[b] + bm[ENC_OUT[(b << 1) | u]];
      if (m1 > m0) { npm[ns] = m1; dec[base + ns] = 1; } else { npm[ns] = m0; dec[base + ns] = 0; }
    }
    pm.set(npm);
  }
  const out = new Uint8Array(nbits);
  let s = 0; // coada de zerouri readuce codorul în starea 0
  for (let t = nbits - 1; t >= 0; t--) {
    out[t] = s >> 5;
    s = ((s & 31) << 1) | dec[t * 64 + s];
  }
  return out;
}

// vectori de perforare PI 1..24 și vectorul de coadă
function piVector(pi) {
  const v = new Uint8Array(32);
  for (let g = 0; g < 8; g++) v[g * 4] = 1;
  const order = [0, 4, 2, 6, 1, 5, 3, 7];
  for (let i = 0; i < pi; i++) v[order[i % 8] * 4 + 1 + Math.floor(i / 8)] = 1;
  return v;
}
const PI = [null]; for (let i = 1; i <= 24; i++) PI.push(piVector(i));
const VT = Uint8Array.from([1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0]);

// plan: [[număr de vectori de 32 biți, vector], ..., [1, VT]] -> biți „mamă” (rata 1/4) cu ștergeri
function depuncture(src, off, plan) {
  let total = 0;
  for (const [n, v] of plan) total += n * v.length;
  const out = new Float32Array(total);
  let o = 0, i = off;
  for (const [n, v] of plan) {
    for (let r = 0; r < n; r++) for (let j = 0; j < v.length; j++, o++) if (v[j]) out[o] = src[i++];
  }
  return { mother: out, used: i - off };
}

const FIC_PLAN = [[21 * 4, PI[16]], [3 * 4, PI[15]], [1, VT]];

// ---------------- dispersie de energie (PRBS x^9 + x^5 + 1) ----------------
function prbs(n) {
  const out = new Uint8Array(n);
  let reg = 0x1ff;
  for (let i = 0; i < n; i++) {
    const b = ((reg >> 8) ^ (reg >> 4)) & 1;
    reg = ((reg << 1) | b) & 0x1ff;
    out[i] = b;
  }
  return out;
}
const PRBS_CACHE = new Map();
const prbsOf = (n) => { let p = PRBS_CACHE.get(n); if (!p) { p = prbs(n); PRBS_CACHE.set(n, p); } return p; };

function bitsToBytes(bits, n) {
  const out = new Uint8Array(n >> 3);
  for (let i = 0; i < out.length; i++) {
    let v = 0;
    for (let b = 0; b < 8; b++) v = (v << 1) | bits[i * 8 + b];
    out[i] = v;
  }
  return out;
}

// ---------------- CRC ----------------
function crc16(data, start, len, poly = 0x1021, init = 0xffff) {
  let crc = init;
  for (let i = start; i < start + len; i++) {
    crc ^= data[i] << 8;
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ poly) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}
const crcOk = (d, start, len) => ((crc16(d, start, len) ^ 0xffff) === ((d[start + len] << 8) | d[start + len + 1]));

// ---------------- Reed-Solomon (120,110), scurtat din RS(255,245), GF(2^8) 0x11D ----------------
const GF_EXP = new Uint8Array(512), GF_LOG = new Uint8Array(256);
(() => { let x = 1; for (let i = 0; i < 255; i++) { GF_EXP[i] = x; GF_LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; } for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255]; })();
const gmul = (a, b) => (a && b ? GF_EXP[GF_LOG[a] + GF_LOG[b]] : 0);
const gdiv = (a, b) => (a ? GF_EXP[(GF_LOG[a] + 255 - GF_LOG[b]) % 255] : 0);
const NPAR = 10;
// cw: 120 octeți (110 date + 10 paritate); corectează pe loc; întoarce numărul de erori sau -1
function rsDecode(cw) {
  const n = 255, pad = 135;
  const synd = new Uint8Array(NPAR);
  let bad = false;
  for (let j = 0; j < NPAR; j++) {
    let s = 0;
    const a = GF_EXP[j];
    for (let i = 0; i < 120; i++) s = gmul(s, a) ^ cw[i];
    synd[j] = s;
    if (s) bad = true;
  }
  if (!bad) return 0;
  // Berlekamp-Massey
  let C = [1], B = [1], L = 0, m = 1, b = 1;
  for (let r = 0; r < NPAR; r++) {
    let d = synd[r];
    for (let i = 1; i <= L; i++) d ^= gmul(C[i] || 0, synd[r - i]);
    if (d === 0) { m++; continue; }
    const T = C.slice();
    const coef = gdiv(d, b);
    const need = B.length + m;
    while (C.length < need) C.push(0);
    for (let i = 0; i < B.length; i++) C[i + m] ^= gmul(coef, B[i]);
    if (2 * L <= r) { L = r + 1 - L; B = T; b = d; m = 1; } else m++;
  }
  if (L > NPAR / 2) return -1;
  // Chien: poziția p (0 = primul octet din cei 255) are locatorul X = α^(254-p)
  const pos = [];
  for (let p = pad; p < n; p++) {
    const xinv = GF_EXP[(255 - (254 - p)) % 255];
    let v = 0;
    for (let i = C.length - 1; i >= 0; i--) v = gmul(v, xinv) ^ C[i];
    if (v === 0) pos.push(p);
  }
  if (pos.length !== L) return -1;
  // Forney (fcr = 0): e = X * Ω(X^-1) / Λ'(X^-1)
  const omega = new Uint8Array(NPAR);
  for (let i = 0; i < NPAR; i++) {
    let v = 0;
    for (let j = 0; j <= i && j < C.length; j++) v ^= gmul(C[j], synd[i - j]);
    omega[i] = v;
  }
  for (const p of pos) {
    const X = GF_EXP[254 - p], xinv = GF_EXP[(255 - (254 - p)) % 255];
    let num = 0;
    for (let i = NPAR - 1; i >= 0; i--) num = gmul(num, xinv) ^ omega[i];
    let den = 0;
    for (let i = 1; i < C.length; i += 2) den ^= gmul(C[i], GF_EXP[(GF_LOG[xinv] * (i - 1)) % 255]);
    if (!den) return -1;
    cw[p - pad] ^= gmul(X, gdiv(num, den));
  }
  return pos.length;
}

// ---------------- etichete (set de caractere EBU Latin / UTF-8) ----------------
const EBU_HI = 'áàéèíìóòúùÑÇŞβ¡Ĳâäêëîïôöûüñçşğıĳªα©‰Ğěňőπ€£$←↑→↓º¹²³±İńűµ¿÷°¼½¾§' +
  'ÁÀÉÈÍÌÓÒÚÙŘČŠŽĐĿÂÄÊËÎÏÔÖÛÜřčšžđŀÃÅÆŒŷÝÕØÞŊŔĆŚŹŦðãåæœŵýõøþŋŕćśźŧ ';
function decodeLabel(bytes, charset) {
  if (charset === 15) { try { return new TextDecoder().decode(bytes).trim(); } catch (e) { /* cădere pe EBU */ } }
  let s = '';
  for (const c of bytes) s += c < 0x20 ? ' ' : c < 0x80 ? String.fromCharCode(c) : EBU_HI[c - 0x80] || ' ';
  return s.replace(/\s+$/, '');
}

// ---------------- stare ----------------
let cfg = null;          // { kind, inRate, audioRate }
let audioPort = null, adj = 0, errS = 0;

let tuneSeq = 0, skipSpec = 0;
const sync = {
  state: 'search', I: new Float32Array(TF * 4), Q: new Float32Array(TF * 4), len: 0,
  frameStart: 0, nco: 0, ncoPh: 0, intOff: null, lostFrames: 0, frames: 0, ficBad: 0,
};
const ens = { eid: null, label: '', services: new Map(), subch: new Map(), dirty: false, ficOk: 0, ficTotal: 0 };
let sel = null;          // serviciul ales: { sid, subch, params, ... }
let stats = { superframes: 0, sfFail: 0, aus: 0, auErr: 0, rsFixed: 0 };

host.onmessage = (e) => {
  const m = e.data;
  switch (m.type) {
    case 'audioPort':
      audioPort = m.port;
      audioPort.onmessage = (ev) => {
        const d = ev.data;
        if (d && d.target) {
          errS += 0.3 * ((d.fill - d.target) / d.target - errS);
          adj = Math.max(-0.004, Math.min(0.004, errS * 0.003));
        }
      };
      break;
    case 'config':
      cfg = { kind: m.kind, inRate: m.inRate, audioRate: m.audioRate, invert: !!(m.settings && m.settings.invert) };
      setupInput();
      resetAll();
      host.postMessage({ type: 'info', Fw: FS, dab: true });
      break;
    case 'settings':
      if (cfg && m.settings) cfg.invert = !!m.settings.invert;
      break;
    case 'tune':
      tuneSeq = m.seq; skipSpec = 2;
      resetAll();
      break;
    case 'select':
      selectService(m.sid);
      break;
    case 'data':
      if (cfg) onData(m.buf);
      break;
  }
};

function resetAll() {
  sync.state = 'search'; sync.len = 0; sync.nco = 0; sync.ncoPh = 0; sync.intOff = null; sync.lostFrames = 0; sync.frames = 0;
  ens.eid = null; ens.label = ''; ens.services.clear(); ens.subch.clear(); ens.dirty = true; ens.ficOk = 0; ens.ficTotal = 0;
  closeService();
  sel = null;
  postStatus(true);
}

// ---------------- intrare: conversie la IQ complex la 2,048 MS/s ----------------
const U8LUT = new Float32Array(256);
for (let i = 0; i < 256; i++) U8LUT[i] = (i - 127.5) / 128;
// HackRF: octeți cu semn (int8), indexați după valoarea fără semn
const S8LUT = new Float32Array(256);
for (let i = 0; i < 256; i++) S8LUT[i] = (i < 128 ? i : i - 256) / 128;
let inp = null;
function lowpass(N, fc) {
  const h = new Float64Array(N), m = (N - 1) / 2;
  let s = 0;
  for (let i = 0; i < N; i++) {
    const x = i - m, w = 0.42 - 0.5 * Math.cos((TWO_PI * i) / (N - 1)) + 0.08 * Math.cos((2 * TWO_PI * i) / (N - 1));
    h[i] = (x === 0 ? 2 * fc : Math.sin(TWO_PI * fc * x) / (Math.PI * x)) * w;
    s += h[i];
  }
  for (let i = 0; i < N; i++) h[i] /= s;
  return h;
}
// FIR decimator (ca în dsp-worker.js); sare peste coeficienții nuli
class Decim {
  constructor(h, D) {
    const k = [], c = [];
    for (let i = 0; i < h.length; i++) if (Math.abs(h[i]) > 1e-9) { k.push(i); c.push(h[i]); }
    this.k = Int32Array.from(k); this.c = Float32Array.from(c);
    this.H = h.length - 1; this.D = D;
    this.w = new Float32Array(this.H + 140000); this.next = this.H; this.out = new Float32Array(140000);
  }
  process(x, n) {
    const H = this.H, total = H + n;
    if (this.w.length < total) { const nw = new Float32Array(total * 2); nw.set(this.w.subarray(0, H)); this.w = nw; }
    const w = this.w;
    w.set(x.subarray(0, n), H);
    const maxOut = Math.ceil(n / this.D) + 2;
    if (this.out.length < maxOut) this.out = new Float32Array(maxOut * 2);
    const out = this.out, k = this.k, c = this.c, nk = k.length, D = this.D;
    let p = this.next, o = 0;
    for (; p < total; p += D) { let acc = 0; for (let j = 0; j < nk; j++) acc += c[j] * w[p - k[j]]; out[o++] = acc; }
    this.next = p - n;
    w.copyWithin(0, n, total);
    return o;
  }
}

function setupInput() {
  inp = { rot: 0 };
  if (cfg.kind === 'airspy') {
    // eșantioane reale la inRate -> complex la inRate/2 (translație fs/4 + half-band) -> FTJ ±0,85 MHz -> 2,048 MS/s
    inp.cRate = cfg.inRate / 2;
    const h = lowpass(23, 0.25);
    inp.fi = new Decim(h, 2); inp.fq = new Decim(h, 2);
    const h2 = lowpass(63, 0.85e6 / inp.cRate);
    inp.li = new Decim(h2, 1); inp.lq = new Decim(h2, 1);
    inp.step = inp.cRate / FS; inp.t = 0; inp.pi = 0; inp.pq = 0;
    inp.ri = new Float32Array(0); inp.rq = new Float32Array(0);
  }
}

function ensureCap(n) {
  if (sync.I.length >= n) return;
  const I = new Float32Array(n * 2), Q = new Float32Array(n * 2);
  I.set(sync.I.subarray(0, sync.len)); Q.set(sync.Q.subarray(0, sync.len));
  sync.I = I; sync.Q = Q;
}

function pushSample(i, q) {
  // corecție de frecvență (NCO) aplicată pe măsură ce sosesc eșantioanele
  const ph = sync.ncoPh, c = Math.cos(ph), s = Math.sin(ph);
  sync.I[sync.len] = i * c - q * s;
  sync.Q[sync.len] = i * s + q * c;
  sync.len++;
  sync.ncoPh = ph - TWO_PI * sync.nco;
  if (sync.ncoPh > Math.PI) sync.ncoPh -= TWO_PI; else if (sync.ncoPh < -Math.PI) sync.ncoPh += TWO_PI;
}

let specCount = 0;
function onData(buf) {
  const before = sync.len;
  if (cfg.kind === 'rtl' || cfg.kind === 'hackrf') {
    const u8 = new Uint8Array(buf);
    const n = u8.length >> 1;
    ensureCap(sync.len + n);
    if (cfg.kind === 'hackrf') { const qs = cfg.invert ? -1 : 1; for (let k = 0; k < n; k++) pushSample(S8LUT[u8[2 * k]], qs * S8LUT[u8[2 * k + 1]]); }
    else for (let k = 0; k < n; k++) pushSample(U8LUT[u8[2 * k]], U8LUT[u8[2 * k + 1]]);
  } else {
    airspyToIQ(new Uint16Array(buf, 0, buf.byteLength >> 1));
  }
  specCount += sync.len - before;
  if (specCount >= FS / 15 && sync.len >= TU) { specCount = 0; spectrum(); }
  process();
}

function airspyToIQ(u16) {
  const m = u16.length;
  if (inp.ri.length < m) { inp.ri = new Float32Array(m); inp.rq = new Float32Array(m); }
  const ri = inp.ri, rq = inp.rq, r0 = inp.rot, sg = cfg.invert ? -1 : 1;
  for (let k = 0; k < m; k++) {
    const v = ((u16[k] & 0xfff) - 2048) / 2048;
    switch ((r0 + k) & 3) {
      case 0: ri[k] = v; rq[k] = 0; break;
      case 1: ri[k] = 0; rq[k] = sg * v; break;
      case 2: ri[k] = -v; rq[k] = 0; break;
      default: ri[k] = 0; rq[k] = -sg * v;
    }
  }
  inp.rot = (r0 + m) & 3;
  const n = inp.fi.process(ri, m); inp.fq.process(rq, m);
  const n2 = inp.li.process(inp.fi.out, n); inp.lq.process(inp.fq.out, n);
  const xi = inp.li.out, xq = inp.lq.out, step = inp.step;
  ensureCap(sync.len + Math.ceil(n2 / step) + 8);
  let t = inp.t;
  while (t < n2 - 1) {
    const i = Math.floor(t), f = t - i;
    const ai = i < 0 ? inp.pi : xi[i], aq = i < 0 ? inp.pq : xq[i];
    pushSample(ai + f * (xi[i + 1] - ai), aq + f * (xq[i + 1] - aq));
    t += step;
  }
  inp.t = t - n2; inp.pi = xi[n2 - 1]; inp.pq = xq[n2 - 1];
}

// spectrul ultimelor 2048 de eșantioane (fereastră Hann), pentru afișaj
const spWin = new Float64Array(TU), spRe = new Float64Array(TU), spIm = new Float64Array(TU), spAcc = new Float64Array(TU);
let spN = 0, spNorm = 0;
for (let i = 0; i < TU; i++) { spWin[i] = 0.5 - 0.5 * Math.cos((TWO_PI * i) / (TU - 1)); spNorm += spWin[i]; }
spNorm *= spNorm;
function spectrum() {
  const o = sync.len - TU;
  for (let i = 0; i < TU; i++) { spRe[i] = sync.I[o + i] * spWin[i]; spIm[i] = sync.Q[o + i] * spWin[i]; }
  fft(spRe, spIm);
  for (let i = 0; i < TU; i++) spAcc[i] += spRe[i] * spRe[i] + spIm[i] * spIm[i];
  if (++spN < 2) return;
  const db = new Float32Array(TU);
  for (let k = 0; k < TU; k++) db[k] = 10 * Math.log10(spAcc[(k + TU / 2) & (TU - 1)] / (spN * spNorm) + 1e-20);
  spAcc.fill(0); spN = 0;
  if (skipSpec > 0) { skipSpec--; return; }
  host.postMessage({ type: 'spectrum', db, rate: FS, seq: tuneSeq, stereo: !!(sel && sel.fmt && (sel.fmt.stereo || sel.fmt.ps) && stats.aus) }, [db.buffer]);
}

function consume(n) {
  n = Math.min(n, sync.len);
  sync.I.copyWithin(0, n, sync.len); sync.Q.copyWithin(0, n, sync.len);
  sync.len -= n; sync.frameStart -= n;
}

// ---------------- sincronizare ----------------
// corelația prefixului ciclic pentru simbolurile 0..ns-1 ale cadrului care începe la fs (+d)
function cpCorr(fs, d, ns) {
  let re = 0, im = 0, en = 0;
  const I = sync.I, Q = sync.Q;
  for (let l = 0; l < ns; l++) {
    const s = fs + TNULL + l * TS + d;
    for (let n = 0; n < TG; n += 2) {
      const a = s + n, b = a + TU;
      re += I[a] * I[b] + Q[a] * Q[b];
      im += Q[a] * I[b] - I[a] * Q[b];
      en += I[a] * I[a] + Q[a] * Q[a] + I[b] * I[b] + Q[b] * Q[b];
    }
  }
  return { re, im, mag: Math.hypot(re, im), en };
}

function findNull() {
  // energia pe blocuri de 64 de eșantioane, apoi minimul sumei glisante de lungimea simbolului nul
  const B = 64, nb = Math.floor((TF + TNULL) / B), w = Math.floor(TNULL / B);
  const e = new Float64Array(nb);
  for (let k = 0; k < nb; k++) {
    let s = 0;
    for (let n = k * B; n < (k + 1) * B; n++) s += sync.I[n] * sync.I[n] + sync.Q[n] * sync.Q[n];
    e[k] = s;
  }
  let best = 1e30, bi = 0, acc = 0, tot = 0;
  for (let k = 0; k < nb; k++) tot += e[k];
  for (let k = 0; k < w; k++) acc += e[k];
  for (let k = 0; k + w < nb; k++) {
    if (acc < best) { best = acc; bi = k; }
    acc += e[k + w] - e[k];
  }
  const avg = (tot / nb) * w;
  return { pos: bi * B, ratio: best / (avg || 1) };
}

const symRe = new Float64Array(TU), symIm = new Float64Array(TU);
const specRe = [], specIm = [];
for (let l = 0; l < NSYM; l++) { specRe.push(new Float32Array(TU)); specIm.push(new Float32Array(TU)); }

function fftSymbol(start, l) {
  const I = sync.I, Q = sync.Q;
  for (let n = 0; n < TU; n++) { symRe[n] = I[start + n]; symIm[n] = Q[start + n]; }
  fft(symRe, symIm);
  specRe[l].set(symRe); specIm[l].set(symIm);
}

// decalaj întreg de frecvență (în purtătoare de 1 kHz), din energia pe banda ocupată
const ACTIVE = []; for (let k = -768; k <= 768; k++) if (k) ACTIVE.push(k);
function integerOffset(l) {
  const P = new Float64Array(TU);
  for (let b = 0; b < TU; b++) P[b] = specRe[l][b] * specRe[l][b] + specIm[l][b] * specIm[l][b];
  let best = -1, bs = 0;
  for (let s = -60; s <= 60; s++) {
    let e = 0;
    for (const k of ACTIVE) e += P[BIN(k + s)];
    e -= 4 * (P[BIN(s)]); // purtătoarea centrală e neocupată
    if (e > best) { best = e; bs = s; }
  }
  return bs;
}

function process() {
  for (;;) {
    if (sync.state === 'search') {
      if (sync.len < TF + TNULL + TS * 4) return;
      const nl = findNull();
      if (nl.ratio > 0.5) { consume(TF); continue; } // niciun simbol nul clar: nu e semnal DAB aici
      sync.frameStart = nl.pos;
      sync.state = 'acquire';
      sync.firstFine = true;
    }
    // avem nevoie de tot cadrul (plus o margine pentru căutarea fină)
    if (sync.len < sync.frameStart + TF + 400) return;
    if (sync.frameStart < 200) {
      // cadrul a început prea aproape de începutul tamponului: sărim un cadru
      sync.frameStart += TF;
      continue;
    }
    // sincronizare fină în timp pe prefixul ciclic
    const range = sync.firstFine ? 160 : 24;
    let best = null, bd = 0;
    for (let d = -range; d <= range; d += 1) {
      const c = cpCorr(sync.frameStart, d, 6);
      if (!best || c.mag > best.mag) { best = c; bd = d; }
    }
    sync.firstFine = false;
    sync.frameStart += bd;
    const quality = best.mag / (best.en / 2 || 1);
    // decalaj fracționar de frecvență din faza corelației
    const fErr = -Math.atan2(best.im, best.re) / (TWO_PI * TU); // cicluri/eșantion
    sync.nco += fErr * (sync.state === 'acquire' ? 0.8 : 0.3);

    if (quality < 0.25) {
      if (++sync.lostFrames > 8) { sync.state = 'search'; consume(sync.frameStart); postStatus(true); continue; }
    } else sync.lostFrames = 0;

    demodFrame(sync.frameStart);
    if (sync.state === 'search') { consume(sync.frameStart + TF); postStatus(true); continue; }
    sync.frames++;
    sync.quality = quality;
    // păstrăm o margine înaintea cadrului următor
    const next = sync.frameStart + TF;
    consume(Math.max(0, next - 1000));
    sync.frameStart = 1000;
    if (sync.state === 'acquire' && sync.intOff === 0 && Math.abs(fErr) * FS < 30) sync.state = 'locked';
    if ((sync.frames & 7) === 0) postStatus(false);
  }
}

// ---------------- demodulare cadru ----------------
const soft = new Float32Array((NSYM - 1) * BITS_SYM);
function demodFrame(fs) {
  for (let l = 0; l < NSYM; l++) fftSymbol(fs + TNULL + l * TS + TG - FFT_BACKOFF, l);

  // decalajul întreg de frecvență (pe simbolul de referință), doar până la sincronizare
  if (sync.state !== 'locked') {
    const io = integerOffset(0);
    if (io !== 0) {
      if (io === sync.lastIo) { sync.nco += io / TU; sync.lastIo = null; }
      else sync.lastIo = io;
      sync.intOff = io;
      return; // cadrul curent e decodat greșit; așteptăm corecția
    }
    sync.intOff = 0;
  }

  // DQPSK diferențial + dezintercalare în frecvență
  for (let l = 1; l < NSYM; l++) {
    const aR = specRe[l], aI = specIm[l], bR = specRe[l - 1], bI = specIm[l - 1];
    const o = (l - 1) * BITS_SYM;
    let sum = 0;
    for (let n = 0; n < K; n++) {
      const b = FREQ_BINS[n];
      const zr = aR[b] * bR[b] + aI[b] * bI[b];
      const zi = aI[b] * bR[b] - aR[b] * bI[b];
      soft[o + n] = zr; soft[o + K + n] = zi;
      sum += Math.abs(zr) + Math.abs(zi);
    }
    const sc = 80 / (sum / BITS_SYM || 1);
    for (let n = o; n < o + BITS_SYM; n++) {
      let v = soft[n] * sc;
      soft[n] = v > 127 ? 127 : v < -127 ? -127 : v;
    }
  }

  // fără niciun FIB corect ~1 s: cadrul e aliniat greșit (de ex. după o întrerupere) -> căutăm din nou
  if (decodeFIC() === 0) { if (++sync.ficBad > 10) { sync.ficBad = 0; sync.state = 'search'; sync.intOff = null; return; } }
  else sync.ficBad = 0;
  if (sel && !sel.params && ens.dirty) selectService(sel.sid); // subcanalul a apărut între timp în FIC
  if (sel && sel.params) decodeMSC();
}

// ---------------- FIC ----------------
const ficPrbs = prbsOf(768);
function decodeFIC() {
  let ok = 0;
  for (let blk = 0; blk < 4; blk++) {
    const { mother } = depuncture(soft, blk * 2304, FIC_PLAN);
    const bits = viterbi(mother, 774);
    for (let i = 0; i < 768; i++) bits[i] ^= ficPrbs[i];
    const bytes = bitsToBytes(bits, 768);
    for (let f = 0; f < 3; f++) {
      ens.ficTotal++;
      if (!crcOk(bytes, f * 32, 30)) continue;
      ens.ficOk++; ok++;
      parseFIB(bytes, f * 32);
    }
  }
  return ok;
}

function parseFIB(d, off) {
  let p = off;
  const end = off + 30;
  while (p < end) {
    const h = d[p];
    if (h === 0xff) break;
    const type = h >> 5, len = h & 31;
    const s = p + 1, e = s + len;
    if (e > end) break;
    if (type === 0 && len > 0) parseFIG0(d, s, e);
    else if (type === 1 && len > 0) parseFIG1(d, s, e);
    p = e;
  }
}

function parseFIG0(d, s, e) {
  const pd = (d[s] >> 5) & 1, ext = d[s] & 31;
  let p = s + 1;
  if (ext === 1) { // organizarea subcanalelor
    while (p + 3 <= e) {
      const id = d[p] >> 2, start = ((d[p] & 3) << 8) | d[p + 1];
      if (d[p + 2] & 0x80) {
        if (p + 4 > e) break;
        const option = (d[p + 2] >> 4) & 7, level = (d[p + 2] >> 2) & 3, size = ((d[p + 2] & 3) << 8) | d[p + 3];
        setSubch(id, { start, size, option, level, eep: true });
        p += 4;
      } else {
        setSubch(id, { start, size: 0, eep: false, uepIndex: d[p + 2] & 63 });
        p += 3;
      }
    }
  } else if (ext === 2) { // organizarea serviciilor
    while (p < e) {
      const sidLen = pd ? 4 : 2;
      if (p + sidLen + 1 > e) break;
      let sid = 0;
      for (let i = 0; i < sidLen; i++) sid = sid * 256 + d[p + i];
      p += sidLen;
      const nComp = d[p] & 15;
      p++;
      for (let c = 0; c < nComp && p + 2 <= e; c++, p += 2) {
        const tmid = d[p] >> 6;
        if (tmid !== 0) continue; // doar flux audio
        const ascty = d[p] & 63, subch = d[p + 1] >> 2, primary = (d[p + 1] >> 1) & 1;
        if (!primary || pd) continue;
        const sv = getService(sid);
        if (sv.subch !== subch || sv.ascty !== ascty) { sv.subch = subch; sv.ascty = ascty; ens.dirty = true; }
      }
    }
  }
}

function parseFIG1(d, s, e) {
  const charset = d[s] >> 4, ext = d[s] & 7;
  if (ext === 0 && e - s >= 21) { // eticheta ansamblului
    const eid = (d[s + 1] << 8) | d[s + 2];
    const label = decodeLabel(d.subarray(s + 3, s + 19), charset);
    if (ens.label !== label || ens.eid !== eid) { ens.label = label; ens.eid = eid; ens.dirty = true; }
  } else if (ext === 1 && e - s >= 21) { // eticheta serviciului (program)
    const sid = (d[s + 1] << 8) | d[s + 2];
    const label = decodeLabel(d.subarray(s + 3, s + 19), charset);
    const sv = getService(sid);
    if (sv.label !== label) { sv.label = label; ens.dirty = true; }
  }
}

function getService(sid) {
  let sv = ens.services.get(sid);
  if (!sv) { sv = { sid, label: '', subch: null, ascty: null }; ens.services.set(sid, sv); ens.dirty = true; }
  return sv;
}

function setSubch(id, info) {
  const old = ens.subch.get(id);
  if (old && old.start === info.start && old.size === info.size && old.level === info.level && old.option === info.option) return;
  if (info.eep) Object.assign(info, eepParams(info.option, info.level, info.size));
  ens.subch.set(id, info);
  ens.dirty = true;
  if (sel && sel.subchId === id) selectService(sel.sid);
}

function eepParams(option, level, size) {
  let n, bitrate, L1, L2, PI1, PI2;
  if (option === 0) {
    n = size / [12, 8, 6, 4][level];
    bitrate = 8 * n;
    if (level === 0) { L1 = 6 * n - 3; L2 = 3; PI1 = 24; PI2 = 23; }
    else if (level === 1) { if (n === 1) { L1 = 5; L2 = 1; PI1 = 13; PI2 = 12; } else { L1 = 2 * n - 3; L2 = 4 * n + 3; PI1 = 14; PI2 = 13; } }
    else if (level === 2) { L1 = 6 * n - 3; L2 = 3; PI1 = 8; PI2 = 7; }
    else { L1 = 4 * n - 3; L2 = 2 * n + 3; PI1 = 3; PI2 = 2; }
  } else {
    n = size / [27, 21, 18, 15][level];
    bitrate = 32 * n;
    L1 = 24 * n - 3; L2 = 3; PI1 = [10, 6, 4, 2][level]; PI2 = [9, 5, 3, 1][level];
  }
  if (!Number.isInteger(n) || n <= 0) return { bitrate: 0 };
  return { bitrate, plan: [[4 * L1, PI[PI1]], [4 * L2, PI[PI2]], [1, VT]], frameBits: 24 * bitrate };
}

// ---------------- MSC ----------------
const BITREV4 = [0, 8, 4, 12, 2, 10, 6, 14, 1, 9, 5, 13, 3, 11, 7, 15];
function closeService() {
  if (sel && sel.decoder) { try { sel.decoder.close(); } catch (e) { /* ignorăm */ } }
}

function selectService(sid) {
  closeService();
  const sv = ens.services.get(sid);
  sel = { sid, subchId: sv ? sv.subch : null, params: null };
  stats = { superframes: 0, sfFail: 0, aus: 0, auErr: 0, rsFixed: 0 };
  if (!sv || sv.subch == null) return;
  const sc = ens.subch.get(sv.subch);
  if (!sc || !sc.eep || !sc.bitrate) return;
  const segBits = sc.size * 64;
  sel.params = sc;
  sel.segBits = segBits;
  sel.ring = []; for (let i = 0; i < 16; i++) sel.ring.push(new Float32Array(segBits));
  sel.cif = 0;
  sel.frames = [];
  sel.dabPlus = sv.ascty === 63;
  sel.out = { t: 0, pl: 0, pr: 0 };
  postStatus(true);
}

function decodeMSC() {
  const p = sel.params, segBits = sel.segBits;
  const prb = prbsOf(p.frameBits);
  for (let c = 0; c < 4; c++) {
    const base = 3 * BITS_SYM + c * 55296 + p.start * 64;
    const slot = sel.ring[sel.cif & 15];
    slot.set(soft.subarray(base, base + segBits));
    sel.cif++;
    if (sel.cif < 16) continue;
    // dezintercalare în timp: bitul i a fost întârziat la emisie cu BITREV4[i mod 16] cadre
    const cur = sel.cif - 1;
    const de = new Float32Array(segBits);
    for (let i = 0; i < segBits; i++) de[i] = sel.ring[(cur - 15 + BITREV4[i & 15]) & 15][i];
    const { mother } = depuncture(de, 0, p.plan);
    const bits = viterbi(mother, p.frameBits + 6);
    stats.ber = reencodeBER(mother, bits);
    for (let i = 0; i < p.frameBits; i++) bits[i] ^= prb[i];
    onLogicalFrame(bitsToBytes(bits, p.frameBits));
  }
}

// rata de erori estimată: biții decodați recodați vs. deciziile ferme pe biții primiți
function reencodeBER(mother, bits) {
  let s = 0, err = 0, tot = 0;
  for (let t = 0; t < bits.length; t++) {
    const o = ENC_OUT[(s << 1) | bits[t]];
    for (let j = 0; j < 4; j++) {
      const v = mother[4 * t + j];
      if (v === 0) continue;
      tot++;
      if ((v < 0 ? 1 : 0) !== ((o >> (3 - j)) & 1)) err++;
    }
    s = ((bits[t] << 5) | (s >> 1));
  }
  return tot ? err / tot : 1;
}

// ---------------- superframe DAB+ ----------------
function firecodeOk(f) {
  // G(x) = x^16+x^14+x^13+x^12+x^11+x^5+x^3+x^2+x+1, peste octeții 2..10
  let crc = 0;
  for (let i = 2; i < 11; i++) {
    crc ^= f[i] << 8;
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x782f) & 0xffff : (crc << 1) & 0xffff;
  }
  const stored = (f[0] << 8) | f[1];
  return crc === stored && (stored !== 0 || f[2] !== 0);
}

function onLogicalFrame(bytes) {
  if (!sel.dabPlus) return;
  sel.frames.push(bytes);
  if (sel.frames.length < 5) return;
  if (!firecodeOk(sel.frames[0])) { sel.frames.shift(); stats.sfFail++; return; }
  const fl = bytes.length, s = fl / 24, sf = new Uint8Array(fl * 5);
  for (let i = 0; i < 5; i++) sf.set(sel.frames[i], i * fl);
  sel.frames = [];
  // Reed-Solomon pe coloane intercalate
  const cw = new Uint8Array(120);
  for (let j = 0; j < s; j++) {
    for (let k = 0; k < 120; k++) cw[k] = sf[j + k * s];
    const r = rsDecode(cw);
    if (r > 0) { stats.rsFixed += r; for (let k = 0; k < 120; k++) sf[j + k * s] = cw[k]; }
  }
  stats.superframes++;
  parseSuperframe(sf, s);
}

function parseSuperframe(sf, s) {
  const h = sf[2];
  const dac = (h >> 6) & 1, sbr = (h >> 5) & 1, stereo = (h >> 4) & 1, ps = (h >> 3) & 1;
  const nAu = dac ? (sbr ? 3 : 6) : (sbr ? 2 : 4);
  const starts = [{ 2: 5, 3: 6, 4: 8, 6: 11 }[nAu]];
  let bitPos = 3 * 8;
  for (let i = 1; i < nAu; i++) {
    let v = 0;
    for (let b = 0; b < 12; b++, bitPos++) v = (v << 1) | ((sf[bitPos >> 3] >> (7 - (bitPos & 7))) & 1);
    starts.push(v);
  }
  starts.push(110 * s);
  const fmt = { dac, sbr, stereo, ps };
  ensureDecoder(fmt);
  for (let i = 0; i < nAu; i++) {
    const a = starts[i], b = starts[i + 1];
    if (!(b > a + 2) || b > 110 * s) { stats.auErr++; continue; }
    if (!crcOk(sf, a, b - a - 2)) { stats.auErr++; continue; }
    stats.aus++;
    decodeAU(sf.slice(a, b - 2));
  }
}

// ---------------- audio AAC (WebCodecs) ----------------
function asc(fmt) {
  // AudioSpecificConfig AAC-LC cu cadre de 960 de eșantioane; SBR/PS sunt detectate implicit de decodor
  const core = fmt.dac ? (fmt.sbr ? 24000 : 48000) : (fmt.sbr ? 16000 : 32000);
  const sfi = { 48000: 3, 32000: 5, 24000: 6, 16000: 8 }[core];
  const ch = fmt.stereo ? 2 : 1;
  const v = (2 << 11) | (sfi << 7) | (ch << 3) | (1 << 2);
  return { bytes: new Uint8Array([v >> 8, v & 255]), core, ch };
}

function ensureDecoder(fmt) {
  const key = `${fmt.dac}${fmt.sbr}${fmt.stereo}${fmt.ps}`;
  if (sel.decoder && sel.fmtKey === key && sel.decoder.state === 'configured') return;
  closeService();
  sel.fmtKey = key;
  sel.fmt = fmt;
  const a = asc(fmt);
  if (typeof AudioDecoder === 'undefined') { host.postMessage({ type: 'error', msg: 'webcodecs' }); return; }
  sel.ts = 0;
  sel.decoder = new AudioDecoder({
    output: (ad) => { try { onAudio(ad); } finally { ad.close(); } },
    error: (e) => { stats.decErr = (stats.decErr || 0) + 1; host.postMessage({ type: 'error', msg: 'decoder: ' + e.message }); },
  });
  sel.decoder.configure({ codec: 'mp4a.40.2', sampleRate: a.core, numberOfChannels: a.ch, description: a.bytes });
  sel.coreRate = a.core;
}

function decodeAU(au) {
  if (!sel.decoder || sel.decoder.state !== 'configured') return;
  sel.decoder.decode(new EncodedAudioChunk({ type: 'key', timestamp: sel.ts, data: au }));
  sel.ts += Math.round((960 / sel.coreRate) * 1e6);
}

let planeL = new Float32Array(4096), planeR = new Float32Array(4096);
function onAudio(ad) {
  const n = ad.numberOfFrames, ch = ad.numberOfChannels, rate = ad.sampleRate;
  if (planeL.length < n) { planeL = new Float32Array(n * 2); planeR = new Float32Array(n * 2); }
  ad.copyTo(planeL, { planeIndex: 0, format: 'f32-planar' });
  if (ch > 1) ad.copyTo(planeR, { planeIndex: 1, format: 'f32-planar' }); else planeR.set(planeL.subarray(0, n));
  stats.audioRate = rate; stats.audioCh = ch; stats.audioFrames = (stats.audioFrames || 0) + n;
  if (host.__onAudioTest) host.__onAudioTest(planeL, planeR, n, rate);
  if (!audioPort || !cfg) return;
  const o = sel.out, step = (rate / cfg.audioRate) * (1 + adj);
  const out = new Float32Array((Math.ceil(n / step) + 4) * 2);
  let t = o.t, k = 0;
  while (t < n - 1) {
    const i = Math.floor(t), f = t - i;
    const l0 = i < 0 ? o.pl : planeL[i], r0 = i < 0 ? o.pr : planeR[i];
    out[k++] = l0 + f * (planeL[i + 1] - l0);
    out[k++] = r0 + f * (planeR[i + 1] - r0);
    t += step;
  }
  o.t = t - n; o.pl = planeL[n - 1]; o.pr = planeR[n - 1];
  if (k) audioPort.postMessage({ s: out, n: k }, [out.buffer]);
}

// ---------------- stare către interfață ----------------
let lastPost = 0;
function postStatus(force) {
  const now = Date.now();
  if (!force && !ens.dirty && now - lastPost < 1000) return;
  lastPost = now;
  const services = [];
  for (const sv of ens.services.values()) {
    const sc = sv.subch != null ? ens.subch.get(sv.subch) : null;
    services.push({ sid: sv.sid, label: sv.label, dabPlus: sv.ascty === 63, mp2: sv.ascty === 0, bitrate: sc && sc.bitrate || 0 });
  }
  services.sort((a, b) => (a.label || '').localeCompare(b.label || ''));
  host.postMessage({
    type: 'dab', sync: sync.state, quality: sync.quality || 0,
    fic: ens.ficTotal ? ens.ficOk / ens.ficTotal : 0,
    ensemble: ens.label, eid: ens.eid, services,
    selected: sel ? sel.sid : null,
    playing: !!(sel && stats.aus),
    stats: { ...stats, fmt: sel && sel.fmt },
  });
  ens.dirty = false;
  ens.ficOk = 0; ens.ficTotal = 0;
}
