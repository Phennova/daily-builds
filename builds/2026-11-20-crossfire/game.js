/* CROSSFIRE game: UI, rendering, delivery animation, audio. Needs physics.js, anatomy.js, pars.js. */
(function () {
  'use strict';
  const CF = window.CF, $ = id => document.getElementById(id);
  const qs = new URLSearchParams(location.search);
  const REDUCED = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const S = 4;                                   // canvas px per grid cell
  const W = CF.GW, H = CF.GH;
  const q25 = v => Math.round(v * 4) / 4;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const MAXBEAMS = 6, FAST = qs.has('fast');

  // ---------------------------------------------------------------- audio
  const Au = { ctx: null, muted: false, hum: null };
  try { Au.muted = localStorage.getItem('crossfire.mute') === '1'; } catch (e) {}
  Au.init = function () {
    if (!Au.ctx) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; Au.ctx = new C(); }
    if (Au.ctx.state === 'suspended') Au.ctx.resume();
  };
  Au.tone = function (f, dur, type, vol, f2) {
    if (Au.muted || !Au.ctx) return; const c = Au.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(vol || 0.1, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
  };
  Au.click = () => Au.tone(1800 + Math.random() * 400, 0.025, 'square', 0.03);
  Au.tick = () => Au.tone(620, 0.05, 'triangle', 0.05);
  Au.place = () => { Au.tone(300, 0.12, 'triangle', 0.09, 520); };
  Au.fail = () => Au.tone(180, 0.2, 'sawtooth', 0.06, 120);
  Au.chime = () => { [660, 880, 1320].forEach((f, i) => setTimeout(() => Au.tone(f, 0.45, 'sine', 0.08), i * 90)); };
  Au.stamp = () => { Au.tone(110, 0.25, 'square', 0.14, 50); setTimeout(() => Au.tone(70, 0.3, 'sine', 0.2, 40), 40); };
  Au.humOn = function () {
    if (Au.muted || !Au.ctx || Au.hum) return; const c = Au.ctx;
    const o1 = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
    o1.type = 'sawtooth'; o1.frequency.value = 100; o2.type = 'square'; o2.frequency.value = 150.5;
    f.type = 'lowpass'; f.frequency.value = 700; g.gain.value = 0.0001;
    o1.connect(f); o2.connect(f); f.connect(g).connect(c.destination); o1.start(); o2.start();
    g.gain.exponentialRampToValueAtTime(0.05, c.currentTime + 0.15);
    Au.hum = { o1, o2, g };
  };
  Au.humOff = function () {
    if (!Au.hum) return; const h = Au.hum, c = Au.ctx; Au.hum = null;
    h.g.gain.cancelScheduledValues(c.currentTime); h.g.gain.setValueAtTime(h.g.gain.value, c.currentTime);
    h.g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.12);
    setTimeout(() => { try { h.o1.stop(); h.o2.stop(); } catch (e) {} }, 200);
  };

  // ---------------------------------------------------------------- state
  const ctCv = $('ct'), cx = ctCv.getContext('2d');
  const dialCv = $('dial'), dx = dialCv.getContext('2d');
  const leafCv = $('leaf'), lx = leafCv.getContext('2d');
  const dvhCv = $('dvh'), vx = dvhCv.getContext('2d');
  const G = { lvl: 1, anat: null, plan: null, ev: null, selB: 0, selS: 0, par: null, parEv: null, delivering: null, bands: {}, phaseT: 0, imrtShown: false };
  let save = { stars: {}, seen: false };
  try { save = Object.assign(save, JSON.parse(localStorage.getItem('crossfire.save') || '{}')); } catch (e) {}
  const persist = () => { try { localStorage.setItem('crossfire.save', JSON.stringify(save)); } catch (e) {} };

  function toast(msg, ms) {
    const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.h);
    toast.h = setTimeout(() => t.classList.remove('show'), ms || 2400);
  }

  // ---------------------------------------------------------------- CT / overlays (per level)
  let ctBase, outlines, labels;
  function buildVisuals() {
    const a = G.anat;
    // greyscale CT with noise
    const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), im = x.createImageData(W, H);
    let seed = 12345; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (let i = 0; i < W * H; i++) {
      const d = a.dens[i], inb = a.body[i];
      let v = d === 0 ? (inb ? 15 : 4) : d < 0.5 ? 38 : d < 0.95 ? 105 : d < 1.2 ? 150 : 232;
      if (d >= 1.2) v -= rnd() * 30; v += (rnd() - 0.5) * (d > 0 ? 22 : 6);
      im.data[i * 4] = v; im.data[i * 4 + 1] = v; im.data[i * 4 + 2] = v * 1.02; im.data[i * 4 + 3] = 255;
    }
    x.putImageData(im, 0, 0); ctBase = c;
    outlines = {}; labels = [];
    const sets = (st) => st.phases ? st.phases : [st.idx];
    for (const name of Object.keys(a.structs)) {
      const st = a.structs[name]; if (st.hidden) continue;
      outlines[name] = sets(st).map(set => outlineCanvas(set, st.color));
      let sx = 0, sy = 0; const s0 = sets(st)[0];
      for (const i of s0) { sx += i % W; sy += (i / W) | 0; }
      if (s0.length) labels.push({ name: st.name, color: st.color, x: sx / s0.length, y: sy / s0.length, key: name });
    }
  }
  function outlineCanvas(set, color) {
    const c = document.createElement('canvas'); c.width = W * S; c.height = H * S; const x = c.getContext('2d');
    const m = new Uint8Array(W * H); for (const i of set) m[i] = 1;
    x.fillStyle = color;
    for (const i of set) {
      const ix = i % W, iy = (i / W) | 0, px = ix * S, py = iy * S;
      if (ix === 0 || !m[i - 1]) x.fillRect(px, py, 2, S);
      if (ix === W - 1 || !m[i + 1]) x.fillRect(px + S - 2, py, 2, S);
      if (iy === 0 || !m[i - W]) x.fillRect(px, py, S, 2);
      if (iy === H - 1 || !m[i + W]) x.fillRect(px, py + S - 2, S, 2);
    }
    return c;
  }

  // dose colour lookup
  const LUT = new Uint8ClampedArray(256 * 4);
  (function () {
    const stops = [[0.0, 0, 0, 0, 0], [0.06, 40, 70, 255, 0], [0.12, 40, 90, 255, 70], [0.35, 30, 190, 230, 105], [0.6, 40, 220, 120, 125], [0.9, 240, 235, 60, 145], [1.05, 255, 150, 40, 165], [1.2, 255, 50, 50, 185], [1.5, 255, 60, 170, 205]];
    for (let i = 0; i < 256; i++) {
      const d = i / 255 * 1.5; let k = 0; while (k < stops.length - 2 && d > stops[k + 1][0]) k++;
      const a = stops[k], b = stops[k + 1], f = clamp((d - a[0]) / (b[0] - a[0]), 0, 1);
      for (let j = 0; j < 4; j++) LUT[i * 4 + j] = a[j + 1] + (b[j + 1] - a[j + 1]) * f;
    }
  })();
  const doseCv = document.createElement('canvas'); doseCv.width = W; doseCv.height = H;
  const doseCx = doseCv.getContext('2d'), doseIm = doseCx.createImageData(W, H);
  function paintDose(dose) {
    const d = doseIm.data;
    for (let i = 0; i < W * H; i++) {
      const v = dose[i], k = clamp((v / 1.5 * 255) | 0, 0, 255) * 4;
      d[i * 4] = LUT[k]; d[i * 4 + 1] = LUT[k + 1]; d[i * 4 + 2] = LUT[k + 2]; d[i * 4 + 3] = v > 0.01 ? LUT[k + 3] : 0;
    }
    doseCx.putImageData(doseIm, 0, 0);
  }
  function isolines(dose) {
    const lv = [[0.5, 'rgba(120,200,255,.75)'], [0.95, 'rgba(255,255,120,.95)'], [1.07, 'rgba(255,90,70,.95)']];
    for (const [t, col] of lv) {
      cx.fillStyle = col;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x, a = dose[i] >= t;
        if (x < W - 1 && a !== (dose[i + 1] >= t)) cx.fillRect(x * S + S - 1, y * S, 1.3, S);
        if (y < H - 1 && a !== (dose[i + W] >= t)) cx.fillRect(x * S, y * S + S - 1, S, 1.3);
      }
    }
  }
  const wx = x => (x - CF.X0) / CF.PX * S, wy = y => (y - CF.Y0) / CF.PX * S;
  function rayPts(angle, u) { // [source-side far point, iso-plane point, far beyond]
    const a = angle * Math.PI / 180, sa = Math.sin(a), ca = Math.cos(a), iso = G.anat.iso;
    const px = iso.x + u * ca, py = iso.y + u * sa, sx = iso.x + CF.SAD * sa, sy = iso.y - CF.SAD * ca;
    const dxn = px - sx, dyn = py - sy, L = Math.hypot(dxn, dyn);
    return { x0: px - dxn / L * 40, y0: py - dyn / L * 40, x1: px + dxn / L * 40, y1: py + dyn / L * 40 };
  }
  function drawFan(angle, segs, sel, alpha, active) {
    cx.save(); cx.beginPath(); cx.rect(0, 0, W * S, H * S); cx.clip();
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i]; if (!(s.b > s.a && s.w > 0)) continue;
      const A = rayPts(angle, s.a), B = rayPts(angle, s.b);
      cx.beginPath(); cx.moveTo(wx(A.x0), wy(A.y0)); cx.lineTo(wx(A.x1), wy(A.y1)); cx.lineTo(wx(B.x1), wy(B.y1)); cx.lineTo(wx(B.x0), wy(B.y0)); cx.closePath();
      cx.fillStyle = active ? 'rgba(160,230,255,.18)' : sel ? 'rgba(160,230,255,' + (i === G.selS ? 0.14 : 0.06) + ')' : 'rgba(160,200,255,.03)';
      cx.fill();
      cx.strokeStyle = sel ? 'rgba(190,240,255,' + alpha + ')' : 'rgba(150,190,230,.25)'; cx.lineWidth = sel ? 1.4 : 1;
      cx.beginPath(); cx.moveTo(wx(A.x0), wy(A.y0)); cx.lineTo(wx(A.x1), wy(A.y1)); cx.moveTo(wx(B.x0), wy(B.y0)); cx.lineTo(wx(B.x1), wy(B.y1)); cx.stroke();
    }
    cx.restore();
  }

  function phaseIndex(t) { return G.anat.motion ? Math.floor(((t / 2.6) % 1) * 8) : 0; } // ~2.6 s breath
  function drawCT(doseOverride, fanBeams, extra) {
    const a = G.anat, dose = doseOverride || (G.ev && G.ev.dose);
    cx.imageSmoothingEnabled = true; cx.drawImage(ctBase, 0, 0, W * S, H * S);
    if (dose) { paintDose(dose); cx.drawImage(doseCv, 0, 0, W * S, H * S); }
    const ph = a.motion ? phaseIndex(G.phaseT) : 0;
    for (const k of Object.keys(outlines)) {
      const o = outlines[k]; cx.globalAlpha = k === 'ptv' ? 0.95 : 0.7;
      if (k === 'ptv' && o.length > 1) { cx.globalAlpha = 0.28; for (let i = 0; i < o.length; i++) cx.drawImage(o[i], 0, 0); cx.globalAlpha = 1; cx.drawImage(o[ph], 0, 0); }
      else cx.drawImage(o[0], 0, 0);
    }
    cx.globalAlpha = 1;
    if (dose) isolines(dose);
    cx.font = '11px system-ui'; cx.textAlign = 'center';
    for (const l of labels) { cx.fillStyle = l.color; cx.globalAlpha = 0.9; cx.fillText(l.key === 'ptv' ? 'PTV' : l.name, l.x * S, l.y * S + (l.key === 'ptv' ? -1 : 4)); }
    cx.globalAlpha = 1;
    // isocentre cross
    const ix = wx(a.iso.x), iy = wy(a.iso.y); cx.strokeStyle = 'rgba(255,255,255,.55)'; cx.lineWidth = 1;
    cx.beginPath(); cx.moveTo(ix - 7, iy); cx.lineTo(ix + 7, iy); cx.moveTo(ix, iy - 7); cx.lineTo(ix, iy + 7); cx.stroke();
    // orientation
    cx.fillStyle = 'rgba(200,220,240,.6)'; cx.textAlign = 'center'; cx.fillText('ANT', W * S / 2, 14); cx.fillText('POST', W * S / 2, H * S - 6);
    cx.textAlign = 'left'; cx.fillText('R', 6, H * S / 2); cx.textAlign = 'right'; cx.fillText('L', W * S - 6, H * S / 2);
    if (fanBeams) fanBeams(); else {
      const p = G.plan; p.beams.forEach((b, i) => drawFan(b.angle, b.segs, i === G.selB, 0.9));
    }
    if (extra) extra();
  }

  // ---------------------------------------------------------------- plan helpers
  function band(name, angle) {
    const k = name + '@' + angle; if (G.bands[k] !== undefined) return G.bands[k];
    return (G.bands[k] = CF.bevBand(G.anat, name, angle));
  }
  function newBeam(angle, energy) {
    const b = band('ptv', angle) || [-2, 2];
    return { angle, energy: energy || 6, segs: [{ a: q25(b[0] - 0.5), b: q25(b[1] + 0.5), w: 1 }] };
  }
  const curBeam = () => G.plan.beams[G.selB] || null;
  const curSeg = () => { const b = curBeam(); return b ? b.segs[G.selS] || null : null; };

  let recomputeQueued = false, lastEvT = 0;
  function recompute(now) {
    if (now) { doEval(); return; }
    if (recomputeQueued) return; recomputeQueued = true;
    requestAnimationFrame(() => { recomputeQueued = false; doEval(); });
  }
  function doEval() {
    G.ev = CF.evaluate(G.anat, G.plan);
    refreshUI(); redraw();
  }
  function redraw() { if (G.delivering) return; drawCT(); drawDial(); drawLeaf(); drawDVH(); }

  // ---------------------------------------------------------------- panels
  const TIPS = {
    ptv_D98: 'The target is under-dosed. Open the leaf window in the beam\'s-eye view until it spans the red band, or add weight.',
    ptv_D2: 'Hot spot inside the target. One beam is hottest where it enters: spread the entrance with more beams from other angles, or switch to 15 MV.',
    cord: 'The spinal cord is getting too much. Rotate a beam so the yellow band lands outside the window, or shrink the window.',
    lung: 'Too much lung is getting dose. Fewer beams through lung, narrower windows, and 15 MV all help.',
    heart: 'The heart mean dose is too high: favour beam angles that skirt it.',
    rectum: 'Rectum is too hot. The side beams cross it less than the front/back ones; give them more weight.',
    bladder: 'Bladder dose too high: tighten the windows around the target.',
    heads: 'Femoral heads (the bright round bones) are being hit: avoid beams that run through them.',
    body: 'Healthy tissue has a hot spot. Beams stack dose where they cross. Lower the weight of the entrance-heavy beam or add one more angle.'
  };
  function hint() {
    const p = G.plan, ev = G.ev, L = G.lvl;
    if (!p.beams.length) return L === 1 ? 'Step 1: tap the ring on the dial (left) to place a beam. It will shine through the patient at that angle.' : 'Tap the gantry ring to place your first beam.';
    if (ev.allPass) return 'All constraints pass. Trim monitor units for a better score, or approve and treat.';
    if (L === 1 && p.beams.length === 1 && !ev.results[0].pass) return 'Step 2: the red band in the leaf editor is the target seen from the beam. Drag the window edges until it is covered.';
    if (L === 4 && ev.results[2] && !ev.results[2].pass && !p.beams.some(b => b.segs.length > 1)) return 'The cord is inside the target\'s shadow from behind. Try "Split segment" on a rear beam: two windows with a gap let the leaves block the cord (that is IMRT).';
    if (L === 5 && !p.gate && !ev.results[0].pass) return 'The tumour moves. Either open the window wide (more lung irradiated) or switch Gating on: beam only in exhale, longer treatment.';
    const f = ev.results.find(r => !r.pass); if (!f) return '';
    const key = f.c.s === 'ptv' ? 'ptv_' + f.c.t : f.c.s; return TIPS[key] || 'Adjust beams until the failing constraint turns green.';
  }
  function refreshUI() {
    const a = G.anat, ev = G.ev, p = G.plan;
    $('lvName').textContent = G.lvl + '. ' + a.name; $('lvSub').textContent = a.sub + ' - ' + a.rx + ' Gy in ' + a.fractions + ' fractions';
    $('conList').innerHTML = ev.results.map(r => '<li class="' + (r.pass ? 'ok' : 'bad') + '"><i>' + (r.pass ? '\u2713' : '\u2717') + '</i><span>' + r.text + '</span></li>').join('');
    $('planStats').textContent = p.beams.length + ' beams, ' + ev.nseg + ' segments, ' + ev.mu.toFixed(2) + ' MU/Gy';
    $('btnApprove').disabled = !ev.allPass; $('btnApprove').textContent = ev.allPass ? 'Approve and treat' : 'Constraints not met';
    $('hint').textContent = hint();
    // beam tabs
    $('beamTabs').innerHTML = p.beams.map((b, i) => '<button class="btn' + (i === G.selB ? ' on' : '') + '" data-i="' + i + '">' + b.angle + '\u00b0</button>').join('') || '<span class="tiny">no beams yet</span>';
    const b = curBeam(), s = curSeg();
    $('btnEnergy').textContent = b ? b.energy + ' MV (tap to switch)' : 'Energy'; $('btnEnergy').disabled = !b;
    $('btnDel').disabled = !b; $('btnSplit').disabled = !b || !s || (s.b - s.a) < 2 || b.segs.length >= 4; $('btnUnsplit').disabled = !b || b.segs.length < 2;
    $('wt').disabled = !s; if (s) { $('wt').value = s.w; $('wtVal').textContent = 'seg ' + (G.selS + 1) + ': ' + s.w.toFixed(2); } else $('wtVal').textContent = '';
    $('gateRow').style.display = a.motion ? '' : 'none'; $('btnGate').textContent = 'Gating: ' + (p.gate ? 'ON (exhale only)' : 'off'); $('btnGate').classList.toggle('on', !!p.gate);
    $('ctInfo').textContent = a.motion ? 'tumour moves with the breath' : '';
    $('dvhKey').innerHTML = Object.keys(a.structs).filter(k => !a.structs[k].hidden).map(k => '<span style="color:' + a.structs[k].color + '">\u25cf ' + a.structs[k].name + '</span>').join('');
  }

  // dial ---------------------------------------------------------------
  const DC = 180, DR = 130;
  function drawDial() {
    const x = dx; x.clearRect(0, 0, 360, 360);
    x.fillStyle = '#0a1219'; x.fillRect(0, 0, 360, 360);
    x.strokeStyle = '#2b4058'; x.lineWidth = 14; x.beginPath(); x.arc(DC, DC, DR, 0, 7); x.stroke();
    x.strokeStyle = '#1a2b3d'; x.lineWidth = 1; for (let a = 0; a < 360; a += 15) { const r = a % 45 === 0 ? 16 : 9, t = a * Math.PI / 180; x.beginPath(); x.moveTo(DC + (DR - 7) * Math.sin(t), DC - (DR - 7) * Math.cos(t)); x.lineTo(DC + (DR - 7 - r) * Math.sin(t), DC - (DR - 7 - r) * Math.cos(t)); x.stroke(); }
    x.fillStyle = '#17324a'; x.beginPath(); x.ellipse(DC, DC, 56, 38, 0, 0, 7); x.fill(); // patient
    x.fillStyle = '#ff5a4d'; x.beginPath(); x.arc(DC, DC, 6, 0, 7); x.fill();
    x.fillStyle = '#7f95aa'; x.font = '22px system-ui'; x.textAlign = 'center'; x.fillText('ANT', DC, 38); x.fillText('POST', DC, 340);
    G.plan.beams.forEach((b, i) => {
      const t = b.angle * Math.PI / 180, bx = DC + DR * Math.sin(t), by = DC - DR * Math.cos(t);
      x.strokeStyle = i === G.selB ? 'rgba(190,240,255,.8)' : 'rgba(150,190,230,.3)'; x.lineWidth = i === G.selB ? 3 : 1.5;
      x.beginPath(); x.moveTo(bx, by); x.lineTo(DC, DC); x.stroke();
      x.fillStyle = b.energy === 15 ? '#ffb454' : '#46d2b4'; x.strokeStyle = i === G.selB ? '#fff' : '#06121a'; x.lineWidth = 3;
      x.beginPath(); x.arc(bx, by, i === G.selB ? 17 : 13, 0, 7); x.fill(); x.stroke();
      x.fillStyle = '#04141a'; x.font = 'bold 15px system-ui'; x.fillText(String(i + 1), bx, by + 5);
    });
    if (G.delivering && G.delivering.gantry != null) {
      const t = G.delivering.gantry * Math.PI / 180; x.fillStyle = '#fff'; x.beginPath(); x.arc(DC + DR * Math.sin(t), DC - DR * Math.cos(t), 9, 0, 7); x.fill();
    }
  }
  let dialDrag = -1;
  function dialPos(e) { const r = dialCv.getBoundingClientRect(), k = 360 / r.width; return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k }; }
  function dialAngle(p) { let a = Math.atan2(p.x - DC, -(p.y - DC)) * 180 / Math.PI; a = (Math.round(a / 5) * 5 + 360) % 360; return a; }
  dialCv.addEventListener('pointerdown', e => {
    if (G.delivering) return; Au.init(); const p = dialPos(e); dialCv.setPointerCapture(e.pointerId);
    let hit = -1, hd = 30;
    G.plan.beams.forEach((b, i) => { const t = b.angle * Math.PI / 180, d = Math.hypot(p.x - (DC + DR * Math.sin(t)), p.y - (DC - DR * Math.cos(t))); if (d < hd) { hd = d; hit = i; } });
    if (hit >= 0) { G.selB = hit; G.selS = 0; dialDrag = hit; Au.tick(); }
    else {
      const d = Math.hypot(p.x - DC, p.y - DC);
      if (d > 70 && d < 175 && G.plan.beams.length < MAXBEAMS) {
        const a = dialAngle(p); G.plan.beams.push(newBeam(a, 6)); G.selB = G.plan.beams.length - 1; G.selS = 0; dialDrag = G.selB; Au.place();
      } else if (G.plan.beams.length >= MAXBEAMS && d > 70) toast('Maximum ' + MAXBEAMS + ' beams. Remove one first.');
    }
    recompute(true);
  });
  dialCv.addEventListener('pointermove', e => {
    if (dialDrag < 0) return; const b = G.plan.beams[dialDrag]; if (!b) return; const a = dialAngle(dialPos(e));
    if (a !== b.angle) {
      const oldB = band('ptv', b.angle), nb = band('ptv', a);
      if (oldB && nb) { // keep the window on the target as the beam turns, preserving widths of unsplit beams only
        if (b.segs.length === 1) { const s = b.segs[0], mA = s.a - oldB[0], mB = oldB[1] - s.b; s.a = q25(nb[0] - mA); s.b = q25(nb[1] - mB); }
      }
      b.angle = a; Au.click(); recompute();
    }
  });
  const dialEnd = () => { dialDrag = -1; };
  dialCv.addEventListener('pointerup', dialEnd); dialCv.addEventListener('pointercancel', dialEnd);

  // leaf editor ---------------------------------------------------------
  const LX0 = 14, LX1 = 886, LW = LX1 - LX0, UMIN = -20, UMAX = 20;
  const u2x = u => LX0 + (u - UMIN) / (UMAX - UMIN) * LW, x2u = x => UMIN + (x - LX0) / LW * (UMAX - UMIN);
  function drawLeaf() {
    const x = lx, Wc = 900, Hc = 250; x.clearRect(0, 0, Wc, Hc); x.fillStyle = '#070d13'; x.fillRect(0, 0, Wc, Hc);
    const b = curBeam(); if (!b) { x.fillStyle = '#6f8397'; x.font = '20px system-ui'; x.textAlign = 'center'; x.fillText('Place a beam to shape it', Wc / 2, Hc / 2); return; }
    // ruler
    x.strokeStyle = '#1b2a3a'; x.fillStyle = '#566a7f'; x.font = '15px system-ui'; x.textAlign = 'center'; x.lineWidth = 1;
    for (let u = -20; u <= 20; u += 5) { x.beginPath(); x.moveTo(u2x(u), 0); x.lineTo(u2x(u), Hc - 20); x.stroke(); x.fillText(u + ' cm', u2x(u), Hc - 4); }
    // structure bands
    const names = Object.keys(G.anat.structs).filter(k => !G.anat.structs[k].hidden); let row = 0;
    for (const k of ['ptv'].concat(names.filter(n => n !== 'ptv'))) {
      const bd = band(k, b.angle); if (!bd) continue; const st = G.anat.structs[k], y = 8 + row * 26;
      x.fillStyle = st.color; x.globalAlpha = k === 'ptv' ? 0.85 : 0.55; x.fillRect(u2x(bd[0]), y, Math.max(3, u2x(bd[1]) - u2x(bd[0])), 20); x.globalAlpha = 1;
      x.fillStyle = '#021'; x.font = 'bold 14px system-ui'; x.textAlign = 'left'; x.fillText(k === 'ptv' ? 'TARGET' : st.name, Math.max(u2x(bd[0]) + 4, 4), y + 15); row++;
    }
    // leaves: dark everywhere outside windows
    const wins = b.segs.map((s, i) => ({ s, i })).sort((p, q) => p.s.a - q.s.a);
    x.fillStyle = 'rgba(5,9,14,.82)'; let prev = UMIN;
    for (const { s } of wins) { if (s.a > prev) x.fillRect(u2x(prev), 0, u2x(s.a) - u2x(prev), Hc - 20); prev = Math.max(prev, s.b); }
    if (prev < UMAX) x.fillRect(u2x(prev), 0, u2x(UMAX) - u2x(prev), Hc - 20);
    for (const { s, i } of wins) {
      const sel = i === G.selS; x.strokeStyle = sel ? '#bff' : '#78a'; x.lineWidth = sel ? 3 : 2;
      x.strokeRect(u2x(s.a), 1, u2x(s.b) - u2x(s.a), Hc - 22);
      x.fillStyle = sel ? '#bff' : '#78a'; x.fillRect(u2x(s.a) - 5, Hc - 62, 10, 40); x.fillRect(u2x(s.b) - 5, Hc - 62, 10, 40);
      x.fillStyle = '#fff'; x.font = 'bold 14px system-ui'; x.textAlign = 'center'; x.fillText('seg ' + (i + 1) + '  w' + s.w.toFixed(1), (u2x(s.a) + u2x(s.b)) / 2, Hc - 28);
    }
  }
  let leafDrag = null;
  function leafX(e) { const r = leafCv.getBoundingClientRect(); return (e.clientX - r.left) * 900 / r.width; }
  leafCv.addEventListener('pointerdown', e => {
    if (G.delivering) return; Au.init(); const b = curBeam(); if (!b) return; const px = leafX(e); leafCv.setPointerCapture(e.pointerId);
    let best = null, bd = 28;
    b.segs.forEach((s, i) => { for (const k of ['a', 'b']) { const d = Math.abs(px - u2x(s[k])); if (d < bd) { bd = d; best = { i, k }; } } });
    if (best) { G.selS = best.i; leafDrag = best; Au.tick(); }
    else { const u = x2u(px), i = b.segs.findIndex(s => u >= s.a && u <= s.b); if (i >= 0) { G.selS = i; Au.tick(); } }
    refreshUI(); drawLeaf();
  });
  leafCv.addEventListener('pointermove', e => {
    if (!leafDrag) return; const b = curBeam(); if (!b) return; const s = b.segs[leafDrag.i], u = clamp(q25(x2u(leafX(e))), -20, 20);
    if (leafDrag.k === 'a') s.a = Math.min(u, s.b - 0.5); else s.b = Math.max(u, s.a + 0.5);
    Au.click(); recompute();
  });
  const leafEnd = () => { leafDrag = null; };
  leafCv.addEventListener('pointerup', leafEnd); leafCv.addEventListener('pointercancel', leafEnd);

  // DVH -----------------------------------------------------------------
  function drawDVH() {
    const x = vx, Wc = 640, Hc = 300, L = 44, R = 10, T = 10, B = 30, ev = G.ev;
    x.clearRect(0, 0, Wc, Hc); x.fillStyle = '#070d13'; x.fillRect(0, 0, Wc, Hc);
    const mx = 1.4, px = d => L + d / mx * (Wc - L - R), py = v => T + (1 - v / 100) * (Hc - T - B);
    x.strokeStyle = '#1b2a3a'; x.fillStyle = '#667b90'; x.font = '14px system-ui'; x.lineWidth = 1;
    for (let v = 0; v <= 100; v += 25) { x.beginPath(); x.moveTo(L, py(v)); x.lineTo(Wc - R, py(v)); x.stroke(); x.textAlign = 'right'; x.fillText(v + '%', L - 5, py(v) + 5); }
    for (let d = 0; d <= 1.4; d += 0.2) { x.beginPath(); x.moveTo(px(d), T); x.lineTo(px(d), Hc - B); x.stroke(); x.textAlign = 'center'; x.fillText(Math.round(d * 100) + '%', px(d), Hc - 10); }
    x.strokeStyle = '#3a5873'; x.setLineDash([4, 4]); x.beginPath(); x.moveTo(px(1), T); x.lineTo(px(1), Hc - B); x.stroke(); x.setLineDash([]);
    if (ev.empty) return;
    for (const k of Object.keys(G.anat.structs)) {
      const st = G.anat.structs[k]; if (st.hidden) continue; const cur = CF.dvh(ev.sorted[k], mx, 140);
      x.strokeStyle = st.color; x.lineWidth = k === 'ptv' ? 3.5 : 2.2; x.beginPath();
      for (let i = 0; i < cur.length; i++) { const X = px(mx * i / 140), Y = py(cur[i]); if (i) x.lineTo(X, Y); else x.moveTo(X, Y); }
      x.stroke();
    }
    x.fillStyle = '#667b90'; x.textAlign = 'left'; x.fillText('volume receiving at least this dose (100% = prescription)', L + 6, T + 14);
  }

  // ---------------------------------------------------------------- controls
  $('beamTabs').addEventListener('click', e => { const i = e.target.getAttribute && e.target.getAttribute('data-i'); if (i != null) { G.selB = +i; G.selS = 0; Au.tick(); refreshUI(); redraw(); } });
  $('btnEnergy').onclick = () => { const b = curBeam(); if (!b) return; Au.init(); b.energy = b.energy === 6 ? 15 : 6; Au.tick(); recompute(true); toast(b.energy + ' MV: ' + (b.energy === 15 ? 'penetrates deeper, builds up later (skin spared more)' : 'shallower peak: more of the dose lands near the entrance')); };
  $('btnDel').onclick = () => { if (!curBeam()) return; G.plan.beams.splice(G.selB, 1); G.selB = Math.max(0, G.selB - 1); G.selS = 0; Au.fail(); recompute(true); };
  $('btnSplit').onclick = () => {
    const b = curBeam(), s = curSeg(); if (!b || !s) return; Au.init(); const mid = q25((s.a + s.b) / 2), gap = Math.min(1, Math.max(0.5, q25((s.b - s.a) / 6))), old = s.b;
    s.b = q25(mid - gap / 2); b.segs.push({ a: q25(mid + gap / 2), b: old, w: s.w }); Au.place();
    if (!G.imrtShown) { G.imrtShown = true; toast('Two windows in one beam, each with its own weight: this is step-and-shoot IMRT.', 4200); }
    recompute(true);
  };
  $('btnUnsplit').onclick = () => { const b = curBeam(); if (!b || b.segs.length < 2) return; b.segs.splice(G.selS, 1); G.selS = 0; Au.fail(); recompute(true); };
  $('btnGate').onclick = () => { Au.init(); G.plan.gate = !G.plan.gate; Au.tick(); recompute(true); toast(G.plan.gate ? 'Gated: beam only during exhale; the tumour barely moves, but treatment takes longer.' : 'Free-breathing: the window must cover the whole motion loop.'); };
  $('wt').addEventListener('input', () => { const s = curSeg(); if (!s) return; s.w = +$('wt').value; Au.click(); recompute(); });
  $('btnMute').onclick = () => { Au.muted = !Au.muted; if (Au.muted) Au.humOff(); try { localStorage.setItem('crossfire.mute', Au.muted ? '1' : '0'); } catch (e) {} $('btnMute').textContent = Au.muted ? 'Muted' : 'Sound on'; Au.init(); };
  $('btnMute').textContent = Au.muted ? 'Muted' : 'Sound on';
  $('btnMenu').onclick = () => showMenu(); $('btnHelp').onclick = () => showHelp();
  $('btnApprove').onclick = () => { if (G.ev && G.ev.allPass && !G.delivering) startDelivery(); };
  window.addEventListener('keydown', e => {
    if ($('overlay').classList.contains('show') || G.delivering) return; const b = curBeam(); if (!b) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { b.angle = (b.angle + (e.key === 'ArrowRight' ? 5 : -5) + 360) % 360; recompute(); e.preventDefault(); }
    else if (e.key === 'Delete' || e.key === 'Backspace') $('btnDel').click();
    else if (e.key === 'Tab') { G.selB = (G.selB + 1) % G.plan.beams.length; G.selS = 0; refreshUI(); redraw(); e.preventDefault(); }
  });

  // ---------------------------------------------------------------- delivery
  function parOf(id) { return (CF.PARS && CF.PARS[id]) || null; }
  function startDelivery() {
    Au.init(); const p = G.plan, ev = G.ev;
    // steps: for each beam, sweep then fire each segment; cumulative dose after each step
    const steps = []; const partial = { beams: [], gate: p.gate };
    p.beams.forEach((b, bi) => {
      const pb = { angle: b.angle, energy: b.energy, segs: [] }; partial.beams.push(pb);
      b.segs.forEach((s, si) => {
        pb.segs.push(s);
        const raw = CF.rawDose(G.anat, { beams: partial.beams.map(x => ({ angle: x.angle, energy: x.energy, segs: x.segs.slice() })), gate: p.gate });
        const d = new Float32Array(raw.length); for (let i = 0; i < raw.length; i++) d[i] = raw[i] * ev.norm;
        steps.push({ bi, si, angle: b.angle, seg: s, dose: d });
      });
    });
    const sp = qs.has('fast') ? 0.03 : REDUCED ? 0.15 : 1;
    G.delivering = { steps, i: 0, t: 0, phase: 'sweep', from: steps[0].angle - 40, gantry: steps[0].angle - 40, prevDose: new Float32Array(W * H), fraction: 0, sp, last: performance.now(), stage: 'beams' };
    $('btnApprove').disabled = true; Au.stamp(); Au.humOff();
    if (FAST) { for (let k = 0; k < 4000 && G.delivering; k++) deliverTick(); } else requestAnimationFrame(deliverTick);
  }
  function deliverTick(now) {
    const D = G.delivering; if (!D) return; now = performance.now(); const dt = FAST ? 0.05 : clamp((now - D.last) / 1000, 0, 0.05); D.last = now; D.t += dt;
    G.phaseT += dt;
    if (D.stage === 'beams') {
      const st = D.steps[D.i], sweepT = 1.1 * D.sp, fireT = 1.2 * D.sp;
      let dose, fan;
      if (D.phase === 'sweep') {
        const f = Math.min(1, D.t / sweepT), e = f * f * (3 - 2 * f); D.gantry = D.from + (st.angle - D.from) * e; dose = D.prevDose;
        if (Au.ctx && !Au.muted && !D.whine) { D.whine = true; Au.tone(240, sweepT, 'sawtooth', 0.025, 330); }
        if (f >= 1) { D.phase = 'fire'; D.t = 0; D.gantry = st.angle; Au.humOn(); Au.click(); }
      } else {
        const f = Math.min(1, D.t / fireT); dose = new Float32Array(W * H);
        for (let i = 0; i < dose.length; i++) dose[i] = D.prevDose[i] + (st.dose[i] - D.prevDose[i]) * f;
        fan = true;
        if (f >= 1) {
          Au.humOff(); D.prevDose = st.dose; D.i++; D.t = 0; D.phase = 'sweep'; D.whine = false;
          if (D.i >= D.steps.length) { D.stage = 'fractions'; D.t = 0; D.gantry = null; } else D.from = st.angle;
        }
      }
      const seg = st.seg, ang = D.gantry;
      drawCT(dose, () => { if (fan) drawFan(st.angle, [seg], true, 1, true); else drawFan(ang, [seg], false, 1); });
      ctInfoSet('Beam ' + (st.bi + 1) + '/' + G.plan.beams.length + (fan ? '  BEAM ON' : '  gantry rotating'));
    } else if (D.stage === 'fractions') {
      const total = G.anat.fractions, dur = 2.2 * D.sp + 0.01, f = Math.min(1, D.t / dur); D.fraction = Math.round(f * total);
      drawCT(D.prevDose, () => {}); ctInfoSet('Fraction ' + D.fraction + ' / ' + total + '   ' + (D.fraction * G.anat.rx / total).toFixed(1) + ' Gy delivered');
      if (!REDUCED && D.fraction !== D.lastFr) { D.lastFr = D.fraction; Au.tone(900 + D.fraction * 8, 0.03, 'triangle', 0.025); }
      if (f >= 1) { finishDelivery(); return; }
    }
    drawDial(); if (!FAST) requestAnimationFrame(deliverTick);
  }
  function ctInfoSet(t) { $('ctInfo').textContent = t; }
  function score() {
    const ev = G.ev, par = parOf(G.lvl), p = G.plan; let stars = 1;
    const parMu = par ? par.mu : ev.mu, effMu = ev.mu * (p.gate ? 1.5 : 1), parEff = parMu * (G.anat.motion ? 1.5 : 1);
    const lean = effMu <= parEff * 1.5;
    const marg = ev.results.reduce((s, r) => s + clamp(r.margin, -1, 1), 0) / ev.results.length;
    const parEv = par ? CF.evaluate(G.anat, par.plan) : null, pm = parEv ? parEv.results.reduce((s, r) => s + clamp(r.margin, -1, 1), 0) / parEv.results.length : marg;
    const robust = marg >= pm * 0.8;
    if (lean) stars++; if (lean && robust && p.beams.length <= (par ? par.plan.beams.length + 1 : 9)) stars++;
    return { stars, lean, robust, effMu, parEff, marg, pm, parEv };
  }
  function finishDelivery() {
    const sc = score(); G.delivering = null; Au.humOff(); Au.chime();
    save.stars[G.lvl] = Math.max(save.stars[G.lvl] || 0, sc.stars); persist();
    $('ctInfo').textContent = ''; redraw();
    const par = parOf(G.lvl), n = G.plan.beams.length, ev = G.ev, last = G.lvl >= 5;
    const rows = ev.results.map(r => '<span>' + r.text + '</span><span style="color:var(--ok)">\u2713</span>').join('');
    showCard('<div class="stars">' + '\u2605'.repeat(sc.stars) + '<span style="color:#34414f">' + '\u2605'.repeat(3 - sc.stars) + '</span></div>' +
      '<h1 style="text-align:center;font-size:22px;letter-spacing:.08em">PLAN DELIVERED</h1><p class="sub" style="text-align:center">' + G.anat.fractions + ' fractions of ' + (G.anat.rx / G.anat.fractions).toFixed(1) + ' Gy</p>' +
      '<div class="kv">' + rows + '</div>' +
      '<h2>Score</h2><div class="kv"><span>Approved (all constraints met)</span><span>\u2605</span>' +
      '<span>Lean: ' + sc.effMu.toFixed(2) + ' MU/Gy' + (G.plan.gate ? ' (gating x1.5)' : '') + ' vs limit ' + (sc.parEff * 1.5).toFixed(2) + '</span><span>' + (sc.lean ? '\u2605' : '-') + '</span>' +
      '<span>Robust margins like the reference plan, \u2264 ' + ((par ? par.plan.beams.length : 8) + 1) + ' beams</span><span>' + (sc.lean && sc.robust && n <= (par ? par.plan.beams.length + 1 : 9) ? '\u2605' : '-') + '</span></div>' +
      '<div class="btnrow"><button class="btn" id="cRef">Show reference plan</button><button class="btn" id="cStay">Keep editing</button>' + (last ? '' : '<button class="btn on" id="cNext">Next patient</button>') + '<button class="btn" id="cMenu">Levels</button></div>' +
      '<p class="note">Teaching values only, not clinical advice. The reference plan is the best my simulated-annealing optimiser found offline; a real planner has far more freedom.</p>');
    const on = (id, f) => { const e = $(id); if (e) e.onclick = f; };
    on('cRef', () => { hideOv(); loadPar(); }); on('cStay', hideOv); on('cNext', () => { hideOv(); loadLevel(G.lvl + 1); }); on('cMenu', () => showMenu());
  }
  function loadPar() {
    const par = parOf(G.lvl); if (!par) return; G.plan = JSON.parse(JSON.stringify(par.plan)); G.selB = 0; G.selS = 0; recompute(true);
    toast('Reference plan loaded (' + par.plan.beams.length + ' beams, ' + par.nseg + ' segments). Edit it freely.', 3500);
  }

  // ---------------------------------------------------------------- overlays
  function showCard(html) { const o = $('overlay'); o.innerHTML = '<div class="card">' + html + '</div>'; o.classList.add('show'); o.scrollTop = 0; }
  function hideOv() { $('overlay').classList.remove('show'); }
  const INTROS = {
    1: 'A small nodule sits just under the chest wall. One beam is enough. Place it, shape the window around the red target, and watch the dose wash appear. Try 15 MV: it builds up deeper, sparing the skin.',
    2: 'A central pelvic mass. One beam gives a hot entrance (it fails the hot-spot limit); two opposed beams flatten the dose. Weights matter.',
    3: 'The prostate has the rectum right behind it and the bladder in front. A classic four-field "box" works, but the side beams must carry the load to spare the rectum.',
    4: 'A vertebral target wraps around the spinal cord like a C. From behind, no single window can cover it without hitting the cord. You will have to split a beam into two segments.',
    5: 'A lung tumour that moves about 2 cm with every breath, tracing a loop. Open a big window and lung V20 suffers; switch gating on and the beam only fires in exhale.'
  };
  function showMenu() {
    const o = [];
    for (let i = 1; i <= 5; i++) {
      const lv = CF.LEVELS[i], open = i === 1 || (save.stars[i - 1] || 0) > 0 || qs.has('unlock');
      o.push('<button class="lv" data-l="' + i + '"' + (open ? '' : ' disabled') + '><span><b>' + i + '. ' + lv.name + '</b><small>' + lv.sub + '</small></span><span class="st">' + (open ? '\u2605'.repeat(save.stars[i] || 0) + '\u2606'.repeat(3 - (save.stars[i] || 0)) : 'locked') + '</span></button>');
    }
    showCard('<h1>LEVELS</h1><p class="sub">Approve a plan to unlock the next patient.</p>' + o.join('') + '<div class="btnrow"><button class="btn" id="mClose">Back to plan</button></div>');
    document.querySelectorAll('.lv').forEach(b => b.onclick = () => { if (!b.disabled) { hideOv(); loadLevel(+b.getAttribute('data-l')); } });
    $('mClose').onclick = hideOv;
  }
  function showHelp() {
    showCard('<h1>HOW IT WORKS</h1><p class="sub">You are the dosimetrist. Aim X-ray beams so the dose pools in the tumour and spares everything else.</p>' +
      '<h2>Controls</h2><ul><li>Dial: tap the ring to add a beam (up to 6), drag a numbered dot to rotate it. Keys: arrows rotate, Tab cycles, Delete removes.</li>' +
      '<li>Leaf editor: the coloured bands are the target and organs as seen from the beam. Drag the window edges; dark = leaves blocking the beam.</li>' +
      '<li>Split segment: one beam, several windows, each with its own weight. That is IMRT.</li><li>6 MV peaks about 1.5 cm deep; 15 MV about 3 cm, and goes further.</li></ul>' +
      '<h2>The physics (simplified)</h2><ul><li>Dose falls with depth as photons are absorbed (lung is thin, bone is dense) and with distance squared from the source, with a skin-sparing build-up at the start.</li>' +
      '<li>Every plan is scaled so 95% of the target gets exactly the prescription, as real planners do. So the game is about where the dose goes, not how much.</li>' +
      '<li>Constraints are dose-volume limits: "V20 of lung under 20%" means at most 20% of lung may get 20 Gy. The DVH curves show that for every organ.</li></ul>' +
      '<p class="note">A teaching toy: 2D, one slice, simplified kernels. Not a medical device and not clinical advice.</p><div class="btnrow"><button class="btn on" id="hClose">Back to plan</button></div>');
    $('hClose').onclick = hideOv;
  }
  function showIntro() {
    showCard('<h1>CROSSFIRE</h1><p class="sub">night shift in the radiotherapy planning room</p>' +
      '<p>A tumour. A spinal cord a few millimetres behind it. One slice of CT and a linear accelerator that can fire from any angle.</p>' +
      '<p>Aim the beams, shape the multileaf collimator, and let the dose pool only where the beams cross. Real dose-volume limits decide when a plan can be approved. Then watch it delivered, fraction by fraction.</p>' +
      '<div class="btnrow"><button class="btn on" id="iStart" style="font-size:17px;padding:14px">Start: patient 1</button><button class="btn" id="iHelp">How it works</button></div>' +
      '<p class="note">Teaching toy, simplified 2D physics, not a medical device. Sound is generated in your browser; use the button top right to mute.</p>');
    $('iStart').onclick = () => { Au.init(); save.seen = true; persist(); hideOv(); introLevel(); }; $('iHelp').onclick = showHelp;
  }
  function introLevel() { showCard('<h1 style="font-size:24px">' + G.lvl + '. ' + G.anat.name.toUpperCase() + '</h1><p class="sub">' + G.anat.sub + ' - prescription ' + G.anat.rx + ' Gy in ' + G.anat.fractions + ' fractions</p><p>' + INTROS[G.lvl] + '</p><div class="btnrow"><button class="btn on" id="lGo" style="padding:14px">Begin planning</button></div>'); $('lGo').onclick = () => { Au.init(); hideOv(); }; }

  // ---------------------------------------------------------------- level loading
  function loadLevel(id, demo) {
    G.lvl = id; G.anat = CF.buildAnatomy(id); G.bands = {}; G.plan = { beams: [], gate: false }; G.selB = 0; G.selS = 0; G.delivering = null;
    buildVisuals();
    if (demo) { const par = parOf(id); G.plan = JSON.parse(JSON.stringify(par.plan)); }
    recompute(true);
    if (!demo) introLevel();
  }

  // idle loop: breathing animation for level 5
  let lastT = performance.now();
  (function idle(now) {
    now = performance.now(); const dt = clamp((now - lastT) / 1000, 0, 0.1); lastT = now;
    if (!G.delivering && G.anat && G.anat.motion && !REDUCED && !$('overlay').classList.contains('show') ) { G.phaseT += dt; drawCT(); }
    requestAnimationFrame(idle);
  })(lastT);

  // ---------------------------------------------------------------- boot
  window.CROSSFIRE = { G, CF, loadLevel };
  const demo = qs.get('demo'), lv0 = +(qs.get('level') || demo || 1);
  if (demo) { save.seen = true; hideOv(); loadLevel(lv0, true); if (qs.has('treat')) setTimeout(() => $('btnApprove').click(), 200); }
  else { loadLevel(lv0 >= 1 && lv0 <= 5 ? lv0 : 1); showIntro(); }
  if (qs.has('uitest')) { const t = document.createElement('script'); t.src = 'tests/uitest.js'; document.body.appendChild(t); }
  if (qs.has('probe')) {
    setTimeout(() => {
      const cnt = (cv) => { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let n = 0; for (let i = 0; i < d.length; i += 4 * 17) if (d[i] > 40 || d[i + 1] > 40) n++; return n; };
      const r = id => { const b = $(id).getBoundingClientRect(); return id + ':' + Math.round(b.left) + ',' + Math.round(b.top) + ',' + Math.round(b.width) + 'x' + Math.round(b.height); };
      let mx = 0; if (G.ev) for (const v of G.ev.dose) if (v > mx) mx = v;
      document.title = 'probe del=' + (G.delivering ? G.delivering.stage + G.delivering.i + ':' + G.delivering.t.toFixed(2) : 'none') + ' ov=' + $('overlay').classList.contains('show') + ':' + ($('overlay').textContent || '').slice(0, 60) + ' stars=' + JSON.stringify(save.stars) + ' ct=' + cnt(ctCv) + ' dial=' + cnt(dialCv) + ' leaf=' + cnt(leafCv) + ' dvh=' + cnt(dvhCv) + ' dmax=' + mx.toFixed(2) + ' pass=' + (G.ev && G.ev.allPass) + ' ' + ['ct', 'beamPanel', 'leaf', 'cons', 'btnApprove'].map(r).join(' ') + ' sw=' + document.documentElement.scrollWidth + ' iw=' + innerWidth;
    }, +(qs.get('probe') || 500));
  }
  if (qs.has('selftest')) {
    const out = []; for (let i = 1; i <= 5; i++) { const a = CF.buildAnatomy(i), e = CF.evaluate(a, parOf(i).plan); out.push(i + ':' + e.allPass); }
    document.title = 'selftest ' + out.join(' ');
  }
})();
