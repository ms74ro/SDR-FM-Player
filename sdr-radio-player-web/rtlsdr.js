// SPDX-License-Identifier: GPL-2.0-or-later
//
// Driver WebUSB pentru RTL2832U + tunerele Rafael Micro R820T / R820T2 / R828D
// (inclusiv RTL-SDR Blog V3 și V4), parte din SDR Radio Player.
//
// Port în JavaScript al logicii din librtlsdr și tuner_r82xx.c:
//   Copyright (C) 2012-2014 by Steve Markgraf <steve@steve-m.de>
//   Copyright (C) 2012 by Dimitri Stolnikov <horiz0n@gmx.net>
//   Copyright (C) 2013 Mauro Carvalho Chehab
// cu modificările RTL-SDR Blog pentru V4 (https://github.com/rtlsdrblog/rtl-sdr-blog).
// Port JavaScript: Copyright (C) 2026 ms74ro
//
// Acest fișier este software liber; îl puteți redistribui și/sau modifica în condițiile
// GNU General Public License publicată de Free Software Foundation, versiunea 2 sau
// (la alegerea dumneavoastră) orice versiune ulterioară. Este distribuit FĂRĂ NICIO GARANȚIE.
// Textul licenței: LICENSES/GPL-2.0.txt în repository sau https://www.gnu.org/licenses/

import { T } from './i18n.js';

const BLOCK_USB = 1;
const BLOCK_IIC = 6;
const USB_SYSCTL = 0x2000;
const USB_EPA_CTL = 0x2148;
const USB_EPA_MAXPKT = 0x2158;
const SYS_DEMOD_CTL = 0x3000;
const SYS_DEMOD_CTL_1 = 0x300b;
const BLOCK_SYS = 2;
const RTL_XTAL = 28800000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const FIR_DEFAULT = [-54, -36, -41, -40, -32, -14, 14, 53, 101, 156, 215, 273, 327, 372, 404, 421];

// Câștiguri disponibile pentru R82xx, în zecimi de dB.
export const RTL_GAINS = [0, 9, 14, 27, 37, 77, 87, 125, 144, 157, 166, 197, 207, 229, 254, 280,
  297, 328, 338, 364, 372, 386, 402, 421, 434, 439, 445, 480, 496];

function toBuffer(dv) {
  const b = dv.buffer;
  if (dv.byteOffset === 0 && dv.byteLength === b.byteLength) return b;
  return b.slice(dv.byteOffset, dv.byteOffset + dv.byteLength);
}

export class RtlSdr {
  static filters = [
    { vendorId: 0x0bda, productId: 0x2838 },
    { vendorId: 0x0bda, productId: 0x2832 },
  ];

  constructor(device) {
    this.dev = device;
    this.kind = 'rtl';
    this.q = Promise.resolve();
    this.running = false;
    this.ppm = 0;
    this.info = 'RTL-SDR';
  }

  _serial(fn) {
    const p = this.q.then(fn);
    this.q = p.catch(() => {});
    return p;
  }

  // ---------- acces la registre ----------
  // Reîncearcă transferurile care eșuează tranzitoriu (frecvent pe Windows/WinUSB).
  async _retry(fn, tries = 3, what = '') {
    let err;
    for (let i = 0; i < tries; i++) {
      try { return await fn(); } catch (e) {
        err = e;
        if (e.name !== 'NetworkError') break;
        await sleep(5 + 10 * i);
      }
    }
    const e2 = new Error(`${err.message} [${what}; ${T('pas')}: ${this.step || '?'}]`);
    e2.name = err.name;
    throw e2;
  }

  async _ctrlIn(value, index, len, tries) {
    const r = await this._retry(() => this.dev.controlTransferIn(
      { requestType: 'vendor', recipient: 'device', request: 0, value, index }, len), tries,
      `IN val=0x${value.toString(16)} idx=0x${index.toString(16)} len=${len}`);
    if (r.status !== 'ok') throw new Error('USB control IN: ' + r.status);
    return new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.byteLength);
  }

  async _ctrlOut(value, index, bytes, tries) {
    const data = new Uint8Array(bytes);
    const r = await this._retry(() => this.dev.controlTransferOut(
      { requestType: 'vendor', recipient: 'device', request: 0, value, index }, data), tries,
      `OUT val=0x${value.toString(16)} idx=0x${index.toString(16)} date=${Array.from(data, (b) => b.toString(16)).join(' ')}`);
    if (r.status !== 'ok') throw new Error('USB control OUT: ' + r.status);
  }

  readArray(block, addr, len) { return this._ctrlIn(addr, block << 8, len); }
  writeArray(block, addr, bytes) { return this._ctrlOut(addr, (block << 8) | 0x10, bytes); }
  writeReg(block, addr, val, len) {
    return this.writeArray(block, addr, len === 1 ? [val & 0xff] : [(val >> 8) & 0xff, val & 0xff]);
  }

  async demodRead(page, addr, len) {
    const d = await this._ctrlIn((addr << 8) | 0x20, page, len);
    return len === 1 ? d[0] : d[0] | (d[1] << 8);
  }

  async demodWrite(page, addr, val, len) {
    await this._ctrlOut((addr << 8) | 0x20, 0x10 | page,
      len === 1 ? [val & 0xff] : [(val >> 8) & 0xff, val & 0xff]);
    await this.demodRead(0x0a, 0x01, 1);
  }

  i2cWrite(addr, bytes) { return this.writeArray(BLOCK_IIC, addr, bytes); }
  i2cRead(addr, len) { return this.readArray(BLOCK_IIC, addr, len); }
  async i2cReadReg(addr, reg) {
    await this.i2cWrite(addr, [reg]);
    return (await this.i2cRead(addr, 1))[0];
  }
  async _probe(addr) {
    try {
      await this._ctrlOut(addr, (BLOCK_IIC << 8) | 0x10, [0x00], 1);
      const d = await this._ctrlIn(addr, BLOCK_IIC << 8, 1, 1);
      return d[0] === 0x69;
    } catch (e) { return false; }
  }
  // Repeater-ul I2C (registrul demod 1/0x01, bitul 3) leagă magistrala I2C a tunerului.
  // RTL2832U poate refuza comanda imediat după un reset al demodulatorului, așa că o reîncercăm
  // și verificăm starea reală prin citire.
  async setI2cRepeater(on) {
    if (this.repeater === on) return;
    const val = on ? 0x18 : 0x10;
    let wrote = false;
    for (let i = 0; i < 8; i++) {
      try { await this._ctrlOut((0x01 << 8) | 0x20, 0x11, [val], 1); wrote = true; } catch (e) { /* reîncercăm */ }
      try {
        const r = await this.demodRead(1, 0x01, 1);
        if (((r & 0x08) !== 0) === on) { this.repeater = on; return; }
      } catch (e) { /* reîncercăm */ }
      await sleep(10 + 15 * i);
    }
    if (wrote) { // scrierea a reușit, dar citirea nu confirmă: mergem mai departe
      console.warn('[RTL] starea repeater-ului I2C nu a putut fi confirmată');
      this.repeater = on;
      return;
    }
    this.repeater = undefined;
    throw new Error(on ? T('Cipul RTL2832U nu a acceptat deschiderea repeater-ului I2C.') : T('Cipul RTL2832U nu a acceptat închiderea repeater-ului I2C.'));
  }

  async readReg(block, addr) { return (await this.readArray(block, addr, 1))[0]; }
  // GPIO-uri RTL2832U (folosit de RTL-SDR Blog V4 pentru comutatorul de intrare)
  async setGpio(gpio, on) {
    const bit = 1 << gpio;
    const GPO = 0x3001, GPOE = 0x3003, GPD = 0x3004;
    let r = await this.readReg(BLOCK_SYS, GPD);
    await this.writeReg(BLOCK_SYS, GPD, r & ~bit, 1);
    r = await this.readReg(BLOCK_SYS, GPOE);
    await this.writeReg(BLOCK_SYS, GPOE, r | bit, 1);
    r = await this.readReg(BLOCK_SYS, GPO);
    await this.writeReg(BLOCK_SYS, GPO, on ? r | bit : r & ~bit, 1);
  }

  // ---------- inițializare ----------
  async open() {
    const d = this.dev;
    this.step = T('deschidere USB');
    await d.open();
    if (!d.configuration) await d.selectConfiguration(1);
    await d.claimInterface(0);
    try { await d.clearHalt('in', 1); } catch (e) { /* resetează canalul de date rămas dintr-o sesiune anterioară */ }
    this.step = T('primul transfer de control');
    try {
      await this.writeReg(BLOCK_USB, USB_SYSCTL, 0x09, 1);
    } catch (e) {
      await d.reset();
      await this.writeReg(BLOCK_USB, USB_SYSCTL, 0x09, 1);
    }
    this.step = T('inițializare RTL2832U');
    await this._initBaseband();
    this.step = T('detectare tuner');
    await this.setI2cRepeater(true);

    let chip = null;
    if (await this._probe(0x34)) chip = 'R820T';
    else if (await this._probe(0x74)) chip = 'R828D';
    if (!chip) {
      await this.setI2cRepeater(false);
      throw new Error(T('Tuner nesuportat: playerul funcționează cu stick-uri RTL-SDR cu R820T/R820T2/R828D.'));
    }
    const isV4 = d.manufacturerName === 'RTLSDRBlog' && d.productName === 'Blog V4';
    const xtal = chip === 'R828D' && !isV4 ? 16000000 : RTL_XTAL;

    // dezactivează Zero-IF, doar intrarea ADC-I, IF 3.57 MHz, inversare spectru
    this.step = T('configurare demodulator');
    await this.demodWrite(1, 0xb1, 0x1a, 1);
    await this.demodWrite(0, 0x08, 0x4d, 1);
    await this._setIfFreq(3570000);
    await this.demodWrite(1, 0x15, 0x01, 1);

    this.tuner = new R82xx(this, chip === 'R828D' ? 0x74 : 0x34, chip, xtal, isV4);
    this.step = T('inițializare tuner {0}', chip);
    await this.tuner.init();
    this.info = `${isV4 ? 'RTL-SDR Blog V4' : (d.productName || 'RTL-SDR')} · ${chip === 'R820T' ? 'R820T/T2' : 'R828D'}`;
  }

  async _initBaseband() {
    await this.writeReg(BLOCK_USB, USB_SYSCTL, 0x09, 1);
    await this.writeReg(BLOCK_USB, USB_EPA_MAXPKT, 0x0002, 2);
    await this.writeReg(BLOCK_USB, USB_EPA_CTL, 0x1002, 2);
    await this.writeReg(BLOCK_SYS, SYS_DEMOD_CTL_1, 0x22, 1);
    await this.writeReg(BLOCK_SYS, SYS_DEMOD_CTL, 0xe8, 1);
    await this.demodWrite(1, 0x01, 0x14, 1);
    await this.demodWrite(1, 0x01, 0x10, 1);
    await this.demodWrite(1, 0x15, 0x00, 1);
    await this.demodWrite(1, 0x16, 0x0000, 2);
    for (let i = 0; i < 6; i++) await this.demodWrite(1, 0x16 + i, 0x00, 1);
    await this._setFir();
    await this.demodWrite(0, 0x19, 0x05, 1);
    await this.demodWrite(1, 0x93, 0xf0, 1);
    await this.demodWrite(1, 0x94, 0x0f, 1);
    await this.demodWrite(1, 0x11, 0x00, 1);
    await this.demodWrite(1, 0x04, 0x00, 1);
    await this.demodWrite(0, 0x61, 0x60, 1);
    await this.demodWrite(0, 0x06, 0x80, 1);
    await this.demodWrite(1, 0xb1, 0x1b, 1);
    await this.demodWrite(0, 0x0d, 0x83, 1);
  }

  async _setFir() {
    const fir = new Uint8Array(20);
    for (let i = 0; i < 8; i++) fir[i] = FIR_DEFAULT[i] & 0xff;
    for (let i = 0; i < 8; i += 2) {
      const v0 = FIR_DEFAULT[8 + i], v1 = FIR_DEFAULT[8 + i + 1];
      const o = 8 + (i * 3) / 2;
      fir[o] = (v0 >> 4) & 0xff;
      fir[o + 1] = ((v0 << 4) | ((v1 >> 8) & 0x0f)) & 0xff;
      fir[o + 2] = v1 & 0xff;
    }
    for (let i = 0; i < 20; i++) await this.demodWrite(1, 0x1c + i, fir[i], 1);
  }

  async _setIfFreq(freq) {
    const ifFreq = -Math.trunc((freq * 4194304) / RTL_XTAL);
    await this.demodWrite(1, 0x19, (ifFreq >> 16) & 0x3f, 1);
    await this.demodWrite(1, 0x1a, (ifFreq >> 8) & 0xff, 1);
    await this.demodWrite(1, 0x1b, ifFreq & 0xff, 1);
  }

  async _setSampleFreqCorr(ppm) {
    const offs = Math.trunc((-ppm * 16777216) / 1e6);
    await this.demodWrite(1, 0x3f, offs & 0xff, 1);
    await this.demodWrite(1, 0x3e, (offs >> 8) & 0x3f, 1);
  }

  // ---------- API folosit de player ----------
  configure(rate = 2048000) {
    return this._serial(async () => {
      this.step = T('setare rată de eșantionare');
      const ratio = Math.floor((RTL_XTAL * 4194304) / rate) & 0x0ffffffc;
      const realRatio = ratio | ((ratio & 0x08000000) << 1);
      const realRate = (RTL_XTAL * 4194304) / realRatio;
      this.step = T('filtru IF tuner');
      await this.setI2cRepeater(true);
      const intFreq = await this.tuner.setBandwidth(Math.round(realRate));
      await this._setIfFreq(intFreq);
      this.step = T('setare rată de eșantionare');
      await this.demodWrite(1, 0x9f, (ratio >> 16) & 0xffff, 2);
      await this.demodWrite(1, 0xa1, ratio & 0xffff, 2);
      await this._setSampleFreqCorr(this.ppm);
      await this.demodWrite(1, 0x01, 0x14, 1);
      await this.demodWrite(1, 0x01, 0x10, 1);
      this.repeater = false; // soft reset-ul închide repeater-ul
      await sleep(30);
      await this.setI2cRepeater(true);
      this.rate = realRate;
      return { inRate: realRate };
    });
  }

  setFrequency(hz) {
    return this._serial(async () => {
      this.step = T('acord: repeater I2C');
      await this.setI2cRepeater(true);
      await this.tuner.setFreq(Math.round(hz));
      return { locked: this.tuner.locked };
    });
  }

  // gain: zecimi de dB, sau null pentru AGC
  setGain(gain) {
    return this._serial(async () => {
      this.step = T('setare câștig');
      await this.setI2cRepeater(true);
      await this.tuner.setGain(gain);
    });
  }

  setPpm(ppm) {
    return this._serial(async () => {
      this.ppm = ppm;
      this.tuner.ppm = ppm;
      await this._setSampleFreqCorr(ppm);
    });
  }

  async startStream(onData, onError) {
    await this._serial(async () => {
      this.step = T('pornire flux');
      await this.writeReg(BLOCK_USB, USB_EPA_CTL, 0x1002, 2);
      try { await this.dev.clearHalt('in', 1); } catch (e) { /* ignore */ }
      await this.writeReg(BLOCK_USB, USB_EPA_CTL, 0x0000, 2);
    });
    this.step = T('flux de date');
    this.running = true;
    this.pumps = [];
    for (let i = 0; i < 8; i++) this.pumps.push(this._pump(onData, onError));
  }

  async _pump(onData, onError) {
    while (this.running) {
      let r;
      try {
        r = await this.dev.transferIn(1, 65536);
      } catch (e) {
        if (this.running) { this.running = false; onError(e); }
        return;
      }
      if (!this.running) return;
      if (r.status === 'ok' && r.data && r.data.byteLength) onData(toBuffer(r.data));
      else if (r.status === 'stall') { try { await this.dev.clearHalt('in', 1); } catch (e) { /* ignore */ } }
    }
  }

  // Oprire curată (ca rtlsdr_close): oprește FIFO-ul, așteaptă transferurile în curs,
  // oprește demodulatorul, eliberează interfața. Fără asta, pe Windows stick-ul putea rămâne
  // blocat până la scoaterea din port.
  async close() {
    this.running = false;
    try { await this.writeReg(BLOCK_USB, USB_EPA_CTL, 0x1002, 2); } catch (e) { /* ignore */ }
    if (this.pumps) await Promise.race([Promise.allSettled(this.pumps), sleep(300)]);
    try { await this.dev.clearHalt('in', 1); } catch (e) { /* ignore */ }
    try { await this.writeReg(BLOCK_SYS, SYS_DEMOD_CTL, 0x20, 1); } catch (e) { /* ignore */ }
    try { await this.dev.releaseInterface(0); } catch (e) { /* ignore */ }
    try { await this.dev.close(); } catch (e) { /* ignore */ }
  }
}

// ======================= Tuner R82xx =======================

const R82_INIT = [
  0x83, 0x32, 0x75, // 05-07
  0xc0, 0x40, 0xd6, 0x6c, // 08-0b
  0xf5, 0x63, 0x75, 0x68, // 0c-0f
  0x6c, 0x83, 0x80, 0x00, // 10-13
  0x0f, 0x00, 0xc0, 0x30, // 14-17
  0x48, 0xcc, 0x60, 0x00, // 18-1b
  0x54, 0xae, 0x4a, 0xc0, // 1c-1f
];

// [MHz, open_d, rf_mux_ploy, tf_c]
const FREQ_RANGES = [
  [0, 0x08, 0x02, 0xdf], [50, 0x08, 0x02, 0xbe], [55, 0x08, 0x02, 0x8b], [60, 0x08, 0x02, 0x7b],
  [65, 0x08, 0x02, 0x69], [70, 0x08, 0x02, 0x58], [75, 0x00, 0x02, 0x44], [80, 0x00, 0x02, 0x44],
  [90, 0x00, 0x02, 0x34], [100, 0x00, 0x02, 0x34], [110, 0x00, 0x02, 0x24], [120, 0x00, 0x02, 0x24],
  [140, 0x00, 0x02, 0x14], [180, 0x00, 0x02, 0x13], [220, 0x00, 0x02, 0x13], [250, 0x00, 0x02, 0x11],
  [280, 0x00, 0x02, 0x00], [310, 0x00, 0x41, 0x00], [450, 0x00, 0x41, 0x00], [588, 0x00, 0x40, 0x00],
  [650, 0x00, 0x40, 0x00],
];

const LNA_STEPS = [0, 9, 13, 40, 38, 13, 31, 22, 26, 31, 26, 14, 19, 5, 35, 13];
const MIX_STEPS = [0, 5, 10, 10, 19, 9, 10, 25, 17, 10, 8, 16, 13, 6, 3, -8];

function bitrev(b) {
  const lut = [0x0, 0x8, 0x4, 0xc, 0x2, 0xa, 0x6, 0xe, 0x1, 0x9, 0x5, 0xd, 0x3, 0xb, 0x7, 0xf];
  return (lut[b & 0xf] << 4) | lut[b >> 4];
}

class R82xx {
  constructor(rtl, addr, chip, xtal, isV4) {
    this.rtl = rtl;
    this.addr = addr;
    this.chip = chip;
    this.xtal = xtal;
    this.isV4 = isV4;
    this.ppm = 0;
    this.regs = new Uint8Array(32);
    this.intFreq = 3570000;
    this.input = -1;
  }

  get ref() { return this.xtal * (1 + this.ppm / 1e6); }

  // Scriere I2C cu recuperare: dacă tunerul nu confirmă, redeschidem repeater-ul I2C și reîncercăm.
  async _i2cWriteSafe(bytes) {
    const hex = (v) => '0x' + v.toString(16).padStart(2, '0');
    for (let attempt = 0; ; attempt++) {
      try {
        await this.rtl.i2cWrite(this.addr, bytes);
        return;
      } catch (e) {
        if (attempt >= 2) {
          const err = new Error(`${e.message} ${T('(I2C {0}, reg {1}, {2} octeți)', hex(this.addr), hex(bytes[0]), bytes.length - 1)}`);
          err.name = e.name;
          throw err;
        }
        await sleep(50 * (attempt + 1));
        this.rtl.repeater = undefined; // forțăm retrimiterea comenzii
        try { await this.rtl.setI2cRepeater(true); } catch (e2) { /* ignorăm */ }
      }
    }
  }

  async write(reg, vals) {
    for (let i = 0; i < vals.length; i += 7) {
      await this._i2cWriteSafe([reg + i, ...vals.slice(i, i + 7)]);
    }
    for (let i = 0; i < vals.length; i++) this.regs[reg + i] = vals[i];
  }
  writeReg(reg, val) { return this.write(reg, [val & 0xff]); }
  writeRegMask(reg, val, mask) {
    return this.write(reg, [((this.regs[reg] & ~mask) | (val & mask)) & 0xff]);
  }
  async read(len) {
    await this._i2cWriteSafe([0x00]);
    const d = await this.rtl.i2cRead(this.addr, len);
    return Array.from(d, bitrev);
  }

  async init() {
    const base = this.rtl.step;
    this.rtl.step = T('{0} / registre inițiale', base);
    await this.write(0x05, R82_INIT);
    this.rtl.step = T('{0} / calibrare filtru', base);
    await this._setTvStandard();
    this.rtl.step = T('{0} / configurare LNA', base);
    try {
      await this._sysFreqSel();
    } catch (e) {
      // Setările LNA doar optimizează sensibilitatea; continuăm cu valorile implicite.
      console.warn('[R82XX] configurarea LNA a eșuat:', e);
      this.rtl.warning = T('Configurarea LNA a tunerului a eșuat ({0}); recepția poate fi mai slabă.', e.message);
      try { await this.rtl.setI2cRepeater(true); } catch (e2) { /* ignorăm */ }
    }
    this.rtl.step = base;
  }

  async _setTvStandard() {
    this.regs.set(R82_INIT, 5);
    await this.writeRegMask(0x0c, 0x00, 0x0f);
    await this.writeRegMask(0x13, 49, 0x3f);
    await this.writeRegMask(0x1d, 0x00, 0x38);
    this.intFreq = 3570000;
    let cal = 0;
    for (let i = 0; i < 2; i++) {
      await this.writeRegMask(0x0b, 0x6b, 0x60);
      await this.writeRegMask(0x0f, 0x04, 0x04);
      await this.writeRegMask(0x10, 0x00, 0x03);
      await this._setPll(56000000);
      await this.writeRegMask(0x0b, 0x10, 0x10);
      await this.writeRegMask(0x0b, 0x00, 0x10);
      await this.writeRegMask(0x0f, 0x00, 0x04);
      const d = await this.read(5);
      cal = d[4] & 0x0f;
      if (cal && cal !== 0x0f) break;
    }
    if (cal === 0x0f) cal = 0;
    await this.writeRegMask(0x0a, 0x10 | cal, 0x1f);
    await this.writeRegMask(0x0b, 0x6b, 0xef);
    await this.writeRegMask(0x07, 0x00, 0x80);
    await this.writeRegMask(0x06, 0x30, 0x30);
    await this.writeRegMask(0x1e, 0x60, 0x60);
    await this.writeRegMask(0x05, 0x80, 0x80);
    await this.writeRegMask(0x1f, 0x00, 0x80);
    await this.writeRegMask(0x0f, 0x00, 0x80);
    await this.writeRegMask(0x19, 0x60, 0x60);
  }

  async _sysFreqSel() {
    const mixerTop = 0x24;
    await this.writeRegMask(0x1d, 0xe5, 0xc7);
    await this.writeRegMask(0x1c, mixerTop, 0xf8);
    await this.writeReg(0x0d, 0x53);
    await this.writeReg(0x0e, 0x75);
    await this.writeRegMask(0x05, 0x00, 0x60);
    await this.writeRegMask(0x06, 0x00, 0x08);
    await this.writeRegMask(0x11, 0x38, 0x38);
    await this.writeRegMask(0x17, 0xa0, 0x30);
    await this.writeRegMask(0x0a, 0x40, 0x60);
    await this.writeRegMask(0x1d, 0x00, 0x38);
    await this.writeRegMask(0x1c, 0x00, 0x04);
    await this.writeRegMask(0x06, 0x00, 0x40);
    await this.writeRegMask(0x1a, 0x30, 0x30);
    await this.writeRegMask(0x1d, 0x18, 0x38);
    await this.writeRegMask(0x1c, mixerTop, 0x04);
    await this.writeRegMask(0x1e, 14, 0x1f);
    await this.writeRegMask(0x1a, 0x20, 0x30);
  }

  async _setMux(freq) {
    const mhz = freq / 1e6;
    let i = 0;
    for (; i < FREQ_RANGES.length - 1; i++) if (mhz < FREQ_RANGES[i + 1][0]) break;
    const [, openD, rfMux, tfC] = FREQ_RANGES[i];
    await this.writeRegMask(0x17, openD, 0x08);
    await this.writeRegMask(0x1a, rfMux, 0xc3);
    await this.writeReg(0x1b, tfC);
    await this.writeRegMask(0x10, 0x00, 0x0b);
    await this.writeRegMask(0x08, 0x00, 0x3f);
    await this.writeRegMask(0x09, 0x00, 0x3f);
  }

  async _setPll(freq) {
    const vcoMin = 1770000, vcoMax = vcoMin * 2; // kHz
    const freqKhz = Math.round(freq / 1000);
    const pllRef = this.ref;
    await this.writeRegMask(0x10, 0x00, 0x10);
    await this.writeRegMask(0x1a, 0x00, 0x0c);
    await this.writeRegMask(0x12, 0x06, 0xff); // RTL-SDR Blog: curent VCO maxim

    let mixDiv = 2, divNum = 0;
    while (mixDiv <= 64) {
      if (freqKhz * mixDiv >= vcoMin && freqKhz * mixDiv < vcoMax) {
        let b = mixDiv;
        while (b > 2) { b >>= 1; divNum++; }
        break;
      }
      mixDiv <<= 1;
    }
    const data = await this.read(5);
    const vcoPowerRef = this.chip === 'R828D' ? 1 : 2;
    const fine = (data[4] & 0x30) >> 4;
    if (fine > vcoPowerRef) divNum--;
    else if (fine < vcoPowerRef) divNum++;
    await this.writeRegMask(0x10, divNum << 5, 0xe0);

    const vcoFreq = freq * mixDiv;
    const vcoDiv = Math.floor((pllRef + 65536 * vcoFreq) / (2 * pllRef));
    const nint = Math.floor(vcoDiv / 65536);
    const sdm = vcoDiv % 65536;
    if (nint > 128 / vcoPowerRef - 1) throw new Error(T('Frecvență în afara domeniului tunerului ({0} Hz)', freq));
    const ni = Math.floor((nint - 13) / 4);
    const si = nint - 4 * ni - 13;
    await this.writeReg(0x14, ni + (si << 6));
    await this.writeRegMask(0x12, sdm === 0 ? 0x08 : 0x00, 0x08);
    await this.writeReg(0x16, (sdm >> 8) & 0xff);
    await this.writeReg(0x15, sdm & 0xff);

    let locked = false;
    for (let i = 0; i < 2; i++) {
      const d = await this.read(3);
      if (d[2] & 0x40) { locked = true; break; }
      if (i === 0) await this.writeRegMask(0x12, 0x06, 0xff);
    }
    if (!locked) console.warn('[R82XX] PLL nu s-a sincronizat pentru', freq);
    await this.writeRegMask(0x1a, 0x08, 0x08);
    return locked;
  }

  // r82xx_set_bandwidth: filtru IF potrivit ratei de eșantionare; întoarce noua frecvență IF
  async setBandwidth(bw) {
    const LP = [1700000, 1600000, 1550000, 1450000, 1200000, 900000, 700000, 550000, 450000, 350000];
    const HP1 = 350000, HP2 = 380000;
    let reg0a, reg0b, realBw = 0;
    if (bw > 7000000) { reg0a = 0x10; reg0b = 0x0b; this.intFreq = 4570000; }
    else if (bw > 6000000) { reg0a = 0x10; reg0b = 0x2a; this.intFreq = 4570000; }
    else if (bw > LP[0] + HP1 + HP2) { reg0a = 0x10; reg0b = 0x6b; this.intFreq = 3570000; }
    else {
      reg0a = 0x00; reg0b = 0x80; this.intFreq = 2300000;
      if (bw > LP[0] + HP1) { bw -= HP2; this.intFreq += HP2; realBw += HP2; } else reg0b |= 0x20;
      if (bw > LP[0]) { bw -= HP1; this.intFreq += HP1; realBw += HP1; } else reg0b |= 0x40;
      let i = 0;
      for (; i < LP.length; i++) if (bw > LP[i]) break;
      i = Math.max(0, i - 1);
      reg0b |= 15 - i;
      realBw += LP[i];
      this.intFreq -= Math.floor(realBw / 2);
    }
    await this.writeRegMask(0x0a, reg0a, 0x10);
    await this.writeRegMask(0x0b, reg0b, 0xef);
    return this.intFreq;
  }

  async setFreq(freq) {
    const lo = freq + this.intFreq;
    this.rtl.step = T('acord: mux');
    await this._setMux(lo);
    this.rtl.step = T('acord: PLL');
    this.locked = await this._setPll(lo);
    this.rtl.step = T('acord: intrare/notch');
    if (this.isV4) {
      // filtre notch: oprite în banda FM/VHF-III, pornite în rest
      const openD = freq <= 2.2e6 || (freq >= 85e6 && freq <= 112e6) || (freq >= 172e6 && freq <= 242e6) ? 0x00 : 0x08;
      await this.writeRegMask(0x17, openD, 0x08);
      const band = freq <= 28.8e6 ? 0 : freq < 250e6 ? 1 : 2; // HF, VHF, UHF
      if (band !== this.input) {
        this.input = band;
        await this.writeRegMask(0x06, band === 0 ? 0x08 : 0x00, 0x08);
        this.rtl.step = T('acord: GPIO 5');
        await this.rtl.setGpio(5, band !== 0); // comutator upconverter pe loturile noi
        this.rtl.step = T('acord: intrare V4');
        await this.writeRegMask(0x05, band === 1 ? 0x40 : 0x00, 0x40);
        await this.writeRegMask(0x05, band === 2 ? 0x00 : 0x20, 0x20);
      }
    } else if (this.chip === 'R828D') {
      const v = freq > 345e6 ? 0x00 : 0x60;
      if (v !== this.input) { this.input = v; await this.writeRegMask(0x05, v, 0x60); }
    }
  }

  async setGain(gain) {
    if (gain == null) {
      await this.writeRegMask(0x05, 0x00, 0x10);
      await this.writeRegMask(0x07, 0x10, 0x10);
      await this.writeRegMask(0x0c, 0x0b, 0x9f);
      return;
    }
    await this.writeRegMask(0x05, 0x10, 0x10);
    await this.writeRegMask(0x07, 0x00, 0x10);
    await this.read(4);
    await this.writeRegMask(0x0c, 0x08, 0x9f);
    let total = 0, lna = 0, mix = 0;
    for (let i = 0; i < 15; i++) {
      if (total >= gain) break;
      total += LNA_STEPS[++lna];
      if (total >= gain) break;
      total += MIX_STEPS[++mix];
    }
    await this.writeRegMask(0x05, lna, 0x0f);
    await this.writeRegMask(0x07, mix, 0x0f);
  }
}
