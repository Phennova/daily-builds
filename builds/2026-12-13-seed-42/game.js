// SEED 42 - UI: case desk, journal-style figures, lag scope, seed sweep, verdicts, debrief, audio.
(function () {
  'use strict';
  var RNG = window.RNG, E = window.ENGINE, CD = window.CASEDATA;
  var REDUCED = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var SCOPE_POS = 1200, SWEEP_POS = 64;
  var VLABEL = { fab: 'Undisclosed RNG', ok: 'Innocent', none: 'No match' };
  var DLABEL = { u: 'rand', n: 'randn', i: 'randint' };
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmt(v, d) { return v.toFixed(d); }

  // ---------------- persistence ----------------
  var SAVE_KEY = 'seed42.v1';
  var save = { cases: {}, night: 1, muted: false };
  try { var raw = localStorage.getItem(SAVE_KEY); if (raw) save = Object.assign(save, JSON.parse(raw)); } catch (e) { /* private mode */ }
  function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* ignore */ } }

  // ---------------- audio ----------------
  var AC = null, master = null, gestured = false;
  ['pointerdown', 'keydown'].forEach(function (ev) { window.addEventListener(ev, function () { gestured = true; }, { capture: true }); });
  function audio() {
    if (save.muted || !gestured) return null;
    if (!AC) {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return null;
      AC = new C(); master = AC.createGain(); master.gain.value = 0.5; master.connect(AC.destination);
    }
    if (AC.state === 'suspended') AC.resume();
    return AC;
  }
  function tone(f, dur, type, vol, when, slideTo) {
    var a = audio(); if (!a) return;
    var t = a.currentTime + (when || 0), o = a.createOscillator(), g = a.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol, when, hp) {
    var a = audio(); if (!a) return;
    var len = Math.floor(a.sampleRate * dur), b = a.createBuffer(1, len, a.sampleRate), d = b.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    var s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
    f.type = 'highpass'; f.frequency.value = hp || 1500; g.gain.value = vol || 0.2;
    s.buffer = b; s.connect(f); f.connect(g); g.connect(master); s.start(a.currentTime + (when || 0));
  }
  var SFX = {
    click: function () { noise(0.03, 0.12, 0, 2500); },
    tick: function (r) { tone(300 + 900 * r, 0.03, 'square', 0.03); },
    lock: function () { [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) { tone(f, 0.9, 'triangle', 0.12, i * 0.07); }); },
    miss: function () { tone(220, 0.25, 'sine', 0.12, 0, 160); },
    ring: function (i) { tone(880 + i * 12, 0.05, 'sine', 0.05); },
    thud: function () { tone(90, 0.5, 'sine', 0.4, 0, 45); noise(0.2, 0.25, 0, 200); },
    stamp: function () { noise(0.08, 0.35, 0, 400); tone(140, 0.15, 'sine', 0.3); },
    good: function () { tone(660, 0.18, 'sine', 0.15); tone(990, 0.3, 'sine', 0.12, 0.1); }
  };
  function updateMute() {
    document.querySelectorAll('.mute').forEach(function (b) { b.classList.toggle('off', !!save.muted); b.setAttribute('aria-label', save.muted ? 'Unmute' : 'Mute'); });
  }
  document.querySelectorAll('.mute').forEach(function (b) {
    b.addEventListener('click', function () { save.muted = !save.muted; persist(); updateMute(); if (!save.muted) SFX.click(); });
  });
  updateMute();

  // ---------------- screens ----------------
  function show(id) {
    document.querySelectorAll('.screen').forEach(function (s) { s.classList.toggle('active', s.id === id); });
    window.scrollTo(0, 0);
    if (id === 'title') startRain(); else stopRain();
    if (id === 'cases') renderCases();
  }
  document.querySelectorAll('[data-go]').forEach(function (b) { b.addEventListener('click', function () { SFX.click(); show(b.getAttribute('data-go')); }); });
  $('btnStart').addEventListener('click', function () { SFX.click(); show('cases'); });
  $('btnHow').addEventListener('click', function () { SFX.click(); show('how'); });
  var toastT = 0;
  function toast(msg) { var t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('on'); }, 2600); }

  // ---------------- title rain: the real np.random.seed(42) stream ----------------
  var rainOn = false, rainCols = [], rainStream = null, rainIdx = 0, rainLast = 0;
  function startRain() {
    rainOn = true;
    if (!rainStream) rainStream = RNG.stream('numpy', 42, 'u', 4000);
    requestAnimationFrame(rainFrame);
  }
  function stopRain() { rainOn = false; }
  function rainFrame(ts) {
    if (!rainOn) return;
    var c = $('rain'), dpr = Math.min(2, window.devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); rainCols = []; }
    var x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0);
    var colW = 92, n = Math.ceil(w / colW);
    if (rainCols.length !== n) { rainCols = []; for (var i = 0; i < n; i++) rainCols.push({ y: -Math.random() * h, v: 18 + 30 * Math.random(), lines: [] }); x.fillStyle = '#15171c'; x.fillRect(0, 0, w, h); }
    var dt = rainLast ? Math.min(0.1, (ts - rainLast) / 1000) : 0.016; rainLast = ts;
    if (REDUCED) dt = 0;
    x.fillStyle = 'rgba(21,23,28,0.07)'; x.fillRect(0, 0, w, h);
    x.font = '12px ' + getComputedStyle(document.body).getPropertyValue('--mono');
    for (var k = 0; k < n; k++) {
      var col = rainCols[k], prev = Math.floor(col.y / 18);
      col.y += col.v * dt;
      if (Math.floor(col.y / 18) !== prev || REDUCED) {
        var v = rainStream[rainIdx++ % rainStream.length];
        x.fillStyle = v > 0.97 ? '#f2b33d' : '#3d6b55';
        x.fillText(v.toFixed(6), k * colW + 8, col.y);
      }
      if (col.y > h + 20) { col.y = -10; col.v = 18 + 30 * Math.random(); }
    }
    if (!REDUCED) requestAnimationFrame(rainFrame);
  }

  // ---------------- case list ----------------
  function gradeOf(rec) { return rec ? rec.grade + ' · ' + rec.score + ' pts' : 'not filed'; }
  function renderCases() {
    var L = $('caseList'); L.innerHTML = '';
    CD.CASES.forEach(function (c, i) {
      var b = el('button', 'case-card');
      var rec = save.cases[c.id];
      b.innerHTML = '<span class="code">' + esc(c.code) + (c.tutorial ? ' · tutorial' : '') + '</span><span class="name">' + esc(c.name) +
        '</span><span class="j">' + esc(c.journal) + ' (' + c.year + ')</span><span class="grade">' + (rec ? '✓ ' : '○ ') + esc(gradeOf(rec)) + '</span>';
      b.addEventListener('click', function () { SFX.click(); openCase(c); });
      L.appendChild(b);
    });
    var done = CD.CASES.filter(function (c) { return save.cases[c.id]; }).length;
    var nb = el('button', 'case-card night');
    nb.innerHTML = '<span class="code">Night shift · endless</span><span class="name">Night ' + save.night + '</span><span class="j">Procedurally generated tip-offs. No seeds reported.</span><span class="grade">' +
      (save.nightBest ? 'best ' + save.nightBest + ' pts · ' : '') + done + '/6 cases filed</span>';
    nb.addEventListener('click', function () { SFX.click(); openCase(CD.nightCase(save.night)); });
    L.appendChild(nb);
  }

  // ---------------- desk state ----------------
  var S = null;
  function allSeries(c) { var a = []; c.figures.forEach(function (f, fi) { f.series.forEach(function (s) { a.push({ f: f, fi: fi, s: s }); }); }); return a; }
  function openCase(c) {
    S = { c: c, fi: 0, key: null, rig: { gen: 'numpy', seed: 42, dist: 'u', lo: 0, hi: 10, detrend: false },
      res: {}, locks: {}, verdicts: {}, credits: c.budget, sweeps: 0, sweepRes: {}, anim: null, busy: false, coachStep: 0 };
    S.key = c.figures[0].series.filter(function (s) { return !s.isJitter; })[0].key;
    $('deskTitle').textContent = c.code + ': ' + c.name;
    renderPaper(); renderFigTabs(); selectSeries(S.key, true); renderVerdicts(); renderCredits();
    $('readout').textContent = 'Lag scope idle. Choose a generator and seed, then Scope.'; $('readout').className = 'readout';
    $('sweepBox').hidden = true; $('result').hidden = true;
    show('desk'); clearScope(); coach();
  }
  function seriesByKey(k) { return allSeries(S.c).filter(function (x) { return x.s.key === k; })[0]; }
  function renderCredits() { $('credits').textContent = 'credits ' + S.credits + '/' + S.c.budget; $('btnSweep').textContent = 'Seed sweep (' + (S.credits > 0 ? '1 credit' : 'no credits') + ')'; $('btnSweep').disabled = S.busy || S.credits <= 0; }

  function renderPaper() {
    var c = S.c, p = $('paper');
    p.innerHTML = '<div class="jn">' + esc(c.journal) + ' · ' + c.year + '</div><h3>' + esc(c.paper) + '</h3><div class="au">' + esc(c.authors) + '</div>' +
      '<p><b>Abstract</b> ' + esc(c.abstract) + '</p><p><b>Methods</b> ' + esc(c.methods) + '</p><p><b>Data</b> ' + esc(c.data) + '</p>' +
      '<div class="brief"><strong>Tip-off:</strong> ' + esc(c.brief) + '</div>';
  }
  function renderFigTabs() {
    var T = $('figTabs'); T.innerHTML = '';
    if (S.c.figures.length < 2) { T.hidden = true; return; }
    T.hidden = false;
    S.c.figures.forEach(function (f, i) {
      var b = el('button', i === S.fi ? 'on' : '', esc(f.id));
      b.addEventListener('click', function () { SFX.click(); S.fi = i; selectSeries(f.series.filter(function (s) { return !s.isJitter; })[0].key); });
      T.appendChild(b);
    });
  }

  function selectSeries(key, silent) {
    var x = seriesByKey(key); if (!x) return;
    S.key = key; S.fi = x.fi; S.anim = null;
    var s = x.s;
    // integer bounds default: min .. max+1 (the narrowest randint that could produce the column)
    var mn = Math.min.apply(null, s.values), mx = Math.max.apply(null, s.values);
    S.rig.lo = mn; S.rig.hi = mx + 1;
    if (s.dec > 0 && S.rig.dist === 'i') S.rig.dist = 'u';
    $('lo').value = S.rig.lo; $('hi').value = S.rig.hi;
    S.rig.detrend = false; $('detrend').checked = false;
    $('detrendField').hidden = !s.segments;
    $('selName').textContent = x.f.id + ' · ' + s.label;
    $('selInfo').textContent = 'n = ' + s.values.length + ' · printed to ' + s.dec + ' decimal' + (s.dec === 1 ? '' : 's');
    renderFigTabs(); renderChips(); renderRig(); drawFigure(); renderValues();
    var r = S.res[key];
    if (r) showResult(r, true); else { $('result').hidden = true; clearScope(); $('readout').textContent = 'Lag scope idle for this series.'; $('readout').className = 'readout'; }
    if (!silent) SFX.click();
    coach();
  }

  function renderChips() {
    var C = $('chips'); C.innerHTML = '';
    var f = S.c.figures[S.fi];
    f.series.forEach(function (s) {
      var b = el('button', s.key === S.key ? 'on' : '', esc(s.label) + (S.locks[s.key] ? ' 🔒' : ''));
      b.addEventListener('click', function () { selectSeries(s.key); });
      C.appendChild(b);
    });
  }
  function renderValues() {
    var s = seriesByKey(S.key).s, r = S.res[S.key], V = $('values'), h = '';
    for (var i = 0; i < s.values.length; i++) {
      var hit = r && r.rep && r.locked && Math.abs(s.values[i] - r.rep.yhat[i]) <= 0.5 * Math.pow(10, -s.dec) * 2.05 + 1e-9;
      h += '<span' + (hit ? ' class="hit"' : '') + '>' + fmt(s.values[i], s.dec) + '</span>';
    }
    V.innerHTML = h;
  }

  // ---------------- rig ----------------
  function renderRig() {
    var G = $('segGen'); G.innerHTML = '';
    RNG.GEN_ORDER.forEach(function (g) {
      var b = el('button', S.rig.gen === g ? 'on' : '', { numpy: 'NumPy', r: 'R', matlab: 'MATLAB', python: 'Python' }[g]);
      b.addEventListener('click', function () { SFX.click(); S.rig.gen = g; if (g === 'matlab' && S.rig.dist === 'n') S.rig.dist = 'u'; if (g !== 'numpy' && S.rig.dist === 'i') S.rig.dist = 'u'; renderRig(); coach(); });
      G.appendChild(b);
    });
    var D = $('segDist'); D.innerHTML = '';
    [['u', 'Uniform'], ['n', 'Normal'], ['i', 'Integer']].forEach(function (d) {
      var ok = !(d[0] === 'n' && S.rig.gen === 'matlab') && !(d[0] === 'i' && S.rig.gen !== 'numpy');
      var b = el('button', S.rig.dist === d[0] ? 'on' : '', d[1]);
      b.disabled = !ok;
      b.title = ok ? '' : (d[0] === 'n' ? 'MATLAB randn (ziggurat) is not modelled' : 'randint is modelled for NumPy only');
      b.addEventListener('click', function () { SFX.click(); S.rig.dist = d[0]; renderRig(); coach(); });
      D.appendChild(b);
    });
    $('seed').value = S.rig.seed;
    $('boundsField').hidden = S.rig.dist !== 'i';
    var g = RNG.GENS[S.rig.gen], code = g.code[S.rig.dist === 'i' ? 'u' : S.rig.dist] || '';
    var call = S.rig.dist === 'i' ? 'np.random.randint(' + S.rig.lo + ', ' + S.rig.hi + ', n)' : code.replace('%n', 'n');
    $('genNote').innerHTML = '<code>' + esc(g.code.seed.replace('%s', S.rig.seed) + '; ' + call) + '</code> · ' + esc(g.note);
    $('btnScope').disabled = S.busy;
    renderCredits();
  }
  function readSeed() {
    var v = parseInt($('seed').value, 10);
    if (!isFinite(v) || v < 0) v = 0;
    if (v > 4294967295) v = 4294967295;
    S.rig.seed = v; $('seed').value = v;
  }
  $('seed').addEventListener('change', function () { readSeed(); renderRig(); coach(); });
  $('seed').addEventListener('keydown', function (e) { if (e.key === 'Enter') { readSeed(); runScope(); } });
  $('seedUp').addEventListener('click', function () { readSeed(); S.rig.seed++; SFX.click(); renderRig(); });
  $('seedDown').addEventListener('click', function () { readSeed(); S.rig.seed = Math.max(0, S.rig.seed - 1); SFX.click(); renderRig(); });
  $('lo').addEventListener('change', function () { S.rig.lo = parseInt($('lo').value, 10) || 0; renderRig(); });
  $('hi').addEventListener('change', function () { S.rig.hi = parseInt($('hi').value, 10) || 1; renderRig(); });
  $('detrend').addEventListener('change', function () { S.rig.detrend = $('detrend').checked; SFX.click(); coach(); });
  $('btnScope').addEventListener('click', function () { readSeed(); runScope(); });
  $('btnSweep').addEventListener('click', function () { readSeed(); runSweep(); });
  $('btnBack').addEventListener('click', function () { SFX.click(); S.busy = false; show('cases'); });

  function specFor(s) {
    var spec = { gen: S.rig.gen, seed: S.rig.seed, dist: S.rig.dist, n: s.values.length };
    if (spec.dist === 'i') {
      spec.lo = S.rig.lo; spec.hi = S.rig.hi;
      if (!(spec.hi > spec.lo)) return { err: 'randint needs high > low.' };
      if (s.dec > 0) return { err: 'This column has decimals; randint only makes integers.' };
    }
    return spec;
  }

  // ---------------- lag scope ----------------
  function setupCanvas(c) {
    var dpr = Math.min(2, window.devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    var x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { x: x, w: w, h: h };
  }
  function clearScope() { var k = setupCanvas($('scope')); drawScopeGrid(k); }
  function drawScopeGrid(k) {
    var x = k.x; x.fillStyle = '#0b0d10'; x.fillRect(0, 0, k.w, k.h);
    x.strokeStyle = '#1b2a22'; x.lineWidth = 1; x.beginPath();
    for (var i = 0; i <= 4; i++) { var y = 6 + (k.h - 22) * i / 4; x.moveTo(30, y + 0.5); x.lineTo(k.w, y + 0.5); }
    x.stroke();
    x.fillStyle = '#4c6b58'; x.font = '10px ' + getComputedStyle(document.body).getPropertyValue('--mono');
    x.fillText('|r|', 4, 12); x.fillText('1.0', 4, 10 + 0); x.fillText('0', 14, k.h - 14);
    x.fillText('word offset →', k.w - 86, k.h - 3);
  }
  function drawScope(rs, upto, best, lockR) {
    var k = setupCanvas($('scope')), x = k.x; drawScopeGrid(k);
    var n = rs.length, x0 = 30, W = k.w - x0 - 4, H = k.h - 22, y0 = 6;
    x.strokeStyle = '#46d07c'; x.lineWidth = 1; x.beginPath();
    // max-pool per pixel column
    var cols = Math.max(1, Math.floor(W));
    for (var c = 0; c < cols; c++) {
      var a = Math.floor(c * n / cols), b = Math.max(a + 1, Math.floor((c + 1) * n / cols)), m = 0;
      if (a >= upto) break;
      for (var i = a; i < b && i < upto; i++) m = Math.max(m, Math.abs(rs[i]));
      var px = x0 + c + 0.5;
      x.moveTo(px, y0 + H); x.lineTo(px, y0 + H - m * H);
    }
    x.stroke();
    if (best && upto >= n) {
      var bx = x0 + best.p / n * W, by = y0 + H - Math.abs(best.r) * H;
      x.strokeStyle = lockR ? '#f2b33d' : '#9fe0b0'; x.lineWidth = 2;
      x.beginPath(); x.arc(bx, by, 5, 0, Math.PI * 2); x.stroke();
      x.fillStyle = lockR ? '#f2b33d' : '#9fe0b0'; x.font = '11px ' + getComputedStyle(document.body).getPropertyValue('--mono');
      var label = 'r ' + best.r.toFixed(6) + ' @ word ' + best.p, tw = x.measureText(label).width;
      x.fillText(label, Math.min(k.w - tw - 4, Math.max(x0, bx + 8)), Math.max(16, by + 4));
    }
  }

  function runScope() {
    if (S.busy) return;
    var x = seriesByKey(S.key), s = x.s, spec = specFor(s);
    if (spec.err) { toast(spec.err); SFX.miss(); return; }
    var segs = S.rig.detrend && s.segments ? s.segments : null;
    var T = E.prepare(s.values, segs);
    var sc = E.scope(T, spec, SCOPE_POS);
    var full = Object.assign({}, spec, { p: sc.best.p, skip: sc.best.skip });
    var rep = E.replay(s.values, s.dec, full, segs, sc.W);
    var locked = !!rep && Math.abs(rep.r) >= 0.999 && rep.hits === rep.n;
    var res = { key: S.key, spec: full, segs: segs, rs: sc.rs, best: sc.best, rep: rep, locked: locked, W: sc.W, sweeps: S.sweeps };
    S.busy = true; renderRig();
    $('result').hidden = true;
    var start = performance.now(), dur = REDUCED ? 0 : 700, lastTick = 0;
    function frame(now) {
      if (!S || S.c !== x.c && false) return;
      var t = dur ? Math.min(1, (now - start) / dur) : 1, upto = Math.floor(t * sc.rs.length);
      var m = 0; for (var i = 0; i < upto; i += 7) m = Math.max(m, Math.abs(sc.rs[i]));
      drawScope(sc.rs, upto, sc.best, locked);
      $('readout').textContent = 'scanning ' + RNG.GENS[spec.gen].label + ' seed ' + spec.seed + ' ' + DLABEL[spec.dist] + ' · word ' + upto + ' · max |r| ' + m.toFixed(3);
      if (now - lastTick > 45) { SFX.tick(m); lastTick = now; }
      if (t < 1) requestAnimationFrame(frame);
      else { S.busy = false; renderRig(); finishScope(res); }
    }
    requestAnimationFrame(frame);
  }

  function finishScope(res) {
    var prev = S.res[res.key];
    // keep an earlier lock if the new attempt is a miss (the evidence was already found)
    if (prev && prev.locked && !res.locked) { S.lastMiss = res; showMiss(res); drawScope(res.rs, res.rs.length, res.best, false); return; }
    S.res[res.key] = res;
    if (res.locked) {
      S.locks[res.key] = res.spec;
      SFX.lock();
      $('readout').className = 'readout lock';
      $('readout').textContent = 'LOCK · r = ' + res.rep.r.toFixed(6) + ' at word ' + res.spec.p + (res.spec.skip ? ' (cached partner)' : '') + ' · ' + res.rep.hits + '/' + res.rep.n + ' values reproduced';
      showResult(res, false);
      renderChips(); renderVerdicts();
    } else {
      SFX.miss();
      $('readout').className = 'readout';
      showMiss(res);
    }
    drawScope(res.rs, res.rs.length, res.best, res.locked);
    renderValues();
    coach();
  }
  function showMiss(res) {
    var s = seriesByKey(res.key).s, r = Math.abs(res.best.r), msg;
    if (!res.rep) msg = 'Stream ran out before the series ended.';
    else if (r >= 0.99) msg = 'Close (r = ' + res.best.r.toFixed(5) + ') but only ' + res.rep.hits + '/' + res.rep.n + ' printed values reproduce. Not exact: check the draw type' + (res.spec.dist === 'i' ? ' and the randint bounds' : '') + '.';
    else if (r >= 0.6) msg = 'Best r = ' + res.best.r.toFixed(3) + '. Suggestive, not a lock: real data can correlate this much by chance' + (s.segments && !res.segs ? ', and a trend can hide a match: try detrending.' : '.');
    else msg = 'Best r = ' + res.best.r.toFixed(3) + ' at word ' + res.best.p + '. Nothing there for this generator, seed and draw type.';
    $('readout').className = 'readout';
    $('readout').textContent = 'no lock · best |r| ' + r.toFixed(4) + ' @ word ' + res.best.p;
    var R = $('result'); R.hidden = false; R.className = 'result miss';
    R.innerHTML = '<h4>No lock</h4><div>' + esc(msg) + '</div>' + (S.locks[res.key] ? '<div class="muted" style="margin-top:6px">Your earlier lock on this series still stands.</div>' : '');
  }

  // number of draws (of the locked type) that precede word p, so the recipe can say "discard k draws"
  function drawsBefore(spec, W) {
    var paired = spec.dist === 'n' && (spec.gen === 'numpy' || spec.gen === 'python');
    var o = { lo: spec.lo, hi: spec.hi };
    for (var m = 0; m <= 4000; m += paired ? 2 : 1) {
      var pos = m === 0 ? 0 : E.wordsUsed(spec.gen, spec.dist, W, 0, m, o);
      if (pos === spec.p) return m + (spec.skip || 0);
      if (pos > spec.p) return -1;
    }
    return -1;
  }
  function trimNum(v, d) { return String(+v.toFixed(d)); }
  function recipe(res, s) {
    var sp = res.spec, g = RNG.GENS[sp.gen], n = s.values.length, rep = res.rep;
    var k = drawsBefore(sp, res.W), lines = [];
    function call(m) {
      if (sp.dist === 'i') return 'np.random.randint(' + sp.lo + ', ' + sp.hi + ', ' + m + ')';
      return g.code[sp.dist].replace('%n', m);
    }
    var head = { numpy: 'import numpy as np', python: 'import random', r: null, matlab: null }[sp.gen];
    if (head) lines.push(head);
    lines.push(g.code.seed.replace('%s', sp.gen === 'matlab' && sp.seed === 5489 ? '0  % = rng default' : sp.seed));
    var cm = sp.gen === 'r' ? '# ' : sp.gen === 'matlab' ? '% ' : '# ';
    if (k > 0) {
      if (sp.gen === 'python') lines.push((sp.dist === 'n' ? 'for _ in range(' + k + '): random.gauss(0, 1)' : 'for _ in range(' + k + '): random.random()') + '   ' + cm + 'discard ' + k + ' draws');
      else lines.push(call(k) + (sp.gen === 'matlab' ? ';' : '') + '   ' + cm + 'discard the first ' + k + ' draws');
    } else if (k < 0) lines.push(cm + 'series starts at 32-bit word ' + sp.p + (sp.skip ? ' (+ cached partner)' : '') + ': earlier draws of a different type');
    var lhs = sp.gen === 'r' ? 'x <- ' : 'x = ', expr;
    if (sp.dist === 'i') expr = call(n);
    else if (rep.nice) expr = trimNum(rep.nice.a, rep.nice.da) + (rep.nice.s < 0 ? ' - ' : ' + ') + trimNum(Math.abs(rep.nice.s), rep.nice.ds) + '*' + call(n);
    else if (res.segs) expr = 'trend + ' + rep.scale.toFixed(3) + '*' + call(n) + (sp.gen === 'matlab' ? ';  % trend: one line per segment' : '   # trend: one line per segment');
    else expr = rep.offset.toFixed(4) + ' + ' + rep.scale.toFixed(4) + '*' + call(n);
    if (sp.gen === 'python' && sp.dist !== 'i') {
      var a = rep.nice ? trimNum(rep.nice.a, rep.nice.da) : rep.offset.toFixed(4), sc = rep.nice ? trimNum(rep.nice.s, rep.nice.ds) : rep.scale.toFixed(4);
      expr = '[' + a + ' + ' + sc + '*' + (sp.dist === 'n' ? 'random.gauss(0, 1)' : 'random.random()') + ' for _ in range(' + n + ')]';
    }
    lines.push(lhs + expr + (sp.gen === 'matlab' && !res.segs ? ';' : ''));
    return lines.join('\n');
  }
  function evidenceOf(res, s) {
    var trials = (SCOPE_POS + 1) * 2 * Math.max(1, res.sweeps ? RNG.sweepSeeds().length * 8 : 1);
    return E.evidenceLog10(s.values, s.dec, res.rep.hits, trials);
  }
  function tickerHTML(res, s) {
    var rows = [], m = Math.min(5, s.values.length);
    for (var i = 0; i < m; i++) {
      var p = fmt(s.values[i], s.dec), r = res.rep.yhat[i].toFixed(s.dec + 5), same = 0;
      while (same < p.length && p[same] === r[same]) same++;
      var rr = '<span class="m">' + esc(r.slice(0, same)) + '</span><span class="x">' + esc(r.slice(same)) + '</span>';
      rows.push('printed ' + esc(p.padStart(10, ' ')).replace(/ /g, '&nbsp;') + ' &nbsp; replay ' + rr);
    }
    return rows.join('<br>');
  }
  function showResult(res, quiet) {
    if (!res.locked) { showMiss(res); drawScope(res.rs, res.rs.length, res.best, false); return; }
    var s = seriesByKey(res.key).s, ev = evidenceOf(res, s), R = $('result');
    R.hidden = false; R.className = 'result' + (quiet ? '' : ' flash');
    R.innerHTML = '<h4>🔒 Locked: ' + res.rep.hits + '/' + res.rep.n + ' printed values reproduced</h4>' +
      '<div class="ticker">' + tickerHTML(res, s) + '</div>' +
      '<pre>' + esc(recipe(res, s)) + '</pre>' +
      '<div class="label">Chance of coincidence (after every hypothesis you tried)</div><div class="meter"><i id="meterBar"></i></div>' +
      '<div style="font-family:var(--mono);font-size:13px">≈ 10<sup>' + Math.round(ev) + '</sup></div>' +
      '<div class="muted" style="font-size:13px;margin-top:6px">This proves where the numbers came from. Whether that is misconduct depends on what the paper says they are.</div>';
    requestAnimationFrame(function () { var b = $('meterBar'); if (b) b.style.width = Math.min(100, -ev) + '%'; });
    $('readout').className = 'readout lock';
    $('readout').textContent = 'LOCK · r = ' + res.rep.r.toFixed(6) + ' at word ' + res.spec.p + (res.spec.skip ? ' (cached partner)' : '') + ' · ' + RNG.GENS[res.spec.gen].label + ' seed ' + res.spec.seed;
    drawScope(res.rs, res.rs.length, res.best, true);
    // replay rings land on the figure one by one
    S.anim = { key: res.key, t0: performance.now(), n: s.values.length };
    if (quiet || REDUCED) S.anim.done = true;
    animateRings();
  }
  function animateRings() {
    if (!S || !S.anim) return;
    drawFigure();
    if (S.anim.done) return;
    var shown = Math.floor((performance.now() - S.anim.t0) / 35);
    if (shown > (S.anim.lastShown || 0)) { SFX.ring(shown % 20); S.anim.lastShown = shown; }
    if (shown >= S.anim.n) { S.anim.done = true; drawFigure(); return; }
    requestAnimationFrame(animateRings);
  }

  // ---------------- seed sweep ----------------
  function runSweep() {
    if (S.busy) return;
    if (S.credits <= 0) { toast('No compute credits left on this case.'); SFX.miss(); return; }
    var x = seriesByKey(S.key), s = x.s, dist = S.rig.dist;
    if (dist === 'i' && (s.dec > 0 || !(S.rig.hi > S.rig.lo))) { toast(s.dec > 0 ? 'This column has decimals; randint only makes integers.' : 'randint needs high > low.'); return; }
    var gens = RNG.GEN_ORDER.filter(function (g) { return !(dist === 'n' && g === 'matlab') && !(dist === 'i' && g !== 'numpy'); });
    var seeds = RNG.sweepSeeds(), segs = S.rig.detrend && s.segments ? s.segments : null;
    var T = E.prepare(s.values, segs), opt = { lo: S.rig.lo, hi: S.rig.hi };
    var grid = gens.map(function () { return new Float32Array(seeds.length); });
    var hits = [], idx = 0, total = seeds.length * gens.length;
    S.credits--; S.sweeps++; S.busy = true; renderRig();
    $('sweepBox').hidden = false; $('sweepList').innerHTML = '<span class="muted">sweeping ' + DLABEL[dist] + ' · ' + seeds.length + ' seeds × ' + gens.length + ' generator' + (gens.length > 1 ? 's' : '') + ' · first ' + SWEEP_POS + ' words…</span>';
    var lastTick = 0, caseRef = S.c;
    function slice() {
      if (!S || S.c !== caseRef || !S.busy) return;
      var t0 = performance.now();
      while (idx < total && performance.now() - t0 < 14) {
        var si = Math.floor(idx / gens.length), gi = idx % gens.length;
        var b = E.sweepOne(T, gens[gi], seeds[si], dist, SWEEP_POS, opt);
        grid[gi][si] = Math.abs(b.r);
        hits.push({ gen: gens[gi], seed: seeds[si], r: Math.abs(b.r), p: b.p });
        idx++;
      }
      drawSweep(gens, seeds, grid, Math.floor(idx / gens.length));
      var now = performance.now();
      if (now - lastTick > 60) { SFX.tick(0.2 + 0.6 * idx / total); lastTick = now; }
      if (idx < total) setTimeout(slice, 0);
      else {
        S.busy = false; renderRig();
        hits.sort(function (a, b) { return b.r - a.r; });
        S.sweepRes[S.key] = hits.slice(0, 6);
        var L = $('sweepList'); L.innerHTML = '';
        var top = hits.slice(0, 6);
        if (top[0].r >= 0.999) SFX.good(); else SFX.miss();
        L.appendChild(el('span', 'muted', top[0].r >= 0.999 ? 'Candidates (tap to load and scope):' : 'No seed reaches r ≥ 0.999. Best candidates:'));
        top.forEach(function (h) {
          var b = el('button', h.r >= 0.999 ? 'lockhit' : '', esc(RNG.GENS[h.gen].label.split(' ')[0]) + ' ' + h.seed + ' · ' + h.r.toFixed(4));
          b.addEventListener('click', function () { S.rig.gen = h.gen; S.rig.seed = h.seed; renderRig(); runScope(); });
          L.appendChild(b);
        });
        coach();
      }
    }
    slice();
  }
  function drawSweep(gens, seeds, grid, upto) {
    var k = setupCanvas($('sweep')), x = k.x, x0 = 52, W = k.w - x0 - 4, rowH = Math.min(24, (k.h - 18) / gens.length);
    x.fillStyle = '#0b0d10'; x.fillRect(0, 0, k.w, k.h);
    x.font = '10px ' + getComputedStyle(document.body).getPropertyValue('--mono');
    var cols = Math.max(1, Math.floor(W));
    for (var g = 0; g < gens.length; g++) {
      x.fillStyle = '#7d8696'; x.fillText(RNG.GENS[gens[g]].label.split(' ')[0], 2, 4 + g * rowH + rowH * 0.65);
      for (var c = 0; c < cols; c++) {
        var a = Math.floor(c * seeds.length / cols), b = Math.max(a + 1, Math.floor((c + 1) * seeds.length / cols)), m = 0;
        if (a >= upto) break;
        for (var i = a; i < b && i < upto; i++) m = Math.max(m, grid[g][i]);
        var z = Math.min(1, -Math.log10(Math.max(1e-7, 1 - m)) / 5);
        x.fillStyle = m >= 0.999 ? '#f2b33d' : 'rgb(' + Math.round(20 + 60 * z) + ',' + Math.round(40 + 150 * z) + ',' + Math.round(50 + 60 * z) + ')';
        x.fillRect(x0 + c, 4 + g * rowH, 1, rowH - 3);
      }
    }
    x.fillStyle = '#4c6b58';
    x.fillText('seed 0', x0, k.h - 3);
    var t = '1000 | usual suspects', tw = x.measureText(t).width;
    x.fillText(t, x0 + W * 1001 / seeds.length - tw / 2, k.h - 3);
  }

  // ---------------- figure ----------------
  var hitPts = [];
  function niceTicks(lo, hi, n) {
    var span = hi - lo || 1, step = Math.pow(10, Math.floor(Math.log10(span / n))), err = span / n / step;
    if (err >= 7.5) step *= 10; else if (err >= 3.5) step *= 5; else if (err >= 1.5) step *= 2;
    var t = [], v = Math.ceil(lo / step) * step;
    for (; v <= hi + 1e-9; v += step) t.push(+v.toFixed(10));
    return { t: t, step: step };
  }
  function pseudoJitter(key, n) { var L = new CD.Lab(key.charCodeAt(0) * 131 + n), a = []; for (var i = 0; i < n; i++) a.push(-0.2 + 0.4 * L.u()); return a; }
  function drawFigure() {
    var f = S.c.figures[S.fi], cv = $('fig'), tw = $('tableWrap');
    $('figCaption').innerHTML = '<b>' + esc(f.id) + '</b> ' + esc(f.caption);
    if (f.kind === 'table') { cv.hidden = true; tw.hidden = false; drawTable(f); return; }
    cv.hidden = false; tw.hidden = true;
    var k = setupCanvas(cv), x = k.x, W = k.w, H = k.h;
    var mono = getComputedStyle(document.body).getPropertyValue('--mono');
    x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
    var L = 58, R = 12, Tp = 14, B = 40, pw = W - L - R, ph = H - Tp - B;
    var data = f.series.filter(function (s) { return !s.isJitter; });
    var lo = Infinity, hi = -Infinity;
    data.forEach(function (s) { s.values.forEach(function (v) { lo = Math.min(lo, v); hi = Math.max(hi, v); }); });
    var pad = (hi - lo) * 0.08 || 1; lo -= pad; hi += pad;
    var yt = niceTicks(lo, hi, 5);
    function Y(v) { return Tp + ph - (v - lo) / (hi - lo) * ph; }
    // axes + ticks
    x.strokeStyle = '#222'; x.lineWidth = 1; x.beginPath(); x.moveTo(L + 0.5, Tp); x.lineTo(L + 0.5, Tp + ph + 0.5); x.lineTo(L + pw, Tp + ph + 0.5); x.stroke();
    x.fillStyle = '#222'; x.font = '11px system-ui, sans-serif'; x.textAlign = 'right';
    yt.t.forEach(function (v) { var y = Y(v); if (y < Tp - 1 || y > Tp + ph + 1) return; x.fillRect(L - 4, Math.round(y), 4, 1); x.fillText(String(+v.toFixed(6)), L - 6, y + 4); });
    x.save(); x.translate(13, Tp + ph / 2); x.rotate(-Math.PI / 2); x.textAlign = 'center'; x.fillText(f.ylabel || '', 0, 0); x.restore();
    hitPts = [];
    var sel = S.key, anim = S.anim && S.anim.key ? S.anim : null, res = S.res[sel], showRings = res && res.locked && anim && anim.key === sel;
    var ringN = showRings ? (anim.done ? Infinity : Math.floor((performance.now() - anim.t0) / 35)) : 0;
    var selCol = '#1f4e9a', dimCol = '#9fb0c8';
    function dot(px, py, on) { x.beginPath(); x.arc(px, py, on ? 3.6 : 3, 0, Math.PI * 2); x.fillStyle = on ? selCol : dimCol; x.fill(); }
    function ring(px, py) { x.beginPath(); x.arc(px, py, 6.5, 0, Math.PI * 2); x.strokeStyle = '#e39a12'; x.lineWidth = 1.8; x.stroke(); }

    if (f.kind === 'scatter' || f.kind === 'line') {
      var xs0 = data[0].xs || data[0].values.map(function (_, i) { return i * (f.dt || 1); });
      var xlo = Math.min.apply(null, xs0), xhi = Math.max.apply(null, xs0); var xp = (xhi - xlo) * 0.03 || 1; xlo -= xp; xhi += xp;
      var X = function (v) { return L + (v - xlo) / (xhi - xlo) * pw; };
      var xt = niceTicks(xlo, xhi, 6); x.textAlign = 'center';
      xt.t.forEach(function (v) { var px = X(v); if (px < L || px > L + pw) return; x.fillRect(Math.round(px), Tp + ph, 1, 4); x.fillText(String(+v.toFixed(4)), px, Tp + ph + 16); });
      x.fillText(f.xlabel || '', L + pw / 2, H - 6);
      (f.marks || []).forEach(function (m) {
        var px = X(m.at * (f.dt || 1)); x.setLineDash([4, 4]); x.strokeStyle = '#999'; x.beginPath(); x.moveTo(px, Tp); x.lineTo(px, Tp + ph); x.stroke(); x.setLineDash([]);
        x.fillStyle = '#777'; x.textAlign = 'left'; x.fillText(m.label, px + 3, Tp + 10); x.textAlign = 'center';
      });
      data.forEach(function (s) {
        var on = s.key === sel, xs = s.xs || s.values.map(function (_, i) { return i * (f.dt || 1); });
        if (f.kind === 'line') {
          x.strokeStyle = on ? selCol : dimCol; x.lineWidth = 1.3; x.beginPath();
          s.values.forEach(function (v, i) { var px = X(xs[i]), py = Y(v); if (i) x.lineTo(px, py); else x.moveTo(px, py); }); x.stroke();
        }
        s.values.forEach(function (v, i) {
          var px = X(xs[i]), py = Y(v);
          if (f.kind === 'scatter') dot(px, py, on); else if (on) { x.fillStyle = selCol; x.fillRect(px - 1.5, py - 1.5, 3, 3); }
          hitPts.push({ x: px, y: py, key: s.key });
          if (on && showRings && i < ringN) ring(px, Y(res.rep.yhat[i]));
        });
      });
    } else if (f.kind === 'strip') {
      var G = f.groups.length, slot = pw / G;
      x.textAlign = 'center';
      f.groups.forEach(function (g, gi) { x.fillStyle = '#222'; x.fillText(g, L + slot * (gi + 0.5), Tp + ph + 18); });
      var jit = f.jitterKey ? f.series.filter(function (s) { return s.key === f.jitterKey; })[0] : null, jUsed = 0;
      var jSel = jit && jit.key === sel, jRes = jSel && showRings ? res : null;
      data.forEach(function (s) {
        var on = s.key === sel || jSel, cx = L + slot * ((s.group || 0) + 0.5);
        var js = jit ? jit.values.slice(jUsed, jUsed + s.values.length) : pseudoJitter(s.key, s.values.length);
        var jStart = jUsed; if (jit) jUsed += s.values.length;
        // mean ± SD bar
        var m = 0, v2 = 0; s.values.forEach(function (v) { m += v / s.values.length; });
        s.values.forEach(function (v) { v2 += (v - m) * (v - m) / (s.values.length - 1); });
        var sd = Math.sqrt(v2), bw = slot * 0.32;
        x.strokeStyle = '#333'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(cx - bw, Y(m)); x.lineTo(cx + bw, Y(m));
        x.moveTo(cx, Y(m - sd)); x.lineTo(cx, Y(m + sd)); x.moveTo(cx - bw / 3, Y(m - sd)); x.lineTo(cx + bw / 3, Y(m - sd)); x.moveTo(cx - bw / 3, Y(m + sd)); x.lineTo(cx + bw / 3, Y(m + sd)); x.stroke();
        s.values.forEach(function (v, i) {
          var px = cx + js[i] * slot, py = Y(v);
          dot(px, py, on && (s.key === sel || jSel));
          hitPts.push({ x: px, y: py, key: s.key });
          if (s.key === sel && showRings && i < ringN) ring(px, Y(res.rep.yhat[i]));
          if (jRes && jStart + i < ringN) ring(cx + jRes.rep.yhat[jStart + i] * slot, py);
        });
      });
    }
  }
  function drawTable(f) {
    var tw = $('tableWrap'), res = S.res[S.key], n = f.series[0].values.length, h = '<table><thead><tr><th>Study</th>';
    f.series.forEach(function (s) { h += '<th><button data-k="' + s.key + '" class="' + (s.key === S.key ? 'on' : '') + '">' + esc(s.label) + (S.locks[s.key] ? ' 🔒' : '') + '</button></th>'; });
    h += '</tr></thead><tbody>';
    var ringN = S.anim && S.anim.key === S.key ? (S.anim.done ? Infinity : Math.floor((performance.now() - S.anim.t0) / 35)) : 0;
    for (var i = 0; i < n; i++) {
      h += '<tr><td>' + esc(f.rowLabel ? f.rowLabel(i) : String(i + 1)) + '</td>';
      f.series.forEach(function (s) {
        var cls = s.key === S.key ? (res && res.locked && i < ringN ? 'hit' : 'sel') : '';
        h += '<td class="' + cls + '">' + fmt(s.values[i], s.dec) + '</td>';
      });
      h += '</tr>';
    }
    tw.innerHTML = h + '</tbody></table>';
    tw.querySelectorAll('th button').forEach(function (b) { b.addEventListener('click', function () { selectSeries(b.getAttribute('data-k')); }); });
  }
  $('fig').addEventListener('pointerdown', function (e) {
    var r = e.target.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top, best = null, bd = 22 * 22;
    hitPts.forEach(function (p) { var d = (p.x - px) * (p.x - px) + (p.y - py) * (p.y - py); if (d < bd) { bd = d; best = p; } });
    if (best && best.key !== S.key) selectSeries(best.key);
  });
  var rT = 0;
  window.addEventListener('resize', function () { clearTimeout(rT); rT = setTimeout(function () { if (S && $('desk').classList.contains('active')) { drawFigure(); var r = S.res[S.key]; if (r) drawScope(r.rs, r.rs.length, r.best, r.locked); else clearScope(); } }, 120); });

  // ---------------- verdicts ----------------
  function renderVerdicts() {
    var V = $('verdictList'); V.innerHTML = '';
    allSeries(S.c).forEach(function (x) {
      var s = x.s, row = el('div', 'vrow'), locked = !!S.locks[s.key];
      row.appendChild(el('div', 'vname', esc(x.f.id) + ' · ' + esc(s.label) + (locked ? '<span class="lockbadge">🔒 ' + esc(RNG.GENS[S.locks[s.key].gen].label.split(' ')[0]) + ' ' + S.locks[s.key].seed + '</span>' : '')));
      var bs = el('div', 'vbtns');
      ['fab', 'ok', 'none'].forEach(function (v) {
        var b = el('button', v + (S.verdicts[s.key] === v ? ' on' : ''), VLABEL[v]);
        if (v !== 'none' && !locked) { b.disabled = true; b.title = 'Lock a replay first'; }
        b.addEventListener('click', function () { SFX.stamp(); S.verdicts[s.key] = v; renderVerdicts(); coach(); });
        bs.appendChild(b);
      });
      row.appendChild(bs);
      V.appendChild(row);
    });
    var all = allSeries(S.c).every(function (x) { return S.verdicts[x.s.key]; });
    $('btnFile').disabled = !all;
    $('btnFile').textContent = all ? 'File report' : 'File report (' + Object.keys(S.verdicts).length + '/' + allSeries(S.c).length + ' verdicts)';
  }
  $('btnFile').addEventListener('click', fileReport);

  // ---------------- tutorial coach ----------------
  function coach() {
    var C = $('coach');
    if (!S || !S.c.tutorial) { C.hidden = true; return; }
    var lock = S.locks.len, msg;
    if (!lock) {
      if (S.rig.gen !== 'numpy' || S.rig.seed !== 42 || S.rig.dist !== 'u') msg = 'Step 1. The methods say Python with seeds fixed at 42. Set the rig to <b>NumPy</b>, seed <b>42</b>, draw type <b>Uniform</b>.';
      else msg = 'Step 2. Press <b>Scope ▸</b>. It correlates the 30 dots with the stream at every word offset.';
    } else if (!S.verdicts.len) msg = 'Step 3. A spike to r = 1.000000 and all 30 printed values reproduced: the "neurite lengths" are <code>20 + 30*np.random.rand(30)</code>. The paper calls them measurements, so the verdict is <b>Undisclosed RNG</b>.';
    else if (S.verdicts.len !== 'fab') msg = 'Hmm. The paper presents these as measured neurite lengths, and they are generator output. Is that innocent?';
    else msg = 'Step 4. <b>File report</b>. Later cases have no seed in the methods, trends, jitter and disclosed simulations. Accuse carefully.';
    C.hidden = false; C.innerHTML = msg;
  }

  // ---------------- report + debrief ----------------
  function fileReport() {
    var c = S.c, rows = [], score = 0, falseAcc = 0, correct = 0, nS = 0;
    allSeries(c).forEach(function (x) {
      var s = x.s, t = s.truth, v = S.verdicts[s.key], pts = 0, note;
      nS++;
      if (t.v === v) { pts = 100; correct++; note = 'Correct.'; }
      else if (v === 'fab') { pts = -150; falseAcc++; note = 'False accusation.'; }
      else if (t.v === 'fab') { pts = -50; note = 'Missed fabrication.'; }
      else { pts = 0; note = 'Not quite: no harm done.'; }
      var truth;
      if (t.v === 'fab') truth = 'Fabricated: ' + RNG.GENS[t.gen].code.seed.replace('%s', t.seed) + ' ' + (t.dist === 'i' ? 'randint(' + t.lo + ', ' + t.hi + ')' : DLABEL[t.dist]) + (t.segments ? ' on top of a hand-drawn piecewise trend' : '') + ', presented as measurements.';
      else if (t.v === 'ok') truth = 'Generator output, but legitimate: ' + (t.why || 'disclosed.');
      else truth = 'Real measurements (no generator in the sweep reproduces them).';
      score += pts;
      rows.push({ x: x, v: v, pts: pts, note: note, truth: truth });
    });
    var bonus = S.credits * 20; score += bonus;
    var max = nS * 100 + c.budget * 20, ratio = score / max;
    var grade = ratio >= 0.9 ? 'A' : ratio >= 0.7 ? 'B' : ratio >= 0.45 ? 'C' : 'D';
    if (falseAcc && grade < 'C') grade = 'C';
    if (falseAcc) { SFX.thud(); if (!REDUCED) { document.body.classList.remove('shake'); void document.body.offsetWidth; document.body.classList.add('shake'); } }
    else SFX.lock();
    var prev = save.cases[c.id];
    if (c.night) {
      save.nightBest = Math.max(save.nightBest || 0, score);
      if (c.night === save.night) save.night++;
    } else if (!prev || score > prev.score) save.cases[c.id] = { score: score, grade: grade };
    persist();

    var B = $('debriefBody'), h = '<div class="label">' + esc(c.code + ': ' + c.name) + '</div><div class="grade-big">' + grade + '</div>' +
      '<p>' + score + ' / ' + max + ' points · ' + correct + '/' + nS + ' verdicts correct' + (falseAcc ? ' · <span class="v fab">' + falseAcc + ' false accusation' + (falseAcc > 1 ? 's' : '') + '</span>' : '') + ' · credits bonus +' + bonus + '</p>';
    rows.forEach(function (r) {
      h += '<div class="drow"><span class="pts ' + (r.pts > 0 ? 'pos' : r.pts < 0 ? 'neg' : '') + '">' + (r.pts > 0 ? '+' : '') + r.pts + '</span><b>' + esc(r.x.f.id + ' · ' + r.x.s.label) + '</b><br>' +
        'You: <span class="v ' + r.v + '">' + VLABEL[r.v] + '</span> · Truth: <span class="v ' + r.x.s.truth.v + '">' + VLABEL[r.x.s.truth.v] + '</span> · ' + esc(r.note) + '<br><span class="muted">' + esc(r.truth) + '</span></div>';
    });
    var comment = pubpeer(rows);
    if (comment) {
      h += '<h3>Your PubPeer comment</h3><textarea id="pp" readonly>' + esc(comment) + '</textarea><div class="row"><button id="btnCopy">Copy comment</button></div>';
    } else h += '<p class="muted">No accusations filed, so no PubPeer comment this time.</p>';
    var idx = CD.CASES.indexOf(c), next = c.night ? 'Next night' : idx < CD.CASES.length - 1 ? 'Next case: ' + CD.CASES[idx + 1].name : 'Night shift';
    h += '<div class="row"><button class="big primary" id="btnNext">' + esc(next) + '</button><button class="big" id="btnRetry">Retry this case</button><button class="big" data-go2="cases">Case files</button></div>';
    B.innerHTML = h;
    show('debrief');
    var cp = $('btnCopy');
    if (cp) cp.addEventListener('click', function () {
      var ta = $('pp'), txt = ta.value;
      function done() { toast('Comment copied.'); SFX.click(); }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, function () { ta.select(); document.execCommand('copy'); done(); });
      else { ta.select(); document.execCommand('copy'); done(); }
    });
    $('btnNext').addEventListener('click', function () {
      SFX.click();
      if (c.night) openCase(CD.nightCase(save.night));
      else if (idx < CD.CASES.length - 1) openCase(CD.CASES[idx + 1]);
      else openCase(CD.nightCase(save.night));
    });
    $('btnRetry').addEventListener('click', function () { SFX.click(); openCase(c.night ? CD.nightCase(c.night) : c); });
    B.querySelectorAll('[data-go2]').forEach(function (b) { b.addEventListener('click', function () { SFX.click(); show('cases'); }); });
  }
  function pubpeer(rows) {
    var parts = [];
    rows.forEach(function (r) {
      if (r.v !== 'fab' || !S.res[r.x.s.key] || !S.res[r.x.s.key].locked) return;
      var res = S.res[r.x.s.key], s = r.x.s;
      parts.push(r.x.f.id + ', "' + s.label + '" (n = ' + s.values.length + '): every value is reproduced to all ' + s.dec + ' printed decimal' + (s.dec === 1 ? '' : 's') + ' (' + res.rep.hits + '/' + res.rep.n + ') by\n\n' +
        recipe(res, s).split('\n').map(function (l) { return '    ' + l; }).join('\n') + '\n\nEstimated chance of coincidence: about 1e' + Math.round(evidenceOf(res, s)) + '.');
    });
    if (!parts.length) return '';
    var c = S.c;
    var cleared = rows.filter(function (r) { return r.v === 'ok'; }).map(function (r) { return r.x.f.id + ' "' + r.x.s.label + '"'; });
    return 'Re: ' + c.paper + ' (' + c.journal + ', ' + c.year + ')\n\n' + parts.join('\n\n') +
      (cleared.length ? '\n\nFor fairness: ' + cleared.join(', ') + ' also match a seeded generator, but this is disclosed / plot jitter and not a concern.' : '') +
      '\n\nThe paper presents these values as measurements. Could the authors share the raw data and analysis code?';
  }

  // ---------------- in-page self-test (?selftest): plays every case through the real UI ----------------
  function selftest() {
    REDUCED = true;
    var out = el('pre', '', ''); out.id = 'selftest'; out.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:99;background:#000;color:#0f0;font:11px monospace;max-height:50vh;overflow:auto;margin:0';
    document.body.appendChild(out);
    var log = [], fails = 0;
    function say(ok, m) { log.push((ok ? 'ok   ' : 'FAIL ') + m); if (!ok) fails++; out.textContent = log.join('\n'); }
    function wait(cond, cb, t) { t = t || 0; if (cond() || t > 3000) cb(); else setTimeout(function () { wait(cond, cb, t + 1); }, 10); }
    var list = CD.CASES.slice(); list.push(CD.nightCase(1), CD.nightCase(3));
    var ci = 0;
    function nextCase() {
      if (ci >= list.length) return finish();
      var c = list[ci++]; openCase(c);
      var ser = allSeries(c), si = 0;
      function nextSeries() {
        if (si >= ser.length) {
          say(!$('btnFile').disabled, c.code + ': file button enabled');
          fileReport();
          var g = $('debriefBody').querySelector('.grade-big').textContent;
          say(g === 'A', c.code + ': grade ' + g + ' with all-correct verdicts');
          say(!!$('pp') === ser.some(function (x) { return x.s.truth.v === 'fab'; }), c.code + ': PubPeer comment ' + (!!$('pp')));
          return setTimeout(nextCase, 0);
        }
        var x = ser[si++], t = x.s.truth;
        selectSeries(x.s.key, true);
        if (t.v === 'none') {
          // a wrong guess must not lock
          S.rig.gen = 'numpy'; S.rig.seed = 42; S.rig.dist = 'n'; renderRig(); runScope();
          return wait(function () { return !S.busy; }, function () {
            say(!S.locks[x.s.key], c.code + ' ' + x.s.label + ': real data does not lock (best r ' + (S.lastMiss || S.res[x.s.key] || { best: { r: 0 } }).best.r.toFixed(3) + ')');
            S.verdicts[x.s.key] = 'none'; renderVerdicts(); nextSeries();
          });
        }
        S.rig.gen = t.gen; S.rig.seed = t.seed; S.rig.dist = t.dist;
        if (t.lo != null) { S.rig.lo = t.lo; S.rig.hi = t.hi; }
        S.rig.detrend = !!t.segments; renderRig(); runScope();
        wait(function () { return !S.busy; }, function () {
          var r = S.res[x.s.key];
          say(!!S.locks[x.s.key], c.code + ' ' + x.s.label + ': lock ' + (r ? r.rep.hits + '/' + r.rep.n + ' r=' + r.best.r.toFixed(6) : 'none') + (r && r.locked ? ' recipe: ' + recipe(r, x.s).split('\n').pop() : ' busy=' + S.busy + ' key=' + S.key + ' res=' + Object.keys(S.res) + ' rig=' + JSON.stringify(S.rig)));
          S.verdicts[x.s.key] = t.v; renderVerdicts(); nextSeries();
        });
      }
      nextSeries();
    }
    function finish() {
      // sweep on case 2 control finds seed 1234
      openCase(CD.CASES[1]); selectSeries('ctrl', true); S.rig.dist = 'n'; renderRig();
      var t0 = performance.now(); runSweep();
      wait(function () { return !S.busy; }, function () {
        var top = S.sweepRes.ctrl || [];
        say(top.length && top[0].r >= 0.999 && top.some(function (h) { return h.seed === 1234 && h.gen === 'numpy'; }), 'sweep finds numpy 1234 (' + Math.round(performance.now() - t0) + ' ms, top ' + (top[0] ? top[0].gen + ' ' + top[0].seed : '-') + ')');
        say(S.credits === 1, 'sweep cost 1 credit');
        // false accusation path: case 4 jitter accused
        openCase(CD.CASES[3]); selectSeries('jit', true); S.rig.gen = 'numpy'; S.rig.seed = 0; S.rig.dist = 'u'; renderRig(); runScope();
        wait(function () { return !S.busy; }, function () {
          S.verdicts.wt = 'none'; S.verdicts.ko = 'none'; S.verdicts.jit = 'fab'; renderVerdicts(); fileReport();
          var g = $('debriefBody').querySelector('.grade-big').textContent;
          say((g === 'C' || g === 'D') && /false accusation/.test($('debriefBody').textContent), 'false accusation caps grade at C (got ' + g + ')');
          say(document.documentElement.scrollWidth <= window.innerWidth + 1, 'no horizontal overflow at ' + window.innerWidth + 'px');
          localStorage.removeItem(SAVE_KEY);
          say(true, 'DONE ' + (fails ? fails + ' FAILED' : 'ALL PASSED'));
          document.title = 'SELFTEST ' + (fails ? 'FAIL' : 'PASS');
        });
      }, -3000);
    }
    nextCase();
  }

  // ---------------- boot ----------------
  var q = new URLSearchParams(location.search);
  if (q.has('demo')) {
    // screenshot/demo mode: open a case and run a scope that locks
    var di = Math.max(0, Math.min(CD.CASES.length - 1, (parseInt(q.get('demo'), 10) || 1) - 1));
    REDUCED = true;
    openCase(CD.CASES[di]);
    var c0 = CD.CASES[di], s0 = null;
    c0.figures.forEach(function (f, fi) { f.series.forEach(function (s) { if (!s0 && s.truth.v === 'fab') { s0 = s; S.fi = fi; } }); });
    if (s0) {
      selectSeries(s0.key, true);
      S.rig.gen = s0.truth.gen; S.rig.seed = s0.truth.seed; S.rig.dist = s0.truth.dist;
      if (s0.truth.lo != null) { S.rig.lo = s0.truth.lo; S.rig.hi = s0.truth.hi; }
      if (s0.truth.segments) { S.rig.detrend = true; $('detrend').checked = true; }
      renderRig(); runScope();
    }
  } else if (q.has('selftest')) {
    selftest();
  } else if (q.has('case')) {
    var ci = parseInt(q.get('case'), 10) || 1;
    openCase(ci > 6 ? CD.nightCase(ci - 6) : CD.CASES[ci - 1]);
  } else show('title');
})();
