// game.js — OXIDE UI
(function () {
  'use strict';
  const D = window.Disk, C = window.Content, HR = window.HiRes;
  const LEVELS = window.Levels.build();
  const Q = new URLSearchParams(location.search);
  const REDUCED = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = function (s, r) { return (r || document).querySelector(s); };
  const hex2 = function (v) { return v < 0 ? '--' : v.toString(16).toUpperCase().padStart(2, '0'); };
  const esc = function (s) { return String(s).replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }); };

  // ---------- save ----------
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem('oxide.v1') || '{}'); } catch (e) { saved = {}; }
  function save() { try { localStorage.setItem('oxide.v1', JSON.stringify(saved)); } catch (e) { /* private mode */ } }
  saved.stars = saved.stars || {};
  if (saved.muted == null) saved.muted = false;

  // ---------- audio ----------
  const Snd = {
    ctx: null, hum: null,
    init: function () {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
    },
    noise: function (t0, dur, freq, q, gain) {
      const c = this.ctx; if (!c || saved.muted) return;
      const n = Math.max(1, Math.floor(c.sampleRate * dur));
      const b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
      const s = c.createBufferSource(); s.buffer = b;
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
      const g = c.createGain(); g.gain.value = gain;
      s.connect(f); f.connect(g); g.connect(c.destination); s.start(t0);
    },
    tone: function (t0, freq, dur, type, gain) {
      const c = this.ctx; if (!c || saved.muted) return;
      const o = c.createOscillator(), g = c.createGain();
      o.type = type || 'square'; o.frequency.value = freq;
      g.gain.setValueAtTime(gain || 0.05, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(c.destination); o.start(t0); o.stop(t0 + dur + 0.02);
    },
    clack: function (n) { this.init(); if (!this.ctx) return; const t = this.ctx.currentTime; for (let i = 0; i < (n || 1); i++) this.noise(t + i * 0.035, 0.03, 1400, 3, 0.5); },
    chatter: function () { this.init(); if (!this.ctx) return; const t = this.ctx.currentTime; for (let i = 0; i < 12; i++) this.noise(t + i * 0.03, 0.02, 900 + (i % 3) * 400, 2, 0.35); },
    tick: function () { this.init(); if (!this.ctx) return; this.tone(this.ctx.currentTime, 1800, 0.03, 'square', 0.025); },
    spin: function (secs) {
      this.init(); const c = this.ctx; if (!c || saved.muted) return;
      const t = c.currentTime;
      const o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), f = c.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.value = 52; o2.type = 'triangle'; o2.frequency.value = 104;
      f.type = 'lowpass'; f.frequency.value = 420;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.09, t + 0.12); g.gain.setValueAtTime(0.09, t + secs - 0.15); g.gain.linearRampToValueAtTime(0.0001, t + secs);
      o.connect(f); o2.connect(f); f.connect(g); g.connect(c.destination);
      o.start(t); o2.start(t); o.stop(t + secs + 0.05); o2.stop(t + secs + 0.05);
      // buzz of data while reading
      for (let i = 0; i < secs * 14; i++) this.noise(t + 0.15 + i * 0.07, 0.03, 2400 + (i % 5) * 300, 4, 0.06);
    },
    good: function () { this.init(); if (!this.ctx) return; const t = this.ctx.currentTime; [523, 659, 784, 1047].forEach(function (f, i) { Snd.tone(t + i * 0.09, f, 0.25, 'triangle', 0.07); }); },
    bad: function () { this.init(); if (!this.ctx) return; const t = this.ctx.currentTime; this.tone(t, 110, 0.35, 'sawtooth', 0.08); this.tone(t + 0.12, 82, 0.4, 'sawtooth', 0.08); }
  };

  // ---------- state ----------
  const G = { li: -1, S: null, sel: 0, col: null, track: 0, busy: false, msg: '', view: 'title', graded: null, docLen: 0 };

  function docLenOf(L) {
    let last = 0;
    for (let n = 0; n < L.fileSectors; n++) for (let i = 0; i < 256; i++) if (L.truth[n][i]) last = n * 256 + i + 1;
    return last;
  }

  // ---------- wedge colours ----------
  const COL = { blank: '#2b2720', agreed: '#4f9e5a', recovered: '#4fa6a6', disputed: '#d9992a', 'unanimous-bad': '#cf4a38', weak: '#a867d8' };
  function baseOf(st) { return st.indexOf('committed:') === 0 ? st.slice(10) : st; }

  // ---------- screens ----------
  const root = $('#screen');
  function stars(n) { return '★'.repeat(n) + '☆'.repeat(3 - n); }
  function unlocked(i) { return Q.has('all') || i === 0 || (saved.stars[LEVELS[i - 1].id] || 0) >= 1; }

  function showTitle() {
    G.view = 'title'; G.li = -1; G.S = null;
    $('#hdrinfo').textContent = 'archive volunteer';
    let cards = '';
    LEVELS.forEach(function (L, i) {
      const lock = !unlocked(i);
      cards += '<button class="card diskcard" data-act="open" data-i="' + i + '"' + (lock ? ' disabled' : '') + '>' +
        '<div class="t"><b>' + esc(L.label) + '</b><small>' + esc(L.tag) + (lock ? ' — locked: save the one before it' : '') + '</small></div>' +
        '<div class="stars">' + stars(saved.stars[L.id] || 0) + '</div></button>';
    });
    root.innerHTML =
      '<div class="title"><h1>OXIDE</h1><p class="tag">trust no single read</p>' +
      '<p>A shoebox of five 5.25" floppies from a 1986 pirate BBS just arrived at the archive. They are dying. You can spin a disk as often as you like, but <b>every revolution sheds more oxide</b>.</p>' +
      '<div class="card"><h2>How it works</h2>' +
      '<p>1. <b>READ</b> a track: one revolution of real Disk II flux, decoded the way an Apple II did (<span class="dim">D5 AA 96 / D5 AA AD, 6-and-2 GCR</span>).</p>' +
      '<p>2. <b>AUTO-VOTE</b> merges your reads <b>nibble by nibble</b> and commits every sector whose checksum verifies.</p>' +
      '<p>3. Open the sectors that are left. Cells are coloured by how the reads voted. Exclude bad reads, <b>ALIGN</b> a read that slipped a bit, pick a nibble, or <b>XOR-FIX</b> using the checksum.</p>' +
      '<p>4. <b>IMAGE DISK</b> compares your image with the truth. A wrong sector you committed is worse than a missing one.</p>' +
      '<p class="note">The data lives in a chain: each stored nibble is XORed with the one before it. One bad nibble garbles everything after it by the same amount, and the final checksum nibble tells you that amount. Unanimous reads can still all be wrong.</p></div>' +
      '<div class="disklist">' + cards + '</div>' +
      '<div class="legend"><span><i style="background:' + COL.agreed + '"></i>agreed</span><span><i style="background:' + COL.recovered + '"></i>recovered by vote</span><span><i style="background:' + COL.disputed + '"></i>disputed</span><span><i style="background:' + COL.blank + ';border:1px solid #555"></i>not read</span><span><i style="background:' + COL['unanimous-bad'] + '"></i>unanimous but wrong</span><span><i style="background:' + COL.weak + '"></i>weak (protection)</span></div>' +
      '<p class="note">Inspired by Michael Heilemann, “Trust no single read: repairing 40-year-old Apple II floppies by majority vote”. Everything here is simulated and runs offline.</p></div>';
  }

  function openLevel(i) {
    const L = LEVELS[i];
    Snd.init();
    G.li = i; G.S = new window.Core.Session(L); G.sel = 0; G.col = null; G.track = 0; G.busy = false; G.msg = ''; G.graded = null;
    G.docLen = docLenOf(L); G.view = 'play';
    renderPlay(true);
    $('#hdrinfo').textContent = L.label;
  }

  function trackOf(n) { return n >> 4; }

  function renderPlay(full) {
    const L = LEVELS[G.li], S = G.S;
    if (full) {
      root.innerHTML =
        '<div class="card"><h2>' + esc(L.label) + '</h2><p>' + esc(L.intro) + '</p><p class="note">' + esc(L.hint) + '</p></div>' +
        '<div class="grid2"><div>' +
        '<div class="card deck"><canvas id="diskcv" width="340" height="340" style="width:340px;height:340px"></canvas>' +
        '<div class="tabs" id="tabs"></div>' +
        '<div class="row"><button class="primary" data-act="read" id="bRead">READ</button><button data-act="auto" id="bAuto">AUTO-VOTE</button></div>' +
        '<div class="row"><button data-act="image" id="bImage" class="danger">IMAGE DISK</button></div>' +
        '<div class="msg" id="msg"></div><div id="stat" class="note"></div></div>' +
        '<div class="card"><h3>File on the disk</h3><div id="doc"></div><p class="note" id="docnote"></p></div>' +
        '</div><div id="insp"></div></div>';
      const cv = $('#diskcv'); cv.addEventListener('pointerdown', onDiskTap);
    }
    renderTabs(); renderStat(); renderDisk(); renderDoc(); renderInsp();
    $('#msg').textContent = G.msg;
    $('#hdrinfo').textContent = L.label + '  ·  reads ' + S.readsUsed + '/' + L.par;
  }
  function renderTabs() {
    const S = G.S, el = $('#tabs');
    if (S.nTracks < 2) { el.innerHTML = ''; return; }
    let h = '';
    for (let t = 0; t < S.nTracks; t++) h += '<button class="sm' + (G.track === t ? ' on' : '') + '" data-act="track" data-t="' + t + '">TRACK ' + LEVELS[G.li].tracks[t].no + ' (' + S.readsOf[t] + ' reads)</button>';
    el.innerHTML = h;
  }
  function renderStat() {
    const S = G.S, L = LEVELS[G.li];
    let comm = 0; for (let n = 0; n < S.nSectors; n++) if (S.sec[n].commit) comm++;
    $('#stat').textContent = 'committed ' + comm + '/' + S.nSectors + ' sectors  ·  reads ' + S.readsUsed + ' (par ' + L.par + ')  ·  head on track ' + L.tracks[G.track].no;
    $('#bRead').disabled = G.busy; $('#bAuto').disabled = G.busy; $('#bImage').disabled = G.busy;
  }

  // ---------- disk canvas ----------
  let headAngle = 0, spinning = false, spinPhase = 0;
  function ringGeom(S) {
    const outer = 160, hole = 46, gap = 4;
    const w = (outer - hole - gap * (S.nTracks - 1)) / S.nTracks;
    const rings = [];
    for (let t = 0; t < S.nTracks; t++) { const r1 = outer - t * (w + gap), r0 = r1 - w; rings.push([r0, r1]); }
    return rings;
  }
  function renderDisk() {
    const cv = $('#diskcv'); if (!cv) return;
    const S = G.S, ctx = cv.getContext('2d'), cx = 170, cy = 170;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (cv.width !== 340 * dpr) { cv.width = 340 * dpr; cv.height = 340 * dpr; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, 340, 340);
    // jacket / disk
    ctx.fillStyle = '#0b0a08'; ctx.beginPath(); ctx.arc(cx, cy, 166, 0, 7); ctx.fill();
    ctx.strokeStyle = '#3a3429'; ctx.lineWidth = 2; ctx.stroke();
    const rings = ringGeom(S);
    for (let t = 0; t < S.nTracks; t++) {
      for (let s = 0; s < 16; s++) {
        const n = t * 16 + s, st = S.sectorState(n), base = baseOf(st), committed = st.indexOf('committed') === 0;
        const a0 = (s / 16) * Math.PI * 2 - Math.PI / 2 + 0.012, a1 = ((s + 1) / 16) * Math.PI * 2 - Math.PI / 2 - 0.012;
        ctx.beginPath(); ctx.arc(cx, cy, rings[t][1], a0, a1); ctx.arc(cx, cy, rings[t][0], a1, a0, true); ctx.closePath();
        ctx.fillStyle = COL[base] || COL.blank; ctx.globalAlpha = committed ? 1 : (base === 'blank' ? 1 : 0.62); ctx.fill(); ctx.globalAlpha = 1;
        if (n === G.sel) { ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke(); }
        if (committed) {
          const am = (a0 + a1) / 2, rm = (rings[t][0] + rings[t][1]) / 2;
          ctx.fillStyle = '#10200f'; ctx.beginPath(); ctx.arc(cx + Math.cos(am) * rm, cy + Math.sin(am) * rm, 3.2, 0, 7); ctx.fill();
        }
      }
    }
    // hub
    ctx.fillStyle = '#2a251c'; ctx.beginPath(); ctx.arc(cx, cy, 42, 0, 7); ctx.fill();
    ctx.fillStyle = '#0b0a08'; ctx.beginPath(); ctx.arc(cx, cy, 14, 0, 7); ctx.fill();
    ctx.fillStyle = '#8c8573'; ctx.font = '10px ui-monospace,Menlo,Consolas,monospace'; ctx.textAlign = 'center';
    ctx.fillText('S' + (G.sel & 15).toString(16).toUpperCase() + '  T' + LEVELS[G.li].tracks[trackOf(G.sel)].no, cx, cy + 30);
    // head
    const tr = rings[G.track], hy = (tr[0] + tr[1]) / 2;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(headAngle);
    ctx.strokeStyle = spinning ? '#ffd27a' : '#e0a030'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(hy - 14, 0); ctx.lineTo(hy + 18, 0); ctx.stroke();
    ctx.fillStyle = '#e0a030'; ctx.beginPath(); ctx.arc(hy, 0, 4, 0, 7); ctx.fill();
    ctx.restore();
    // sector numbers
    ctx.fillStyle = '#d8d2c0'; ctx.globalAlpha = 0.6; ctx.font = '9px ui-monospace,Menlo,Consolas,monospace';
    for (let s = 0; s < 16; s++) { const a = ((s + 0.5) / 16) * Math.PI * 2 - Math.PI / 2; ctx.fillText(s.toString(16).toUpperCase(), cx + Math.cos(a) * 163, cy + Math.sin(a) * 163 + 3); }
    ctx.globalAlpha = 1;
  }
  function onDiskTap(ev) {
    if (G.busy) return;
    const cv = $('#diskcv'), r = cv.getBoundingClientRect();
    const x = (ev.clientX - r.left) * 340 / r.width - 170, y = (ev.clientY - r.top) * 340 / r.height - 170;
    const rad = Math.hypot(x, y); if (rad < 40 || rad > 168) return;
    const rings = ringGeom(G.S); let t = -1;
    for (let i = 0; i < rings.length; i++) if (rad >= rings[i][0] - 2 && rad <= rings[i][1] + 2) t = i;
    if (t < 0) return;
    let a = Math.atan2(y, x) + Math.PI / 2; if (a < 0) a += Math.PI * 2;
    const s = Math.floor(a / (Math.PI * 2) * 16) % 16;
    selectSector(t * 16 + s, null);
    Snd.tick();
  }
  function selectSector(n, col) {
    G.sel = n; G.col = col; G.track = trackOf(n);
    renderTabs(); renderDisk(); renderDoc(); renderInsp();
    if (G.S.sec[n].rows.length === 0) setMsg('Sector not read yet. READ the track first.');
  }
  function setMsg(m) { G.msg = m; const e = $('#msg'); if (e) e.textContent = m; }

  // ---------- document view ----------
  function renderDoc() {
    const L = LEVELS[G.li], S = G.S, el = $('#doc'), note = $('#docnote');
    if (L.kind === 'pic') {
      let cv = $('#piccv');
      if (!cv) { el.innerHTML = '<canvas id="piccv" width="280" height="192"></canvas>'; cv = $('#piccv'); }
      const ctx = cv.getContext('2d'), img = ctx.createImageData(280, 192);
      HR.render(S.bestFile(), img.data); ctx.putImageData(img, 0, 0);
      // outline of the selected sector's bytes
      const lo = G.sel * 256, hi = lo + 256;
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      for (let y = 0; y < 192; y++) {
        const base = HR.rowAddr(y);
        const a = Math.max(lo, base), b = Math.min(hi, base + 40);
        if (b > a) ctx.fillRect((a - base) * 7, y, (b - a) * 7, 1);
      }
      note.textContent = 'Hi-res picture assembled from the best-known bytes (committed, else consensus). Lit rows = the selected sector. Streaks are wrong bytes.';
      return;
    }
    if (L.kind === 'list') {
      const bytes = S.bestFile().subarray(0, L.fileSectors * 256);
      const lines = C.detokenize(bytes, 200);
      const allC = [0, 1, 2].every(function (n) { return S.sec[n].commit; });
      el.className = 'doc';
      el.innerHTML = lines.map(function (l) { return '<div class="l' + (allC ? ' c' : '') + '">' + esc(l) + '</div>'; }).join('') || '<span class="unread">[nothing read yet]</span>';
      note.textContent = 'LIST of the Applesoft program as the interpreter walks its line links. A broken link ends the listing early.';
      return;
    }
    // text
    el.className = 'doc';
    let h = '';
    for (let n = 0; n < L.fileSectors; n++) {
      const st = S.sec[n];
      if (!st.rows.length && !st.commit) { h += '<span class="unread">[sector ' + n + ' unread]</span>\n'; continue; }
      const b = S.bestBytes(n), com = st.commit && st.commit.kind === 'bytes';
      const lim = Math.min(256, G.docLen - n * 256);
      for (let i = 0; i < lim; i++) {
        const ch = C.appleChar(b[i]);
        if (ch === '') continue;
        h += '<span class="' + (com ? 'c' : 'u') + (n === G.sel ? ' cur' : '') + '" data-n="' + n + '" data-i="' + i + '">' + esc(ch) + '</span>';
      }
    }
    el.innerHTML = h;
    note.textContent = L.kind === 'crack' ? 'The crack screen as read. Green = committed, amber = best guess. Tap a character to point at its nibble.' : 'Green = committed, amber = best guess. Tap a character to point at its nibble (the first garbled one is where a bad nibble starts).';
  }

  // ---------- inspector ----------
  const STC = ['#2f6a3c', '#c79a2e', '#d4513d', '#8a3a8a', '#15130f', '#3aa0d0'];
  function renderInsp() {
    const L = LEVELS[G.li], S = G.S, n = G.sel, st = S.sec[n], el = $('#insp');
    const t = trackOf(n), s = n & 15;
    const hasRows = st.rows.length > 0;
    let h = '<div class="card"><h2>Sector T' + L.tracks[t].no + ' S' + s.toString(16).toUpperCase() + '</h2>';
    if (!hasRows) {
      h += '<p class="dim">No read has recovered this sector yet (' + st.fills + ' failed attempt' + (st.fills === 1 ? '' : 's') + '). READ the track' + (st.fills ? '; its address field may be damaged and need a few tries.' : '.') + '</p></div>';
      el.innerHTML = h; return;
    }
    const c = S.consensus(n), dec = c.dec;
    const state = baseOf(S.sectorState(n));
    let lamp;
    if (dec.ok) lamp = '<span class="lamp ok">CHECKSUM OK</span>';
    else if (dec.invalid.length) lamp = '<span class="lamp bad">' + dec.invalid.length + ' INVALID NIBBLE' + (dec.invalid.length > 1 ? 'S' : '') + '</span>';
    else lamp = '<span class="lamp bad">DELTA $' + hex2(dec.delta) + '</span>';
    const com = st.commit ? (st.commit.kind === 'weak' ? ' · <b class="warn">MARKED WEAK</b>' : ' · <b class="ok">COMMITTED</b>') : '';
    h += '<p>' + lamp + ' &nbsp;<span class="dim">' + c.nrows + ' of ' + st.rows.length + ' reads included · ' + st.fills + ' failed · ' + state + '</span>' + com + '</p>';
    // nibble grid
    h += '<canvas id="gridcv" width="323" height="323" style="width:323px;height:323px"></canvas>';
    h += '<div id="cellinfo" class="note"></div><div class="cands" id="cands"></div>';
    // actions
    h += '<div class="row">';
    h += '<button class="sm" data-act="xorfix"' + ((dec.delta && G.col != null && G.col < 342) ? '' : ' disabled') + '>XOR-FIX AT CELL</button>';
    h += '<button class="sm" data-act="clearpatch"' + (Object.keys(st.patches).length ? '' : ' disabled') + '>CLEAR PATCHES</button>';
    h += '</div><div class="row" style="margin-top:6px">';
    if (st.commit) h += '<button class="sm" data-act="uncommit">UNCOMMIT</button>';
    else {
      h += '<button class="sm ' + (dec.ok ? 'primary' : 'danger') + '" data-act="commit">' + (dec.ok ? 'COMMIT SECTOR' : 'COMMIT ANYWAY') + '</button>';
      h += '<button class="sm" data-act="weak">MARK WEAK</button>';
    }
    h += '</div>';
    h += '<p class="note" id="smearnote"></p></div>';
    // reads
    h += '<div class="card reads"><h3>Reads</h3>';
    st.rows.forEach(function (r, i) {
      h += '<div class="rd' + (r.incl ? '' : ' off') + '"><span class="lbl">read ' + r.no + (r.edits.length ? ' ·' + r.edits.length + 'e' : '') + '</span><canvas class="strip" data-i="' + i + '" width="343" height="14"></canvas>' +
        '<button class="sm" data-act="tog" data-i="' + i + '">' + (r.incl ? 'ON' : 'OFF') + '</button>' +
        '<button class="sm" data-act="aalign" data-i="' + i + '">ALIGN</button>' +
        '<button class="sm" data-act="ins" data-i="' + i + '"' + (G.col == null ? ' disabled' : '') + '>GAP+</button>' +
        '<button class="sm" data-act="del" data-i="' + i + '"' + (G.col == null ? ' disabled' : '') + '>DROP−</button>' +
        (r.edits.length ? '<button class="sm" data-act="undo" data-i="' + i + '">UNDO</button>' : '') + '</div>';
    });
    h += '<p class="note">Red ticks = this read differs from the current consensus. A read that is fine up to a column and red from there on has <b>slipped</b>: ALIGN tries to shift it back, or tap a cell then GAP+ / DROP− by hand.</p></div>';
    // hex for non-file sectors
    if (n >= L.fileSectors && L.kind !== 'pic' || L.kind === 'crack' && n === 15) {
      const b = dec.bytes; let t2 = '';
      for (let r = 0; r < 16; r++) { t2 += (r * 16).toString(16).toUpperCase().padStart(2, '0') + ': '; for (let q = 0; q < 16; q++) t2 += hex2(b[r * 16 + q]) + ' '; t2 += '\n'; }
      h += '<div class="card"><h3>Hex of consensus</h3><div class="hex">' + t2 + '</div></div>';
    }
    el.innerHTML = h;
    drawGrid(c); drawStrips(c); renderCell(c);
    // smear note: byte-vote vs nibble-vote
    const rowsA = S.activeRows(n);
    if (rowsA.length >= 3) {
      const bv = D.byteVote(rowsA); let diff = 0;
      for (let i = 0; i < 256; i++) if (bv[i] !== dec.bytes[i]) diff++;
      $('#smearnote').textContent = 'Voting on decoded bytes instead of nibbles would give ' + diff + ' different byte' + (diff === 1 ? '' : 's') + ' here: one wrong nibble garbles every byte after it.';
    }
  }
  const GRID = 19, CELL = 17;
  function drawGrid(c) {
    const cv = $('#gridcv'); if (!cv) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = 323 * dpr; cv.height = 323 * dpr;
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0b0a08'; ctx.fillRect(0, 0, 323, 323);
    ctx.font = '8.5px ui-monospace,Menlo,Consolas,monospace'; ctx.textAlign = 'center';
    for (let k = 0; k < 343; k++) {
      const x = (k % GRID) * CELL, y = Math.floor(k / GRID) * CELL;
      ctx.fillStyle = STC[c.status[k]]; ctx.fillRect(x + 1, y + 1, CELL - 2, CELL - 2);
      ctx.fillStyle = c.status[k] === 4 ? '#444' : '#f1ecde';
      ctx.fillText(c.nibs[k] >= 0 ? hex2(c.nibs[k]) : '--', x + CELL / 2, y + CELL / 2 + 3);
      if (k === 342) { ctx.strokeStyle = '#e0a030'; ctx.lineWidth = 1; ctx.strokeRect(x + 1.5, y + 1.5, CELL - 3, CELL - 3); }
    }
    // divider between the 86 "2-bit" nibbles and the 256 "six-bit" ones
    const dk = 86, dx = (dk % GRID) * CELL, dy = Math.floor(dk / GRID) * CELL;
    ctx.strokeStyle = '#e0a030'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(dx + 0.5, dy); ctx.lineTo(dx + 0.5, dy + CELL); ctx.lineTo(0, dy + CELL); ctx.stroke();
    if (G.col != null) {
      const x = (G.col % GRID) * CELL, y = Math.floor(G.col / GRID) * CELL;
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.strokeRect(x + 1, y + 1, CELL - 2, CELL - 2);
    }
    cv.onpointerdown = function (ev) {
      const r = cv.getBoundingClientRect();
      const x = Math.floor((ev.clientX - r.left) * 323 / r.width / CELL), y = Math.floor((ev.clientY - r.top) * 323 / r.height / CELL);
      const k = y * GRID + x;
      if (x < 0 || x >= GRID || k < 0 || k > 342) return;
      G.col = k; Snd.tick(); renderInsp();
    };
  }
  function drawStrips(c) {
    const S = G.S, n = G.sel;
    document.querySelectorAll('canvas.strip').forEach(function (cv) {
      const i = +cv.dataset.i, row = S.rowNibs(n, i), ctx = cv.getContext('2d');
      ctx.fillStyle = '#0e0d0a'; ctx.fillRect(0, 0, 343, 14);
      for (let k = 0; k < 343; k++) {
        const ref = c.nibs[k];
        if (row[k] < 0) { ctx.fillStyle = '#555'; ctx.fillRect(k, 4, 1, 6); }
        else if (ref >= 0 && row[k] !== ref) { ctx.fillStyle = '#d4513d'; ctx.fillRect(k, 0, 1, 14); }
        else { ctx.fillStyle = '#2f6a3c'; ctx.fillRect(k, 5, 1, 4); }
      }
      if (G.col != null) { ctx.fillStyle = '#fff'; ctx.fillRect(G.col, 0, 1, 14); }
    });
  }
  function renderCell(c) {
    const k = G.col, info = $('#cellinfo'), cands = $('#cands');
    if (!info) return;
    if (k == null) { info.textContent = 'Tap a cell to see what each read says there. Cells: green = unanimous, amber = majority, red = tie, violet = only invalid GCR, blue = patched.'; cands.innerHTML = ''; return; }
    const S = G.S, n = G.sel, L = LEVELS[G.li];
    let what = k === 342 ? 'checksum nibble' : (k < 86 ? 'low bits of bytes ' + k + ', ' + (k + 86) + ', ' + (k + 172) : 'high bits of byte ' + (k - 86));
    const dec = c.dec;
    let extra = '';
    if (dec.delta && k < 342) extra = ' · decoded error delta $' + hex2(dec.delta);
    info.textContent = 'cell ' + k + ' (' + what + ')' + extra;
    const cs = S.candidates(n, k);
    let h = '';
    cs.forEach(function (x) { h += '<button class="sm' + (c.nibs[k] === x.value ? ' on' : '') + '" data-act="cand" data-v="' + x.value + '"' + (x.valid ? '' : ' title="not a valid GCR nibble"') + '>' + hex2(x.value) + ' ×' + x.count + (x.valid ? '' : ' ✗') + '</button>'; });
    if (S.sec[n].patches[k] != null) h += '<button class="sm" data-act="unpatch">UNDO PATCH</button>';
    cands.innerHTML = h || '<span class="note">no read has this cell</span>';
  }

  // ---------- actions ----------
  function animateSpin(t, ms, done) {
    G.busy = true; renderStat();
    const rings = ringGeom(G.S); void rings;
    if (REDUCED || ms <= 200) { G.busy = false; done(); return; }
    spinning = true; const t0 = performance.now();
    (function frame(now) {
      const f = Math.min(1, (now - t0) / ms);
      headAngle = f * Math.PI * 2 + (G.sel & 15) / 16 * 0;
      renderDisk();
      if (f < 1) requestAnimationFrame(frame);
      else { spinning = false; G.busy = false; done(); }
    })(t0);
  }
  function doRead() {
    if (G.busy) return;
    const t = G.track, S = G.S;
    if (t !== (G.lastTrack == null ? t : G.lastTrack)) Snd.clack(3);
    G.lastTrack = t;
    Snd.clack(1);
    const ms = 900; Snd.spin(ms / 1000 + 0.2);
    animateSpin(t, ms, function () {
      const r = S.read(t);
      const bad = 16 - r.got;
      setMsg('Revolution ' + S.readsOf[t] + ' on track ' + LEVELS[G.li].tracks[t].no + ': ' + r.got + ' of 16 sectors decoded' + (bad ? ', ' + bad + ' failed' : '') + '. Oxide shed.');
      if (bad > 8) Snd.chatter();
      renderPlay(false);
    });
  }
  function doAuto() {
    if (G.busy) return;
    const done = G.S.autoVote();
    Snd[done ? 'good' : 'tick']();
    setMsg(done ? 'AUTO-VOTE committed ' + done + ' sector' + (done === 1 ? '' : 's') + ' whose checksum verifies. The rest need you.' : 'Nothing new verifies. Take more reads or open a sector.');
    renderPlay(false);
  }
  function doImage() {
    if (G.busy) return;
    const S = G.S, L = LEVELS[G.li];
    const g = S.grade(); G.graded = g;
    const prev = saved.stars[L.id] || 0;
    if (g.stars > prev) { saved.stars[L.id] = g.stars; save(); }
    showDebrief(g);
  }
  function showDebrief(g) {
    G.view = 'debrief';
    const L = LEVELS[G.li], S = G.S;
    let strip = '<div class="sectorstrip">';
    g.per.forEach(function (p) { strip += '<i title="' + p + '" style="background:' + ({ ok: '#4f9e5a', 'weak-ok': '#a867d8', corrupt: '#cf4a38', 'weak-broken': '#cf4a38', lost: '#2b2720;outline:1px solid #6c6556' }[p]) + '"></i>'; });
    strip += '</div>';
    let boot = '';
    if (L.kind === 'crack') {
      if (g.boot) boot = '<h3>Boot test</h3><div class="boot">' + esc(C.CRACKSCREEN) + '</div><p class="ok">Boot code read the protection sector twice and got two different answers. It booted.</p>';
      else {
        const whyWeak = g.weakBad ? 'sector 15 was committed as clean data: the two protection reads came back identical' : (g.per[15] === 'lost' ? 'the protection sector was never imaged' : 'the image is damaged');
        boot = '<h3>Boot test</h3><div class="boot fail">?PROTECTION ERROR\nBREAK IN 3000\n]\n(' + esc(whyWeak) + ')</div>';
      }
    }
    let verdict;
    if (g.stars === 3) verdict = 'Perfect image, within the read budget.';
    else if (g.stars === 2) verdict = 'Perfect image, but you spent more revolutions than the par.';
    else if (g.stars === 1) verdict = g.lost ? 'Mostly recovered, ' + g.lost + ' sector' + (g.lost === 1 ? '' : 's') + ' lost.' : 'Mostly recovered.';
    else verdict = g.corrupt ? 'You committed sectors that are not what was written. A silent corruption is worse than a hole.' : 'Too much is still missing.';
    const hasNext = G.li < LEVELS.length - 1 && (g.stars >= 1 || (saved.stars[L.id] || 0) >= 1);
    let end = '';
    if (G.li === LEVELS.length - 1 && g.stars >= 1) end = '<div class="card"><h2>Shoebox empty</h2><p>Five disks, imaged. “MIND THE OXIDE. -K”. The board is long gone; now it is on the web, one agreeing nibble at a time.</p></div>';
    root.innerHTML =
      '<div class="card"><h2>' + esc(L.label) + ' — imaged</h2><div class="bigstars">' + stars(g.stars) + '</div><p>' + verdict + '</p>' + strip +
      '<p><span class="ok">' + (g.ok + g.weakOk) + ' correct</span> · <span class="' + (g.corrupt ? 'bad' : 'dim') + '">' + g.corrupt + ' silently corrupt</span> · <span class="' + (g.lost ? 'warn' : 'dim') + '">' + g.lost + ' lost</span> · reads ' + g.reads + ' (par ' + g.par + ')</p>' + boot + '</div>' +
      end +
      '<div class="row"><button data-act="retry">TRY AGAIN</button>' + (hasNext ? '<button class="primary" data-act="next">NEXT DISK</button>' : '') + '<button data-act="home">SHOEBOX</button></div>';
    (g.stars >= 1 && (L.kind !== 'crack' || g.boot) ? Snd.good : Snd.bad).call(Snd);
    $('#hdrinfo').textContent = L.label + ' · debrief';
  }

  // ---------- events ----------
  root.addEventListener('click', function (ev) {
    const sp = ev.target.closest('span[data-n]');
    if (sp && G.view === 'play') { selectSector(+sp.dataset.n, 86 + (+sp.dataset.i)); Snd.tick(); return; }
    const b = ev.target.closest('button[data-act]'); if (!b || b.disabled) return;
    act(b.dataset.act, b.dataset);
  });
  function act(a, ds) {
    const S = G.S, n = G.sel;
    switch (a) {
      case 'open': openLevel(+ds.i); break;
      case 'read': doRead(); break;
      case 'auto': doAuto(); break;
      case 'image': doImage(); break;
      case 'track': G.track = +ds.t; if (trackOf(G.sel) !== G.track) G.sel = G.track * 16; renderPlay(false); Snd.clack(2); break;
      case 'tog': S.toggleRow(n, +ds.i); Snd.tick(); renderPlay(false); break;
      case 'aalign': { const m = S.autoAlign(n, +ds.i); setMsg(m ? 'Realigned read: ' + m + ' edit' + (m > 1 ? 's' : '') + '.' : 'No slip found that the other reads can confirm (needs at least two other reads that agree).'); Snd[m ? 'tick' : 'clack'](); renderPlay(false); break; }
      case 'ins': if (G.col != null) { S.realignRow(n, +ds.i, G.col, 'ins'); renderPlay(false); } break;
      case 'del': if (G.col != null) { S.realignRow(n, +ds.i, G.col, 'del'); renderPlay(false); } break;
      case 'undo': S.undoAlign(n, +ds.i); renderPlay(false); break;
      case 'cand': S.setPatch(n, G.col, +ds.v); Snd.tick(); renderPlay(false); break;
      case 'unpatch': S.setPatch(n, G.col, null); renderPlay(false); break;
      case 'clearpatch': S.clearPatches(n); renderPlay(false); break;
      case 'xorfix': {
        const c = S.consensus(n), k = G.col;
        if (S.xorFix(n, k)) { const d2 = S.consensus(n).dec; setMsg(d2.ok ? 'Checksum now verifies. Check the text/listing: bytes before this cell are still wrong if the onset was earlier.' : 'Patched cell ' + k + ' with delta $' + hex2(c.dec.delta) + ' but the checksum still objects.'); Snd.tick(); }
        else setMsg('That cell cannot be XOR-fixed (no delta, or the result is not a valid nibble).');
        renderPlay(false); break;
      }
      case 'commit': { const ok = S.commitConsensus(n); setMsg(ok ? 'Committed.' : 'Committed with a failing checksum. This is a guess.'); Snd.tick(); renderPlay(false); break; }
      case 'uncommit': S.uncommit(n); renderPlay(false); break;
      case 'weak': S.markWeak(n); setMsg('Marked weak: the image will keep it unstable on purpose.'); Snd.tick(); renderPlay(false); break;
      case 'retry': openLevel(G.li); break;
      case 'next': openLevel(G.li + 1); break;
      case 'home': showTitle(); break;
    }
  }
  $('#btnHome').addEventListener('click', function () { if (G.view === 'play' && !confirm('Leave this disk? Your reads on it are lost.')) return; showTitle(); });
  function syncMute() { $('#btnMute').textContent = saved.muted ? 'SND OFF' : 'SND ON'; }
  $('#btnMute').addEventListener('click', function () { saved.muted = !saved.muted; save(); syncMute(); if (!saved.muted) Snd.tick(); });
  syncMute();

  // ---------- self test / demo ----------
  function solveQuick(S, L) {
    for (let t = 0; t < S.nTracks; t++) for (let i = 0; i < 4; i++) S.read(t);
    S.autoVote();
    for (let n = 0; n < S.nSectors; n++) {
      if (S.sec[n].commit) continue;
      for (let i = 0; i < S.sec[n].rows.length; i++) S.autoAlign(n, i);
    }
    S.autoVote();
  }
  function selftest() {
    const out = []; let fails = 0;
    function t(name, cond) { if (!cond) fails++; out.push((cond ? 'ok   ' : 'FAIL ') + name); }
    const r = D.rng(5);
    const sec = new Uint8Array(256).map(function () { return r.int(256); });
    t('GCR round trip', D.decodeData(D.encodeData(sec)).bytes.every(function (v, i) { return v === sec[i]; }));
    const L = LEVELS[0], S = new window.Core.Session(L, 42);
    solveQuick(S, L);
    const g = S.grade();
    t('level 1 imaged with no corruption', g.corrupt === 0 && g.ok >= 12);
    const L5 = LEVELS[4], S5 = new window.Core.Session(L5, 43);
    S5.read(0); S5.read(0); S5.read(0);
    t('weak sector differs between reads', S5.sec[15].rows.length >= 2 && S5.consensus(15).vote.status.slice(220, 330).some(function (x) { return x !== 0; }));
    const pic = new Uint8Array(8192);
    LEVELS[3].truth.forEach(function (sx, n) { pic.set(sx, n * 256); });
    t('hi-res picture renders', HR.render(pic)[3] === 255);
    const el = document.createElement('pre'); el.id = 'selftest'; el.textContent = (fails ? 'SELFTEST FAIL' : 'SELFTEST PASS') + '\n' + out.join('\n');
    document.body.appendChild(el); document.title = fails ? 'SELFTEST FAIL' : 'SELFTEST PASS';
  }
  function demo(i) {
    openLevel(i);
    const S = G.S, L = LEVELS[i];
    for (let t = 0; t < S.nTracks; t++) for (let k = 0; k < (i === 3 ? 3 : 4); k++) S.read(t);
    S.autoVote();
    // pick a sector that is still open
    let pick = -1;
    for (let n = 0; n < S.nSectors; n++) if (!S.sec[n].commit && S.sec[n].rows.length && n < Math.max(L.fileSectors, 16)) { pick = n; break; }
    if (pick < 0) pick = 0;
    if (i === 4) pick = 15;
    G.sel = pick; G.track = trackOf(pick);
    if (i === 1) { G.col = 86 + 77; }
    G.msg = 'AUTO-VOTE committed the sectors that verify. The rest need you.';
    renderPlay(false);
  }

  // ---------- boot ----------
  showTitle();
  if (Q.has('selftest')) selftest();
  else if (Q.has('demo')) demo(Math.max(0, Math.min(4, (+Q.get('demo') || 1) - 1)));
  window.OXIDE = { G: G, Snd: Snd, LEVELS: LEVELS, act: act, openLevel: openLevel };
})();
