// Light List - UI, rendering, audio, game flow. Rules live in lights.js / nav.js / world.js / levels.js.
(function () {
  'use strict';
  const L = Lights, N = Nav, W = World, NIGHTS = Levels.NIGHTS;
  const D2R = Math.PI / 180;
  const $ = id => document.getElementById(id);
  const Q = new URLSearchParams(location.search);
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const COL = { W: '#fff3d2', R: '#ff3a2e', G: '#2dff80', Y: '#ffd23a' };
  const CHCOL = { W: '#e6c93a', R: '#e03030', G: '#1f9d4a', Y: '#e6c93a' };
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  // ---------------------------------------------------------------- state
  const S = { ni: 0, mode: 'title', T: 0, az: 0, binos: false, allowStream: false, instant: false };
  const stars = (() => { const r = N.rng(7), a = []; for (let i = 0; i < 260; i++) a.push({ az: r() * 360, el: Math.pow(r(), 1.4), b: 0.2 + r() * 0.8, ph: r() * 6, big: r() < 0.06 }); return a; })();
  const saved = (() => { try { return JSON.parse(localStorage.getItem('lightlist.stars') || '{}'); } catch (e) { return {}; } })();
  function save() { try { localStorage.setItem('lightlist.stars', JSON.stringify(saved)); } catch (e) { /* private mode */ } }

  // ---------------------------------------------------------------- audio
  const A = { ctx: null, muted: false };
  function audioInit() {
    if (A.ctx && A.ctx.state === 'suspended') { try { A.ctx.resume(); } catch (e) { /* ignore */ } }
    if (A.ctx || A.failed) return;
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      A.ctx = ctx; A.master = ctx.createGain(); A.master.gain.value = A.muted ? 0 : 0.8; A.master.connect(ctx.destination);
      const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      let last = 0; for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
      const sea = ctx.createBufferSource(); sea.buffer = buf; sea.loop = true;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500;
      const sg = ctx.createGain(); sg.gain.value = 0.35;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.11; const lg = ctx.createGain(); lg.gain.value = 0.15; lfo.connect(lg); lg.connect(sg.gain); lfo.start();
      sea.connect(lp); lp.connect(sg); sg.connect(A.master); sea.start();
      A.eng = ctx.createGain(); A.eng.gain.value = 0;
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 44;
      const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 22.3;
      const ef = ctx.createBiquadFilter(); ef.type = 'lowpass'; ef.frequency.value = 160;
      o.connect(ef); o2.connect(ef); ef.connect(A.eng); A.eng.connect(A.master); o.start(); o2.start();
    } catch (e) { A.failed = true; }
  }
  function tone(f, dur, type, vol, slide) {
    if (!A.ctx || A.muted) return;
    const c = A.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(vol || 0.15, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(A.master); o.start(t); o.stop(t + dur + 0.02);
  }
  function crunch() {
    if (!A.ctx || A.muted) return;
    const c = A.ctx, n = c.sampleRate * 0.7, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.5);
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); f.type = 'lowpass'; f.frequency.value = 600; g.gain.value = 0.9;
    s.buffer = b; s.connect(f); f.connect(g); g.connect(A.master); s.start(); tone(60, 0.6, 'sine', 0.5, 30);
  }
  function bell() { tone(880, 1.4, 'sine', 0.18); tone(1318, 1.2, 'sine', 0.1); tone(660, 1.6, 'sine', 0.1); }
  const sfx = { click: () => tone(520, 0.06, 'square', 0.05), sample: () => tone(880, 0.09, 'sine', 0.12), plot: () => { tone(660, 0.08, 'triangle', 0.12); setTimeout(() => tone(990, 0.1, 'triangle', 0.12), 80); },
    fix: () => { tone(523, 0.18, 'sine', 0.14); setTimeout(() => tone(784, 0.3, 'sine', 0.14), 120); }, err: () => tone(130, 0.2, 'sawtooth', 0.1) };
  function setEngine(on) { if (A.eng && A.ctx) A.eng.gain.setTargetAtTime(on && !A.muted ? 0.12 : 0, A.ctx.currentTime, 0.4); }

  // ---------------------------------------------------------------- game flow
  function msg(t) { $('msg').textContent = t; }
  function showTip(html, btn) {
    const t = $('tip'); t.innerHTML = html; t.hidden = false;
    if (btn) { const b = document.createElement('button'); b.className = 'primary'; b.textContent = btn.text; b.onclick = () => { btn.fn(); }; t.appendChild(b); }
  }
  function hideTip() { $('tip').hidden = true; }

  function startNight(i) {
    S.ni = i; const night = NIGHTS[i]; S.night = night;
    S.world = W.prepare(night, night.id * 101 + (Q.get('seed') | 0));
    for (const l of S.world.lights) l.inten = 0;
    S.truth = { x: night.start.x, y: night.start.y }; S.belief = { x: night.belief.x, y: night.belief.y };
    S.heading = night.heading; S.az = night.heading; S.legs = 0; S.lops = []; S.fixes = []; S.gpsUsed = 0;
    S.believed = [{ x: S.belief.x, y: S.belief.y }]; S.trueTrack = [{ x: S.truth.x, y: S.truth.y }]; S.minDist = Infinity;
    S.sel = null; S.plan = null; S.exec = null; S.over = null; S.binos = false; S.allowStream = false; S.hat = null; S.sw = { state: 0, t0: 0, val: 0 };
    S.frame = null; $('bBinos').setAttribute('aria-pressed', 'false'); $('bStream').setAttribute('aria-pressed', 'false');
    $('debrief').hidden = true; hideTip(); S.mode = 'play';
    $('nightTag').textContent = 'NIGHT ' + night.id + ' - ' + night.name + ' - ' + night.time;
    computeFrame(); updateUI();
    msg('Look around: drag the horizon. Tap a light to take its bearing.');
  }
  function openBrief(i) {
    const n = NIGHTS[i]; S.ni = i; S.mode = 'brief';
    $('bTitle').textContent = 'Night ' + n.id + ' - ' + n.name + '  (' + n.time + ')';
    $('bText').textContent = n.brief;
    $('bTips').innerHTML = ''; n.tips.forEach(t => { const li = document.createElement('li'); li.textContent = t; $('bTips').appendChild(li); });
    $('title').hidden = true; $('brief').hidden = false;
  }
  function buildMenu() {
    const box = $('nightList'); box.innerHTML = '';
    NIGHTS.forEach((n, i) => {
      const b = document.createElement('button'); const st = saved[n.id] || 0;
      const open = i === 0 || (saved[NIGHTS[i - 1].id] || 0) > 0 || Q.has('unlock');
      b.innerHTML = 'NIGHT ' + n.id + ' ' + n.name + '<small>' + (open ? '\u2605'.repeat(st) + '\u2606'.repeat(3 - st) : 'locked: reach harbour on night ' + (n.id - 1)) + '</small>';
      b.disabled = !open; b.onclick = () => { audioInit(); sfx.click(); openBrief(i); };
      box.appendChild(b);
    });
  }
  function updateUI() {
    const n = S.night; if (!n) return;
    const busy = !!S.exec || S.mode !== 'play';
    $('bGo').disabled = busy || !(S.plan && S.plan.p);
    $('bFix').disabled = busy; $('bClr').disabled = busy; $('bGps').disabled = busy;
    const gj = n.gps === 'jammed';
    $('bGps').textContent = gj ? 'NO GPS' : 'GPS';
    $('bStream').disabled = busy || !n.charted; $('bStream').textContent = n.charted ? 'STREAM' : 'NO STREAM';
    $('nightTag').textContent = 'NIGHT ' + n.id + ' - ' + n.name + ' - ' + n.time + '  |  LEGS ' + S.legs + '/' + n.legPar;
  }
  function finish(kind, extra) {
    S.mode = 'over'; S.exec = null; setEngine(false);
    const n = S.night, arrived = kind === 'arrived';
    const stars3 = arrived ? 1 + (S.legs <= n.legPar ? 1 : 0) + (S.minDist >= 0.1 ? 1 : 0) : 0;
    if (arrived) { saved[n.id] = Math.max(saved[n.id] || 0, stars3); save(); }
    S.over = { kind, stars: stars3 };
    $('dTitle').textContent = arrived ? 'Alongside at ' + n.harbour.name : kind === 'aground' ? 'Aground on ' + extra.hazard.name : 'Dawn: still at sea';
    $('dStars').textContent = '\u2605'.repeat(stars3) + '\u2606'.repeat(3 - stars3);
    const gap = N.dist(S.belief, S.truth);
    const errs = S.fixes.map(f => f.err), worst = errs.length ? Math.max.apply(null, errs) : null;
    $('dText').textContent = arrived ? (stars3 === 3 ? 'Clean pilotage: lights read correctly, fixes honest, nothing touched.' : 'Safe in. The chart shows how close you came to trouble.')
      : kind === 'aground' ? 'On the chart you were ' + gap.toFixed(2) + ' NM from where you thought you were. The red track is where the ship really went; the blue dashed track is what the chart believed.'
      : 'Sixteen legs and no harbour. Fewer, better fixes get you in before dawn.';
    const st = $('dStats'); st.innerHTML = '';
    const add = t => { const li = document.createElement('li'); li.textContent = t; st.appendChild(li); };
    add('Legs: ' + S.legs + ' (par ' + n.legPar + ')');
    add('Closest approach to danger: ' + (isFinite(S.minDist) ? S.minDist.toFixed(2) + ' NM' : 'n/a') + (arrived ? ' (3rd star needs 0.10+)' : ''));
    add(errs.length ? 'Fixes: ' + errs.length + ', worst error ' + worst.toFixed(2) + ' NM, last ' + errs[errs.length - 1].toFixed(2) + ' NM' : 'You never took a fix.');
    if (S.gpsUsed) add('You used the GPS ' + S.gpsUsed + (S.gpsUsed > 1 ? ' times.' : ' time.') + (n.gps && n.gps.mode === 'spoof' ? ' It was being spoofed.' : ''));
    $('dNext').hidden = !(arrived && S.ni < NIGHTS.length - 1);
    $('dNext').textContent = 'NEXT NIGHT';
    $('debrief').hidden = false; hideTip(); updateUI();
    if (arrived) bell(); else if (kind === 'aground') crunch();
    msg(arrived ? 'Debrief: true track (red) against believed track (blue).' : 'Debrief: red is where you really went.');
  }

  // ---- actions (UI and selftest both use these)
  const G = {
    look(light) {
      if (S.mode !== 'play' || S.exec) return;
      const tb = N.bearing(S.truth, light), nb = W.takeBearing(S.world, light, S.truth);
      const b = N.norm360(tb + N.angDiff(nb, tb) * (S.binos ? 0.5 : 1));
      if (!S.sel || S.sel.light !== light) S.sel = { light, samples: [], trace: [] };
      S.sel.samples.push(b); sfx.sample();
      const n = S.sel.samples.length;
      msg('Bearing ' + brg(S.sel.mean = meanBrg(S.sel.samples)) + ' (' + n + ' sight' + (n > 1 ? 's, averaged' : '') + '). Time the flashes, then tap the matching light on the chart.');
      refreshReadout();
    },
    plot(chartLight) {
      if (!S.sel || !S.sel.samples.length) return false;
      const b = meanBrg(S.sel.samples);
      S.lops.push({ light: chartLight, b, t: S.T }); if (S.lops.length > 6) S.lops.shift();
      S.sel = null; hideTip(); sfx.plot(); refreshReadout();
      msg('Line plotted through ' + chartLight.name + ' at ' + brg(b) + '. ' + (S.lops.length < 2 ? 'Take a second bearing on a different light.' : 'Press FIX (or add a third line to check it).'));
      return true;
    },
    fix() {
      if (S.lops.length < 2) { sfx.err(); msg('You need at least two lines of position. Tap a light, then tap it on the chart.'); return null; }
      const lops = S.lops.map(l => N.lop(l.light, l.b)), f = N.fix(lops);
      if (!f) { sfx.err(); msg('Those lines cross at too shallow an angle to fix anything. Use lights in quite different directions.'); return null; }
      S.belief = f; S.believed.push({ x: f.x, y: f.y }); S.fixes.push({ p: f, err: N.dist(f, S.truth), n: lops.length });
      S.hat = lops.length >= 3 ? N.cockedHat(lops) : null; S.plan = null; sfx.fix();
      if (S.hat) msg(S.hat.size > 0.35 ? 'Cocked hat ' + S.hat.size.toFixed(2) + ' NM: far too big. One of those lights is not what you think it is. Re-time them.' : S.hat.size > 0.18 ? 'Cocked hat ' + S.hat.size.toFixed(2) + ' NM: acceptable, but check your timing.' : 'Tight cocked hat (' + S.hat.size.toFixed(2) + ' NM). Fix accepted. Drag a leg from the ship marker.');
      else msg('Two-line fix. A third bearing would show whether you can trust it. Drag a leg from the ship marker.');
      updateUI(); return f;
    },
    gps() {
      const g = W.gpsPos(S.world, S.truth, S.legs);
      if (!g) { sfx.err(); msg('GPS: NO FIX. The whole coast is being jammed. Use the lights.'); return null; }
      S.belief = g; S.believed.push({ x: g.x, y: g.y }); S.gpsUsed++; S.plan = null; sfx.fix();
      msg('GPS: 9 satellites, HDOP 0.8. Position set from the receiver. (Compare it with your own fixes.)'); return g;
    },
    planTo(x, y) {
      let to = { x, y }; const D = N.dist(S.belief, to);
      if (D < 0.08) { S.plan = null; updateUI(); return null; }
      if (D > W.MAX_LEG) to = N.move(S.belief, N.bearing(S.belief, to), W.MAX_LEG);
      const st = S.allowStream && S.night.charted;
      const p = W.plan(S.world, S.belief, to, st);
      S.plan = { to, p, st }; updateUI();
      if (p) msg('Track ' + brg(p.track) + ', ' + p.distGround.toFixed(1) + ' NM. Steer ' + brg(p.heading) + (st ? ' (allowing for the charted stream)' : '') + ', ' + Math.round(p.hours * 60) + ' min. MAKE WAY when happy.');
      else msg('The stream is too strong to make good that track at ' + W.SPEED + ' kn.');
      return p;
    },
    go() {
      if (!S.plan || !S.plan.p || S.exec || S.mode !== 'play') return false;
      const p = S.plan.p, res = W.execute(S.world, S.truth, p.heading, p.distWater);
      S.exec = { res, i: 0, to: S.plan.to, heading: p.heading, from: { x: S.truth.x, y: S.truth.y } };
      S.lops = []; S.hat = null; S.sel = null; hideTip(); S.plan = null; refreshReadout(); setEngine(true); updateUI();
      msg('Under way, heading ' + brg(p.heading) + '. ' + (S.night.stream ? 'Something is setting you sideways...' : ''));
      if (S.instant) endLeg();
      return true;
    }
  };
  function endLeg() {
    const e = S.exec, res = e.res; if (!e) return;
    S.truth = { x: res.end.x, y: res.end.y }; S.trueTrack.push.apply(S.trueTrack, res.path.slice(1));
    S.belief = { x: e.to.x, y: e.to.y }; S.believed.push({ x: S.belief.x, y: S.belief.y });
    S.legs++; S.minDist = Math.min(S.minDist, res.minDist); S.heading = e.heading; S.exec = null; setEngine(false); S.dr = true;
    if (res.aground) { S.shake = 1; finish('aground', res.aground); }
    else if (res.arrived) finish('arrived');
    else if (S.legs >= 16) finish('dawn');
    else { msg('Hove to. Where are you really? Take fresh bearings and fix.'); updateUI(); }
  }
  function meanBrg(a) { let s = 0; for (const x of a) s += N.angDiff(x, a[0]); return N.norm360(a[0] + s / a.length); }
  function brg(b) { return String(Math.round(N.norm360(b)) % 360).padStart(3, '0') + '\u00b0'; }
  function refreshReadout() {
    if (S.sel && S.sel.samples.length) { $('brg').textContent = brg(meanBrg(S.sel.samples)); $('brgNote').textContent = S.sel.samples.length + ' sight' + (S.sel.samples.length > 1 ? 's' : '') + ' - tap light again to refine'; }
    else { $('brg').textContent = '---\u00b0'; $('brgNote').textContent = 'no light selected'; }
  }

  // ---------------------------------------------------------------- canvases
  const hc = $('horizon'), hx = hc.getContext('2d'), cc = $('chart'), cx = cc.getContext('2d'), tc = $('trace'), tx = tc.getContext('2d');
  let dpr = 1;
  function fitCanvas(c) { const r = c.getBoundingClientRect(), w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr)); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } return [r.width, r.height]; }

  // ---- horizon
  let vis = [];
  function fov(w) { return (w < 560 ? 62 : 86) / (S.binos ? 3.4 : 1); }
  function landRay(b) { // distance to nearest shore along bearing b from the true position (NM) or Infinity
    const dx = Math.sin(b * D2R), dy = Math.cos(b * D2R), o = S.truth; let best = Infinity;
    for (const poly of S.night.land) for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const ax = poly[j][0] - o.x, ay = poly[j][1] - o.y, bx = poly[i][0] - o.x, by = poly[i][1] - o.y;
      const ex = bx - ax, ey = by - ay, den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = (ax * ey - ay * ex) / den, u = (ax * dy - ay * dx) / den;
      if (t > 0.02 && u >= 0 && u <= 1 && t < best) best = t;
    }
    return best;
  }
  function drawHorizon(dt) {
    const [w, h] = fitCanvas(hc); hx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const hy = Math.round(h * 0.64), F = fov(w), ppd = w / F, az = S.az;
    const shake = S.shake > 0 && !REDUCED ? (Math.random() - 0.5) * 10 * S.shake : 0; if (S.shake > 0) S.shake = Math.max(0, S.shake - dt * 1.5);
    hx.save(); hx.translate(shake, shake * 0.6);
    let g = hx.createLinearGradient(0, 0, 0, hy); g.addColorStop(0, '#010309'); g.addColorStop(0.7, '#07131f'); g.addColorStop(1, '#10283a'); hx.fillStyle = g; hx.fillRect(-10, -10, w + 20, hy + 10);
    g = hx.createLinearGradient(0, hy, 0, h); g.addColorStop(0, '#08182a'); g.addColorStop(1, '#010509'); hx.fillStyle = g; hx.fillRect(-10, hy, w + 20, h - hy + 10);
    // stars
    const sx = S.binos ? 1 : 0.5;
    for (const s of stars) {
      let x = (N.angDiff(s.az, az) / F + 0.5) * w; if (x < -2 || x > w + 2) continue;
      const y = (1 - s.el) * (hy - 26) + 24 * 0; const tw = REDUCED ? 1 : 0.75 + 0.25 * Math.sin(S.T * 2 + s.ph);
      hx.fillStyle = 'rgba(210,225,255,' + (s.b * tw * 0.8).toFixed(2) + ')'; const sz = sx + (s.big ? 1.2 : 0.5); hx.fillRect(x, y + 20, sz, sz);
    }
    // land silhouette
    hx.fillStyle = '#02050a'; hx.beginPath(); hx.moveTo(0, hy + 1);
    for (let x = 0; x <= w + 3; x += 3) {
      const b = az + ((x / w) - 0.5) * F, t = landRay(b);
      let ht = 0; if (t < 14) ht = clamp(5 + 55 / (t + 0.6), 6, h * 0.22) * (S.binos ? 2.2 : 1) * (0.8 + 0.2 * Math.sin(b * 0.9) + 0.1 * Math.sin(b * 3.1));
      hx.lineTo(x, hy - ht);
    }
    hx.lineTo(w + 3, hy + 1); hx.closePath(); hx.fill();
    // sea glints
    if (!REDUCED) { hx.fillStyle = 'rgba(120,170,210,0.05)'; for (let i = 0; i < 26; i++) { const y = hy + 3 + ((i * 53 + S.T * 6 * (1 + i % 3)) % (h - hy)); hx.fillRect(((i * 97) % w), y, 14 + i % 9, 1); } }
    // lights
    vis = [];
    const lights = S.world.lights, bscale = S.binos ? 1.6 : 1;
    for (const l of lights) {
      const s = W.sight(l, S.truth); if (!s) { l.inten = 0; continue; }
      const on = L.isOn(l.parsed, S.T, l.offset);
      l.inten += ((on ? 1 : 0) - l.inten) * Math.min(1, dt * (on ? 14 : 7));
      const x = (N.angDiff(s.b, az) / F + 0.5) * w;
      const eDeg = Math.atan2(l.h, s.d * 1852) / D2R, y = hy - clamp(eDeg * 14 * ppd / 5 + 2, 2, h * 0.3) * (S.binos ? 1.4 : 1);
      const fade = clamp((s.range - s.d) / (0.12 * s.range), 0.05, 1);
      const r = clamp(2.4 + 10 / (0.6 + s.d), 3, 12) * bscale, col = COL[s.col] || COL.W;
      vis.push({ light: l, x, y, r, s, on });
      if (x < -40 || x > w + 40) continue;
      const a = l.inten * fade;
      if (a > 0.02) {
        const rg = hx.createRadialGradient(x, y, 0, x, y, r * 6); rg.addColorStop(0, rgba(col, 0.85 * a)); rg.addColorStop(0.2, rgba(col, 0.4 * a)); rg.addColorStop(0.5, rgba(col, 0.1 * a)); rg.addColorStop(1, rgba(col, 0));
        hx.fillStyle = rg; hx.fillRect(x - r * 6, y - r * 6, r * 12, r * 12);
        hx.fillStyle = rgba('#ffffff', Math.min(1, a * 1.1)); hx.beginPath(); hx.arc(x, y, Math.max(1.8, r * 0.42), 0, 7); hx.fill();
        // reflection
        const len = (h - hy) * clamp(0.18 + 0.5 / (s.d + 0.5), 0.12, 0.6), rf = hx.createLinearGradient(0, hy, 0, hy + len);
        rf.addColorStop(0, rgba(col, 0.34 * a)); rf.addColorStop(1, rgba(col, 0)); hx.fillStyle = rf;
        for (let k = 0; k < 7; k++) { const yy = hy + 1 + k * len / 7, jit = REDUCED ? 0 : Math.sin(S.T * 3 + k * 1.7 + l.offset) * 1.4; hx.fillRect(x - r * (0.5 - k * 0.04) + jit, yy, r * (1 - k * 0.08), len / 8); }
      } else { hx.fillStyle = 'rgba(40,60,80,0.35)'; hx.fillRect(x - 0.5, y - 0.5, 1.5, 1.5); }
    }
    // own bow in the foreground (only when looking roughly ahead, not through the binoculars)
    const bd = N.angDiff(S.heading, az);
    if (!S.binos && Math.abs(bd) < F / 2 + 40) {
      const bxp = (bd / F + 0.5) * w, bob = REDUCED ? 0 : Math.sin(S.T * 0.9) * 3 + Math.sin(S.T * 2.3) * 1, top = h - (h - hy) * 0.5 + bob, bw = Math.min(w * 0.42, 300);
      hx.fillStyle = '#000205'; hx.beginPath(); hx.moveTo(bxp - bw, h + 2); hx.quadraticCurveTo(bxp - bw * 0.35, top + 18, bxp, top); hx.quadraticCurveTo(bxp + bw * 0.35, top + 18, bxp + bw, h + 2); hx.closePath(); hx.fill();
      hx.strokeStyle = 'rgba(90,130,160,.22)'; hx.lineWidth = 1.2; hx.beginPath(); hx.moveTo(bxp - bw, h + 2); hx.quadraticCurveTo(bxp - bw * 0.35, top + 18, bxp, top); hx.quadraticCurveTo(bxp + bw * 0.35, top + 18, bxp + bw, h + 2); hx.stroke();
      hx.fillStyle = '#000205'; hx.fillRect(bxp - 1, top - 16, 2, 17); // jackstaff
    }
    // selection bracket
    if (S.sel) {
      const v = vis.find(q => q.light === S.sel.light);
      if (v) { hx.strokeStyle = '#ffd98a'; hx.lineWidth = 1.2; const k = 14; hx.beginPath(); hx.moveTo(v.x - k, v.y - k + 5); hx.lineTo(v.x - k, v.y - k); hx.lineTo(v.x - k + 5, v.y - k); hx.moveTo(v.x + k - 5, v.y - k); hx.lineTo(v.x + k, v.y - k); hx.lineTo(v.x + k, v.y - k + 5);
        hx.moveTo(v.x - k, v.y + k - 5); hx.lineTo(v.x - k, v.y + k); hx.lineTo(v.x - k + 5, v.y + k); hx.moveTo(v.x + k - 5, v.y + k); hx.lineTo(v.x + k, v.y + k); hx.lineTo(v.x + k, v.y + k - 5); hx.stroke(); }
    }
    hx.restore();
    if (S.binos) { // binocular vignette
      hx.fillStyle = '#000'; hx.beginPath(); hx.rect(0, 0, w, h); hx.arc(w / 2, h * 0.52, Math.min(w * 0.5, h * 0.62), 0, 7, true); hx.fill('evenodd');
      hx.strokeStyle = 'rgba(255,217,138,0.5)'; hx.lineWidth = 1; hx.beginPath(); hx.moveTo(w / 2, hy - 30); hx.lineTo(w / 2, hy + 30); hx.stroke();
    }
    // compass tape
    hx.fillStyle = 'rgba(2,8,14,0.82)'; hx.fillRect(0, 0, w, 20);
    hx.font = '10px ui-monospace, Consolas, monospace'; hx.textAlign = 'center'; hx.fillStyle = '#9fc0d6'; hx.strokeStyle = '#4b7694'; hx.lineWidth = 1;
    const step = F > 40 ? 5 : 1, b0 = Math.floor((az - F / 2) / step) * step;
    for (let b = b0; b <= az + F / 2 + step; b += step) {
      const x = ((b - az) / F + 0.5) * w, big = Math.round(b) % (F > 40 ? 10 : 5) === 0;
      hx.beginPath(); hx.moveTo(x, 20); hx.lineTo(x, big ? 12 : 16); hx.stroke();
      if (big && Math.round(b) % (F > 40 ? 10 : 5) === 0) { const lab = Math.round(N.norm360(b)); hx.fillText(lab % 90 === 0 && F > 40 ? ['N', 'E', 'S', 'W'][lab / 90] : String(lab).padStart(3, '0'), x, 10); }
    }
    hx.fillStyle = '#ffd98a'; hx.beginPath(); hx.moveTo(w / 2 - 4, 22); hx.lineTo(w / 2 + 4, 22); hx.lineTo(w / 2, 17); hx.fill();
    const hxp = ((N.angDiff(S.heading, az)) / F + 0.5) * w; // bow marker
    if (hxp > 0 && hxp < w) { hx.fillStyle = '#6fd0ff'; hx.fillRect(hxp - 1, 20, 2, 5); }
    hx.fillStyle = '#ffd98a'; hx.font = '11px ui-monospace, Consolas, monospace'; hx.textAlign = 'left'; hx.fillText('LOOKING ' + brg(az), 6, 36);
    // lookout cues: how many lights are above the horizon off each edge of the view (no identities, just "there's more that way")
    let nl = 0, nr = 0; for (const v of vis) { const dd = N.angDiff(v.s.b, az); if (Math.abs(dd) > F / 2) { if (dd < 0) nl++; else nr++; } }
    hx.font = '10px ui-monospace, Consolas, monospace'; hx.fillStyle = 'rgba(159,192,214,.8)';
    if (nl) { hx.textAlign = 'left'; hx.fillText('\u25c2 ' + nl + ' light' + (nl > 1 ? 's' : ''), 6, hy - 8 - (S.binos ? 40 : 0)); }
    if (nr) { hx.textAlign = 'right'; hx.fillText(nr + ' light' + (nr > 1 ? 's' : '') + ' \u25b8', w - 6, hy - 8 - (S.binos ? 40 : 0)); }
  }
  function rgba(hex, a) { const n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a.toFixed(3) + ')'; }

  // ---- trace
  function drawTrace(dt) {
    const [w, h] = fitCanvas(tc); tx.setTransform(dpr, 0, 0, dpr, 0, 0); tx.clearRect(0, 0, w, h);
    const SPAN = 32;
    tx.fillStyle = '#030a11'; tx.fillRect(0, 0, w, h);
    tx.strokeStyle = '#13293a'; tx.fillStyle = '#4b6b82'; tx.font = '9px ui-monospace, Consolas, monospace'; tx.textAlign = 'center'; tx.lineWidth = 1;
    for (let s = 0; s <= 30; s += 5) { const x = w - (s / SPAN) * w - 1; tx.beginPath(); tx.moveTo(x, 0); tx.lineTo(x, h - 10); tx.stroke(); if (s % 10 === 0) tx.fillText(s === 0 ? 'now' : '-' + s + 's', Math.min(w - 12, Math.max(10, x)), h - 1); }
    const sel = S.sel; if (!sel) { tx.fillStyle = '#2f4a5e'; tx.textAlign = 'left'; tx.fillText('tap a light to watch its rhythm here', 8, h / 2 - 2); return; }
    const v = vis.find(q => q.light === sel.light);
    const inView = v && v.x > 0 && v.x < hc.getBoundingClientRect().width;
    sel.trace.push({ t: S.T, v: !inView ? -1 : v.on ? 1 : 0, c: v ? v.s.col : 'W' });
    while (sel.trace.length && sel.trace[0].t < S.T - SPAN - 1) sel.trace.shift();
    const bh = h - 14;
    for (let i = 0; i < sel.trace.length; i++) {
      const p = sel.trace[i], nx = i + 1 < sel.trace.length ? sel.trace[i + 1].t : S.T;
      const x0 = w - ((S.T - p.t) / SPAN) * w, x1 = w - ((S.T - nx) / SPAN) * w;
      if (p.v === 1) { tx.fillStyle = COL[p.c] || COL.W; tx.fillRect(x0, 3, Math.max(1, x1 - x0 + 0.5), bh - 6); }
      else if (p.v === 0) { tx.fillStyle = '#0c1c2a'; tx.fillRect(x0, bh - 5, Math.max(1, x1 - x0 + 0.5), 2); }
      else { tx.fillStyle = '#251a1a'; tx.fillRect(x0, bh / 2, Math.max(1, x1 - x0 + 0.5), 2); }
    }
  }

  // ---- chart
  let C = null; // frame transform
  function computeFrame() {
    const n = S.night; let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    const add = (x, y) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); };
    add(n.start.x, n.start.y); add(n.belief.x, n.belief.y); add(n.harbour.x, n.harbour.y);
    n.lights.forEach(l => { if (l.kind !== 'false') add(l.x, l.y); }); n.hazards.forEach(h => { if (h.poly) h.poly.forEach(p => add(p[0], p[1])); else { add(h.x - h.r, h.y - h.r); add(h.x + h.r, h.y + h.r); } });
    S.frame = { x0: x0 - 1.1, x1: x1 + 1.1, y0: y0 - 1.0, y1: y1 + 0.9 };
  }
  function xf(w, h) {
    const f = S.frame, sc = Math.min(w / (f.x1 - f.x0), h / (f.y1 - f.y0)), cxn = (f.x0 + f.x1) / 2, cyn = (f.y0 + f.y1) / 2;
    return { sc, X: x => w / 2 + (x - cxn) * sc, Y: y => h / 2 - (y - cyn) * sc, wx: px => (px - w / 2) / sc + cxn, wy: py => (h / 2 - py) / sc + cyn, w, h };
  }
  function polyPath(c, poly) { cx.beginPath(); poly.forEach((q, k) => k ? cx.lineTo(c.X(q[0]), c.Y(q[1])) : cx.moveTo(c.X(q[0]), c.Y(q[1]))); cx.closePath(); }
  function drawChart() {
    const [w, h] = fitCanvas(cc); cx.setTransform(dpr, 0, 0, dpr, 0, 0); C = xf(w, h);
    const n = S.night, c = C, fs = clamp(w / 40, 8.5, 11.5);
    cx.fillStyle = '#dbe7ea'; cx.fillRect(0, 0, w, h);
    // graticule
    cx.strokeStyle = 'rgba(70,110,140,0.22)'; cx.lineWidth = 1; cx.font = (fs - 1) + 'px system-ui'; cx.fillStyle = 'rgba(50,90,120,0.6)'; cx.textAlign = 'left';
    for (let gx = Math.ceil(S.frame.x0); gx <= S.frame.x1; gx++) { cx.beginPath(); cx.moveTo(c.X(gx), 0); cx.lineTo(c.X(gx), h); cx.stroke(); }
    for (let gy = Math.ceil(S.frame.y0); gy <= S.frame.y1; gy++) { cx.beginPath(); cx.moveTo(0, c.Y(gy)); cx.lineTo(w, c.Y(gy)); cx.stroke(); }
    // shoal halo + hazards
    cx.lineJoin = 'round';
    for (const hz of n.hazards) {
      cx.strokeStyle = '#b6d8e8'; cx.lineWidth = 9; cx.fillStyle = '#b6d8e8';
      if (hz.poly) { polyPath(c, hz.poly); cx.stroke(); } else { cx.beginPath(); cx.arc(c.X(hz.x), c.Y(hz.y), hz.r * c.sc, 0, 7); cx.stroke(); }
    }
    for (const hz of n.hazards) {
      cx.fillStyle = '#9fcba0'; cx.strokeStyle = '#2b6d33'; cx.lineWidth = 1.2;
      if (hz.poly) { polyPath(c, hz.poly); cx.fill(); cx.setLineDash([3, 2]); cx.stroke(); cx.setLineDash([]); const m = hz.poly[0]; cx.fillStyle = '#285f2e'; cx.font = 'italic ' + fs + 'px serif'; cx.textAlign = 'center';
        const cxm = hz.poly.reduce((a, p) => a + p[0], 0) / hz.poly.length, cym = hz.poly.reduce((a, p) => a + p[1], 0) / hz.poly.length; cx.fillText(hz.name, c.X(cxm), c.Y(cym) + 3); }
      else { cx.beginPath(); cx.arc(c.X(hz.x), c.Y(hz.y), hz.r * c.sc, 0, 7); cx.fill(); cx.setLineDash([3, 2]); cx.stroke(); cx.setLineDash([]);
        cx.strokeStyle = '#285f2e'; const px = c.X(hz.x), py = c.Y(hz.y); cx.beginPath(); cx.moveTo(px - 3, py); cx.lineTo(px + 3, py); cx.moveTo(px, py - 3); cx.lineTo(px, py + 3); cx.stroke();
        cx.fillStyle = '#285f2e'; cx.font = 'italic ' + (fs - 1) + 'px serif'; cx.textAlign = 'left'; cx.fillText(hz.name, px + hz.r * c.sc + 3, py + 3); }
    }
    // land
    for (const lp of n.land) { cx.fillStyle = '#ecdcab'; cx.strokeStyle = '#7a5a1c'; cx.lineWidth = 1.6; polyPath(c, lp); cx.fill(); cx.stroke(); }
    // stream diamond
    if (n.charted) {
      const px = c.X(n.charted.x), py = c.Y(n.charted.y), a = n.charted.set * D2R; cx.strokeStyle = '#6b2c8c'; cx.fillStyle = '#f3e9f7'; cx.lineWidth = 1.3;
      cx.beginPath(); cx.moveTo(px, py - 9); cx.lineTo(px + 9, py); cx.lineTo(px, py + 9); cx.lineTo(px - 9, py); cx.closePath(); cx.fill(); cx.stroke();
      cx.beginPath(); cx.moveTo(px - Math.sin(a) * 6, py + Math.cos(a) * 6); cx.lineTo(px + Math.sin(a) * 6, py - Math.cos(a) * 6); cx.stroke();
      cx.fillStyle = '#6b2c8c'; cx.font = fs + 'px system-ui'; cx.textAlign = 'left'; cx.fillText('A  set ' + brg(n.charted.set) + '  ' + n.charted.drift.toFixed(1) + ' kn', px + 12, py + 4);
    }
    // harbour
    const hb = n.harbour; cx.strokeStyle = '#1b4f9c'; cx.lineWidth = 1.6; cx.setLineDash([4, 3]); cx.beginPath(); cx.arc(c.X(hb.x), c.Y(hb.y), hb.r * c.sc, 0, 7); cx.stroke(); cx.setLineDash([]);
    cx.fillStyle = '#1b4f9c'; cx.font = 'bold ' + fs + 'px system-ui'; cx.textAlign = 'center'; cx.fillText('\u2693 ' + hb.name, c.X(hb.x), c.Y(hb.y) - hb.r * c.sc - 4);
    // leading line + sectors + lights
    const chartLights = n.lights.filter(l => l.kind !== 'false'), front = chartLights.find(l => l.kind === 'lead' && /Front/.test(l.name)), rear = chartLights.find(l => l.kind === 'lead' && /Rear/.test(l.name));
    if (front && rear) { const tb = N.bearing(rear, front); const e = N.move(front, tb, 4.5); cx.strokeStyle = '#8a1fa8'; cx.lineWidth = 1.2; cx.setLineDash([6, 4]); cx.beginPath(); cx.moveTo(c.X(rear.x), c.Y(rear.y)); cx.lineTo(c.X(e.x), c.Y(e.y)); cx.stroke(); cx.setLineDash([]);
      cx.fillStyle = '#8a1fa8'; cx.font = fs + 'px system-ui'; cx.textAlign = 'left'; cx.fillText(brg(tb), c.X(front.x + (e.x - front.x) * 0.5) + 5, c.Y(front.y + (e.y - front.y) * 0.5)); }
    for (const l of chartLights) if (l.sectors) {
      const px = c.X(l.x), py = c.Y(l.y);
      for (const sc of l.sectors) {
        const a1 = N.norm360(sc.from + 180), a2 = a1 + ((sc.to - sc.from + 360) % 360), r = 0.55 * c.sc;
        cx.strokeStyle = CHCOL[sc.col] || '#999'; cx.lineWidth = 3; cx.beginPath(); cx.arc(px, py, r, (a1 - 90) * D2R, (a2 - 90) * D2R); cx.stroke();
      }
      cx.lineWidth = 0.8; cx.setLineDash([2, 3]); cx.strokeStyle = 'rgba(80,60,100,.6)';
      for (const sc of l.sectors) for (const b of [sc.from, sc.to]) { const e = N.move(l, b + 180, 2.2); cx.beginPath(); cx.moveTo(px, py); cx.lineTo(c.X(e.x), c.Y(e.y)); cx.stroke(); }
      cx.setLineDash([]);
    }
    const placed = [];
    S.lightHit = [];
    for (const l of chartLights) {
      const px = c.X(l.x), py = c.Y(l.y), mag = '#9b1fb3';
      if (l.kind === 'buoy') { cx.fillStyle = '#111'; cx.strokeStyle = '#d9b500'; cx.lineWidth = 1.5; cx.beginPath(); cx.moveTo(px, py - 6); cx.lineTo(px + 5, py); cx.lineTo(px, py + 6); cx.lineTo(px - 5, py); cx.closePath(); cx.fill(); cx.stroke(); }
      else { cx.fillStyle = mag; cx.beginPath(); cx.arc(px, py, 3.4, 0, 7); cx.fill(); cx.strokeStyle = mag; cx.lineWidth = 1.4; for (let k = 0; k < 4; k++) { const a = (k * 90 + 45) * D2R; cx.beginPath(); cx.moveTo(px + Math.sin(a) * 5, py - Math.cos(a) * 5); cx.lineTo(px + Math.sin(a) * 9, py - Math.cos(a) * 9); cx.stroke(); } }
      S.lightHit.push({ l, x: px, y: py });
      // label with simple collision avoidance
      const t1 = l.name, t2 = l.ch + ' ' + l.h + 'm ' + l.range + 'M'; cx.font = 'bold ' + fs + 'px system-ui'; const wd = Math.max(cx.measureText(t1).width, (cx.font = fs + 'px system-ui', cx.measureText(t2).width));
      const right = px < w * 0.58; let lx = right ? px + 10 : px - 10 - wd, ly = py - fs - 2;
      for (let tries = 0; tries < 5; tries++) { if (!placed.some(r => lx < r.x + r.w && lx + wd > r.x && ly < r.y + r.h && ly + 2 * fs + 3 > r.y)) break; ly += 2 * fs + 3; }
      placed.push({ x: lx, y: ly, w: wd, h: 2 * fs + 3 });
      cx.textAlign = 'left'; cx.fillStyle = 'rgba(219,231,234,.75)'; cx.fillRect(lx - 1, ly - 1, wd + 2, 2 * fs + 4);
      cx.fillStyle = '#4a0e5c'; cx.font = 'bold ' + fs + 'px system-ui'; cx.fillText(t1, lx, ly + fs - 1); cx.font = 'italic ' + fs + 'px system-ui'; cx.fillText(t2, lx, ly + 2 * fs);
    }
    // lines of position
    for (const lp of S.lops) {
      const e = N.move(lp.light, lp.b + 180, 11); cx.strokeStyle = '#d4601a'; cx.lineWidth = 1.5; cx.beginPath(); cx.moveTo(c.X(lp.light.x), c.Y(lp.light.y)); cx.lineTo(c.X(e.x), c.Y(e.y)); cx.stroke();
      const m = N.move(lp.light, lp.b + 180, 1.3 + 0.5 * S.lops.indexOf(lp)); cx.fillStyle = '#b8480a'; cx.font = 'bold ' + fs + 'px system-ui'; cx.textAlign = 'center'; cx.fillText(brg(lp.b), c.X(m.x), c.Y(m.y) - 3);
    }
    if (S.hat) { cx.strokeStyle = '#c0140a'; cx.lineWidth = 1.6; cx.beginPath(); S.hat.pts.forEach((q, k) => k ? cx.lineTo(c.X(q.x), c.Y(q.y)) : cx.moveTo(c.X(q.x), c.Y(q.y))); cx.closePath(); cx.stroke(); }
    // tracks (belief always; truth only in debrief)
    track(S.believed, '#1b4f9c', 1.6, [5, 3]);
    if (S.mode === 'over') { track(S.trueTrack, '#c01010', 2.2); const e = S.trueTrack[S.trueTrack.length - 1]; cx.fillStyle = '#c01010'; cx.beginPath(); cx.arc(c.X(e.x), c.Y(e.y), 5, 0, 7); cx.fill();
      if (S.over && S.over.kind === 'aground') { cx.strokeStyle = '#fff'; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(c.X(e.x) - 4, c.Y(e.y) - 4); cx.lineTo(c.X(e.x) + 4, c.Y(e.y) + 4); cx.moveTo(c.X(e.x) + 4, c.Y(e.y) - 4); cx.lineTo(c.X(e.x) - 4, c.Y(e.y) + 4); cx.stroke(); }
      for (const f of S.fixes) { cx.strokeStyle = '#1b4f9c'; cx.lineWidth = 1; cx.beginPath(); cx.arc(c.X(f.p.x), c.Y(f.p.y), 3, 0, 7); cx.stroke(); } }
    // plan
    if (S.plan && S.mode === 'play') { cx.strokeStyle = S.plan.p ? '#0a7a3c' : '#c01010'; cx.lineWidth = 2; cx.setLineDash([7, 4]); cx.beginPath(); cx.moveTo(c.X(S.belief.x), c.Y(S.belief.y)); cx.lineTo(c.X(S.plan.to.x), c.Y(S.plan.to.y)); cx.stroke(); cx.setLineDash([]);
      cx.beginPath(); cx.arc(c.X(S.plan.to.x), c.Y(S.plan.to.y), 4, 0, 7); cx.stroke(); }
    // belief marker (ship)
    const bx = c.X(S.belief.x), by = c.Y(S.belief.y), hd = (S.exec ? S.exec.heading : S.heading) * D2R;
    if (S.mode !== 'over' || true) {
      cx.save(); cx.translate(bx, by); cx.rotate(hd); cx.fillStyle = '#e07b00'; cx.strokeStyle = '#4a2a00'; cx.lineWidth = 1.3; cx.beginPath(); cx.moveTo(0, -11); cx.lineTo(6, 8); cx.lineTo(0, 4); cx.lineTo(-6, 8); cx.closePath(); cx.fill(); cx.stroke(); cx.restore();
      cx.strokeStyle = 'rgba(224,123,0,.55)'; cx.lineWidth = 1.2; cx.beginPath(); cx.arc(bx, by, 17, 0, 7); cx.stroke();
      if (S.mode === 'play' && !S.exec && !S.plan && !S.dragging) { const k = 17 + 3 * Math.sin(S.T * 3); cx.strokeStyle = 'rgba(224,123,0,.25)'; cx.beginPath(); cx.arc(bx, by, REDUCED ? 22 : k + 6, 0, 7); cx.stroke(); }
    }
    // moving ship (true position) while executing: show only the own-ship wake as unknown: nothing on chart
    // scale bar + rose
    const sb = c.sc; cx.strokeStyle = '#223'; cx.fillStyle = '#223'; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(10, h - 10); cx.lineTo(10 + sb, h - 10); cx.stroke(); cx.font = fs + 'px system-ui'; cx.textAlign = 'left'; cx.fillText('1 NM', 12, h - 14);
    cx.save(); cx.translate(w - 22, 24); cx.strokeStyle = '#223'; cx.lineWidth = 1.5; cx.beginPath(); cx.arc(0, 0, 12, 0, 7); cx.moveTo(0, 12); cx.lineTo(0, -12); cx.stroke(); cx.fillStyle = '#c01010'; cx.beginPath(); cx.moveTo(0, -14); cx.lineTo(4, -5); cx.lineTo(-4, -5); cx.fill(); cx.fillStyle = '#223'; cx.textAlign = 'center'; cx.fillText('N', 0, 24); cx.restore();
  }
  function track(pts, col, lw, dash) {
    if (pts.length < 2) return; cx.strokeStyle = col; cx.lineWidth = lw; if (dash) cx.setLineDash(dash);
    cx.beginPath(); pts.forEach((q, k) => k ? cx.lineTo(C.X(q.x), C.Y(q.y)) : cx.moveTo(C.X(q.x), C.Y(q.y))); cx.stroke(); cx.setLineDash([]);
  }

  // ---------------------------------------------------------------- input
  function relPos(e, c) { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  (function horizonInput() {
    let down = null;
    hc.addEventListener('pointerdown', e => { audioInit(); try { hc.setPointerCapture(e.pointerId); } catch (x) { /* synthetic event */ } down = { x: e.clientX, y: e.clientY, az: S.az, moved: false }; });
    hc.addEventListener('pointermove', e => { if (!down) return; const dx = e.clientX - down.x; if (Math.abs(dx) > 6 || Math.abs(e.clientY - down.y) > 6) down.moved = true;
      if (down.moved) { const w = hc.getBoundingClientRect().width; S.az = N.norm360(down.az - dx / (w / fov(w))); } });
    hc.addEventListener('pointerup', e => {
      if (!down) return; const d = down; down = null; if (d.moved || S.mode !== 'play') return;
      const p = relPos(e, hc); let best = null, bd = 34;
      for (const v of vis) { const dd = Math.hypot(v.x - p.x, v.y - p.y); if (dd < bd) { bd = dd; best = v; } }
      if (best) G.look(best.light); else if (vis.length) { /* tapped empty sky */ msg('No light there. Drag to look round: lights can be anywhere in 360\u00b0.'); }
    });
    hc.addEventListener('pointercancel', () => { down = null; });
  })();
  (function chartInput() {
    let d = null;
    cc.addEventListener('pointerdown', e => {
      audioInit(); if (S.mode !== 'play' || S.exec || !C) return; const p = relPos(e, cc); try { cc.setPointerCapture(e.pointerId); } catch (x) { /* synthetic event */ }
      const nearShip = Math.hypot(p.x - C.X(S.belief.x), p.y - C.Y(S.belief.y)) < 34;
      d = { p0: p, ship: nearShip, moved: false };
      if (nearShip) { S.dragging = true; }
    });
    cc.addEventListener('pointermove', e => { if (!d) return; const p = relPos(e, cc); if (Math.hypot(p.x - d.p0.x, p.y - d.p0.y) > 6) d.moved = true; if (d.ship && d.moved) G.planTo(C.wx(p.x), C.wy(p.y)); });
    cc.addEventListener('pointerup', e => {
      if (!d) return; const dd = d; d = null; S.dragging = false; const p = relPos(e, cc);
      if (dd.ship && dd.moved) { sfx.click(); return; }
      let best = null, bd = 26; for (const h of S.lightHit || []) { const q = Math.hypot(h.x - p.x, h.y - p.y); if (q < bd) { bd = q; best = h; } }
      if (best) chartTap(best.l); else if (!dd.moved) { hideTip(); if (S.plan === null && Math.hypot(p.x - C.X(S.belief.x), p.y - C.Y(S.belief.y)) < 34) msg('Drag from the ship marker to plan a leg.'); else if (!dd.ship) G.planTo(C.wx(p.x), C.wy(p.y)); }
    });
    cc.addEventListener('pointercancel', () => { d = null; S.dragging = false; });
  })();
  function chartTap(l) {
    sfx.click(); const p = l.parsed || L.parse(l.ch);
    const pend = S.sel && S.sel.samples.length ? meanBrg(S.sel.samples) : null;
    const html = '<b>' + l.name + '</b> &nbsp;<span class="ch">' + l.ch + '</span> ' + l.h + ' m, ' + l.range + ' M<br>' + L.describe(p, l.obsc ? '. ' + l.obsc : '') + (l.sectors && p.cols.length > 1 ? '' : '');
    showTip(html, pend != null ? { text: 'PLOT ' + brg(pend) + ' THROUGH ' + l.name.toUpperCase(), fn: () => G.plot(l) } : null);
  }
  addEventListener('keydown', e => {
    if (S.mode !== 'play') return; const k = e.key;
    if (k === 'ArrowLeft') S.az = N.norm360(S.az - 3); else if (k === 'ArrowRight') S.az = N.norm360(S.az + 3);
    else if (k === 'b' || k === 'B') toggleBinos(); else if (k === 'f' || k === 'F') G.fix(); else if (k === 'Enter') G.go();
  });
  function toggleBinos() { S.binos = !S.binos; $('bBinos').setAttribute('aria-pressed', S.binos); sfx.click(); }
  $('bBinos').onclick = () => { audioInit(); toggleBinos(); };
  $('bHelp').onclick = () => { audioInit(); sfx.click(); if (S.night) { $('brief').hidden = false; $('bStart').textContent = 'BACK TO THE BRIDGE'; $('bTitle').textContent = 'Night ' + S.night.id + ' - ' + S.night.name; $('bText').textContent = S.night.brief; $('bTips').innerHTML = ''; S.night.tips.concat(['Lights shown are those above your horizon and in sector. Tap the chart for any light: it decodes the rhythm.']).forEach(t => { const li = document.createElement('li'); li.textContent = t; $('bTips').appendChild(li); }); } else $('title').hidden = false; };
  $('bMute').onclick = () => { A.muted = !A.muted; $('bMute').setAttribute('aria-pressed', A.muted); $('bMute').textContent = A.muted ? 'MUTE' : 'SND'; if (A.master) A.master.gain.value = A.muted ? 0 : 0.8; if (A.muted) setEngine(false); };
  $('bFix').onclick = () => { audioInit(); G.fix(); }; $('bClr').onclick = () => { S.lops = []; S.hat = null; S.sel = null; refreshReadout(); hideTip(); sfx.click(); msg('Lines cleared.'); };
  $('bGps').onclick = () => { audioInit(); G.gps(); };
  $('bStream').onclick = () => { if (!S.night.charted) return; S.allowStream = !S.allowStream; $('bStream').setAttribute('aria-pressed', S.allowStream); sfx.click();
    msg(S.allowStream ? 'Allowing for the charted stream: ' + brg(S.night.charted.set) + ' at ' + S.night.charted.drift + ' kn. The real stream may differ.' : 'Ignoring the stream.'); if (S.plan) G.planTo(S.plan.to.x, S.plan.to.y); };
  $('bGo').onclick = () => { audioInit(); G.go(); };
  $('bStart').onclick = () => { audioInit(); sfx.click(); $('brief').hidden = true; if (S.mode === 'brief') startNight(S.ni); $('bStart').textContent = 'TAKE THE WATCH'; };
  $('dRetry').onclick = () => { sfx.click(); startNight(S.ni); };
  $('dNext').onclick = () => { sfx.click(); $('debrief').hidden = true; openBrief(S.ni + 1); };
  $('dMenu').onclick = () => { sfx.click(); $('debrief').hidden = true; S.mode = 'title'; buildMenu(); $('title').hidden = false; };
  $('bSw').onclick = () => { const s = S.sw; if (!s) return; if (s.state === 0 || s.state === 2) { s.state = 1; s.t0 = S.T; s.val = 0; } else { s.state = 2; s.val = S.T - s.t0; } sfx.click(); };

  // ---------------------------------------------------------------- loop
  let last = 0;
  function frame(ts) {
    const dt = Math.min(0.1, last ? (ts - last) / 1000 : 0.016); last = ts; if (!S.frozen) S.T += dt;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    if (S.night) {
      if (S.exec) { // advance the leg animation
        const e = S.exec, n = e.res.path.length - 1, dur = REDUCED ? 1.2 : clamp(n * 0.014, 1.8, 6);
        e.i = Math.min(n, e.i + n / dur * dt); const k = Math.floor(e.i), f = e.i - k, a = e.res.path[k], b = e.res.path[Math.min(n, k + 1)];
        S.truth = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
        if (e.i >= n) endLeg();
      }
      drawHorizon(dt); drawTrace(dt); drawChart();
      const s = S.sw; $('bSw').firstChild.nodeValue = (s.state === 1 ? S.T - s.t0 : s.val).toFixed(1) + ' s';
    }
    requestAnimationFrame(frame);
  }

  // ---------------------------------------------------------------- selftest (headless): a careful bot driving the real UI actions
  function selftest(ni) {
    S.instant = true; startNight(ni); $('brief').hidden = true;
    const night = S.night, out = []; let wp = 0;
    const cap = night.id === 3 ? 0.9 : 1.6;
    for (let guard = 0; guard < 20 && S.mode === 'play'; guard++) {
      const seen = S.world.lights.filter(l => l.kind !== 'false' && W.sight(l, S.truth)).sort((a, b) => N.bearing(S.truth, a) - N.bearing(S.truth, b));
      const pickL = seen.length > 3 ? [seen[0], seen[Math.floor(seen.length / 2)], seen[seen.length - 1]] : seen;
      for (const l of pickL) { G.look(l); G.plot(l); }
      if (!G.fix()) out.push('nofix' + guard); // e.g. night 5 start: only one true light in view; carry on by dead reckoning
      while (wp < night.route.length - 1 && N.dist(S.belief, { x: night.route[wp][0], y: night.route[wp][1] }) < 0.2) wp++;
      const tgt = { x: night.route[wp][0], y: night.route[wp][1] }; let to = tgt;
      if (N.dist(S.belief, tgt) > cap) to = N.move(S.belief, N.bearing(S.belief, tgt), cap);
      if (night.charted) { S.allowStream = true; }
      G.planTo(to.x, to.y); G.go();
    }
    return 'night ' + night.id + ': ' + (S.over ? S.over.kind + ' stars=' + S.over.stars + ' legs=' + S.legs : S.mode) + ' ' + out.join(',');
  }


  // ?uitest: drive the real pointer/click handlers with synthetic events (headless check of the whole input path)
  function uitest() {
    const log = [];
    const ptr = (el, type, x, y) => { const r = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent(type, { clientX: r.left + x, clientY: r.top + y, pointerId: 1, bubbles: true })); };
    const tap = (el, x, y) => { ptr(el, 'pointerdown', x, y); ptr(el, 'pointerup', x, y); };
    $('title').hidden = true; startNight(0); $('brief').hidden = true; S.frozen = true;
    drawHorizon(0.016); drawChart();
    // 1. tap two horizon lights, plot each by tapping the chart light then the tooltip button
    const names = [];
    for (const id of ['kessa', 'morne']) {
      drawHorizon(0.016); const v = vis.find(q => q.light.id === id); if (!v) { log.push('FAIL not visible ' + id); continue; }
      tap(hc, v.x, v.y); log.push(id + ' sel=' + !!S.sel + ' brg=' + $('brg').textContent);
      drawChart(); const h = S.lightHit.find(q => q.l.id === id); tap(cc, h.x, h.y);
      log.push('tip=' + !$('tip').hidden + ' btn=' + !!$('tip').querySelector('button'));
      $('tip').querySelector('button').click(); log.push('lops=' + S.lops.length);
    }
    $('bFix').click(); const err1 = N.dist(S.belief, S.truth); log.push('fix err ' + err1.toFixed(2) + ' NM');
    // 2. drag a leg from the ship marker
    drawChart(); const sx = C.X(S.belief.x), sy = C.Y(S.belief.y), tx_ = C.X(0), ty_ = C.Y(2.6);
    ptr(cc, 'pointerdown', sx, sy); ptr(cc, 'pointermove', (sx + tx_) / 2, (sy + ty_) / 2); ptr(cc, 'pointermove', tx_, ty_); ptr(cc, 'pointerup', tx_, ty_);
    log.push('plan=' + !!(S.plan && S.plan.p) + ' goDisabled=' + $('bGo').disabled + ' msg=' + $('msg').textContent.slice(0, 40));
    S.instant = true; $('bGo').click(); S.instant = false; log.push('legs=' + S.legs + ' truth=' + S.truth.x.toFixed(2) + ',' + S.truth.y.toFixed(2) + ' mode=' + S.mode);
    // 3. force a grounding to exercise the debrief
    S.plan = { to: { x: -1, y: 3.2 }, p: W.plan(S.world, S.truth, { x: -1, y: 3.2 }, false) }; S.belief = { x: S.truth.x, y: S.truth.y }; S.instant = true; G.go(); S.instant = false;
    log.push('end mode=' + S.mode + ' over=' + (S.over && S.over.kind) + ' title=' + $('dTitle').textContent);
    drawChart(); drawHorizon(0.016);
    document.title = 'UITEST ' + (log.some(l => /FAIL/.test(l)) ? 'FAIL' : 'DONE');
    console.log('UITEST ' + log.join(' | '));
  }

  // ---------------------------------------------------------------- init
  buildMenu();
  const demo = Q.get('demo');
  if (Q.has('uitest')) { try { uitest(); } catch (e) { console.log('UITEST ERROR ' + e.message + ' ' + e.stack); } }
  else if (Q.has('selftest')) {
    let res = []; try { for (let i = 0; i < NIGHTS.length; i++) res.push(selftest(i)); } catch (e) { res.push('ERROR ' + e.message + ' ' + e.stack); }
    S.instant = false; $('selftest').textContent = res.join('\n'); $('selftest').hidden = false; $('selftest').id = 'selftest-done';
    document.title = 'SELFTEST ' + (res.every(r => /arrived/.test(r)) ? 'PASS' : 'FAIL');
  } else if (demo != null) {
    $('title').hidden = true; startNight(clamp((+demo || 1) - 1, 0, 4));
    // two bearings plotted and a planned leg, on a light that is flashing at screenshot time
    const seen = S.world.lights.filter(l => l.kind !== 'false' && W.sight(l, S.truth));
    S.T = 3.1; S.frozen = true; // screenshot mode: freeze the clock and phase every light so it is lit
    for (const l of S.world.lights) for (let o = 0; o < l.parsed.period; o += 0.25) { l.offset = o; if (L.isOn(l.parsed, S.T, o)) break; }
    seen.slice(0, 2).forEach(l => { G.look(l); G.plot(l); });
    G.fix(); const lastSeen = seen[seen.length - 1]; G.look(lastSeen); S.az = N.bearing(S.truth, lastSeen) - 14;
    const r = S.night.route[1]; G.planTo(r[0], r[1]); msg('Demo: two lines plotted, fix taken, leg planned.');
  }
  if (Q.has('debug')) setTimeout(() => { console.log('RECTS', ['hwrap','strip','cwrap','msg','tools','debrief'].map(i => { const r = $(i).getBoundingClientRect(); return i + ':' + [r.left, r.top, r.width, r.height].map(Math.round).join(','); }).join(' '), innerWidth + 'x' + innerHeight); console.log('VIS', JSON.stringify(vis.map(v => [v.light.id, Math.round(v.x), Math.round(v.y), +v.r.toFixed(1), +v.light.inten.toFixed(2), v.s.d.toFixed(1)])) + ' az=' + S.az.toFixed(0)); }, 1500);
  window.__LL = { S, G, selftest };
  requestAnimationFrame(frame);
})();
