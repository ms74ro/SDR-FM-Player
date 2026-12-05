// SDR Radio Player – Copyright (c) 2026 ms74ro – licență MIT (vezi LICENSE)
//
// Driver WebUSB EXPERIMENTAL pentru HackRF (One, Pro, Jawbreaker, rad1o). Nu a fost încă încercat pe un aparat real.
// Comenzile USB și formatul datelor urmează libhackrf (https://github.com/greatscottgadgets/hackrf,
// Copyright (c) Great Scott Gadgets și contribuitorii, licență BSD-3-Clause).
// Eșantioane: octeți CU SEMN (int8), I și Q alternate, la 2,048 MS/s.

import { T } from './i18n.js';

const REQ = {
  SET_TRANSCEIVER_MODE: 1,
  SAMPLE_RATE_SET: 6,
  BASEBAND_FILTER_BANDWIDTH_SET: 7,
  BOARD_ID_READ: 14,
  VERSION_STRING_READ: 15,
  SET_FREQ: 16,
  AMP_ENABLE: 17,
  SET_LNA_GAIN: 19,
  SET_VGA_GAIN: 20,
  ANTENNA_ENABLE: 23,
};
const MODE_OFF = 0, MODE_RECEIVE = 1;
const BOARD_NAMES = { 0: 'Jawbreaker', 1: 'HackRF One (HackRF 0)', 2: 'rad1o', 3: 'HackRF One', 4: 'HackRF One', 5: 'HackRF One', 0x1: 'HackRF One' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hex = (v, n = 4) => v.toString(16).padStart(n, '0');

function toBuffer(dv) {
  const b = dv.buffer;
  if (dv.byteOffset === 0 && dv.byteLength === b.byteLength) return b;
  return b.slice(dv.byteOffset, dv.byteOffset + dv.byteLength);
}

// filtrul de bandă de bază al MAX2837 (valori admise, Hz)
const BB_FILTERS = [1750000, 2500000, 3500000, 5000000, 5500000, 6000000, 7000000, 8000000, 9000000, 10000000, 12000000, 14000000, 15000000, 20000000, 24000000, 28000000];

// Împarte câștigul total (dB) între VGA (0–62, pas 2) și LNA (0–40, pas 8).
export function splitGain(total) {
  const t = Math.max(0, Math.min(102, Math.round(total)));
  let vga = Math.min(t, 24);
  let rem = t - vga;
  const lna = Math.min(40, Math.floor(rem / 8) * 8);
  rem -= lna;
  vga = Math.min(62, vga + rem);
  vga -= vga % 2;
  return { lna, vga };
}

export class HackRf {
  // Orice dispozitiv cu producătorul 1d50 (OpenMoko / Great Scott Gadgets): One, Jawbreaker, rad1o, Pro…
  static filters = [{ vendorId: 0x1d50 }];
  static exclude = [0x60a1]; // Airspy

  constructor(device) {
    this.dev = device;
    this.kind = 'hackrf';
    this.q = Promise.resolve();
    this.running = false;
    this.step = '';
    this.info = 'HackRF';
  }

  _serial(fn) {
    const p = this.q.then(fn);
    this.q = p.catch(() => {});
    return p;
  }

  async _in(request, value, index, len) {
    const r = await this.dev.controlTransferIn({ requestType: 'vendor', recipient: 'device', request, value, index }, len);
    if (r.status !== 'ok') throw new Error(`HackRF control IN ${request}: ${r.status}`);
    return new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.byteLength);
  }

  async _out(request, value, index, data) {
    const setup = { requestType: 'vendor', recipient: 'device', request, value, index };
    const r = data ? await this.dev.controlTransferOut(setup, data) : await this.dev.controlTransferOut(setup);
    if (r.status !== 'ok') throw new Error(`HackRF control OUT ${request}: ${r.status}`);
  }

  async open() {
    const d = this.dev;
    this.step = T('deschidere USB');
    await d.open();
    if (!d.configuration) await d.selectConfiguration(1);
    await d.claimInterface(0);
    try { await d.clearHalt('in', 1); } catch (e) { /* ignore */ }
    this.step = T('citire identificare dispozitiv');
    let board = null, version = '';
    try { board = (await this._in(REQ.BOARD_ID_READ, 0, 0, 1))[0]; } catch (e) { /* firmware neobișnuit */ }
    try {
      const v = await this._in(REQ.VERSION_STRING_READ, 0, 0, 255);
      version = new TextDecoder().decode(v).replace(/\0[\s\S]*$/, '').trim();
    } catch (e) { /* ignorăm */ }
    const id = `${hex(d.vendorId)}:${hex(d.productId)}`;
    const name = d.productName && !/^\s*$/.test(d.productName) ? d.productName : (BOARD_NAMES[board] || 'HackRF');
    this.boardId = board; this.version = version; this.usbId = id;
    // ID-ul USB și numărul plăcii apar în bara de stare, ca să putem recunoaște modele noi (de ex. HackRF Pro)
    this.info = `${name} (${id}${board != null ? `, board ${board}` : ''}${version ? `, ${version.split(' ')[0]}` : ''})`;
  }

  configure(rate = 2048000) {
    return this._serial(async () => {
      this.step = T('setare rată de eșantionare');
      const p = new Uint8Array(8);
      const dv = new DataView(p.buffer);
      dv.setUint32(0, rate, true); dv.setUint32(4, 1, true); // frecvență, divizor
      await this._out(REQ.SAMPLE_RATE_SET, 0, 0, p);
      // filtru de bandă: cel mai mic care acoperă ~0,75 × rata (minim 1,75 MHz)
      const want = rate * 0.75;
      let bw = BB_FILTERS[0];
      for (const f of BB_FILTERS) if (f <= want) bw = f;
      await this._out(REQ.BASEBAND_FILTER_BANDWIDTH_SET, bw & 0xffff, (bw >> 16) & 0xffff);
      this.rate = rate;
      return { inRate: rate };
    });
  }

  setFrequency(hz) {
    return this._serial(async () => {
      this.step = T('acord frecvență');
      const p = new Uint8Array(8);
      const dv = new DataView(p.buffer);
      const f = Math.round(hz);
      dv.setUint32(0, Math.floor(f / 1e6), true); dv.setUint32(4, f % 1e6, true);
      await this._out(REQ.SET_FREQ, 0, 0, p);
      return { locked: true };
    });
  }

  // g: { lna, vga, amp } sau null (HackRF nu are AGC: folosim valori de mijloc)
  setGain(g) {
    return this._serial(async () => {
      this.step = T('setare câștig');
      const v = g || { lna: 16, vga: 20, amp: false };
      await this._out(REQ.AMP_ENABLE, v.amp ? 1 : 0, 0);
      await this._in(REQ.SET_LNA_GAIN, 0, v.lna, 1);
      await this._in(REQ.SET_VGA_GAIN, 0, v.vga, 1);
    });
  }

  setPpm() { return Promise.resolve(); }

  async startStream(onData, onError) {
    await this._serial(async () => {
      this.step = T('pornire flux');
      try { await this.dev.clearHalt('in', 1); } catch (e) { /* ignore */ }
      await this._out(REQ.SET_TRANSCEIVER_MODE, MODE_RECEIVE, 0);
    });
    this.step = T('flux de date');
    this.running = true;
    this.pumps = [];
    for (let i = 0; i < 6; i++) this.pumps.push(this._pump(onData, onError));
  }

  async _pump(onData, onError) {
    while (this.running) {
      let r;
      try {
        r = await this.dev.transferIn(1, 131072);
      } catch (e) {
        if (this.running) { this.running = false; onError(e); }
        return;
      }
      if (!this.running) return;
      if (r.status === 'ok' && r.data && r.data.byteLength) onData(toBuffer(r.data));
      else if (r.status === 'stall') { try { await this.dev.clearHalt('in', 1); } catch (e) { /* ignore */ } }
    }
  }

  async close() {
    this.running = false;
    try { await this._out(REQ.SET_TRANSCEIVER_MODE, MODE_OFF, 0); } catch (e) { /* ignore */ }
    if (this.pumps) await Promise.race([Promise.allSettled(this.pumps), sleep(300)]);
    try { await this.dev.clearHalt('in', 1); } catch (e) { /* ignore */ }
    try { await this.dev.releaseInterface(0); } catch (e) { /* ignore */ }
    try { await this.dev.close(); } catch (e) { /* ignore */ }
  }
}
