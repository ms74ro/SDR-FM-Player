// SDR Radio Player – Copyright (c) 2026 ms74ro – licență MIT (vezi LICENSE)
// Buffer circular stereo: primește audio de la DSP worker și îl redă.
class FmPlayerProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.cap = Math.floor(sampleRate * 2);
    this.L = new Float32Array(this.cap);
    this.R = new Float32Array(this.cap);
    this.w = 0; this.r = 0; this.count = 0;
    this.target = Math.floor(sampleRate * 0.25);
    this.playing = false;
    this.ctr = 0;
    this.dsp = null;
    this.port.onmessage = (e) => {
      const d = e.data || {};
      if (d.port) {
        this.dsp = d.port;
        this.dsp.onmessage = (ev) => this.push(ev.data);
      }
      if (d.flush) { this.count = 0; this.r = this.w; this.playing = false; }
      if (d.target) this.target = Math.floor(sampleRate * d.target);
    };
  }

  push(d) {
    const s = d.s, n = d.n >> 1, cap = this.cap;
    for (let i = 0; i < n; i++) {
      if (this.count >= cap) { this.r = (this.r + 1) % cap; this.count--; }
      this.L[this.w] = s[2 * i];
      this.R[this.w] = s[2 * i + 1];
      this.w = (this.w + 1) % cap;
      this.count++;
    }
  }

  process(inputs, outputs) {
    const out = outputs[0];
    const oL = out[0], oR = out[1] || out[0], n = oL.length, cap = this.cap;
    if (!this.playing && this.count >= this.target) this.playing = true;
    if (this.playing) {
      for (let i = 0; i < n; i++) {
        if (this.count > 0) {
          oL[i] = this.L[this.r]; oR[i] = this.R[this.r];
          this.r = (this.r + 1) % cap; this.count--;
        } else {
          oL[i] = 0; oR[i] = 0; this.playing = false;
        }
      }
    }
    this.ctr += n;
    if (this.ctr >= sampleRate / 10 && this.dsp) {
      this.ctr = 0;
      this.dsp.postMessage({ fill: this.count, target: this.target });
    }
    return true;
  }
}

registerProcessor('fm-player', FmPlayerProcessor);
