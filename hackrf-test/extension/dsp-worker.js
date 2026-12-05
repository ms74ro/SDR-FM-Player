// SDR Radio Player – Copyright (c) 2026 ms74ro – licență MIT (vezi LICENSE)
// Lanțul DSP: IQ -> decimare -> demodulare FM -> decodare stereo (PLL 19 kHz)
// -> deemfază -> reeșantionare la rata plăcii audio. Plus spectrul (FFT 2048).
'use strict';

const host = typeof __DSP_TEST_HOST__ !== 'undefined' ? __DSP_TEST_HOST__ : self; // eslint-disable-line no-undef
const TWO_PI = Math.PI * 2;
const FFTN = 2048;

// ---------------- filtre ----------------
function blackman(i, N) {
  const a = (TWO_PI * i) / (N - 1);
  return 0.42 - 0.5 * Math.cos(a) + 0.08 * Math.cos(2 * a);
}

function lowpass(N, fc) { // fc normalizat la rata de eșantionare
  const h = new Float64Array(N), m = (N - 1) / 2;
  let s = 0;
  for (let i = 0; i < N; i++) {
    const x = i - m;
    const v = x === 0 ? 2 * fc : Math.sin(TWO_PI * fc * x) / (Math.PI * x);
    h[i] = v * blackman(i, N);
    s += h[i];
  }
  for (let i = 0; i < N; i++) h[i] /= s;
  return h;
}

function oddTaps(n) {
  n = Math.ceil(n);
  return n % 2 === 0 ? n + 1 : n;
}

// FIR decimator real; sare peste coeficienții nuli (filtre half-band).
class Decim {
  constructor(h, D) {
    const k = [], c = [];
    for (let i = 0; i < h.length; i++) if (Math.abs(h[i]) > 1e-9) { k.push(i); c.push(h[i]); }
    this.k = Int32Array.from(k);
    this.c = Float32Array.from(c);
    this.H = h.length - 1;
    this.D = D;
    this.w = new Float32Array(this.H + 70000);
    this.next = this.H;
    this.out = new Float32Array(70000);
  }

  process(x, n) {
    const H = this.H, total = H + n;
    if (this.w.length < total) {
      const nw = new Float32Array(total * 2);
      nw.set(this.w.subarray(0, H));
      this.w = nw;
    }
    const w = this.w;
    w.set(x.subarray(0, n), H);
    const maxOut = Math.ceil(n / this.D) + 2;
    if (this.out.length < maxOut) this.out = new Float32Array(maxOut * 2);
    const out = this.out, k = this.k, c = this.c, nk = k.length, D = this.D;
    let p = this.next, o = 0;
    for (; p < total; p += D) {
      let acc = 0;
      for (let j = 0; j < nk; j++) acc += c[j] * w[p - k[j]];
      out[o++] = acc;
    }
    this.next = p - n;
    w.copyWithin(0, n, total);
    return o;
  }
}

// ---------------- FFT ----------------
const fftRev = new Uint32Array(FFTN);
const fftCos = new Float64Array(FFTN / 2);
const fftSin = new Float64Array(FFTN / 2);
const fftWin = new Float32Array(FFTN);
const fftRe = new Float64Array(FFTN);
const fftIm = new Float64Array(FFTN);
let fftNorm = 0;
(function initFft() {
  const bits = Math.log2(FFTN);
  for (let i = 0; i < FFTN; i++) {
    let r = 0;
    for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b);
    fftRev[i] = r;
  }
  for (let k = 0; k < FFTN / 2; k++) {
    fftCos[k] = Math.cos((TWO_PI * k) / FFTN);
    fftSin[k] = -Math.sin((TWO_PI * k) / FFTN);
  }
  let s = 0;
  for (let i = 0; i < FFTN; i++) { fftWin[i] = 0.5 - 0.5 * Math.cos((TWO_PI * i) / (FFTN - 1)); s += fftWin[i]; }
  fftNorm = s * s;
})();

function fft(re, im) {
  const N = FFTN;
  for (let i = 0; i < N; i++) {
    const j = fftRev[i];
    if (j > i) {
      let t = re[i]; re[i] = re[j]; re[j] = t;
      t = im[i]; im[i] = im[j]; im[j] = t;
    }
  }
  for (let size = 2; size <= N; size <<= 1) {
    const half = size >> 1, step = N / size;
    for (let i = 0; i < N; i += size) {
      for (let j = 0, k = 0; j < half; j++, k += step) {
        const l = i + j, r = l + half;
        const tr = re[r] * fftCos[k] - im[r] * fftSin[k];
        const ti = re[r] * fftSin[k] + im[r] * fftCos[k];
        re[r] = re[l] - tr; im[r] = im[l] - ti;
        re[l] += tr; im[l] += ti;
      }
    }
  }
}

// ---------------- RDS ----------------
// Subpurtătoare 57 kHz, BPSK bifazic, 1187.5 bit/s, codare diferențială.
const RDS_OFFSETS = { 0x0fc: 0, 0x198: 1, 0x168: 2, 0x350: 4, 0x1b4: 3 }; // 4 = C'

function rdsCrc(info) {
  let r = info << 10;
  for (let i = 25; i >= 10; i--) if (r & (1 << i)) r ^= 0x5b9 << (i - 10);
  return r & 0x3ff;
}

// Setul de caractere RDS (EBU) pentru 0x80–0xFF
const RDS_HI = 'áàéèíìóòúùÑÇŞβ¡Ĳâäêëîïôöûüñçşğıĳªα©‰Ğěňőπ€£$←↑→↓º¹²³±İńűµ¿÷°¼½¾§' +
  'ÁÀÉÈÍÌÓÒÚÙŘČŠŽĐĿÂÄÊËÎÏÔÖÛÜřčšžđŀÃÅÆŒŷÝÕØÞŊŔĆŚŹŦðãåæœŵýõøþŋŕćśźŧ ';
function rdsChar(c) {
  if (c === 0x0d) return '\r';
  if (c < 0x20 || c === 0x7f) return ' ';
  if (c < 0x80) return String.fromCharCode(c);
  return RDS_HI[c - 0x80] || ' ';
}

class Rds {
  constructor(Fm) {
    this.Dr = Math.max(1, Math.floor(Fm / 19000));
    const Fr = (this.Fr = Fm / this.Dr);
    const tw1 = Math.max(0.01, (Fr - 7000) / Fm);
    const h1 = lowpass(Math.min(oddTaps(5.5 / tw1), 301), (Fr - 1000) / 2 / Fm);
    this.d1i = new Decim(h1, this.Dr); this.d1q = new Decim(h1, this.Dr);
    const h2 = lowpass(oddTaps((5.5 * Fr) / 1600), 3200 / Fr);
    this.d2i = new Decim(h2, 1); this.d2q = new Decim(h2, 1);
    const w = (TWO_PI * 57000) / Fm;
    this.dC = Math.cos(w); this.dS = Math.sin(w);
    this.h = Math.round(Fr / 2375);
    this.sps = Fr / 1187.5;
    this.dly = Math.max(1, Math.round(this.sps / 4));
    const wn = (TWO_PI * 15) / Fr;
    this.kp = 2 * 0.707 * wn; this.ki = wn * wn; this.frMax = (TWO_PI * 20) / Fr;
    this.c = 1; this.s = 0;
    this.reset();
  }

  reset() {
    this.ph = 0; this.fr = 0; this.pw = 1e-9;
    this.rb = new Float64Array(64); this.yb = new Float64Array(64);
    this.n = 0; this.sumN = 0; this.sumO = 0; this.tc = 0; this.late = -1; this.early = 0; this.lastBit = 0;
    this.reg = 0; this.bits = 0; this.synced = false; this.last = null; this.next = 0; this.cnt = 0; this.fails = 0;
    this.group = [null, null, null, null];
    this.st = {
      pi: null, piCand: null, pty: -1, tp: false, ta: false, ct: '',
      ps: new Array(8).fill(' '), psMask: 0, psOut: '',
      rt: new Array(64).fill(' '), rtMask: 0, rtAB: -1, rtOut: '',
    };
    this.dirty = true;
  }

  snapshot() {
    const s = this.st;
    this.dirty = false;
    return { synced: this.synced, pi: s.pi, ps: s.psOut, rt: s.rtOut, pty: s.pty, tp: s.tp, ta: s.ta, ct: s.ct };
  }

  process(x, n) {
    const I = buf('rdsI', n), Q = buf('rdsQ', n);
    let c = this.c, s = this.s;
    const dc = this.dC, ds = this.dS;
    for (let i = 0; i < n; i++) {
      I[i] = x[i] * c; Q[i] = -x[i] * s;
      const nc = c * dc - s * ds;
      s = c * ds + s * dc; c = nc;
    }
    const g = 1 / Math.hypot(c, s);
    this.c = c * g; this.s = s * g;
    let m = this.d1i.process(I, n);
    this.d1q.process(Q, n);
    m = this.d2i.process(this.d1i.out, m);
    this.d2q.process(this.d1q.out, m);
    const bi = this.d2i.out, bq = this.d2q.out;
    for (let i = 0; i < m; i++) this._sample(bi[i], bq[i]);
  }

  _sample(a, b) {
    // buclă Costas (BPSK)
    const c = Math.cos(this.ph), s = Math.sin(this.ph);
    const i = a * c + b * s, q = b * c - a * s;
    this.pw += 0.002 * (i * i + q * q - this.pw);
    let err = (i * q) / (this.pw + 1e-15);
    if (err > 1) err = 1; else if (err < -1) err = -1;
    this.fr += this.ki * err;
    if (this.fr > this.frMax) this.fr = this.frMax; else if (this.fr < -this.frMax) this.fr = -this.frMax;
    this.ph += this.fr + this.kp * err;
    if (this.ph > Math.PI) this.ph -= TWO_PI; else if (this.ph < -Math.PI) this.ph += TWO_PI;

    // filtru adaptat bifazic (½ bit +, ½ bit −)
    const n = this.n, rb = this.rb, h = this.h;
    rb[n & 63] = i;
    const rh = rb[(n - h) & 63], r2h = rb[(n - 2 * h) & 63];
    this.sumN += i - rh;
    this.sumO += rh - r2h;
    const y = this.sumO - this.sumN;
    this.yb[n & 63] = y;

    // sincronizare de bit: early-late pe |y|
    if (n === this.late) {
      const ya = Math.abs(y), ye = Math.abs(this.early);
      this.tc -= (0.3 * (ya - ye)) / (ya + ye + 1e-15);
    }
    this.n = n + 1;
    this.tc += 1;
    if (this.tc >= this.sps) {
      this.tc -= this.sps;
      this.early = this.yb[(n - this.dly) & 63];
      this.late = n + this.dly;
      const bit = y > 0 ? 1 : 0;
      this._bit(bit ^ this.lastBit);
      this.lastBit = bit;
    }
  }

  _check() {
    const info = this.reg >>> 10;
    const k = RDS_OFFSETS[(this.reg & 0x3ff) ^ rdsCrc(info)];
    return k === undefined ? -1 : k;
  }

  _bit(b) {
    this.reg = ((this.reg << 1) | b) & 0x3ffffff;
    this.bits++;
    if (!this.synced) {
      if (this.bits < 26) return;
      const k = this._check();
      if (k < 0) return;
      const kk = k === 4 ? 2 : k;
      const info = this.reg >>> 10;
      if (this.last && this.bits - this.last.pos === 26 && ((this.last.k + 1) & 3) === kk) {
        this.synced = true; this.fails = 0; this.cnt = 0; this.next = (kk + 1) & 3;
        this._block(this.last.k, this.last.info, this.last.cp);
        this._block(kk, info, k === 4);
        this.dirty = true;
      }
      this.last = { pos: this.bits, k: kk, info, cp: k === 4 };
      return;
    }
    if (++this.cnt < 26) return;
    this.cnt = 0;
    const exp = this.next;
    const k = this._check();
    const kk = k === 4 ? 2 : k;
    if (kk === exp) { this.fails = 0; this._block(exp, this.reg >>> 10, k === 4); }
    else {
      this._block(exp, null, false);
      if (++this.fails > 20) { this.synced = false; this.last = null; this.dirty = true; }
    }
    this.next = (exp + 1) & 3;
  }

  _block(k, info) {
    if (k === 0) this.group = [info, null, null, null];
    else this.group[k] = info;
    if (k === 3) this._group(this.group);
  }

  _pi(v) {
    const s = this.st;
    if (v === s.piCand && s.pi !== v) { s.pi = v; this.dirty = true; }
    s.piCand = v;
  }

  _group([a, b, c, d]) {
    const st = this.st;
    if (a != null) this._pi(a);
    if (b == null) return;
    const type = b >> 12, ver = (b >> 11) & 1;
    if (ver && c != null) this._pi(c);
    st.tp = !!((b >> 10) & 1);
    st.pty = (b >> 5) & 31;

    if (type === 0) {
      st.ta = !!((b >> 4) & 1);
      const seg = b & 3;
      if (d != null) {
        st.ps[seg * 2] = rdsChar(d >> 8);
        st.ps[seg * 2 + 1] = rdsChar(d & 0xff);
        st.psMask |= 1 << seg;
        if (st.psMask === 15) { st.psOut = st.ps.join('').replace(/\r/g, ' '); st.psMask = 0; }
      }
    } else if (type === 2) {
      const ab = (b >> 4) & 1, seg = b & 15;
      if (ab !== st.rtAB) {
        if (st.rtAB !== -1) { st.rt.fill(' '); st.rtMask = 0; }
        st.rtAB = ab;
      }
      const per = ver === 0 ? 4 : 2, len = ver === 0 ? 64 : 32;
      if (ver === 0) {
        if (c == null || d == null) return;
        st.rt[seg * 4] = rdsChar(c >> 8); st.rt[seg * 4 + 1] = rdsChar(c & 0xff);
        st.rt[seg * 4 + 2] = rdsChar(d >> 8); st.rt[seg * 4 + 3] = rdsChar(d & 0xff);
      } else {
        if (d == null) return;
        st.rt[seg * 2] = rdsChar(d >> 8); st.rt[seg * 2 + 1] = rdsChar(d & 0xff);
      }
      st.rtMask |= 1 << seg;
      const text = st.rt.slice(0, len).join('');
      const cr = text.indexOf('\r');
      const need = cr >= 0 ? Math.floor(cr / per) + 1 : len / per;
      const mask = need >= 16 ? 0xffff : (1 << need) - 1;
      if ((st.rtMask & mask) === mask) {
        const out = text.slice(0, cr >= 0 ? cr : len).replace(/\s+/g, ' ').trim();
        if (out) st.rtOut = out;
      }
    } else if (type === 4 && ver === 0 && c != null && d != null) {
      const mjd = ((b & 3) << 15) | (c >>> 1);
      const hour = ((c & 1) << 4) | (d >>> 12), min = (d >> 6) & 63;
      const off = (d & 31) * ((d & 32) ? -1 : 1);
      if (hour < 24 && min < 60 && mjd > 50000) {
        const t = new Date((mjd - 40587) * 86400000 + (hour * 60 + min + off * 30) * 60000);
        const p2 = (v) => String(v).padStart(2, '0');
        st.ct = `${p2(t.getUTCDate())}.${p2(t.getUTCMonth() + 1)}.${t.getUTCFullYear()} ${p2(t.getUTCHours())}:${p2(t.getUTCMinutes())}`;
      }
    }
    this.dirty = true;
  }
}

// ---------------- stare ----------------
const U8LUT = new Float32Array(256);
for (let i = 0; i < 256; i++) U8LUT[i] = (i - 127.5) / 128;
// HackRF: octeți cu semn (int8), indexați după valoarea fără semn
const S8LUT = new Float32Array(256);
for (let i = 0; i < 256; i++) S8LUT[i] = (i < 128 ? i : i - 256) / 128;

const settings = { stereo: true, deemph: 50, invert: false };
let P = null;
let seq = 0;
let skipBlocks = 0;
let audioPort = null;
let adj = 0, errS = 0;
const bufs = {};

function buf(name, n) {
  let b = bufs[name];
  if (!b || b.length < n) b = bufs[name] = new Float32Array(Math.max(n, 1024) * 1.5 | 0);
  return b;
}

host.onmessage = (e) => {
  const m = e.data;
  switch (m.type) {
    case 'audioPort':
      audioPort = m.port;
      audioPort.onmessage = (ev) => {
        const d = ev.data;
        if (d && d.target) {
          const err = (d.fill - d.target) / d.target;
          errS += 0.3 * (err - errS);
          adj = Math.max(-0.004, Math.min(0.004, errS * 0.003));
        }
      };
      break;
    case 'config':
      if (m.settings) Object.assign(settings, m.settings);
      build(m);
      break;
    case 'settings':
      Object.assign(settings, m.settings);
      updateDeemph();
      break;
    case 'tune':
      seq = m.seq;
      skipBlocks = 4;
      if (P) { P.spec.acc.fill(0); P.spec.count = 0; P.rds.reset(); }
      break;
    case 'data':
      if (P) processBlock(m.buf);
      break;
  }
};

function updateDeemph() {
  if (!P) return;
  const tau = settings.deemph * 1e-6;
  P.alpha = tau > 0 ? 1 - Math.exp(-1 / (P.Fa * tau)) : 1;
}

function build(m) {
  const kind = m.kind;
  const Fw = kind === 'airspy' ? m.inRate / 2 : m.inRate;
  const p = { kind, Fw, Fout: m.audioRate };

  if (kind === 'airspy') {
    const h = lowpass(23, 0.25);
    p.front = { i: new Decim(h, 2), q: new Decim(h, 2) };
    p.rot = 0;
  }

  p.shift = m.shift || 0;
  const w = (TWO_PI * p.shift) / Fw;
  p.dC = Math.cos(w); p.dS = Math.sin(w); p.ncoC = 1; p.ncoS = 0;

  // lanț de half-band până la ~200–400 kHz
  p.stages = [];
  let r = Fw;
  while (r / 2 >= 200000) {
    const tw = 0.5 - (2 * 100000) / r;
    const N = Math.max(7, Math.min(oddTaps(5.5 / tw), 99));
    const h = lowpass(N, 0.25);
    p.stages.push({ i: new Decim(h, 2), q: new Decim(h, 2) });
    r /= 2;
  }
  p.Fm = r;
  p.fmScale = r / (TWO_PI * 75000);

  // audio: decimare la ~56–64 kHz apoi FPJ 15 kHz (elimină pilotul de 19 kHz)
  p.D = Math.max(1, Math.floor(r / 56000));
  p.Fa = r / p.D;
  const twA = Math.max(0.02, (p.Fa - 30000) / r);
  const hA = lowpass(Math.min(oddTaps(5.5 / twA), 255), 0.5 / p.D);
  p.decAm = new Decim(hA, p.D); p.decAs = new Decim(hA, p.D);
  const hB = lowpass(101, 17000 / p.Fa);
  p.lpBm = new Decim(hB, 1); p.lpBs = new Decim(hB, 1);

  // filtru trece-bandă pentru pilot (biquad RBJ, câștig 0 dB la 19 kHz)
  const w0 = (TWO_PI * 19000) / r, Qf = 40, al = Math.sin(w0) / (2 * Qf), a0 = 1 + al;
  p.b0 = al / a0; p.b2 = -al / a0; p.a1 = (-2 * Math.cos(w0)) / a0; p.a2 = (1 - al) / a0;
  p.z1 = 0; p.z2 = 0;

  // PLL de ordinul 2
  const wn = (TWO_PI * 30) / r, zeta = 0.707, Kd = 0.5;
  p.kp = (2 * zeta * wn) / Kd; p.ki = (wn * wn) / Kd;
  p.th = 0; p.fr = w0; p.w0 = w0; p.frMax = (TWO_PI * 60) / r;
  p.kl = 1 / (r * 0.05); p.ampSq = 0; p.lockI = 0; p.locked = false;

  p.pI = 0; p.pQ = 0; p.pow = 0; p.powN = 0;
  p.blend = 0; p.yl = 0; p.yr = 0; p.pl = 0; p.pr = 0; p.rt = 0;
  p.spec = { acc: new Float64Array(FFTN), count: 0, avgN: 0 };
  p.rds = new Rds(r);
  P = p;
  updateDeemph();
  host.postMessage({ type: 'info', Fw, Fm: r, Fa: p.Fa });
}

function processBlock(raw) {
  const p = P;
  let I, Q, n;

  // ---- conversie în IQ complex la rata Fw ----
  if (p.kind === 'rtl' || p.kind === 'hackrf') {
    const u8 = new Uint8Array(raw);
    n = u8.length >> 1;
    I = buf('I', n); Q = buf('Q', n);
    const lut = p.kind === 'hackrf' ? S8LUT : U8LUT, qs = p.kind === 'hackrf' && settings.invert ? -1 : 1;
    for (let i = 0, j = 0; i < n; i++, j += 2) { I[i] = lut[u8[j]]; Q[i] = qs * lut[u8[j + 1]]; }
  } else {
    const u16 = new Uint16Array(raw, 0, raw.byteLength >> 1);
    const m = u16.length;
    const ri = buf('ri', m), rq = buf('rq', m);
    const sg = settings.invert ? -1 : 1, r0 = p.rot;
    for (let i = 0; i < m; i++) {
      const v = ((u16[i] & 0xfff) - 2048) * (1 / 2048);
      switch ((r0 + i) & 3) {
        case 0: ri[i] = v; rq[i] = 0; break;
        case 1: ri[i] = 0; rq[i] = sg * v; break;
        case 2: ri[i] = -v; rq[i] = 0; break;
        default: ri[i] = 0; rq[i] = -sg * v;
      }
    }
    p.rot = (r0 + m) & 3;
    n = p.front.i.process(ri, m);
    p.front.q.process(rq, m);
    I = p.front.i.out; Q = p.front.q.out;
  }

  // ---- spectru ----
  if (skipBlocks > 0) skipBlocks--;
  else if (n >= FFTN && seq > 0) spectrum(I, Q, n);

  // ---- translație de frecvență (offset față de DC) ----
  if (p.shift) {
    let c = p.ncoC, s = p.ncoS;
    const dc = p.dC, ds = p.dS;
    for (let i = 0; i < n; i++) {
      const a = I[i], b = Q[i];
      I[i] = a * c - b * s;
      Q[i] = a * s + b * c;
      const nc = c * dc - s * ds;
      s = c * ds + s * dc;
      c = nc;
    }
    const g = 1 / Math.hypot(c, s);
    p.ncoC = c * g; p.ncoS = s * g;
  }

  // ---- decimare ----
  for (const st of p.stages) {
    const k = st.i.process(I, n);
    st.q.process(Q, n);
    I = st.i.out; Q = st.q.out; n = k;
  }

  // ---- demodulare FM + PLL pilot ----
  const mpx = buf('mpx', n), sub = buf('sub', n);
  let pI = p.pI, pQ = p.pQ, pow = 0;
  let z1 = p.z1, z2 = p.z2, th = p.th, fr = p.fr, ampSq = p.ampSq, lockI = p.lockI;
  const b0 = p.b0, b2 = p.b2, a1 = p.a1, a2 = p.a2, kp = p.kp, ki = p.ki, kl = p.kl, sc = p.fmScale;
  const frLo = p.w0 - p.frMax, frHi = p.w0 + p.frMax;
  for (let i = 0; i < n; i++) {
    const a = I[i], b = Q[i];
    pow += a * a + b * b;
    const d = Math.atan2(b * pI - a * pQ, a * pI + b * pQ) * sc;
    pI = a; pQ = b;

    const y = b0 * d + z1;
    z1 = -a1 * y + z2;
    z2 = b2 * d - a2 * y;

    ampSq += kl * (y * y - ampSq);
    const s = Math.sin(th), c = Math.cos(th);
    const err = (-y * s) / Math.max(Math.sqrt(2 * ampSq), 1e-4);
    fr += ki * err;
    if (fr < frLo) fr = frLo; else if (fr > frHi) fr = frHi;
    th += fr + kp * err;
    if (th > TWO_PI) th -= TWO_PI; else if (th < 0) th += TWO_PI;
    lockI += kl * (y * c - lockI);

    mpx[i] = d;
    sub[i] = d * (-4 * s * c); // mpx · (−2·sin 2θ) → L−R
  }
  p.pI = pI; p.pQ = pQ; p.z1 = z1; p.z2 = z2; p.th = th; p.fr = fr; p.ampSq = ampSq; p.lockI = lockI;
  p.pow += pow; p.powN += n;
  p.rds.process(mpx, n);

  const amp = 2 * lockI, tot = Math.sqrt(2 * ampSq), q = tot > 0 ? amp / tot : 0;
  if (!p.locked && amp > 0.025 && q > 0.7) p.locked = true;
  else if (p.locked && (amp < 0.015 || q < 0.5)) p.locked = false;

  // ---- audio ----
  const na = p.decAm.process(mpx, n);
  p.decAs.process(sub, n);
  const nb = p.lpBm.process(p.decAm.out, na);
  p.lpBs.process(p.decAs.out, na);
  if (nb < 2) return;
  const M = p.lpBm.out, S = p.lpBs.out;
  const L = buf('L', nb), R = buf('R', nb);
  const tgt = settings.stereo && p.locked ? 1 : 0, al = p.alpha;
  let bl = p.blend, yl = p.yl, yr = p.yr;
  for (let i = 0; i < nb; i++) {
    bl += (tgt - bl) * 0.0005;
    const mm = M[i], ss = S[i] * bl;
    yl += al * (mm + ss - yl);
    yr += al * (mm - ss - yr);
    L[i] = yl; R[i] = yr;
  }
  p.blend = bl; p.yl = yl; p.yr = yr;

  const step = (p.Fa / p.Fout) * (1 + adj);
  const out = new Float32Array((Math.ceil(nb / step) + 4) * 2);
  let t = p.rt, o = 0;
  const pl = p.pl, pr = p.pr;
  while (t < nb - 1) {
    const i = Math.floor(t), f = t - i;
    const l0 = i < 0 ? pl : L[i], r0 = i < 0 ? pr : R[i];
    out[o++] = l0 + f * (L[i + 1] - l0);
    out[o++] = r0 + f * (R[i + 1] - r0);
    t += step;
  }
  p.rt = t - nb; p.pl = L[nb - 1]; p.pr = R[nb - 1];
  if (audioPort && o) audioPort.postMessage({ s: out, n: o }, [out.buffer]);
}

function spectrum(I, Q, n) {
  const p = P, s = p.spec;
  if (!s.avgN) s.avgN = Math.max(1, Math.round(p.Fw / n / 30));
  for (let k = 0; k < FFTN; k++) { fftRe[k] = I[k] * fftWin[k]; fftIm[k] = Q[k] * fftWin[k]; }
  fft(fftRe, fftIm);
  const acc = s.acc;
  for (let k = 0; k < FFTN; k++) acc[k] += fftRe[k] * fftRe[k] + fftIm[k] * fftIm[k];
  if (++s.count < s.avgN) return;
  const db = new Float32Array(FFTN);
  const scl = 1 / (s.count * fftNorm), half = FFTN / 2;
  for (let k = 0; k < FFTN; k++) db[k] = 10 * Math.log10(acc[(k + half) & (FFTN - 1)] * scl + 1e-20);
  acc.fill(0); s.count = 0;
  const chanDb = p.powN ? 10 * Math.log10(p.pow / p.powN + 1e-20) : -200;
  p.pow = 0; p.powN = 0;
  host.postMessage({
    type: 'spectrum', db, rate: p.Fw, seq, chanDb,
    pilot: p.locked, stereo: p.locked && settings.stereo,
    rds: p.rds.dirty ? p.rds.snapshot() : undefined,
  }, [db.buffer]);
}
