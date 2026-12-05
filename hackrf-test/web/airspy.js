// SDR Radio Player – Copyright (c) 2026 ms74ro – licență MIT (vezi LICENSE)
//
// Driver WebUSB pentru Airspy R2 / Airspy Mini (protocolul libairspy).
// Codurile comenzilor USB și tabelele de câștig „linearity” provin din libairspy
// (https://github.com/airspy/airspyone_host), Copyright (c) autorii libairspy, licență BSD-3-Clause.
// Firmware-ul livrează eșantioane REALE de 12 biți (uint16) la 2× rata IQ;
// conversia în IQ se face în dsp-worker.js.

const REQ = {
  RECEIVER_MODE: 1,
  BOARD_ID_READ: 9,
  VERSION_STRING_READ: 10,
  SET_SAMPLERATE: 12,
  SET_FREQ: 13,
  SET_LNA_GAIN: 14,
  SET_MIXER_GAIN: 15,
  SET_VGA_GAIN: 16,
  SET_LNA_AGC: 17,
  SET_MIXER_AGC: 18,
  GET_SAMPLERATES: 25,
  SET_PACKING: 26,
};

// Tabel „linearity” din libairspy (index 0 = câștig maxim)
const LIN_VGA = [13, 12, 11, 11, 11, 11, 11, 10, 10, 10, 10, 10, 10, 10, 10, 10, 9, 8, 7, 6, 5, 4];
const LIN_MIXER = [12, 12, 11, 9, 8, 7, 6, 6, 5, 0, 0, 1, 0, 0, 2, 2, 1, 1, 1, 1, 0, 0];
const LIN_LNA = [14, 14, 14, 13, 12, 10, 9, 9, 8, 9, 8, 6, 5, 3, 1, 0, 0, 0, 0, 0, 0, 0];

function toBuffer(dv) {
  const b = dv.buffer;
  if (dv.byteOffset === 0 && dv.byteLength === b.byteLength) return b;
  return b.slice(dv.byteOffset, dv.byteOffset + dv.byteLength);
}

export class Airspy {
  static filters = [{ vendorId: 0x1d50, productId: 0x60a1 }];

  constructor(device) {
    this.dev = device;
    this.kind = 'airspy';
    this.q = Promise.resolve();
    this.running = false;
    this.rates = [10000000, 2500000];
    this.info = 'Airspy';
  }

  _serial(fn) {
    const p = this.q.then(fn);
    this.q = p.catch(() => {});
    return p;
  }

  async _in(request, value, index, len) {
    const r = await this.dev.controlTransferIn(
      { requestType: 'vendor', recipient: 'device', request, value, index }, len);
    if (r.status !== 'ok') throw new Error('Airspy control IN: ' + r.status);
    return new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.byteLength);
  }

  async _out(request, value, index, data) {
    const setup = { requestType: 'vendor', recipient: 'device', request, value, index };
    const r = data ? await this.dev.controlTransferOut(setup, data) : await this.dev.controlTransferOut(setup);
    if (r.status !== 'ok') throw new Error('Airspy control OUT: ' + r.status);
  }

  async open() {
    const d = this.dev;
    await d.open();
    if (!d.configuration) await d.selectConfiguration(1);
    await d.claimInterface(0);
    await this._out(REQ.RECEIVER_MODE, 0, 0);

    let version = '';
    try {
      const v = await this._in(REQ.VERSION_STRING_READ, 0, 0, 127);
      version = new TextDecoder().decode(v).replace(/\0[\s\S]*$/, '').trim();
    } catch (e) { /* firmware vechi */ }

    try {
      const c = await this._in(REQ.GET_SAMPLERATES, 0, 0, 4);
      const n = new DataView(c.buffer, c.byteOffset, 4).getUint32(0, true);
      if (n > 0 && n < 32) {
        const l = await this._in(REQ.GET_SAMPLERATES, 0, n, n * 4);
        const dv = new DataView(l.buffer, l.byteOffset, l.byteLength);
        const rates = [];
        for (let i = 0; i < n; i++) rates.push(dv.getUint32(i * 4, true));
        if (rates.length) this.rates = rates;
      }
    } catch (e) { /* păstrăm valorile implicite */ }

    try { await this._in(REQ.SET_PACKING, 0, 0, 1); } catch (e) { /* ignorăm */ }

    const mini = /mini/i.test(version) || this.rates.includes(6000000);
    this.info = `${mini ? 'Airspy Mini' : 'Airspy R2'}${version ? ' · ' + version.split(' ')[0] : ''}`;
  }

  // Alege cea mai mică rată suportată (2.5 MS/s la R2, 3 MS/s la Mini).
  configure() {
    return this._serial(async () => {
      const rate = Math.min(...this.rates);
      const idx = this.rates.indexOf(rate);
      try { await this.dev.clearHalt('in', 1); } catch (e) { /* ignore */ }
      await this._in(REQ.SET_SAMPLERATE, 0, idx, 1);
      this.rate = rate;
      return { inRate: rate * 2 }; // eșantioane reale/s
    });
  }

  setFrequency(hz) {
    return this._serial(async () => {
      const b = new Uint8Array(4);
      new DataView(b.buffer).setUint32(0, Math.round(hz), true);
      await this._out(REQ.SET_FREQ, 0, 0, b);
    });
  }

  // gain: 0..21 (profil linearity) sau null pentru AGC
  setGain(gain) {
    return this._serial(async () => {
      if (gain == null) {
        await this._in(REQ.SET_VGA_GAIN, 0, 8, 1);
        await this._in(REQ.SET_LNA_AGC, 0, 1, 1);
        await this._in(REQ.SET_MIXER_AGC, 0, 1, 1);
        return;
      }
      const i = 21 - Math.max(0, Math.min(21, Math.round(gain)));
      await this._in(REQ.SET_MIXER_AGC, 0, 0, 1);
      await this._in(REQ.SET_LNA_AGC, 0, 0, 1);
      await this._in(REQ.SET_VGA_GAIN, 0, LIN_VGA[i], 1);
      await this._in(REQ.SET_MIXER_GAIN, 0, LIN_MIXER[i], 1);
      await this._in(REQ.SET_LNA_GAIN, 0, LIN_LNA[i], 1);
    });
  }

  setPpm() { return Promise.resolve(); }

  async startStream(onData, onError) {
    await this._serial(async () => {
      await this._out(REQ.RECEIVER_MODE, 0, 0);
      try { await this.dev.clearHalt('in', 1); } catch (e) { /* ignore */ }
      await this._out(REQ.RECEIVER_MODE, 1, 0);
    });
    this.running = true;
    for (let i = 0; i < 8; i++) this._pump(onData, onError);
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
    try { await this._out(REQ.RECEIVER_MODE, 0, 0); } catch (e) { /* ignore */ }
    try { await this.dev.close(); } catch (e) { /* ignore */ }
  }
}
