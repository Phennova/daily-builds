// Rattlers - game layer: rendering, input, UI, audio.
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const cv = $('c'), ctx = cv.getContext('2d');
  const { LEVELS, randomLevel, MM } = window.Levels;
  const reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const params = new URLSearchParams(location.search);
  const HOLD = 0.35;

  // ---------- persistence ----------
  let save = { stars: {}, seed: 1 };
  try { save = Object.assign(save, JSON.parse(localStorage.getItem('rattlers.v1') || '{}')); } catch (e) { /* private mode */ }
  function persist() { try { localStorage.setItem('rattlers.v1', JSON.stringify(save)); } catch (e) { /* ignore */ } }

  // ---------- state ----------
  const G = {
    mode: 'title', lv: null, idx: -1, W: null, info: null,
    pulls: 0, clean: 0, maxSag: 0, ready: false, quiet: 0, over: false, endAt: 0, win: false,
    polar: true, flashLeft: 0, flashT: 0, hold: null, ghosts: [], shake: 0,
    cache: [], lists: [], view: null, subs: 50, statusMsg: '', statusT: 0, sparks: []
  };

  // ---------- canvas sizing ----------
  let dpr = 1, cw = 0, ch = 0;
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    cw = window.innerWidth; ch = window.innerHeight;
    cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr);
    if (G.W) fitView();
  }
  window.addEventListener('resize', resize);

  function worldBounds() {
    const W = G.W, info = G.info, d = G.lv.def;
    let x0 = -0.8, x1 = d.W + 0.8, y0 = -0.8, y1;
    if (d.type === 'hopper') { y0 = -7; y1 = d.H + 1; }
    else if (info.piston >= 0) { y1 = W.plates[info.piston].pos + 1.2 + weightH() + 0.6; }
    else y1 = Math.max(Sim.topOfPack(W) + 1.5, d.fillH * 0.8);
    if (d.type === 'vise') x1 = d.W + 4.5;
    return { x0, x1, y0, y1 };
  }
  function weightH() { const d = G.lv.def; return d.pistonMass > 0 ? Math.min(7, 1.6 + d.pistonMass / 45) : 0; }

  function fitView() {
    const b = worldBounds();
    const top = 64, bot = G.lv.goal.flashes && cw < 700 ? 104 : 52; // keep the flash button off the pack on phones
    const sx = (cw - 20) / (b.x1 - b.x0), sy = (ch - top - bot) / (b.y1 - b.y0);
    const ppu = Math.max(4, Math.min(sx, sy));
    const ox = (cw - (b.x1 - b.x0) * ppu) / 2 - b.x0 * ppu;
    const oy = top + (ch - top - bot - (b.y1 - b.y0) * ppu) / 2 + b.y1 * ppu;
    const os = Math.max(4, ppu * Math.min(dpr, 1.25));
    if (!G.view || Math.abs(G.view.os - os) > 0.01) G.cache = [];
    G.view = { ppu, ox, oy, os, b };
  }
  const sx = x => G.view.ox + x * G.view.ppu;
  const sy = y => G.view.oy - y * G.view.ppu;

  // ---------- audio ----------
  let AC = null, master = null, noise = null, muted = save.muted || false;
  function audio() {
    if (!AC) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      AC = new C();
      master = AC.createGain(); master.gain.value = muted ? 0 : 0.55; master.connect(AC.destination);
      noise = AC.createBuffer(1, AC.sampleRate * 0.5, AC.sampleRate);
      const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (AC.state === 'suspended') AC.resume();
    return AC;
  }
  function burst(freq, q, gain, dur, when) {
    if (!AC || muted) return;
    const t = AC.currentTime + (when || 0);
    const s = AC.createBufferSource(); s.buffer = noise;
    const f = AC.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = AC.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(t, Math.random() * 0.4); s.stop(t + dur + 0.02);
  }
  function tone(type, f0, f1, gain, dur, when) {
    if (!AC || muted) return;
    const t = AC.currentTime + (when || 0);
    const o = AC.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = AC.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
  }
  const sfx = {
    pluck() { tone('sine', 420, 980, 0.25, 0.12); burst(3200, 3, 0.25, 0.05); },
    creak(a) { burst(1400 + Math.random() * 4200, 8 + Math.random() * 10, Math.min(0.35, 0.05 + a * 0.3), 0.03 + Math.random() * 0.05); },
    clack() { burst(2400 + Math.random() * 1500, 4, 0.18, 0.04); },
    thud(v) { tone('sine', 90, 38, Math.min(0.7, 0.2 + v), 0.35); burst(180, 1, Math.min(0.4, v * 0.5), 0.2); },
    win() { [523, 659, 784, 1046].forEach((f, k) => tone('triangle', f, f, 0.18, 0.5, k * 0.09)); },
    fail() { tone('sawtooth', 160, 45, 0.25, 0.6); for (let k = 0; k < 6; k++) burst(500 + Math.random() * 3000, 3, 0.3, 0.08, k * 0.05); },
    tick() { tone('sine', 1300, 1300, 0.05, 0.03); },
    flash() { tone('sine', 220, 880, 0.12, 0.25); }
  };

  // ---------- level lifecycle ----------
  function loadLevel(lv, idx) {
    G.lv = lv; G.idx = idx;
    const t0 = performance.now();
    const r = Sim.buildLevel(lv.def);
    G.buildMs = performance.now() - t0;
    G.W = r.W; G.info = r.info;
    G.W.step();
    G.pulls = 0; G.clean = 0; G.maxSag = 0; G.ready = false; G.quiet = 0; G.over = false; G.win = false; G.endAt = 0;
    G.ghosts = []; G.sparks = []; G.hold = null; G.shake = 0; G.cache = []; G.prevLoad = new Float64Array(G.W.cap);
    G.flashLeft = lv.goal.flashes || 0; G.flashT = 0;
    G.polar = !lv.goal.flashes;
    for (let i = 0; i < G.W.n; i++) G.prevLoad[i] = G.W.load[i];
    G.view = null; fitView();
  }

  function show(id, on) { $(id).hidden = !on; }
  function panels(which) {
    for (const p of ['title', 'how', 'card', 'result']) show(p, p === which);
  }

  function openCard(idx) {
    const lv = idx === 'random' ? randomLevel(save.seed) : LEVELS[idx];
    G.mode = 'card';
    $('cNo').textContent = idx === 'random' ? 'Endless' : 'Table ' + (idx + 1) + ' of ' + LEVELS.length;
    $('cName').textContent = lv.name;
    $('cText').textContent = lv.text;
    $('cGoal').textContent = goalText(lv);
    $('bStart').disabled = true; $('bStart').textContent = 'Pouring discs...';
    panels('card'); show('hud', false); show('status', false); show('bFlash', false);
    setTimeout(() => {
      loadLevel(lv, idx);
      $('bStart').disabled = false; $('bStart').textContent = 'Start';
      $('bStart').focus();
    }, 30);
  }
  function goalText(lv) {
    const g = lv.goal, mm = (g.budget * MM).toFixed(1);
    if (g.type === 'drain') return 'Goal: drain ' + g.count + ' discs through the outlet using at most ' + g.maxPulls + ' pulls.';
    if (g.type === 'endless') return 'Goal: pull as many discs as you can before the piston sags ' + mm + ' mm.';
    let s = 'Goal: pull ' + g.quota + ' discs; the piston may sag at most ' + mm + ' mm.';
    if (g.zoneMaxY != null) s += ' Only discs below the dashed line can be pulled.';
    if (g.flashes) s += ' Polariscope: ' + g.flashes + ' flashes.';
    return s;
  }
  function startPlay(silent) {
    if (!silent) audio();
    G.mode = 'play';
    panels(null); show('hud', true);
    show('bFlash', !!G.lv.goal.flashes);
    $('bPol').classList.toggle('off', !G.polar);
    $('bPol').disabled = !!G.lv.goal.flashes;
    setStatus(G.lv.goal.flashes ? 'Use a flash to see the chains' : G.lv.goal.type === 'drain' ? 'Hold the keystone of the arch to pull it' : 'Hold a dark disc to pull it', 3);
    updHud();
  }

  // ---------- HUD ----------
  function setStatus(msg, secs) { G.statusMsg = msg; G.statusT = secs || 2; $('status').textContent = msg; show('status', true); }
  function updHud() {
    const lv = G.lv, g = lv.goal;
    $('hName').textContent = lv.name;
    let s;
    if (g.type === 'drain') s = 'out ' + Math.min(G.W.escaped, g.count) + '/' + g.count + ' \u00b7 pulls ' + G.pulls + '/' + g.maxPulls;
    else if (g.type === 'endless') s = 'pulls ' + G.pulls + ' \u00b7 best ' + (save.best || 0);
    else s = 'pulls ' + G.pulls + ' / ' + g.quota;
    $('hGoal').textContent = s;
    const isDrain = g.type === 'drain';
    $('hSagLab').textContent = isDrain ? 'arch' : (lv.def.type === 'vise' ? 'jaw creep' : 'sag');
    if (isDrain) {
      $('hSag').textContent = G.W.maxSpeed() > 0.05 ? 'flowing' : 'jammed';
      $('hBud').textContent = ''; $('hUnit').textContent = '';
      $('hSagBar').style.width = Math.min(100, 100 * G.W.escaped / g.count) + '%';
      $('hSagBar').className = '';
      $('hSagMax').style.left = '99%';
    } else {
      const sag = Math.max(0, Sim.sag(G.W, G.info));
      $('hSag').textContent = (sag * MM).toFixed(2);
      $('hUnit').textContent = ' mm';
      $('hBud').textContent = ' / ' + (g.budget * MM).toFixed(1);
      const f = sag / (g.budget * 1.25);
      $('hSagBar').style.width = Math.min(100, f * 100) + '%';
      $('hSagBar').className = sag > g.budget ? 'bad' : sag > g.budget * 0.5 ? 'warn' : '';
      $('hSagMax').style.left = '80%';
    }
    $('flashN').textContent = G.flashLeft;
  }

  // ---------- simulation tick ----------
  function simulate(dtReal) {
    const W = G.W;
    const t0 = performance.now();
    for (let k = 0; k < G.subs; k++) W.step();
    const cost = performance.now() - t0;
    if (cost > 14 && G.subs > 24) G.subs -= 2; else if (cost < 7 && G.subs < 60) G.subs += 1;
    // per-disc contact lists
    const lists = G.lists; for (let i = 0; i < W.n; i++) { if (!lists[i]) lists[i] = []; lists[i].length = 0; }
    for (let c = 0; c < W.cN; c++) {
      const i = W.cI[c], j = W.cJ[c];
      lists[i].push(W.cPx[c] - W.x[i], W.cPy[c] - W.y[i], W.cFx[c], W.cFy[c]);
      if (j >= 0) lists[j].push(W.cPx[c] - W.x[j], W.cPy[c] - W.y[j], -W.cFx[c], -W.cFy[c]);
    }
    // rearrangement activity -> creaks
    let act = 0;
    for (let i = 0; i < W.n; i++) if (W.alive[i]) { act += Math.abs(W.load[i] - G.prevLoad[i]); G.prevLoad[i] = W.load[i]; }
    act /= (G.lv.fsig * 6);
    if (G.mode === 'play' && act > 0.4) {
      const n = Math.min(3, Math.floor(act / 0.8) + (Math.random() < 0.5 ? 1 : 0));
      for (let k = 0; k < n; k++) sfx.creak(Math.min(1, act / 10));
    }
    const v = W.maxSpeed();
    if (v < 0.012) G.quiet++; else G.quiet = 0;
    const wasReady = G.ready;
    G.ready = G.quiet > 12;
    // piston thump
    if (G.info.piston >= 0) {
      const pv = -W.plates[G.info.piston].vel;
      if (pv > 0.25 && !G.thumped) { G.thumped = true; sfx.thud(pv); if (!reduced) G.shake = Math.min(14, G.shake + pv * 10); }
      if (pv < 0.05) G.thumped = false;
    }
    if (G.mode !== 'play') return;
    if (G.ready && !wasReady && G.pulls > 0 && !G.over) setStatus('Settled', 1.2);
    checkEnd();
  }

  function checkEnd() {
    if (G.over) return;
    const g = G.lv.goal, W = G.W;
    if (g.type === 'drain') {
      if (W.escaped >= g.count) return finish(true);
      if (G.pulls >= g.maxPulls && G.ready) return finish(false, 'The outlet is still jammed.');
      return;
    }
    const sag = Sim.sag(W, G.info);
    G.maxSag = Math.max(G.maxSag, sag);
    if (sag > g.budget) return finish(g.type === 'endless', g.type === 'endless' ? null : 'A force chain buckled and the piston dropped.');
    if (g.type === 'pull' && G.pulls >= g.quota && G.ready) return finish(true);
  }

  function finish(win, why) {
    G.over = true; G.win = win; G.why = why;
    G.endAt = performance.now() + (win ? 900 : 1700);
    if (G.lv.goal.type === 'endless' || !win) { sfx.fail(); if (!reduced) G.shake = 18; }
    else sfx.win();
    if (G.lv.goal.flashes) G.flashT = 3; // reveal the stress at the end
    show('bFlash', false);
  }

  function showResult() {
    G.mode = 'result';
    const lv = G.lv, g = lv.goal;
    let stars = 0, txt = '';
    const sagMM = (G.maxSag * MM).toFixed(2);
    if (g.type === 'endless') {
      const n = G.pulls - 1; // the last pull broke it
      stars = n >= 18 ? 3 : n >= 12 ? 2 : n >= 6 ? 1 : 0;
      if (n > (save.best || 0)) save.best = n;
      $('rHead').textContent = n + (n === 1 ? ' disc' : ' discs') + ' pulled';
      txt = 'The pack held for ' + n + (n === 1 ? ' pull' : ' pulls') + ' before pull ' + G.pulls + ' broke a chain. Clean pulls (dark discs): ' + G.clean + '. Best: ' + (save.best || 0) + '.';
      save.seed = (save.seed || 1) + 1;
    } else if (G.win) {
      if (g.type === 'drain') {
        stars = G.pulls <= 2 ? 3 : G.pulls <= 3 ? 2 : 1;
        txt = 'Arch broken with ' + G.pulls + ' pull' + (G.pulls === 1 ? '' : 's') + '. The keystone is the disc whose fringes are densest where the arch meets the outlet.';
      } else {
        stars = 1 + (G.maxSag <= g.budget * 0.5 ? 1 : 0) + (G.maxSag <= g.budget * 0.2 && G.clean >= g.quota ? 1 : 0);
        txt = G.pulls + ' discs out, worst sag ' + sagMM + ' mm. Clean pulls (dark discs): ' + G.clean + ' / ' + G.pulls + '.';
        if (stars < 3) txt += ' Three stars: every pull a rattler and sag under ' + (g.budget * 0.2 * MM).toFixed(1) + ' mm.';
      }
      $('rHead').textContent = 'Table cleared';
    } else {
      $('rHead').textContent = 'Table failed';
      txt = (G.why || '') + ' Look for discs with no fringes at all, and avoid the bright paths from piston to floor.';
      if (g.type === 'drain') txt = (G.why || '') + ' The arch is the curved row of bright discs spanning the outlet; pull the most stressed one.';
    }
    if (typeof G.idx === 'number' && stars > (save.stars[lv.id] || 0)) save.stars[lv.id] = stars;
    persist();
    $('rStars').innerHTML = '\u2605'.repeat(stars) + '<span>' + '\u2605'.repeat(3 - stars) + '</span>';
    $('rText').textContent = txt;
    const hasNext = typeof G.idx === 'number' && G.idx + 1 < LEVELS.length && (G.win || save.stars[lv.id] > 0);
    $('bNext').hidden = !(hasNext || G.idx === 'random' || (typeof G.idx === 'number' && G.idx + 1 === LEVELS.length && G.win));
    $('bNext').textContent = G.idx === 'random' ? 'New random pack' : hasNext ? 'Next table' : 'Random bench';
    panels('result'); show('hud', false); show('status', false);
    $(G.win || G.idx === 'random' ? 'bNext' : 'bRetry').focus();
  }

  // ---------- input ----------
  function pickDisc(px, py) {
    const W = G.W; const wx = (px - G.view.ox) / G.view.ppu, wy = (G.view.oy - py) / G.view.ppu;
    let best = -1, bd = 1e9;
    for (let i = 0; i < W.n; i++) if (W.alive[i]) {
      const d = Math.hypot(W.x[i] - wx, W.y[i] - wy);
      if (d < W.r[i] * 1.05 && d < bd) { bd = d; best = i; }
    }
    return best;
  }
  function pullable(i) {
    const g = G.lv.goal;
    return !(g.zoneMaxY != null && G.W.y[i] > g.zoneMaxY * G.info.H);
  }
  cv.addEventListener('pointerdown', e => {
    if (G.mode !== 'play' || G.over) return;
    audio();
    const i = pickDisc(e.clientX, e.clientY);
    if (i < 0) return;
    if (!pullable(i)) { setStatus('Only discs below the dashed line', 1.5); return; }
    if (!G.ready) { setStatus('Wait for the pack to settle', 1.2); return; }
    if (G.lv.goal.type === 'drain' && G.pulls >= G.lv.goal.maxPulls) return;
    G.hold = { i, t: 0, x: e.clientX, y: e.clientY, id: e.pointerId, ticks: 0 };
    try { cv.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  });
  cv.addEventListener('pointermove', e => {
    if (G.hold && e.pointerId === G.hold.id && Math.hypot(e.clientX - G.hold.x, e.clientY - G.hold.y) > 16) G.hold = null;
  });
  const cancel = e => { if (G.hold && e.pointerId === G.hold.id) G.hold = null; };
  cv.addEventListener('pointerup', cancel);
  cv.addEventListener('pointercancel', cancel);

  function pull(i) {
    const W = G.W;
    let mx = 0;
    for (let k = 0; k < W.n; k++) if (W.alive[k] && pullable(k)) mx = Math.max(mx, W.load[k]);
    const ratio = mx > 0 ? W.load[i] / mx : 0;
    if (ratio < 0.2) G.clean++;
    if (G.lv.goal.type === 'drain') setStatus(ratio > 0.5 ? 'Heavily stressed disc out' : ratio < 0.2 ? 'That one was a rattler' : 'Moderately loaded disc out', 1.4);
    else setStatus(ratio < 0.2 ? 'Clean: a rattler' : ratio < 0.5 ? 'That disc carried some load...' : 'A force-chain disc! Brace...', 1.4);
    const hue = G.lv.goal.type === 'drain' ? '255,240,200' : ratio < 0.2 ? '150,255,190' : ratio < 0.5 ? '255,220,120' : '255,120,110';
    const c = G.cache[i];
    G.ghosts.push({ x: W.x[i], y: W.y[i], r: W.r[i], t: 0, img: c && c.cv && c.polar === effPolar() ? c.cv : null });
    for (let k = 0; k < 10; k++) {
      const a = Math.random() * 6.283;
      G.sparks.push({ x: W.x[i] + Math.cos(a) * W.r[i], y: W.y[i] + Math.sin(a) * W.r[i], vx: Math.cos(a) * 3, vy: Math.sin(a) * 3, t: 0, hue });
    }
    W.remove(i);
    G.pulls++; G.ready = false; G.quiet = 0;
    sfx.pluck();
    updHud();
  }

  // ---------- rendering ----------
  function effPolar() { return G.lv && G.lv.goal.flashes && G.mode !== 'title' ? G.flashT > 0 : G.polar; }

  function discImage(i, polar) {
    const W = G.W, os = G.view.os, R = W.r[i];
    let c = G.cache[i];
    const S = Math.ceil(2 * R * os) + 2;
    if (!c || c.S !== S) {
      const cvs = document.createElement('canvas'); cvs.width = cvs.height = S;
      c = G.cache[i] = { cv: cvs, cx: cvs.getContext('2d'), S, img: null, sig: null, polar: null };
      c.img = c.cx.createImageData(S, S);
    }
    return c;
  }
  function dirty(c, list, polar) {
    if (c.polar !== polar) return true;
    if (!polar) return false;
    const s = c.sig; if (!s || s.length !== list.length) return true;
    const tolF = G.lv.fsig * 0.06;
    for (let k = 0; k < list.length; k += 4) {
      if (Math.abs(s[k] - list[k]) > 0.03 || Math.abs(s[k + 1] - list[k + 1]) > 0.03) return true;
      if (Math.abs(s[k + 2] - list[k + 2]) > tolF || Math.abs(s[k + 3] - list[k + 3]) > tolF) return true;
    }
    return false;
  }
  const tmpC = [];
  function renderDisc(i, c, list, polar) {
    tmpC.length = 0;
    for (let k = 0; k < list.length; k += 4) tmpC.push({ px: list[k], py: list[k + 1], fx: list[k + 2], fy: list[k + 3] });
    Optics.renderDisc(c.img.data, c.S, G.W.r[i], G.view.os, tmpC, G.lv.fsig, polar ? 0 : 1);
    c.cx.putImageData(c.img, 0, 0);
    c.sig = list.slice(); c.polar = polar;
  }

  function drawWorld(now) {
    const W = G.W, v = G.view, ppu = v.ppu, d = G.lv.def, info = G.info;
    const polar = effPolar();
    // backdrop: the light box
    const b = v.b;
    ctx.fillStyle = polar ? '#020203' : '#2b2f36';
    const bx0 = sx(d.type === 'hopper' ? 0 : 0), bx1 = sx(d.W);
    const by1 = sy(d.type === 'hopper' ? d.H : b.y1 - 0.2), by0 = sy(d.type === 'hopper' ? -0.2 : 0);
    if (!polar) {
      const gr = ctx.createRadialGradient((bx0 + bx1) / 2, (by0 + by1) / 2, 10, (bx0 + bx1) / 2, (by0 + by1) / 2, Math.max(bx1 - bx0, by0 - by1));
      gr.addColorStop(0, '#5a606b'); gr.addColorStop(1, '#2b2f36');
      ctx.fillStyle = gr;
    }
    if (d.type === 'hopper') {
      ctx.beginPath();
      ctx.moveTo(sx(0), sy(d.H)); ctx.lineTo(sx(0), sy(d.funnelH)); ctx.lineTo(sx(d.W / 2 - d.outlet / 2), sy(0));
      ctx.lineTo(sx(d.W / 2 + d.outlet / 2), sy(0)); ctx.lineTo(sx(d.W), sy(d.funnelH)); ctx.lineTo(sx(d.W), sy(d.H)); ctx.closePath();
      ctx.fill();
    } else {
      const right = d.type === 'vise' ? sx(W.plates[info.vise].pos) : bx1;
      ctx.fillRect(bx0, by1, right - bx0, by0 - by1);
    }
    // zone line
    const g = G.lv.goal;
    if (g.zoneMaxY != null) {
      const zy = sy(g.zoneMaxY * info.H);
      ctx.save(); ctx.setLineDash([6, 6]); ctx.strokeStyle = '#ffd36b99'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(bx0, zy); ctx.lineTo(bx1, zy); ctx.stroke(); ctx.restore();
      ctx.fillStyle = '#ffd36bcc'; ctx.font = '600 11px system-ui, sans-serif'; ctx.textAlign = 'left';
      ctx.fillText('pull zone \u2193', bx1 + 4, zy + 4);
    }
    // discs
    let budget = 26;
    for (let i = 0; i < W.n; i++) {
      if (!W.alive[i]) continue;
      const c = discImage(i, polar);
      const list = G.lists[i] || [];
      if ((c.polar === null || (budget > 0 && dirty(c, list, polar)))) { renderDisc(i, c, list, polar); budget--; }
      const k = ppu / v.os;
      const s = c.S * k;
      ctx.drawImage(c.cv, sx(W.x[i]) - s / 2, sy(W.y[i]) - s / 2, s, s);
      if (!polar) {
        // a faint grease-pencil mark shows rotation in room light
        const a = W.th[i], r = W.r[i] * ppu * 0.55;
        ctx.strokeStyle = '#00000026'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(sx(W.x[i]), sy(W.y[i])); ctx.lineTo(sx(W.x[i]) + Math.cos(a) * r, sy(W.y[i]) - Math.sin(a) * r); ctx.stroke();
      }
    }
    // walls
    ctx.lineCap = 'round';
    for (let k = 0; k < W.segs.length; k++) {
      const s = W.segs[k];
      if (s.off || s.plate >= 0) continue;
      ctx.strokeStyle = '#7f8da3'; ctx.lineWidth = Math.max(3, ppu * 0.28);
      ctx.beginPath(); ctx.moveTo(sx(s.ax), sy(s.ay)); ctx.lineTo(sx(s.bx), sy(s.by)); ctx.stroke();
      ctx.strokeStyle = '#c9d6ea55'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(sx(s.ax), sy(s.ay)); ctx.lineTo(sx(s.bx), sy(s.by)); ctx.stroke();
    }
    if (info.door != null && !W.segs[info.door].off) {
      const s = W.segs[info.door]; ctx.strokeStyle = '#c96'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(sx(s.ax), sy(s.ay)); ctx.lineTo(sx(s.bx), sy(s.by)); ctx.stroke();
    }
    // piston
    if (info.piston >= 0) {
      const P = W.plates[info.piston];
      const y = P.pos, x0 = sx(0.02), x1 = sx(d.W - 0.02);
      const gr = ctx.createLinearGradient(0, sy(y + 1), 0, sy(y));
      gr.addColorStop(0, '#9aa3ad'); gr.addColorStop(0.5, '#d6dbe0'); gr.addColorStop(1, '#6b737c');
      ctx.fillStyle = gr; ctx.fillRect(x0, sy(y + 1), x1 - x0, ppu);
      const wh = weightH(), ww = Math.min(d.W * 0.7, 3 + d.pistonMass / 30);
      const wx0 = sx(d.W / 2 - ww / 2);
      const g2 = ctx.createLinearGradient(wx0, 0, wx0 + ww * ppu, 0);
      g2.addColorStop(0, '#3b3f46'); g2.addColorStop(0.4, '#5c626b'); g2.addColorStop(1, '#2c2f35');
      ctx.fillStyle = g2; ctx.fillRect(wx0, sy(y + 1 + wh), ww * ppu, wh * ppu);
      ctx.fillStyle = '#e6e2da'; ctx.textAlign = 'center';
      ctx.font = '700 ' + Math.max(10, Math.min(16, ppu * 0.9)) + 'px system-ui, sans-serif';
      ctx.fillText(Math.round(d.pistonMass * 0.0785 * 10) / 10 + ' kg', sx(d.W / 2), sy(y + 1 + wh / 2) + 5);
      // sag tick marks on the wall
      ctx.strokeStyle = '#ff5d5d'; ctx.lineWidth = 2;
      const yb = P.start - G.lv.goal.budget;
      if (G.lv.goal.budget) { ctx.beginPath(); ctx.moveTo(sx(d.W) + 3, sy(yb)); ctx.lineTo(sx(d.W) + 12, sy(yb)); ctx.stroke(); }
      ctx.strokeStyle = '#7fd3a4';
      ctx.beginPath(); ctx.moveTo(sx(d.W) + 3, sy(P.start)); ctx.lineTo(sx(d.W) + 12, sy(P.start)); ctx.stroke();
      ctx.fillStyle = '#d6dbe0';
      ctx.beginPath(); ctx.moveTo(sx(d.W) + 13, sy(y)); ctx.lineTo(sx(d.W) + 20, sy(y) - 5); ctx.lineTo(sx(d.W) + 20, sy(y) + 5); ctx.fill();
    }
    if (info.vise >= 0) {
      const P = W.plates[info.vise];
      const x = P.pos;
      ctx.fillStyle = '#b8c0c8'; ctx.fillRect(sx(x), sy(d.H), ppu * 1.0, d.H * ppu);
      ctx.fillStyle = '#555c66'; ctx.fillRect(sx(x + 1), sy(d.H * 0.55), ppu * 3, ppu * 0.8);
      ctx.fillStyle = '#e6e2da'; ctx.textAlign = 'center'; ctx.font = '600 11px system-ui, sans-serif';
      ctx.fillText('VISE', sx(x + 2.6), sy(d.H * 0.55) - 6);
      ctx.strokeStyle = '#ff5d5d'; ctx.lineWidth = 2;
      const xb = P.start - G.lv.goal.budget;
      ctx.beginPath(); ctx.moveTo(sx(xb), sy(-0.4)); ctx.lineTo(sx(xb), sy(-1.2)); ctx.stroke();
    }
    if (d.type === 'hopper') {
      ctx.fillStyle = '#8a879a'; ctx.font = '600 12px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('outlet', sx(d.W / 2), sy(-1.2));
    }
    // ghosts (pulled discs lifting toward the viewer)
    for (const gh of G.ghosts) {
      const t = gh.t / 0.45, s = (reduced ? 1 : 1 + t * 0.6) * gh.r * ppu * 2;
      ctx.globalAlpha = Math.max(0, 1 - t);
      if (gh.img) ctx.drawImage(gh.img, sx(gh.x) - s / 2, sy(gh.y) - s / 2, s, s);
      else { ctx.fillStyle = '#d8d2c2'; ctx.beginPath(); ctx.arc(sx(gh.x), sy(gh.y), s / 2, 0, 7); ctx.fill(); }
      ctx.globalAlpha = 1;
    }
    for (const p of G.sparks) {
      ctx.fillStyle = 'rgba(' + p.hue + ',' + Math.max(0, 1 - p.t / 0.4) + ')';
      ctx.fillRect(sx(p.x) - 1.5, sy(p.y) - 1.5, 3, 3);
    }
    // hold ring
    if (G.hold && W.alive[G.hold.i]) {
      const i = G.hold.i, r = W.r[i] * ppu + 4, p = Math.min(1, G.hold.t / HOLD);
      ctx.strokeStyle = '#ffffff40'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(sx(W.x[i]), sy(W.y[i]), r, 0, 7); ctx.stroke();
      ctx.strokeStyle = '#ffd36b'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(sx(W.x[i]), sy(W.y[i]), r, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2); ctx.stroke();
    }
  }

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#050507'; ctx.fillRect(0, 0, cv.width, cv.height);
    if (G.W && G.view) {
      if (G.mode === 'play' || G.mode === 'title' || G.mode === 'result') simulate(dt);
      if (G.hold) {
        G.hold.t += dt;
        const tk = Math.floor(G.hold.t / 0.09);
        if (tk > G.hold.ticks) { G.hold.ticks = tk; sfx.tick(); }
        if (G.hold.t >= HOLD) { const i = G.hold.i; G.hold = null; pull(i); }
      }
      for (const gh of G.ghosts) gh.t += dt;
      G.ghosts = G.ghosts.filter(gh => gh.t < 0.45);
      for (const p of G.sparks) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; }
      G.sparks = G.sparks.filter(p => p.t < 0.4);
      if (G.flashT > 0) { G.flashT -= dt; if (G.flashT <= 0) G.flashT = 0; }
      let ox = 0, oy = 0;
      if (G.shake > 0.2) { ox = (Math.random() - 0.5) * G.shake; oy = (Math.random() - 0.5) * G.shake; G.shake *= Math.pow(0.02, dt); } else G.shake = 0;
      ctx.setTransform(dpr, 0, 0, dpr, ox * dpr, oy * dpr);
      drawWorld(now);
      if (G.mode === 'play') {
        // test hook: ?bot=least|most plays the table through the normal hold-to-pull path
        const bot = params.get('bot');
        if (bot) document.title = 'BOT ' + [G.mode, G.ready, G.quiet, G.pulls, G.W.maxSpeed().toFixed(4), G.subs, Sim.sag(G.W, G.info).toFixed(3), G.W.escaped].join(' ');
        if (bot && G.ready && !G.over && !G.hold) {
          let best = -1, bv = bot === 'most' ? -1 : 1e18;
          for (let i = 0; i < G.W.n; i++) if (G.W.alive[i] && pullable(i) && (G.lv.def.type !== 'hopper' || G.W.y[i] < 6)) {
            const l = G.W.load[i];
            if (bot === 'most' ? l > bv : l < bv) { bv = l; best = i; }
          }
          if (best >= 0 && !(G.lv.goal.type === 'drain' && G.pulls >= G.lv.goal.maxPulls)) G.hold = { i: best, t: 0, x: 0, y: 0, id: -1, ticks: 0 };
        }
        updHud();
        if (G.statusT > 0) { G.statusT -= dt; if (G.statusT <= 0) show('status', !G.ready); }
        if (G.statusT <= 0) {
          const msg = G.over ? '' : G.ready ? (G.lv.goal.flashes && G.flashT <= 0 ? 'Hold a disc to pull it (flash to see stress)' : 'Ready: hold a disc to pull it') : 'Settling...';
          if ($('status').textContent !== msg) $('status').textContent = msg;
          show('status', !!msg);
        }
        if (G.over && now > G.endAt) showResult();
      }
    }
    nextFrame();
  }

  // ---------- legend: what a rattler vs a chain disc looks like (rendered with the real optics) ----------
  function drawLegend(cvs) {
    const scale = 26, R = 1, S = Math.ceil(2 * R * scale) + 2, gap = 34;
    const kinds = [
      { lab: 'rattler', sub: 'no load', cs: [{ px: 0, py: -1, fx: 0, fy: 0.06 }, { px: 0.7, py: 0.71, fx: -0.03, fy: -0.03 }] },
      { lab: 'light', sub: 'some load', cs: [{ px: 0, py: 1, fx: 0, fy: -0.9 }, { px: 0, py: -1, fx: 0, fy: 0.9 }] },
      { lab: 'force chain', sub: 'carries the weight', cs: [{ px: 0, py: 1, fx: 0, fy: -3.2 }, { px: -0.5, py: -0.866, fx: 1.7, fy: 2.95 }, { px: 0.94, py: -0.34, fx: -1.0, fy: 0.36 }] }
    ];
    const d = Math.min(window.devicePixelRatio || 1, 2);
    const Wd = kinds.length * (S + gap), Hd = S + 40;
    cvs.width = Wd * d; cvs.height = Hd * d; cvs.style.width = Wd + 'px'; cvs.style.height = Hd + 'px';
    const c = cvs.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0);
    const tmp = document.createElement('canvas'); tmp.width = tmp.height = S;
    const tx = tmp.getContext('2d'), img = tx.createImageData(S, S);
    kinds.forEach((k, n) => {
      img.data.fill(0);
      Optics.renderDisc(img.data, S, R, scale, k.cs, 1, 0);
      tx.putImageData(img, 0, 0);
      const x = n * (S + gap) + gap / 2;
      c.drawImage(tmp, x, 2);
      c.fillStyle = '#e6e2da'; c.font = '600 12px system-ui, sans-serif'; c.textAlign = 'center';
      c.fillText(k.lab, x + S / 2, S + 18);
      c.fillStyle = '#8a879a'; c.font = '11px system-ui, sans-serif';
      c.fillText(k.sub, x + S / 2, S + 33);
    });
  }
  document.querySelectorAll('canvas.legend').forEach(drawLegend);

  // ---------- menus ----------
  function buildTables() {
    const box = $('tables'); box.innerHTML = '';
    // innerHTML below only ever receives constant strings, star glyphs and numbers (no user/external input)
    LEVELS.forEach((lv, k) => {
      const b = document.createElement('button');
      const st = save.stars[lv.id] || 0;
      const unlocked = k === 0 || (save.stars[LEVELS[k - 1].id] || 0) > 0 || params.has('all');
      b.disabled = !unlocked;
      b.innerHTML = '<small>' + '\u2605'.repeat(st) + '\u2606'.repeat(3 - st) + '</small>' + (k + 1) + '. ' + lv.name;
      b.onclick = () => { audio(); openCard(k); };
      box.appendChild(b);
    });
    const r = document.createElement('button');
    r.innerHTML = '<small>best ' + (save.best || 0) + '</small>\u221e Random bench';
    r.onclick = () => { audio(); openCard('random'); };
    box.appendChild(r);
  }
  function toTitle() {
    G.mode = 'title'; buildTables(); panels('title'); show('hud', false); show('status', false); show('bFlash', false);
    if (!G.W || G.lv.id !== 'load') loadLevel(LEVELS[1], -1);
    G.polar = true;
  }
  function firstOpen() {
    let k = 0; while (k < LEVELS.length - 1 && (save.stars[LEVELS[k].id] || 0) > 0) k++;
    return k;
  }
  $('bPlay').onclick = () => { audio(); openCard(firstOpen()); };
  $('bHow').onclick = () => { G.mode = 'how'; panels('how'); };
  $('bHowBack').onclick = () => toTitle();
  $('bStart').onclick = () => startPlay();
  $('bRetry').onclick = () => openCard(G.idx);
  $('bNext').onclick = () => {
    if (G.idx === 'random' || (typeof G.idx === 'number' && G.idx + 1 >= LEVELS.length)) openCard('random');
    else openCard(G.idx + 1);
  };
  $('bTables').onclick = () => toTitle();
  $('bMenu').onclick = () => toTitle();
  $('bPol').onclick = () => { if (G.lv.goal.flashes) return; G.polar = !G.polar; $('bPol').classList.toggle('off', !G.polar); };
  $('bFlash').onclick = () => {
    if (G.flashLeft <= 0) { setStatus('No flashes left', 1.5); return; }
    if (G.flashT > 0) return;
    G.flashLeft--; G.flashT = 1.5; sfx.flash(); updHud();
  };
  function setMute(m) { muted = m; save.muted = m; persist(); $('bMute').classList.toggle('off', m); if (master) master.gain.value = m ? 0 : 0.55; }
  $('bMute').onclick = () => { audio(); setMute(!muted); };
  setMute(muted);
  window.addEventListener('keydown', e => {
    if (e.key === 'p' || e.key === 'P') $('bPol').click();
    if ((e.key === 'f' || e.key === 'F') && !$('bFlash').hidden) $('bFlash').click();
    if (e.key === 'm' || e.key === 'M') $('bMute').click();
    if (e.key === 'Escape' && G.mode === 'play') toTitle();
  });

  // ---------- boot ----------
  // headless test runs (?bot) drive frames with timers so virtual time advances them
  const nextFrame = params.has('bot') ? () => setTimeout(() => frame(performance.now()), 16) : () => requestAnimationFrame(frame);
  resize();
  nextFrame();
  const demo = params.get('demo');
  setTimeout(() => {
    if (demo) {
      const k = demo === 'r' ? 'random' : Math.max(0, Math.min(LEVELS.length - 1, (+demo || 2) - 1));
      openCard(k);
      setTimeout(() => {
        startPlay(true);
        if (G.lv.goal.flashes) G.flashT = 99;
        show('status', false);
      }, 60);
    } else {
      toTitle();
      // screenshot hooks: ?show=how opens the how-to panel, ?show=cardN opens table N's card
      const sh = params.get('show') || '';
      if (sh === 'how') $('bHow').click();
      else if (/^card\d$/.test(sh)) openCard(Math.min(LEVELS.length - 1, +sh.slice(4) - 1));
    }
  }, 20);
  window.__rattlers = G;
})();
