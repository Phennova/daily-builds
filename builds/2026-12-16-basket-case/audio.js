// Basket Case - WebAudio, all generated in code.
(function (root) {
  'use strict';
  function Audio() { this.ctx = null; this.muted = false; this.master = null; }
  const A = Audio.prototype;

  A.init = function () {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = root.AudioContext || root.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.8; this.master.connect(c.destination);
    // shared noise buffer
    const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    let b = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b = 0.97 * b + 0.03 * w; d[i] = w * 0.5 + b * 3; }
    this.noise = buf;
    const loop = (freq, q, type) => {
      const s = c.createBufferSource(); s.buffer = buf; s.loop = true;
      const f = c.createBiquadFilter(); f.type = type || 'lowpass'; f.frequency.value = freq; f.Q.value = q;
      const gn = c.createGain(); gn.gain.value = 0;
      s.connect(f); f.connect(gn); gn.connect(this.master); s.start();
      return { f, g: gn };
    };
    this.engine = loop(320, 0.7);          // engine rumble
    this.wind = loop(1400, 0.5, 'bandpass'); // canopy wind
    this.flow = loop(700, 4, 'bandpass');   // fuel rushing
    const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 58;
    const of = c.createBiquadFilter(); of.type = 'lowpass'; of.frequency.value = 180;
    this.whine = c.createGain(); this.whine.gain.value = 0;
    o.connect(of); of.connect(this.whine); this.whine.connect(this.master); o.start();
    this.osc = o;
  };
  A.setMuted = function (m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05);
  };
  A.stopLoops = function () {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    for (const l of [this.engine, this.wind, this.flow]) l.g.gain.setTargetAtTime(0, t, 0.1);
    this.whine.gain.setTargetAtTime(0, t, 0.1);
  };
  // continuous update from game state
  A.update = function (sim) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime, e = sim.rec.eng;
    this.engine.g.gain.setTargetAtTime(0.10 + 0.22 * e, t, 0.1);
    this.engine.f.frequency.setTargetAtTime(220 + 380 * e, t, 0.2);
    this.osc.frequency.setTargetAtTime(52 + 40 * e, t, 0.3);
    this.whine.gain.setTargetAtTime(0.025 + 0.04 * e, t, 0.2);
    const gust = Math.min(1, Math.hypot(sim.gu[0], sim.gu[1], sim.gu[2]) / 2);
    this.wind.g.gain.setTargetAtTime(0.03 + 0.08 * gust, t, 0.15);
    this.wind.f.frequency.setTargetAtTime(900 + 1200 * gust, t, 0.2);
    this.flow.g.gain.setTargetAtTime(sim.flowing ? 0.10 : 0, t, 0.2);
  };
  A._env = function (node, t, a, peak, dec) {
    node.gain.setValueAtTime(0.0001, t); node.gain.exponentialRampToValueAtTime(peak, t + a); node.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
  };
  A._tone = function (freq, type, peak, dec, when, slide) {
    const c = this.ctx, t = c.currentTime + (when || 0);
    const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dec);
    o.connect(g); g.connect(this.master); this._env(g, t, 0.005, peak, dec); o.start(t); o.stop(t + dec + 0.05);
  };
  A._burst = function (freq, q, type, peak, dec) {
    const c = this.ctx, t = c.currentTime;
    const s = c.createBufferSource(); s.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); s.connect(f); f.connect(g); g.connect(this.master);
    this._env(g, t, 0.004, peak, dec); s.start(t, Math.random()); s.stop(t + dec + 0.05);
  };
  A.sfx = function (type) {
    if (!this.ctx || this.muted) return;
    switch (type) {
      case 'plug': this._tone(90, 'sine', 0.6, 0.25, 0, 45); this._burst(900, 2, 'bandpass', 0.35, 0.08); this._tone(1240, 'triangle', 0.12, 0.12, 0.05); break;
      case 'soft': this._burst(600, 3, 'bandpass', 0.2, 0.1); break;
      case 'rim': case 'spokes': for (const f of [523, 1187, 1663, 2391]) this._tone(f * (0.97 + Math.random() * 0.06), 'sine', 0.14, 0.7); this._burst(3000, 1, 'highpass', 0.25, 0.05); break;
      case 'slap': this._burst(220, 1, 'lowpass', 0.9, 0.18); this._tone(70, 'sine', 0.6, 0.2); break;
      case 'whip': this._burst(2500, 0.7, 'highpass', 0.6, 0.12); this._tone(380, 'sawtooth', 0.12, 0.35, 0, 90); break;
      case 'break': this._burst(1800, 0.5, 'highpass', 0.9, 0.3); this._burst(160, 1, 'lowpass', 1, 0.5); break;
      case 'pulloff': case 'sideload': this._burst(1200, 1, 'bandpass', 0.5, 0.35); this._tone(140, 'sine', 0.3, 0.15); break;
      case 'flow': this._tone(880, 'sine', 0.12, 0.12); this._tone(1320, 'sine', 0.12, 0.18, 0.1); break;
      case 'done': [660, 880, 1100].forEach((f, i) => this._tone(f, 'triangle', 0.16, 0.35, i * 0.12)); break;
      case 'bingo': this._tone(440, 'square', 0.12, 0.3); this._tone(330, 'square', 0.12, 0.5, 0.3); break;
      case 'click': this._tone(1800, 'sine', 0.06, 0.04); break;
      case 'warn': this._tone(1000, 'square', 0.05, 0.08); break;
    }
  };
  root.BasketAudio = Audio;
})(this);
