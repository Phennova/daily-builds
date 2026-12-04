/* 27 for 1 - game logic. Depends on coder.js, model.js, corpus.js, texts.js. */
(function () {
  'use strict';
  var N = 27, TOTAL = Coder.TOTAL, UNI = Math.log2(27);
  var $ = function (id) { return document.getElementById(id); };
  var Q = new URLSearchParams(location.search);
  var reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var KEYROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
  var G = null;              // current round
  var base = null;           // trained Markov model (never mutated during a round)
  var save = { stars: {}, best: null, mute: false };
  try { var raw = JSON.parse(localStorage.getItem('f27') || 'null'); if (raw) save = Object.assign(save, raw); } catch (e) {}
  function persist() { try { localStorage.setItem('f27', JSON.stringify(save)); } catch (e) {} }

  /* ---------- audio ---------- */
  var ac = null;
  function actx() {
    if (save.mute) return null;
    if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  }
  function tone(freq, dur, type, vol, when, slideTo) {
    var a = actx(); if (!a) return;
    var t = a.currentTime + (when || 0), o = a.createOscillator(), g = a.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.1, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  function sndChip() { tone(1500 + Math.random() * 300, 0.04, 'square', 0.03); }
  function sndWin(mult) {
    var n = Math.max(0, Math.min(5, Math.round(Math.log2(Math.max(1, mult)))));
    var f = 440 * Math.pow(2, n / 5);
    tone(f, 0.18, 'triangle', 0.12); tone(f * 1.5, 0.3, 'triangle', 0.09, 0.07);
    if (mult > 10) tone(f * 2, 0.4, 'sine', 0.08, 0.14);
  }
  function sndLose(mult) { tone(mult < 0.1 ? 130 : 190, 0.25, 'sawtooth', 0.07, 0, 70); }
  function sndFinish() { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, 0.25, 'triangle', 0.09, i * 0.09); }); }
  function setMute(m) { save.mute = m; $('btnMute').textContent = m ? 'Sound off' : 'Sound on'; $('btnMute').setAttribute('aria-pressed', String(m)); persist(); }

  /* ---------- helpers ---------- */
  function fmtCap(l2) {   // capital from log2
    var v = Math.pow(2, l2);
    if (v >= 1e6 || v < 1e-3) { var e = Math.floor(l2 * Math.LOG10E * Math.LN2); var m = Math.pow(10, l2 * Math.LOG10E * Math.LN2 - e); return 'x' + m.toFixed(1) + 'e' + e; }
    return 'x' + (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2));
  }
  function ch(s) { return s === 26 ? 'space' : String.fromCharCode(97 + s); }
  function chq(s) { return s === 26 ? '[space]' : String.fromCharCode(97 + s); }
  function show(id) { ['title', 'play', 'result'].forEach(function (x) { $(x).hidden = x !== id; }); window.scrollTo(0, 0); }
  function stars(n) { return '\u2605\u2605\u2605'.slice(0, n) + '\u2606\u2606\u2606'.slice(0, 3 - n); }

  /* ---------- betting distribution ---------- */
  function weights() {     // share of each symbol before the 1% house floor
    var w = new Array(N).fill(0), tot = 0;
    G.chips.forEach(function (c) {
      if (c === 'S') { for (var i = 0; i < N; i++) w[i] += 1 / N; } else w[c] += 1;
      tot++;
    });
    if (!tot) return null;
    return w.map(function (x) { return x / tot; });
  }
  function myDist() {
    var w = weights(), q = new Array(N);
    for (var i = 0; i < N; i++) q[i] = (w ? 0.99 * w[i] : 0) + (w ? 0.01 : 1) / N;
    return Coder.quantize(q);
  }
  function markovDist() {
    var p = G.model.predict(), q = new Array(N);
    for (var i = 0; i < N; i++) q[i] = 0.99 * p[i] + 0.01 / N;
    return Coder.quantize(q);
  }

  /* ---------- screens: title ---------- */
  function buildTitle() {
    var box = $('tableList'); box.innerHTML = '';
    LEVELS.forEach(function (L) {
      var b = document.createElement('button'); b.className = 'tcard';
      var st = L.endless ? (save.best != null ? save.best.toFixed(2) + ' b/c' : '') : stars(save.stars[L.id] || 0);
      b.innerHTML = '<span class="st">' + st + '</span><b>' + L.id + '. ' + L.name + '</b><small>' + L.blurb + '</small>';
      b.addEventListener('click', function () { startLevel(L.id); });
      box.appendChild(b);
    });
  }

  /* ---------- play ---------- */
  function startLevel(id) {
    var L = LEVELS.filter(function (x) { return x.id === id; })[0], text;
    if (L.endless) text = WW_SENTENCES[Math.floor(Math.random() * WW_SENTENCES.length)];
    else if (L.random) { text = ''; for (var i = 0; i < L.random; i++) text += Math.random() < 0.04 ? ' ' : String.fromCharCode(97 + Math.floor(Math.random() * 26)); }
    else text = L.text;
    var model = new PPM.Model(5); model.tabs = base.tabs; // share trained tables, own history
    G = { L: L, text: text, syms: PPM.encodeText(text), i: 0, chips: [], enc: new Coder.Encoder(), dists: [],
          model: model, you: 0, mk: 0, youHist: [0], mkHist: [0], busy: false, done: false, mkBits: 0 };
    $('tableName').textContent = L.id + '. ' + L.name;
    buildTiles(); buildKeys(); refresh(); drawChart();
    $('feedback').innerHTML = L.endless || L.random ? '' : '<span class="m">' + L.blurb + '</span>';
    if (G.L.mode === 'static') $('feedback').innerHTML = '<span class="m">' + L.blurb + ' Hint: BET with no chips is a pure hedge.</span>';
    $('tape').innerHTML = ''; show('play'); sizeCanvases(); drawBar(0, 1, null);
  }
  function buildTiles() {
    var h = '';
    for (var i = 0; i < G.syms.length; i++) h += '<i id="t' + i + '"></i>';
    $('tiles').innerHTML = h; markCur();
  }
  function markCur() {
    var old = document.querySelector('#tiles i.cur'); if (old) old.classList.remove('cur');
    var c = $('t' + G.i); if (c) c.classList.add('cur');
  }
  function buildKeys() {
    var k = $('kbd'); k.innerHTML = '';
    function key(s, cls) {
      var b = document.createElement('button'); b.className = 'key ' + (cls || ''); b.dataset.s = s;
      b.innerHTML = (s === 26 ? 'space' : String.fromCharCode(97 + s)) + '<span class="pc"></span>';
      b.addEventListener('click', function () { addChip(s); }); return b;
    }
    KEYROWS.forEach(function (r) { var d = document.createElement('div'); d.className = 'krow'; r.split('').forEach(function (c) { d.appendChild(key(c.charCodeAt(0) - 97)); }); k.appendChild(d); });
    var d = document.createElement('div'); d.className = 'krow'; d.appendChild(key(26, 'space')); k.appendChild(d);
  }
  function refresh() {
    var w = weights(), counts = new Array(N).fill(0), pcs = w;
    G.chips.forEach(function (c) { if (c !== 'S') counts[c]++; });
    var keys = document.querySelectorAll('.key');
    for (var j = 0; j < keys.length; j++) {
      var s = +keys[j].dataset.s, n = counts[s], b = keys[j].querySelector('.n');
      keys[j].classList.toggle('on', n > 0);
      if (n > 0 && !b) { b = document.createElement('span'); b.className = 'n'; keys[j].appendChild(b); }
      if (n > 0) b.textContent = n; else if (b) b.remove();
      keys[j].querySelector('.pc').textContent = pcs && pcs[s] > 0.005 ? Math.round(pcs[s] * 100) + '%' : '';
    }
    var nS = G.chips.filter(function (c) { return c === 'S'; }).length;
    $('btnBet').disabled = G.busy || G.done;
    $('btnBet').textContent = G.chips.length ? 'BET ' + G.chips.length + (G.chips.length === 1 ? ' CHIP' : ' CHIPS') : 'BET (HEDGE)';
    $('btnClear').disabled = !G.chips.length || G.busy;
    $('btnSpread').textContent = nS ? 'Spread x' + nS : 'Spread';
    $('capital').textContent = fmtCap(G.you);
    $('capBits').textContent = (G.you >= 0 ? '+' : '') + G.you.toFixed(1) + ' bits vs uniform';
    $('capital').style.color = G.you > 0.05 ? 'var(--green)' : G.you < -0.05 ? 'var(--red)' : '';
    $('bpc').textContent = G.i ? (UNI - G.you / G.i).toFixed(2) : '-';
    $('mCap').textContent = fmtCap(G.mk);
    $('mBpc').textContent = G.i ? (UNI - G.mk / G.i).toFixed(2) + ' bits/char' : 'waiting';
    $('progress').textContent = G.i + ' / ' + G.syms.length;
    var tot = G.chips.length;
    $('betinfo').textContent = tot ? '' : 'Tap letters to stack chips. Backspace removes one, Enter bets.';
    if (!G.busy && !G.done) drawBar(0, 1, null);
  }
  function addChip(s) { if (G.busy || G.done) return; G.chips.push(s); sndChip(); refresh(); }

  /* ---------- the coder bar ---------- */
  var barW = 0, barH = 64, dpr = 1;
  function sizeCanvases() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    [['bar', 64], ['chart', 84]].forEach(function (x) {
      var c = $(x[0]), w = c.parentElement.clientWidth; if (!w) return;
      c.width = Math.round(w * dpr); c.height = Math.round(x[1] * dpr); c.style.height = x[1] + 'px';
    });
    barW = $('bar').width; barH = $('bar').height;
  }
  // draw the current interval [0,1) split by f, with the view window [v0,v1] of it; hi = highlighted symbol
  function drawBar(v0, v1, hi, f) {
    if (!G) return;
    var c = $('bar'), x = c.getContext('2d'), W = c.width, H = c.height;
    f = f || myDist();
    x.fillStyle = '#13241d'; x.fillRect(0, 0, W, H);
    var cum = 0, span = v1 - v0, w = weights();
    for (var s = 0; s < N; s++) {
      var a = (cum / TOTAL - v0) / span * W, b = ((cum + f[s]) / TOTAL - v0) / span * W; cum += f[s];
      if (b < 0 || a > W) continue;
      var bet = w && w[s] > 0.001;
      x.fillStyle = hi === s ? '#62d08d' : bet ? 'hsl(' + (40 - Math.min(25, w[s] * 30)) + ',70%,' + (35 + w[s] * 25) + '%)' : (s % 2 ? '#1b3027' : '#203a2f');
      x.fillRect(a, 0, Math.max(0.5, b - a), H);
      x.fillStyle = 'rgba(255,255,255,.12)'; x.fillRect(a, 0, 1, H);
      var bw = b - a;
      if (bw > 11 * dpr) {
        x.fillStyle = hi === s ? '#04210f' : bet ? '#1b1405' : '#8aa396';
        x.font = (bw > 24 * dpr ? 14 : 11) * dpr + 'px ui-monospace,Consolas,monospace'; x.textAlign = 'center'; x.textBaseline = 'middle';
        x.fillText(s === 26 ? '_' : String.fromCharCode(97 + s), (a + b) / 2, H / 2);
      }
    }
  }
  function animateZoom(f, s, done) {
    var cum = 0; for (var i = 0; i < s; i++) cum += f[i];
    var lo = cum / TOTAL, hi = (cum + f[s]) / TOTAL;
    if (reduceMotion) { drawBar(0, 1, s, f); setTimeout(done, 60); return; }
    var t0 = performance.now(), D = 380;
    (function step(now) {
      var k = Math.min(1, (now - t0) / D), e = k * k * (3 - 2 * k);
      drawBar(lo * e, 1 - (1 - hi) * e, s, f);
      if (k < 1) requestAnimationFrame(step); else done();
    })(t0);
  }
  function drawTape() {
    var bits = G.enc.bits, last = bits.slice(-80).join('');
    $('tape').innerHTML = '<span>' + last + (G.enc.pending ? '?'.repeat(Math.min(6, G.enc.pending)) : '') + '</span>';
    return bits.length;
  }
  function drawChart() {
    var c = $('chart'); if (!c.width) return;
    var x = c.getContext('2d'), W = c.width, H = c.height, n = G.syms.length;
    x.fillStyle = '#13241d'; x.fillRect(0, 0, W, H);
    var all = G.youHist.concat(G.mkHist), mn = Math.min(-2, Math.min.apply(null, all)), mx = Math.max(4, Math.max.apply(null, all));
    function Y(v) { return H - 6 * dpr - (v - mn) / (mx - mn) * (H - 12 * dpr); }
    x.strokeStyle = '#35574a'; x.lineWidth = dpr; x.setLineDash([4 * dpr, 4 * dpr]); x.beginPath(); x.moveTo(0, Y(0)); x.lineTo(W, Y(0)); x.stroke(); x.setLineDash([]);
    function line(h, col) { x.strokeStyle = col; x.lineWidth = 2 * dpr; x.beginPath(); h.forEach(function (v, i) { var px = i / n * (W - 8 * dpr) + 4 * dpr; if (i) x.lineTo(px, Y(v)); else x.moveTo(px, Y(v)); }); x.stroke(); }
    line(G.mkHist, '#6f8a7d'); line(G.youHist, '#e2b24f');
    x.fillStyle = '#8aa396'; x.font = 10 * dpr + 'px system-ui'; x.textAlign = 'left'; x.fillText('log2 capital: you (amber) vs Markov (grey); dashed = uniform guessing', 6 * dpr, 12 * dpr);
  }

  /* ---------- a bet ---------- */
  function bet() {
    if (!G || G.busy || G.done) return;
    G.busy = true;
    var f = myDist(), a = G.syms[G.i], mf = markovDist();
    var mult = 27 * f[a] / TOTAL, mmult = 27 * mf[a] / TOTAL;
    G.dists.push(f); G.enc.encode(f, a);
    G.you += Math.log2(mult); G.mk += Math.log2(mmult);
    G.youHist.push(G.you); G.mkHist.push(G.mk);
    var topM = 0; for (var i = 1; i < N; i++) if (mf[i] > mf[topM]) topM = i;
    var win = mult >= 1, tile = $('t' + G.i);
    tile.textContent = a === 26 ? '' : String.fromCharCode(97 + a);
    if (a === 26) tile.classList.add('sp');
    tile.classList.add(win ? 'w' : 'l'); if (mult > 8) tile.classList.add('big');
    var txt = '<b>' + chq(a) + '</b>: you put ' + (f[a] / TOTAL * 100).toFixed(1) + '% on it, ' + (win ? '<span class="w">' : '<span class="l">') + 'x' + mult.toFixed(mult < 10 ? 2 : 1) + '</span>. ' +
      '<span class="m">Markov gave it ' + (mf[a] / TOTAL * 100).toFixed(1) + '% (x' + mmult.toFixed(2) + ')' + (topM !== a ? ', its pick was ' + chq(topM) : '') + '.</span>';
    $('feedback').innerHTML = txt;
    if (win) sndWin(mult); else sndLose(mult);
    G.model.hist.push(a);
    G.i++; G.chips = [];
    drawTape(); drawChart();
    animateZoom(f, a, function () {
      G.busy = false;
      if (G.i >= G.syms.length) finishRound(); else { markCur(); refresh(); }
      $('capital').textContent = fmtCap(G.you);
    });
    // stats update immediately
    refresh2();
  }
  function refresh2() {   // like refresh() but must not redraw the bar mid-zoom
    $('capital').textContent = fmtCap(G.you);
    $('capBits').textContent = (G.you >= 0 ? '+' : '') + G.you.toFixed(1) + ' bits vs uniform';
    $('capital').style.color = G.you > 0.05 ? 'var(--green)' : G.you < -0.05 ? 'var(--red)' : '';
    $('bpc').textContent = (UNI - G.you / G.i).toFixed(2);
    $('mCap').textContent = fmtCap(G.mk);
    $('mBpc').textContent = (UNI - G.mk / G.i).toFixed(2) + ' bits/char';
    $('progress').textContent = G.i + ' / ' + G.syms.length;
    $('btnBet').disabled = true;
  }

  /* ---------- results ---------- */
  function finishRound() {
    G.done = true; G.fileBits = G.enc.finish(); sndFinish(); drawTape();
    var n = G.syms.length, L = G.L, you = G.fileBits.length / n, mk = (UNI * n - G.mk) / n;
    var ascii = 8, uni = UNI, net = G.you, s = 0;
    if (L.mode === 'static') { var loss = -net; s = loss <= L.stars[0] ? 1 : 0; if (loss <= L.stars[1]) s = 2; if (loss <= L.stars[2]) s = 3; }
    else if (!L.endless) { s = you <= L.stars[0] ? 1 : 0; if (you <= L.stars[1]) s = 2; if (you <= L.stars[2]) s = 3; }
    if (L.endless) { if (save.best == null || you < save.best) { save.best = you; } }
    else if (s > (save.stars[L.id] || 0)) save.stars[L.id] = s;
    persist();
    $('resTitle').textContent = L.id + '. ' + L.name + ' - done';
    $('resStars').textContent = L.endless ? 'best ' + (save.best != null ? save.best.toFixed(2) : '-') + ' bits/char' : stars(s);
    $('resText').textContent = G.text;
    var rows = [['You', you, 'me'], ['Markov', mk], ['gzip', null, 'gz'], ['Uniform', uni], ['ASCII', ascii]];
    function render(gz) {
      var max = Math.max(ascii, gz || 0, you, mk) * 1.02, h = '';
      rows.forEach(function (r) {
        var v = r[0] === 'gzip' ? gz : r[1];
        h += '<div class="bar ' + (r[2] === 'me' ? 'me' : '') + '"><span>' + r[0] + '</span><div class="tr"><div class="fl" style="width:' + (v == null ? 0 : v / max * 100) + '%"></div></div><span>' + (v == null ? '...' : v.toFixed(2)) + '</span></div>';
      });
      $('resBars').innerHTML = h;
    }
    render(null);
    gzipBits(G.text).then(function (b) { render(b == null ? null : b / n); G.gz = b == null ? null : b / n; });
    var note;
    if (L.mode === 'static') note = 'Random letters cannot be compressed: the best possible is exactly uniform, 4.75 bits a character, and every bet that is not a hedge loses on average. You ' + (net >= -0.05 ? 'matched uniform.' : 'lost ' + (-net).toFixed(1) + ' bits against it.') + ' Markov ' + (G.mk < -5 ? 'lost ' + (-G.mk).toFixed(0) + ' bits: confident and wrong.' : 'did about as badly or better.');
    else note = 'log2 of your capital is the bits you saved: you saved ' + net.toFixed(1) + ' bits against uniform guessing (' + (UNI * n).toFixed(0) + ' bits). Your file is ' + G.fileBits.length + ' bits, ' + (G.fileBits.length / 8).toFixed(1) + ' bytes for ' + n + ' characters. Stars are judged on the real file size.';
    $('resNote').textContent = note;
    $('fileBits').textContent = G.fileBits.length;
    $('hex').textContent = Coder.bitsToHex(G.fileBits);
    $('decoded').innerHTML = '';
    $('btnNext').textContent = L.endless ? 'Another sentence' : (L.id < LEVELS.length ? 'Next table' : 'Tables');
    show('result');
  }
  function gzipBits(text) {
    if (typeof CompressionStream === 'undefined') return Promise.resolve(null);
    try {
      var cs = new CompressionStream('deflate-raw'), w = cs.writable.getWriter();
      w.write(new TextEncoder().encode(text)); w.close();
      return new Response(cs.readable).arrayBuffer().then(function (b) { return b.byteLength * 8; }, function () { return null; });
    } catch (e) { return Promise.resolve(null); }
  }
  var decTimer = null;
  function decode(corrupt) {
    clearInterval(decTimer);
    var bits = G.fileBits.slice(), flipped = -1;
    if (corrupt) { flipped = Math.floor(bits.length / 2); bits[flipped] ^= 1; }
    var dec = new Coder.Decoder(bits), out = $('decoded'), i = 0, got = '', n = G.syms.length;
    out.innerHTML = '';
    function done() {
      clearInterval(decTimer);
      var ok = got === G.text;
      out.innerHTML = esc(got) + '<br><span class="' + (ok ? 'ok' : 'bad') + '">' + (ok ? 'Decoded ' + n + ' characters from ' + bits.length + ' bits. Identical.' : 'Bit ' + flipped + ' was flipped; the text falls apart from there on. A compressed stream has no slack.') + '</span>';
    }
    decTimer = setInterval(function () {
      for (var k = 0; k < (reduceMotion ? n : 2) && i < n; k++, i++) { var s = dec.decode(G.dists[i]); got += PPM.decodeSyms([s]); }
      out.textContent = got + '_';
      if (i >= n) done();
    }, 30);
  }
  function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;'); }

  /* ---------- input ---------- */
  document.addEventListener('keydown', function (e) {
    if (!G || $('play').hidden || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Enter') { e.preventDefault(); bet(); }
    else if (e.key === 'Backspace') { e.preventDefault(); if (!G.busy) { G.chips.pop(); refresh(); } }
    else if (e.key === ' ') { e.preventDefault(); addChip(26); }
    else if (/^[a-zA-Z]$/.test(e.key)) addChip(e.key.toLowerCase().charCodeAt(0) - 97);
  });
  $('btnBet').addEventListener('click', bet);
  $('btnClear').addEventListener('click', function () { if (!G.busy) { G.chips = []; refresh(); } });
  $('btnSpread').addEventListener('click', function () { if (!G.busy && !G.done) { G.chips.push('S'); sndChip(); refresh(); } });
  $('btnHome').addEventListener('click', function () { clearInterval(decTimer); G = null; buildTitle(); show('title'); });
  $('btnMute').addEventListener('click', function () { setMute(!save.mute); });
  $('btnAgain').addEventListener('click', function () { startLevel(G.L.id); });
  $('btnNext').addEventListener('click', function () { var id = G.L.id; if (G.L.endless) startLevel(id); else if (id < LEVELS.length) startLevel(id + 1); else { G = null; buildTitle(); show('title'); } });
  $('btnDecode').addEventListener('click', function () { decode(false); });
  $('btnCorrupt').addEventListener('click', function () { decode(true); });
  $('btnCopy').addEventListener('click', function () {
    var h = $('hex').textContent;
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(h).then(function () { $('btnCopy').textContent = 'Copied'; setTimeout(function () { $('btnCopy').textContent = 'Copy hex'; }, 1500); }, function () { $('btnCopy').textContent = 'Copy failed'; });
    else { var r = document.createRange(); r.selectNodeContents($('hex')); var s = getSelection(); s.removeAllRanges(); s.addRange(r); }
  });
  window.addEventListener('resize', function () { if (G && !$('play').hidden) { sizeCanvases(); drawChart(); if (!G.busy) drawBar(0, 1, null); } });

  /* ---------- self-test & demo ---------- */
  function selftest() {
    var out = [], ok = true, seed = 7;
    function rnd() { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }
    for (var t = 0; t < 60; t++) {
      var enc = new Coder.Encoder(), ds = [], ss = [], n = 1 + Math.floor(rnd() * 120);
      for (var i = 0; i < n; i++) { var w = []; for (var j = 0; j < N; j++) w.push(Math.pow(rnd(), 1 + t % 9) + 1e-6); var f = Coder.quantize(w), s = Math.floor(rnd() * N); ds.push(f); ss.push(s); enc.encode(f, s); }
      var bits = enc.finish(), dec = new Coder.Decoder(Coder.hexToBits(Coder.bitsToHex(bits), bits.length));
      for (i = 0; i < n; i++) if (dec.decode(ds[i]) !== ss[i]) { ok = false; out.push('coder mismatch trial ' + t); break; }
      if (bits.length > enc.ideal + 3) { ok = false; out.push('overhead trial ' + t); }
    }
    var m = new PPM.Model(5); m.tabs = base.tabs; var p = m.predict(), sum = 0; for (i = 0; i < N; i++) sum += p[i];
    if (Math.abs(sum - 1) > 1e-9) { ok = false; out.push('model sum ' + sum); }
    out.push(ok ? 'SELFTEST PASS' : 'SELFTEST FAIL');
    var el = $('selftest'); el.hidden = false; el.textContent = out.join('; '); console.log(out.join('; '));
  }
  function demo() {
    var lv = +(Q.get('demo') || Q.get('t') || 5) || 5, steps = +(Q.get('n') || 60);
    startLevel(lv);
    if (Q.get('text')) { G.text = Q.get('text'); G.syms = PPM.encodeText(G.text); buildTiles(); }
    reduceMotion = true;
    function stage() {
      var p = G.model.predict(), idx = []; for (var i = 0; i < N; i++) idx.push(i);
      idx.sort(function (a, b) { return p[b] - p[a]; });
      return idx.slice(0, 3);
    }
    (function loop() {
      if (G.busy) { setTimeout(loop, 20); return; }
      if (G.done || G.i >= steps) { if (G.done && Q.has('dec')) { setTimeout(function () { $(Q.get('dec') === 'bad' ? 'btnCorrupt' : 'btnDecode').click(); setTimeout(function () { document.title = 'DEC ' + $('decoded').textContent; }, 1500); }, 300); } if (!G.done) { var t = stage(); [t[0], t[0], t[1]].forEach(function (s) { G.chips.push(s); }); refresh(); } return; }
      var t = stage(); G.chips = [t[0], t[0], t[1], t[2]]; if (G.i % 7 === 3) G.chips.push('S');
      bet(); setTimeout(loop, 20);
    })();
  }

  /* ---------- boot ---------- */
  function boot() {
    setMute(!!save.mute);
    $('tableList').innerHTML = '<p class="fine">Warming up the Markov rival...</p>';
    setTimeout(function () {
      base = new PPM.Model(5); base.train(PPM.encodeText(CORPUS_TEXT));
      buildTitle();
      if (Q.has('selftest')) selftest();
      if (Q.has('demo')) demo();
      if (Q.has('probe')) setTimeout(function () {
        var de = document.documentElement, bad = [];
        [].forEach.call(document.querySelectorAll('#app *'), function (e) { var r = e.getBoundingClientRect(); if (r.width && r.right > de.clientWidth + 1) bad.push(e.id || e.className || e.tagName); });
        document.title = ('PROBE sw=' + de.scrollWidth + ' cw=' + de.clientWidth + ' sh=' + de.scrollHeight + ' ch=' + de.clientHeight + ' over=' + bad.slice(0, 8).join(',') + ' result=' + !$('result').hidden + ' play=' + !$('play').hidden);
      }, 6000);
    }, 30);
  }
  boot();
})();
