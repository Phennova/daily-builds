/* FORTY - UI, feeds, DDC trace, audio, jobs. Uses window.HDCP (hdcp.js). */
(() => {
  'use strict';
  const H = window.HDCP;
  const $ = (s) => document.querySelector(s);
  const params = new URLSearchParams(location.search);
  const reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; }
  function btn(label, cls, fn) { const b = el('button', cls, label); b.type = 'button'; b.addEventListener('click', fn); return b; }
  const sleep = (ms) => new Promise((r) => setTimeout(r, S.fast ? 0 : ms));

  // ---------- persistence ----------
  const SAVE_KEY = 'forty.v1';
  let save = { stars: {}, unlocked: 1, muted: false };
  try { save = Object.assign(save, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); } catch (e) { /* private mode */ }
  const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* ignore */ } };

  // ---------- audio (all generated) ----------
  const Snd = {
    ctx: null, master: null, hissG: null,
    init() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      try { this.ctx = new AC(); } catch (e) { return; }
      const c = this.ctx;
      this.master = c.createGain(); this.master.gain.value = save.muted ? 0 : 0.5; this.master.connect(c.destination);
      const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noise = buf;
      const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3200; bp.Q.value = 0.6;
      this.hissG = c.createGain(); this.hissG.gain.value = 0;
      src.connect(bp); bp.connect(this.hissG); this.hissG.connect(this.master); src.start();
    },
    mute(m) { save.muted = m; persist(); if (this.master) this.master.gain.value = m ? 0 : 0.5; },
    hiss(level) { if (this.hissG) this.hissG.gain.setTargetAtTime(0.05 * level, this.ctx.currentTime, 0.15); },
    tone(f, dur, type, vol, when) {
      if (!this.ctx) return; const c = this.ctx, t = c.currentTime + (when || 0);
      const o = c.createOscillator(), g = c.createGain(); o.type = type || 'square'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.08, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
    },
    tick() { this.tone(2400 + Math.random() * 400, 0.025, 'square', 0.03); },
    key(n) { this.tone(500 + n * 18, 0.06, 'triangle', 0.08); },
    buzz() { this.tone(110, 0.25, 'sawtooth', 0.09); this.tone(116, 0.25, 'sawtooth', 0.07); },
    chord() { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this.tone(f, 0.9, 'sine', 0.07, i * 0.06)); },
    crunch() {
      if (!this.ctx) return; const c = this.ctx, t = c.currentTime;
      const s = c.createBufferSource(); s.buffer = this.noise; const f = c.createBiquadFilter(); f.type = 'lowpass';
      f.frequency.setValueAtTime(2500, t); f.frequency.exponentialRampToValueAtTime(200, t + 0.12);
      const g = c.createGain(); g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random()); s.stop(t + 0.15);
    },
  };

  // ---------- procedural scenes ----------
  const FW = 192, FH = 108;
  function hash(a, b) { let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function drawScene(g, name, t) {
    g.save();
    if (name === 'carrier') {
      let gr = g.createLinearGradient(0, 0, 0, 66); gr.addColorStop(0, '#1d2b4f'); gr.addColorStop(0.6, '#a2557a'); gr.addColorStop(1, '#f39a52');
      g.fillStyle = gr; g.fillRect(0, 0, FW, 66);
      g.fillStyle = '#ffd98a'; g.beginPath(); g.arc(146, 62, 13, 0, Math.PI * 2); g.fill();
      gr = g.createLinearGradient(0, 66, 0, FH); gr.addColorStop(0, '#3a3552'); gr.addColorStop(1, '#0f1626');
      g.fillStyle = gr; g.fillRect(0, 66, FW, FH - 66);
      g.fillStyle = 'rgba(255,200,120,.55)';
      for (let i = 0; i < 9; i++) { const w = 22 - i * 2 + Math.sin(t * 2 + i) * 3; g.fillRect(146 - w / 2, 68 + i * 4, w, 1.5); }
      g.fillStyle = '#121419';
      g.beginPath(); g.moveTo(14, 62); g.lineTo(124, 62); g.lineTo(118, 72); g.lineTo(24, 72); g.closePath(); g.fill();
      g.fillRect(96, 52, 9, 10); g.fillRect(99, 46, 2, 6);
      const p = (t % 5) / 5;
      if (p < 0.85) {
        const x = 30 + p * 210, y = 60 - p * p * 70;
        g.fillStyle = 'rgba(220,220,230,.35)'; for (let k = 1; k < 6; k++) { const q = Math.max(0, p - k * 0.02); g.fillRect(30 + q * 210, 60 - q * q * 70, 2, 1); }
        g.fillStyle = '#16181d'; g.beginPath(); g.moveTo(x + 7, y - p * 3); g.lineTo(x - 5, y - 2); g.lineTo(x - 5, y + 2); g.closePath(); g.fill();
        g.fillStyle = '#ffb347'; g.fillRect(x - 8, y - 1, 3, 2);
      }
    } else if (name === 'hud') {
      const roll = Math.sin(t * 0.6) * 0.35, pitch = Math.sin(t * 0.4) * 10;
      g.translate(FW / 2, FH / 2); g.rotate(roll);
      g.fillStyle = '#3c6ea6'; g.fillRect(-200, -200 + pitch, 400, 200);
      g.fillStyle = '#6a5233'; g.fillRect(-200, pitch, 400, 200);
      g.strokeStyle = '#8dff9e'; g.fillStyle = '#8dff9e'; g.lineWidth = 1; g.font = '7px monospace';
      for (let k = -3; k <= 3; k++) {
        if (!k) continue; const y = pitch - k * 14;
        g.beginPath(); g.moveTo(-26, y); g.lineTo(-10, y); g.moveTo(10, y); g.lineTo(26, y); g.stroke();
        g.fillText(String(Math.abs(k * 5)), 29, y + 2);
      }
      g.beginPath(); g.moveTo(-60, pitch); g.lineTo(60, pitch); g.stroke();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.strokeStyle = '#8dff9e'; g.fillStyle = '#8dff9e'; g.font = '8px monospace';
      g.beginPath(); g.moveTo(84, 54); g.lineTo(90, 54); g.lineTo(93, 59); g.lineTo(96, 54); g.lineTo(99, 59); g.lineTo(102, 54); g.lineTo(108, 54); g.stroke();
      g.strokeRect(14, 48, 22, 11); g.fillText(String(350 + Math.round(Math.sin(t) * 6)), 16, 56);
      g.strokeRect(150, 48, 30, 11); g.fillText(String(12500 + Math.round(Math.sin(t * 0.4) * 300)), 152, 56);
      const hd = (t * 6) % 360;
      for (let k = -3; k <= 3; k++) { const hx = 96 + k * 18 - ((hd % 10) / 10) * 18; g.fillRect(hx, 8, 1, 4); }
      g.fillText(String(Math.floor(hd / 10) * 10).padStart(3, '0'), 88, 20);
      g.fillText('M 0.88', 14, 72); g.fillText('G 1.2', 14, 82);
    } else if (name === 'city') {
      let gr = g.createLinearGradient(0, 0, 0, FH); gr.addColorStop(0, '#070b18'); gr.addColorStop(1, '#22243a');
      g.fillStyle = gr; g.fillRect(0, 0, FW, FH);
      g.fillStyle = '#e8e6d0'; g.beginPath(); g.arc(30, 20, 7, 0, Math.PI * 2); g.fill();
      const a = Math.sin(t * 0.7) * 0.6 - 1.57;
      g.fillStyle = 'rgba(200,220,255,.10)'; g.beginPath(); g.moveTo(130, FH); g.lineTo(130 + Math.cos(a - 0.08) * 160, FH + Math.sin(a - 0.08) * 160); g.lineTo(130 + Math.cos(a + 0.08) * 160, FH + Math.sin(a + 0.08) * 160); g.fill();
      for (let i = 0; i < 14; i++) {
        const x = i * 14 - 4, w = 12, hgt = 30 + hash(i, 7) * 50;
        g.fillStyle = '#0b0d14'; g.fillRect(x, FH - hgt, w, hgt);
        for (let wy = FH - hgt + 4; wy < FH - 4; wy += 5) for (let wx = x + 2; wx < x + w - 2; wx += 4) {
          if (hash(wx * 31 + wy, Math.floor(t / 2 + hash(wx, wy) * 3)) > 0.6) { g.fillStyle = '#f2c76b'; g.fillRect(wx, wy, 2, 2); }
        }
      }
    } else if (name === 'aurora') {
      g.fillStyle = '#05070f'; g.fillRect(0, 0, FW, FH);
      for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(255,255,255,' + (0.3 + hash(i, 1) * 0.7) + ')'; g.fillRect(hash(i, 2) * FW, hash(i, 3) * 60, 1, 1); }
      for (let b = 0; b < 3; b++) {
        g.fillStyle = b === 1 ? 'rgba(170,90,230,.22)' : 'rgba(80,240,150,.22)';
        for (let x = 0; x < FW; x += 2) {
          const y = 30 + b * 8 + Math.sin(x * 0.04 + t * (0.5 + b * 0.2) + b) * 10;
          g.fillRect(x, y, 2, 18 + Math.sin(x * 0.1 + t) * 6);
        }
      }
      g.fillStyle = '#0b0e12'; g.beginPath(); g.moveTo(0, FH);
      for (let x = 0; x <= FW; x += 12) g.lineTo(x, 80 + hash(x, 9) * 16);
      g.lineTo(FW, FH); g.fill();
    } else if (name === 'sea') {
      g.fillStyle = '#1b222c'; g.fillRect(0, 0, FW, FH);
      g.fillStyle = '#2c3a48'; g.fillRect(0, 0, FW, 50);
      const bob = Math.sin(t * 1.3) * 2, tilt = Math.sin(t * 1.1) * 0.05;
      g.save(); g.translate(96, 60 + bob); g.rotate(tilt); g.fillStyle = '#0d1014';
      g.beginPath(); g.moveTo(-46, -2); g.lineTo(50, -2); g.lineTo(42, 7); g.lineTo(-40, 7); g.closePath(); g.fill();
      g.fillRect(-10, -12, 16, 10); g.fillRect(-4, -20, 3, 8); g.fillRect(16, -7, 10, 5); g.fillRect(-34, -6, 9, 4); g.restore();
      for (let r = 0; r < 12; r++) {
        g.strokeStyle = 'rgba(150,180,200,' + (0.15 + r * 0.03) + ')'; g.beginPath();
        for (let x = 0; x <= FW; x += 4) { const y = 62 + r * 4 + Math.sin(x * 0.07 + t * 2 + r) * (1 + r * 0.3); x ? g.lineTo(x, y) : g.moveTo(x, y); }
        g.stroke();
      }
    } else { // testcard
      const cols = ['#c0c0c0', '#c0c000', '#00c0c0', '#00c000', '#c000c0', '#c00000', '#0000c0'];
      cols.forEach((c, i) => { g.fillStyle = c; g.fillRect(i * FW / 7, 0, FW / 7 + 1, 72); });
      const gr = g.createLinearGradient(0, 0, FW, 0); gr.addColorStop(0, '#000'); gr.addColorStop(1, '#fff');
      g.fillStyle = gr; g.fillRect(0, 72, FW, 14); g.fillStyle = '#101010'; g.fillRect(0, 86, FW, 22);
      g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.arc(96, 46, 30, 0, Math.PI * 2); g.stroke();
      g.fillStyle = '#fff'; g.font = 'bold 12px monospace'; g.textAlign = 'center'; g.fillText('FORTY', 96, 50);
      g.font = '9px monospace'; const s = Math.floor(t); g.fillText('20:10:' + String(s % 60).padStart(2, '0'), 96, 100);
    }
    g.restore();
  }

  // ---------- monitors ----------
  const monitors = [];
  class Monitor {
    constructor(parent, scene, label) {
      this.box = el('div', 'mon'); this.cv = el('canvas'); this.cv.width = FW; this.cv.height = FH;
      this.tag = el('div', 'tag', label || ''); this.box.append(this.cv, this.tag); parent.append(this.box);
      this.g = this.cv.getContext('2d'); this.scene = scene; this.trueKm = null; this.myKm = null; this.an = 1; this.frame = 0;
      this.off = document.createElement('canvas'); this.off.width = FW; this.off.height = FH; this.og = this.off.getContext('2d', { willReadFrequently: true });
      this.label = label || ''; monitors.push(this);
    }
    link(trueKm, an) { this.trueKm = trueKm; this.an = an; this.myKm = null; this.setTag(this.label + ' · encrypted', 'bad'); }
    key(myKm) { this.myKm = myKm; if (this.clear) { this.setTag(this.label + ' · decrypted', 'ok'); this.box.classList.remove('flash'); void this.box.offsetWidth; this.box.classList.add('flash'); } else this.setTag(this.label + ' · wrong Km: snow', 'bad'); }
    setTag(t, c) { this.tag.textContent = t; this.tag.className = 'tag ' + (c || ''); }
    get clear() { return this.trueKm !== null && this.myKm !== null && this.myKm === this.trueKm; }
    draw(t) {
      drawScene(this.og, this.scene, t);
      const img = this.og.getImageData(0, 0, FW, FH);
      if (!this.clear && this.trueKm !== null) {
        // shown = plain XOR ks(true Km) XOR ks(your Km). Equal keys cancel; anything else is snow.
        const d = img.data; this.frame++;
        let s1 = H.streamSeed(this.trueKm, this.an, this.frame);
        let s2 = this.myKm !== null ? H.streamSeed(this.myKm, this.an, this.frame) : 0;
        for (let i = 0; i < d.length; i += 4) {
          s1 ^= s1 << 13; s1 ^= s1 >>> 17; s1 ^= s1 << 5; let k = s1;
          if (s2) { s2 ^= s2 << 13; s2 ^= s2 >>> 17; s2 ^= s2 << 5; k ^= s2; }
          d[i] ^= k & 255; d[i + 1] ^= (k >>> 8) & 255; d[i + 2] ^= (k >>> 16) & 255;
        }
      }
      this.g.putImageData(img, 0, 0);
    }
  }
  function clearMonitors() { monitors.length = 0; $('#monitors').innerHTML = ''; $('#monitors').classList.remove('wall'); }

  let lastDraw = 0;
  function loop(now) {
    const interval = reduced ? 400 : 66;
    if (now - lastDraw >= interval) {
      lastDraw = now;
      if ($('#game').classList.contains('active')) {
        const t = now / 1000; let snow = 0;
        monitors.forEach((m) => { m.draw(t); if (!m.clear) snow++; });
        Snd.hiss(monitors.length ? snow / monitors.length : 0);
      } else { Snd.hiss(0); if ($('#title').classList.contains('active')) titleSnow(); }
    }
    requestAnimationFrame(loop);
  }
  function titleSnow() {
    const c = $('#titleSnow'); if (!c.width || c.width !== 96) { c.width = 96; c.height = 54; }
    const g = c.getContext('2d'), img = g.createImageData(96, 54), d = img.data;
    for (let i = 0; i < d.length; i += 4) { const v = Math.random() * 255; d[i] = v; d[i + 1] = v * (0.7 + Math.random() * 0.3); d[i + 2] = v; d[i + 3] = 255; }
    g.putImageData(img, 0, 0);
  }

  // ---------- DDC trace ----------
  const ddcQ = []; let ddcBusy = false;
  function ddc(cls, text) { ddcQ.push([cls, text]); if (!ddcBusy) pumpDdc(); }
  function pumpDdc() {
    const log = $('#ddcLog');
    if (!ddcQ.length) { ddcBusy = false; return; }
    ddcBusy = true;
    const [cls, text] = ddcQ.shift();
    const line = el('div', cls); line.textContent = text; log.append(line);
    while (log.children.length > 60) log.firstChild.remove();
    log.scrollTop = log.scrollHeight; if (cls === 'w' || cls === 'r') Snd.tick();
    if (S.fast) pumpDdc(); else setTimeout(pumpDdc, 70);
  }
  const h8 = (x) => (x >>> 0).toString(16).toUpperCase().padStart(8, '0');
  const anHex = (an) => h8(an) + h8(Math.imul(an ^ 0x5bd1e995, 0x9E3779B1)); // 64-bit An (low half derived, display only)
  function handshake(o) { // o: {an, aksv, bksv, kmSink (true), kmMine, mon}
    ddc('w', `W 74 @18 An   = ${anHex(o.an)}`);
    ddc('w', `W 74 @10 Aksv = ${H.ksvHex(o.aksv)}`);
    ddc('r', `R 74 @00 Bksv = ${H.ksvHex(o.bksv)}`);
    const riP = H.ri(o.kmTrue, o.an), riM = H.ri(o.kmMine, o.an);
    ddc('r', `R 74 @08 Ri'  = ${riP.toString(16).toUpperCase().padStart(4, '0')}`);
    const okk = riP === riM && o.kmTrue === o.kmMine;
    ddc(okk ? 'g' : 'e', `your Ri = ${riM.toString(16).toUpperCase().padStart(4, '0')} ${okk ? '= Ri\'  link up' : '!= Ri\'  no picture'}`);
    const rb = $('#riBox'); rb.textContent = `Ri ${riM.toString(16).toUpperCase().padStart(4, '0')} / Ri' ${riP.toString(16).toUpperCase().padStart(4, '0')}`;
    rb.className = 'ri ' + (okk ? 'ok' : 'bad');
    if (o.mon) { o.mon.link(o.kmTrue, o.an); o.mon.key(o.kmMine); }
    return okk;
  }

  // ---------- state ----------
  const S = { fast: false, seed: 0, w: null, J: {}, job: 1, mistakes: 0, recovered: null, done: false };
  function newWorld(seed) {
    S.seed = seed >>> 0; S.w = H.world(S.seed); S.recovered = null;
    S.J = { 1: H.job1(S.w), 2: H.job2(S.w), 3: H.job3(S.w), 4: H.job4(S.w), 5: H.job5(S.w) };
  }
  const NAMES = { 1: 'Your own TV', 2: 'Next door', 3: 'Revoked', 4: 'Forty', 5: 'Mint' };

  function show(id) { document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id)); window.scrollTo(0, 0); if (id === 'title') renderJobPick(); }
  function starsText(n) { return '★'.repeat(n) + '☆'.repeat(3 - n); }
  function renderJobPick() {
    const p = $('#jobPick'); p.innerHTML = '';
    if (save.unlocked <= 1) return;
    for (let j = 1; j <= 5; j++) {
      const b = btn(`${j} ${NAMES[j]}` + (save.stars[j] ? `<span class="st">${starsText(save.stars[j])}</span>` : ''), '', () => { Snd.init(); startJob(j); });
      b.disabled = j > save.unlocked; p.append(b);
    }
  }
  function setMsg(text, cls) { const m = $('#msg'); m.textContent = text; m.className = 'msg ' + (cls || ''); }
  function mistake(text) { S.mistakes++; Snd.buzz(); setMsg(text, 'bad'); }
  function brief(html, goal) { $('#brief').innerHTML = html + (goal ? `<div class="goal">${goal}</div>` : ''); }
  function bitsRow(v, clsFn) {
    const r = el('div', 'bits');
    v.forEach((x, i) => { const s = el('span', clsFn ? clsFn(x, i) : (x === 1 ? 'one' : ''), String(x)); s.title = 'bit ' + i; r.append(s); });
    return r;
  }

  function finishJob(stars, extra) {
    S.done = true;
    const j = S.job;
    save.stars[j] = Math.max(save.stars[j] || 0, stars); save.unlocked = Math.max(save.unlocked, Math.min(5, j + 1)); persist();
    $('#jobStars').textContent = starsText(stars);
    Snd.chord();
    const act = el('div', 'actions');
    if (j < 5) act.append(btn(`Next: job ${j + 1} ${NAMES[j + 1]} ▶`, 'primary big', () => startJob(j + 1)));
    else act.append(btn('Debrief ▶', 'primary big', () => endScreen()));
    const card = el('div', 'card'); card.append(el('div', 'sum', `${starsText(stars)} ${extra || ''}`), act);
    $('#work').prepend(card);
    if (!S.fast) {
      const target = innerWidth < 900 ? $('#monitors') : card;
      target.scrollIntoView({ block: innerWidth < 900 ? 'start' : 'nearest', behavior: reduced ? 'auto' : 'smooth' });
    }
  }
  const mistakeStars = () => (S.mistakes === 0 ? 3 : S.mistakes === 1 ? 2 : 1);

  function startJob(j) {
    S.job = j; S.mistakes = 0; S.done = false; S.run = (S.run || 0) + 1;
    $('#jobNum').textContent = 'JOB ' + j; $('#jobName').textContent = NAMES[j]; $('#jobStars').textContent = '';
    $('#work').innerHTML = ''; setMsg(''); clearMonitors(); $('#ddcLog').innerHTML = ''; ddcQ.length = 0; $('#riBox').textContent = ''; $('#riBox').className = 'ri';
    show('game');
    ({ 1: job1, 2: job2, 3: job3, 4: job4, 5: job5 })[j]();
  }

  // ---------- job 1: add keys by hand ----------
  function job1() {
    const J = S.J[1];
    brief(`Your Blu-ray player won't feed your capture box: HDCP. You dumped your TV's 40 secret sink keys from its
      EEPROM. The player just sent its public KSV (<b>Aksv</b>). The TV adds up its keys at every position where Aksv
      has a 1, mod 2<sup>56</sup>. That sum is <b>Km</b>, the shared secret. Do the same.`,
    'Tap the 20 keys whose lamp is lit, then Link.');
    const mon = new Monitor($('#monitors'), 'carrier', 'film');
    mon.link(J.trueKm, J.an);
    ddc('w', `W 74 @18 An   = ${anHex(J.an)}`); ddc('w', `W 74 @10 Aksv = ${H.ksvHex(J.player.ksv)}`); ddc('n', 'sink busy computing Km...');
    const w = $('#work');
    const c1 = el('div', 'card'); c1.append(el('h3', '', `AKSV SNIFFED · <span class="hex">${H.ksvHex(J.player.ksv)}</span> · twenty 1s`), bitsRow(J.player.ksv)); w.append(c1);
    const c2 = el('div', 'card'); c2.append(el('h3', '', 'YOUR TV\'S SINK KEYS (56-bit, hex)'));
    const grid = el('div', 'keys'); c2.append(grid); w.append(c2);
    const sel = new Set();
    const c3 = el('div', 'card'); const sumEl = el('div', 'sum'); const cnt = el('div', 'checks');
    c3.append(el('h3', '', 'RUNNING SUM mod 2^56 = your Km'), sumEl, cnt); w.append(c3);
    const upd = () => {
      let s = 0n; sel.forEach((i) => { s += J.tv.sink[i]; }); s = H.md(s);
      sumEl.textContent = H.hex56(s);
      const wrong = [...sel].filter((i) => !J.player.ksv[i]).length;
      cnt.innerHTML = `<span>${sel.size} keys added</span>` + (wrong ? `<span class="bad">${wrong} unlit</span>` : '');
      return s;
    };
    J.keyBtns = [];
    J.tv.sink.forEach((k, i) => {
      const h = H.hex56(k);
      const b = btn(`<span class="led ${J.player.ksv[i] ? 'on' : ''}"></span><span class="idx">k${i}</span>${h.slice(0, 7)}<br>${h.slice(7)}`, 'key', () => {
        Snd.init(); if (sel.has(i)) sel.delete(i); else sel.add(i); b.classList.toggle('sel', sel.has(i)); Snd.key(sel.size); upd();
      });
      b.setAttribute('aria-label', `key ${i}${J.player.ksv[i] ? ' (lit)' : ''}`);
      grid.append(b); J.keyBtns.push(b);
    });
    upd();
    const act = el('div', 'actions');
    J.link = () => {
      if (S.done) return;
      const mine = upd();
      const ok = handshake({ an: J.an, aksv: J.player.ksv, bksv: J.tv.ksv, kmTrue: J.trueKm, kmMine: mine, mon });
      if (ok) { setMsg('Km agrees. The whole handshake is just addition.', 'ok'); finishJob(mistakeStars(), 'Km = ' + H.hex56(mine)); }
      else mistake(sel.size !== 20 ? `Ri mismatch. You added ${sel.size} keys; Aksv has exactly twenty 1s.` : 'Ri mismatch. Add exactly the keys whose lamp is lit.');
    };
    act.append(btn('Link', 'primary big', J.link), btn('Clear', '', () => { sel.clear(); J.keyBtns.forEach((b) => b.classList.remove('sel')); upd(); }));
    w.append(act);
    J.sel = sel; J.upd = upd;
  }

  // ---------- shared: coefficient combiner (jobs 2, 3) ----------
  const LETTERS = ['A', 'B', 'C', 'D'];
  function combiner(dumps, onChange) {
    const coeffs = dumps.map(() => 0);
    const card = el('div', 'card'); card.append(el('h3', '', 'YOUR DUMPS · tap the coefficient: 0 → +1 → −1'));
    const btns = [];
    dumps.forEach((d, k) => {
      const row = el('div', 'dump');
      const b = btn('0', 'co', () => { Snd.init(); coeffs[k] = coeffs[k] === 0 ? 1 : coeffs[k] === 1 ? -1 : 0; paint(); Snd.key(10 + coeffs[k] * 5); onChange(coeffs.slice()); });
      b.setAttribute('aria-label', 'coefficient for dump ' + LETTERS[k]);
      row.append(b, bitsRow(d.ksv), el('div', 'lbl', `${LETTERS[k]} · ${d.label} · ${H.ksvHex(d.ksv)}`));
      card.append(row); btns.push(b);
    });
    function paint() { btns.forEach((b, k) => { const c = coeffs[k]; b.textContent = c === 0 ? '0' : c > 0 ? '+1' : '−1'; b.className = 'co ' + (c > 0 ? 'p' : c < 0 ? 'm' : ''); }); }
    const res = el('div'); card.append(el('h3', '', 'COMBINATION'), res);
    return { card, res, coeffs, set(c) { c.forEach((x, k) => { coeffs[k] = x; }); paint(); onChange(coeffs.slice()); } };
  }
  const DUMP_LABELS = ['Kinsho 32" TV (yours)', 'Orbis monitor (office)', 'Moku projector (pawn shop)', 'Brisk capture box', 'Aurel recorder (eBay)', 'Sanwa 22" monitor'];

  // ---------- job 2: eavesdrop ----------
  function job2() {
    const J = S.J[2];
    brief(`Next door, a player is streaming to a TV you have never opened. You can sniff both KSVs, but not the keys.
      You do hold four key dumps. Keys are <b>linear</b> in the KSV: if a combination of your KSVs equals their Bksv bit
      for bit, the <b>same combination of your keys is their keys</b>.`,
    'Set coefficients until the combination row is all green, then Listen.');
    const mon = new Monitor($('#monitors'), 'hud', 'next door');
    mon.link(J.trueKm, J.an);
    ddc('w', `W 74 @18 An   = ${anHex(J.an)}`); ddc('w', `W 74 @10 Aksv = ${H.ksvHex(J.source.ksv)}`); ddc('r', `R 74 @00 Bksv = ${H.ksvHex(J.target.ksv)}`);
    const w = $('#work');
    const tc = el('div', 'card'); tc.append(el('h3', '', `TARGET BKSV (their TV) · <span class="hex">${H.ksvHex(J.target.ksv)}</span>`), bitsRow(J.target.ksv)); w.append(tc);
    J.dumps.forEach((d, k) => { d.label = DUMP_LABELS[k]; });
    let cur = [0, 0, 0, 0];
    const cb = combiner(J.dumps, (c) => { cur = c; paint(); });
    w.append(cb.card);
    const checks = el('div', 'checks'); cb.card.append(checks);
    function paint() {
      const v = H.combine(cur, J.dumps.map((d) => d.ksv));
      cb.res.innerHTML = ''; cb.res.append(bitsRow(v, (x, i) => (x === J.target.ksv[i] ? 'ok' : 'bad')));
      const match = v.filter((x, i) => x === J.target.ksv[i]).length;
      const sumC = cur.reduce((a, b) => a + b, 0);
      checks.innerHTML = `<span class="${match === 40 ? 'ok' : ''}">${match}/40 bits match</span><span class="${sumC === 1 ? 'ok' : ''}">coefficients sum to ${sumC}${sumC === 1 ? '' : ' (a match needs 1: 20 ones in, 20 out)'}</span>`;
    }
    paint();
    const act = el('div', 'actions');
    J.listen = () => {
      if (S.done) return;
      const keys = H.combineKeys(cur, J.dumps.map((d) => d.sink));
      const mine = H.km(keys, J.source.ksv);
      const ok = handshake({ an: J.an, aksv: J.source.ksv, bksv: J.target.ksv, kmTrue: J.trueKm, kmMine: mine, mon });
      if (ok) { setMsg('Their keys = your combination of keys. You never touched their TV.', 'ok'); finishJob(mistakeStars(), 'Km = ' + H.hex56(mine)); }
      else mistake('Snow. That combination is not their Bksv, so those are not their keys.');
    };
    act.append(btn('Listen', 'primary big', J.listen)); w.append(act);
    J.cb = cb;
  }

  // ---------- job 3: forge an unrevoked KSV ----------
  function job3() {
    const J = S.J[3];
    brief(`A new Blu-ray disc carries an <b>SRM</b>: a signed revocation list. Every device you dumped is on it, and so
      is the obvious forgery. A player refuses any KSV on the list, and any KSV that is not forty bits with exactly twenty 1s.
      But keys are linear: any combination of your dumps that is a <b>legal</b> KSV comes with working keys.`,
    'Forge a combination that is all 0/1, has twenty 1s and is not revoked. Then Connect.');
    const mon = new Monitor($('#monitors'), 'city', 'Blu-ray');
    mon.link(0n, J.an); mon.setTag('Blu-ray · refuses unknown sinks', 'bad');
    ddc('n', 'disc SRM v1 loaded: ' + J.revoked.length + ' revoked KSVs');
    const w = $('#work');
    J.dumps.forEach((d, k) => { d.label = DUMP_LABELS[(k + 2) % DUMP_LABELS.length]; });
    const srm = el('div', 'card'); srm.append(el('h3', '', 'SRM REVOCATION LIST (from the disc)'));
    const list = el('div', 'srm'); srm.append(list); w.append(srm);
    let cur = [0, 0, 0, 0];
    const cb = combiner(J.dumps, (c) => { cur = c; paint(); });
    w.append(cb.card);
    const checks = el('div', 'checks'); cb.card.append(checks);
    function state() {
      const v = H.combine(cur, J.dumps.map((d) => d.ksv));
      const bin = v.every((x) => x === 0 || x === 1), wt = H.weight(v);
      const rev = J.revoked.findIndex((r) => H.sameKsv(r, v));
      return { v, bin, wt, rev, legal: bin && wt === 20 };
    }
    function paint() {
      const st = state();
      cb.res.innerHTML = ''; cb.res.append(bitsRow(st.v, (x) => (x === 1 ? 'one' : x === 0 ? '' : x < 0 ? 'neg' : 'two')));
      checks.innerHTML = `<span class="${st.bin ? 'ok' : 'bad'}">${st.bin ? 'all bits 0/1' : 'bits outside 0/1'}</span>` +
        `<span class="${st.wt === 20 ? 'ok' : 'bad'}">twenty 1s: ${st.wt}/20</span>` +
        `<span class="${st.rev < 0 ? 'ok' : 'bad'}">${st.rev < 0 ? 'not on SRM' : 'REVOKED'}</span>` +
        (st.legal ? `<span class="hex">${H.ksvHex(st.v)}</span>` : '');
      list.innerHTML = '';
      J.revoked.forEach((r, i) => { list.append(el('span', i === st.rev ? 'hit' : '', H.ksvHex(r))); });
    }
    paint();
    const act = el('div', 'actions');
    J.connect = () => {
      if (S.done) return;
      const st = state();
      if (!st.legal) { ddc('e', 'Bksv rejected: not a legal KSV'); return mistake(st.bin ? `Rejected: a KSV needs exactly twenty 1s (yours has ${st.wt}).` : 'Rejected: a KSV is bits, 0 or 1. Yours has 2s or −1s.'); }
      if (st.rev >= 0) { ddc('w', `R 74 @00 Bksv = ${H.ksvHex(st.v)}`); ddc('e', 'Bksv on SRM: revoked, link refused'); return mistake('Revoked. The disc lists that KSV.'); }
      const keys = H.combineKeys(cur, J.dumps.map((d) => d.sink));
      const trueKm = H.km(J.source.source, st.v); // what the real player computes for this Bksv
      const mine = H.km(keys, J.source.ksv);
      const ok = handshake({ an: J.an, aksv: J.source.ksv, bksv: st.v, kmTrue: trueKm, kmMine: mine, mon });
      if (ok) { setMsg('A device that never existed, with keys that work. Revocation just lost.', 'ok'); finishJob(mistakeStars(), 'forged ' + H.ksvHex(st.v)); }
      else mistake('Snow?! (this should not happen for a legal combination)');
    };
    act.append(btn('Connect', 'primary big', J.connect)); w.append(act);
    J.cb = cb;
  }

  // ---------- job 4: forty teardowns ----------
  function job4() {
    const J = S.J[4]; J.torn = false;
    brief(`Combinations only reach KSVs near the ones you own. To reach <b>every</b> KSV, you need forty devices whose KSVs
      are independent (mod 2). The junk shop lets you read every KSV for free; a teardown costs the price. Some models
      share one KSV (same scaler firmware), some KSVs are combinations of others. <b>+1</b>/<b>+0</b> shows what a device adds.`,
    `Reach rank 40 within $${J.budget}. Three stars for the cheapest possible cart.`);
    const mon = new Monitor($('#monitors'), 'aurora', 'test link');
    const probe = S.J[1]; mon.link(H.km(probe.player.source, probe.tv.ksv), probe.an + 7);
    const w = $('#work');
    const meter = el('div', 'card');
    const rankBar = el('div', 'bar'), moneyBar = el('div', 'bar money');
    rankBar.append(el('i')); moneyBar.append(el('i'));
    const rankT = el('span'), moneyT = el('span');
    const m = el('div', 'meter'); m.append(rankBar, rankT, moneyBar, moneyT); meter.append(m);
    const act = el('div', 'actions');
    let sortPrice = false;
    const sortB = btn('Sort: shelf order', '', () => { sortPrice = !sortPrice; sortB.textContent = sortPrice ? 'Sort: price' : 'Sort: shelf order'; renderShelf(); });
    const tearB = btn('Tear down', 'primary big', () => J.teardown());
    act.append(tearB, sortB, btn('Empty cart', '', () => { cart.length = 0; renderShelf(); }));
    meter.append(act); w.append(meter);
    const shelf = el('div', 'shelf'); w.append(shelf);
    const cart = []; // ids in order added
    J.cart = cart;
    const cards = new Map();
    J.items.forEach((it) => {
      const b = btn(`<span class="nm">${it.name}</span><span class="meta">KSV ${H.ksvHex(it.ksv)}</span><span class="meta">scaler ${it.scaler}</span><span class="pr">$${it.price}</span><span class="gain"></span>`, 'item', () => {
        if (J.torn) return; Snd.init();
        const i = cart.indexOf(it.id); if (i >= 0) cart.splice(i, 1); else cart.push(it.id);
        renderShelf(); Snd.key(J.rank);
      });
      cards.set(it.id, b);
    });
    function renderShelf() {
      const B = new H.Basis(); const dead = new Set(); let spent = 0;
      cart.forEach((id) => { const it = J.items[id]; spent += it.price; if (!B.add(H.gf2(it.ksv))) dead.add(id); });
      J.rank = B.rank; J.spent = spent;
      const order = J.items.slice(); if (sortPrice) order.sort((a, b) => a.price - b.price || a.id - b.id);
      shelf.innerHTML = '';
      order.forEach((it) => {
        const b = cards.get(it.id), inCart = cart.includes(it.id);
        b.className = 'item' + (inCart ? ' in' : '') + (dead.has(it.id) ? ' dead' : '') + (J.torn && inCart ? ' torn' : '');
        const g = b.querySelector('.gain');
        if (inCart) { g.textContent = dead.has(it.id) ? 'adds 0' : 'in cart'; g.className = 'gain ' + (dead.has(it.id) ? 'g0' : 'g1'); }
        else { const adds = B.rank < 40 && B.reduce(H.gf2(it.ksv)) !== 0n; g.textContent = adds ? '+1' : '+0'; g.className = 'gain ' + (adds ? 'g1' : 'g0'); }
        shelf.append(b);
      });
      rankBar.firstChild.style.width = (B.rank / 40 * 100) + '%'; rankT.textContent = `rank ${B.rank}/40`;
      moneyBar.firstChild.style.width = Math.min(100, spent / J.budget * 100) + '%'; moneyBar.classList.toggle('over', spent > J.budget);
      moneyT.textContent = `$${spent}/$${J.budget}`;
      tearB.disabled = J.torn || B.rank < 40 || spent > J.budget;
      tearB.textContent = B.rank < 40 ? `Tear down (need ${40 - B.rank} more)` : spent > J.budget ? 'Over budget' : `Tear down ${cart.length} devices`;
    }
    renderShelf();
    J.teardown = async () => {
      if (J.torn || J.rank < 40 || J.spent > J.budget) return;
      J.torn = true; renderShelf(); const run = S.run;
      const items = cart.map((id) => J.items[id]);
      setMsg('Desoldering EEPROMs...');
      for (let k = 0; k < items.length; k++) {
        const it = items[k];
        if (!S.fast) { Snd.crunch(); cards.get(it.id).classList.add('torn'); }
        ddc('r', `EEPROM ${String(k + 1).padStart(2, '0')} ${it.name.slice(0, 18)}: 40 keys`);
        await sleep(reduced ? 10 : 55);
        if (run !== S.run) return;
      }
      const mc = el('div', 'card'); mc.append(el('h3', '', 'SOLVING  W · Y = U  over Z/2^56'));
      const cv = el('canvas', 'matrix'); cv.width = 40; cv.height = 40; mc.append(cv); w.insertBefore(mc, shelf);
      if (!S.fast) mc.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
      const rec = H.recover(items.map((it) => ({ ksv: it.ksv, keys: it.sink })));
      S.recovered = rec;
      const g = cv.getContext('2d');
      // elimination animation: Y's bits first, then the recovered matrix W fills in, column by column
      for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) { const on = rec.used[j].ksv[i]; g.fillStyle = on ? '#33513a' : '#15181b'; g.fillRect(j, i, 1, 1); }
      for (let col = 0; col < 40; col++) {
        for (let i = 0; i < 40; i++) {
          const x = Number(rec.W[i][col] >> 32n) & 0xFFFFFF;
          g.fillStyle = `rgb(${120 + (x & 63)},${170 + ((x >> 6) & 63)},${110 + ((x >> 12) & 63)})`; g.fillRect(col, i, 1, 1);
        }
        if (col % 4 === 0) Snd.tone(300 + col * 22, 0.05, 'triangle', 0.05);
        await sleep(reduced ? 0 : 35);
        if (run !== S.run) return;
      }
      // proof: mint the test link's TV from the matrix and decrypt
      const tv = probe.tv.ksv, minted = H.mint(rec.W, tv);
      const kmTrue = H.km(probe.player.source, tv);
      handshake({ an: probe.an + 7, aksv: probe.player.ksv, bksv: tv, kmTrue, kmMine: H.km(minted, probe.player.ksv), mon });
      const opt = J.optCost, stars = J.spent <= opt ? 3 : J.spent <= opt * 1.06 ? 2 : 1;
      setMsg(`Master recovered. It is not the licensor's matrix, but it agrees on every legal KSV.`, 'ok');
      finishJob(stars, `spent $${J.spent} (cheapest possible: $${opt})`);
    };
  }

  // ---------- job 5: mint ----------
  function ensureRecovered() {
    if (S.recovered) return S.recovered;
    const J = S.J[4], opt = H.minCostBasis(J.items);
    S.recovered = H.recover(J.items.filter((i) => opt.ids.includes(i.id)).map((i) => ({ ksv: i.ksv, keys: i.sink })));
    return S.recovered;
  }
  function job5() {
    const J = S.J[5]; const rec = ensureRecovered();
    brief(`The master fell out. Write <b>any</b> KSV you like: forty bits, twenty 1s. The recovered matrix mints its forty
      keys, and every player on the wall will accept you. Then watch the licensor try to revoke you.`,
    'Light exactly 20 cells (or Random), then Mint & connect.');
    const wall = $('#monitors'); wall.classList.add('wall');
    const scenes = ['carrier', 'hud', 'city', 'aurora', 'sea', 'testcard'];
    const mons = J.sources.map((s, i) => new Monitor(wall, scenes[i], 'player ' + (i + 1)));
    const w = $('#work');
    const c = el('div', 'card'); c.append(el('h3', '', 'YOUR NEW KSV · tap cells'));
    const grid = el('div', 'mintgrid'); c.append(grid);
    const info = el('div', 'checks'); c.append(info); w.append(c);
    const t = new Array(40).fill(0); const cells = [];
    J.revokedMine = []; J.busy = false;
    for (let i = 0; i < 40; i++) { const b = btn(String(i), '', () => { Snd.init(); t[i] ^= 1; paint(); Snd.key(H.weight(t)); }); b.setAttribute('aria-label', 'bit ' + i); grid.append(b); cells.push(b); }
    function paint() {
      cells.forEach((b, i) => b.classList.toggle('on', !!t[i]));
      const wt = H.weight(t), rev = J.revokedMine.some((r) => H.sameKsv(r, t));
      info.innerHTML = `<span class="${wt === 20 ? 'ok' : 'bad'}">${wt}/20 ones</span>` + (wt === 20 ? `<span class="hex">${H.ksvHex(t)}</span>` : '') + (rev ? '<span class="bad">revoked</span>' : '');
    }
    J.randomize = () => { const r = H.rng((Math.random() * 2 ** 32) >>> 0); const v = H.randomKsv(r); v.forEach((x, i) => { t[i] = x; }); paint(); };
    const act = el('div', 'actions');
    const mintB = btn('Mint & connect', 'primary big', () => J.mint());
    act.append(mintB, btn('Random', '', () => { Snd.init(); J.randomize(); Snd.key(20); }));
    w.append(act);
    const stage = el('div', 'card'); stage.hidden = true; w.append(stage);
    mons.forEach((m, i) => { m.link(H.km(J.sources[i].source, J.sources[i].ksv), J.ans[i]); m.setTag('player ' + (i + 1) + ' · waiting', 'bad'); });
    J.round = 0;
    J.mint = async () => {
      if (S.done || J.busy) return;
      if (H.weight(t) !== 20) return mistake(`A legal KSV has exactly twenty 1s (you have ${H.weight(t)}).`);
      if (J.revokedMine.some((r) => H.sameKsv(r, t))) return mistake('That KSV is on the new SRM. Mint a different one.');
      J.busy = true; const run = S.run;
      const mine = t.slice(), keys = H.mint(rec.W, mine);
      ddc('n', `minted 40 keys for ${H.ksvHex(mine)}`);
      if (!S.fast && innerWidth < 900) $('#monitors').scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
      for (let i = 0; i < mons.length; i++) {
        const src = J.sources[i];
        handshake({ an: J.ans[i], aksv: src.ksv, bksv: mine, kmTrue: H.km(src.source, mine), kmMine: H.km(keys, src.ksv), mon: mons[i] });
        Snd.tone(440 + i * 70, 0.12, 'sine', 0.06);
        await sleep(reduced ? 20 : 160);
        if (run !== S.run) { J.busy = false; return; }
      }
      J.busy = false;
      const all = mons.every((m) => m.clear);
      if (!all) return mistake('Some screens stayed snowy (unexpected).');
      J.round++; J.lastMinted = mine;
      if (J.round === 1) {
        setMsg('Six players, one forged TV, every screen clear.', 'ok'); Snd.chord();
        stage.hidden = false; stage.innerHTML = '';
        stage.append(el('h3', '', 'THE LICENSOR RESPONDS'), el('p', '', `New discs ship SRM v2 revoking <span class="hex">${H.ksvHex(mine)}</span>.`));
        const rb = btn('Insert the new disc', 'big', () => J.revoke()); stage.append(rb);
      } else {
        stage.hidden = true;
        setMsg(`Revoked one, minted another. Revocation is dead.`, 'ok');
        finishJob(mistakeStars(), `${J.revokedMine.length} KSV revoked, ${J.round} minted`);
      }
    };
    J.revoke = () => {
      J.revokedMine.push(J.lastMinted);
      ddc('n', 'SRM v2 loaded: your KSV revoked');
      mons.forEach((m) => { m.myKm = null; m.setTag(m.label + ' · REVOKED', 'bad'); });
      Snd.buzz(); paint();
      stage.innerHTML = ''; stage.append(el('h3', '', 'REVOKED'), el('p', '', 'Every player now refuses your KSV. You have the matrix. Write another one.'));
      setMsg('');
    };
    paint();
  }

  function endScreen() {
    const tot = [1, 2, 3, 4, 5].reduce((s, j) => s + (save.stars[j] || 0), 0);
    $('#endStars').textContent = [1, 2, 3, 4, 5].map((j) => `${j} ${starsText(save.stars[j] || 0)}`).join('   ') + `   total ${tot}/15`;
    show('end');
  }

  // ---------- wiring ----------
  $('#btnStart').addEventListener('click', () => { Snd.init(); startJob(1); });
  $('#btnHow').addEventListener('click', () => show('how'));
  $('#btnHome').addEventListener('click', () => show('title'));
  $('#btnAgain').addEventListener('click', () => { newWorld((Math.random() * 2 ** 32) >>> 0); startJob(1); });
  document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => show(b.dataset.go)));
  const muteB = $('#btnMute');
  const paintMute = () => { muteB.innerHTML = save.muted ? '&#128263;' : '&#128266;'; muteB.setAttribute('aria-label', save.muted ? 'Unmute' : 'Mute'); };
  muteB.addEventListener('click', () => { Snd.init(); Snd.mute(!save.muted); paintMute(); });
  paintMute();

  newWorld(params.has('seed') ? Number(params.get('seed')) : (Math.random() * 2 ** 32) >>> 0);
  renderJobPick();
  requestAnimationFrame(loop);

  // ---------- self-test / demo ----------
  window.FORTY = { S, startJob, newWorld };
  async function selftest() {
    S.fast = true; const out = []; const errs = [];
    window.addEventListener('error', (e) => errs.push(String(e.message)));
    const check = (c, m) => out.push((c ? 'PASS ' : 'FAIL ') + m);
    const fits = (m) => { const sw = document.documentElement.scrollWidth; check(sw <= innerWidth + 1, `${m} fits width ${innerWidth} (scrollWidth ${sw})`);
      const wide = [...document.querySelectorAll('#game *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.className || e.tagName).slice(0, 3); if (wide.length) out.push('  wide: ' + wide.join(', ')); };
    for (let seed = 1; seed <= 3; seed++) {
      newWorld(seed * 7919);
      startJob(1); let J = S.J[1]; if (seed === 1) fits('job1');
      J.keyBtns[J.player.ksv.indexOf(0)].click(); J.link();
      check(!monitors[0].clear && S.mistakes === 1, `s${seed} job1 wrong sum = snow`);
      J.keyBtns.forEach((b, i) => { if (J.player.ksv[i] !== (J.sel.has(i) ? 1 : 0)) b.click(); });
      J.link(); check(monitors[0].clear && S.done, `s${seed} job1 decrypts`);
      startJob(2); J = S.J[2]; if (seed === 1) fits('job2');
      J.cb.set([1, 0, 0, 0]); J.listen(); check(!monitors[0].clear, `s${seed} job2 wrong combo = snow`);
      J.cb.set(J.solution); J.listen(); check(monitors[0].clear && S.done, `s${seed} job2 eavesdrop`);
      startJob(3); J = S.J[3]; if (seed === 1) fits('job3');
      J.cb.set([1, 0, 0, 0]); J.connect(); check(!S.done && S.mistakes === 1, `s${seed} job3 revoked dump refused`);
      J.cb.set([1, 1, 0, 0]); J.connect(); check(!S.done && S.mistakes === 2, `s${seed} job3 illegal combo refused`);
      J.cb.set(J.solution); J.connect(); check(monitors[0].clear && S.done, `s${seed} job3 forged KSV accepted`);
      startJob(4); J = S.J[4]; if (seed === 1) fits('job4');
      const opt = H.minCostBasis(J.items);
      J.cart.push(...opt.ids); J.cart.push(J.cart[0]); J.cart.pop();
      document.querySelector('.item').click(); document.querySelector('.item').click(); // toggle on/off via UI
      check(J.rank === 40 && J.spent === J.optCost, `s${seed} job4 optimal cart rank 40`);
      await J.teardown(); check(monitors[0].clear && S.done && S.recovered, `s${seed} job4 recovered + test link clear`);
      startJob(5); J = S.J[5]; if (seed === 1) fits('job5');
      await J.mint(); check(!S.done && S.mistakes === 1, `s${seed} job5 empty KSV refused`);
      J.randomize(); await J.mint(); check(monitors.every((m) => m.clear), `s${seed} job5 six screens clear`);
      J.revoke(); check(monitors.every((m) => !m.clear), `s${seed} job5 revoked = snow`);
      await J.mint(); check(!S.done, `s${seed} job5 same KSV refused after revoke`);
      J.randomize(); await J.mint(); check(S.done && monitors.every((m) => m.clear), `s${seed} job5 re-minted`);
    }
    check(errs.length === 0, 'no errors ' + errs.join('; '));
    const fails = out.filter((l) => l.startsWith('FAIL')).length;
    const st = $('#selftest'); st.hidden = false;
    st.textContent = (fails ? 'SELFTEST FAIL ' : 'SELFTEST PASS ') + `${out.length - fails}/${out.length}\n` + out.join('\n');
    S.fast = false;
  }
  if (params.has('selftest')) selftest().catch((e) => { const st = $('#selftest'); st.hidden = false; st.textContent = 'SELFTEST FAIL exception ' + e.message + ' ' + e.stack; });
  else if (params.has('demo')) {
    S.fast = true; startJob(5); S.J[5].randomize(); S.J[5].mint().then(() => { S.fast = false; });
  } else if (params.has('job')) { const j = Math.max(1, Math.min(5, Number(params.get('job')) || 1)); startJob(j); }
})();
