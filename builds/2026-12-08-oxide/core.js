// core.js — one rescue session: reads, per-sector rows, repairs, commits, debrief. Pure logic (browser + node).
(function (root) {
  'use strict';
  const Disk = root.Disk || (typeof require !== 'undefined' ? require('./disk.js') : null);
  const NIBS = 343;

  function Session(level, seed) {
    this.level = level;
    this.rng = Disk.rng(seed == null ? level.seed : seed);
    this.media = level.tracks.map(function (t, i) {
      const secs = level.sectors.slice(i * 16, i * 16 + 16);
      const trk = Disk.buildTrack({ track: t.no, sectors: secs });
      return Disk.makeMedium(trk, t.defects || {}, t.medium || {});
    });
    this.nTracks = level.tracks.length;
    this.nSectors = 16 * this.nTracks;
    this.readsUsed = 0;
    this.readsOf = this.media.map(function () { return 0; });
    this.sec = [];
    for (let n = 0; n < this.nSectors; n++) this.sec.push({ rows: [], patches: {}, commit: null, fills: 0 });
    this.log = [];
  }

  // One revolution of track t.
  Session.prototype.read = function (t) {
    const res = Disk.readTrack(this.media[t], this.rng);
    this.readsUsed++; this.readsOf[t]++;
    const self = this;
    let got = 0;
    for (let s = 0; s < 16; s++) {
      const st = this.sec[t * 16 + s];
      const q = res.sectors[s];
      if (q) { st.rows.push({ orig: q.nibs, edits: [], incl: true, no: this.readsOf[t] }); got++; }
      else st.fills++;
    }
    return { got: got, flux: res.flux, stream: res.stream };
  };

  function applyEdits(orig, edits) {
    let row = Int16Array.from(orig);
    edits.forEach(function (e) { row = Disk.realign(row, e.pos, e.op); });
    return row;
  }
  Session.prototype.rowNibs = function (n, i) { const r = this.sec[n].rows[i]; return applyEdits(r.orig, r.edits); };
  Session.prototype.activeRows = function (n) {
    const out = [];
    for (let i = 0; i < this.sec[n].rows.length; i++) if (this.sec[n].rows[i].incl) out.push(this.rowNibs(n, i));
    return out;
  };

  // consensus of the included reads + user patches
  Session.prototype.consensus = function (n) {
    const st = this.sec[n];
    const rows = this.activeRows(n);
    const v = Disk.vote(rows);
    const nibs = Int16Array.from(v.value);
    const status = Uint8Array.from(v.status);
    Object.keys(st.patches).forEach(function (k) { nibs[k] = st.patches[k]; status[k] = 5; });
    const dec = Disk.decodeData(nibs);
    return { vote: v, nibs: nibs, status: status, dec: dec, nrows: rows.length };
  };
  // candidate values for a column across included reads, with counts
  Session.prototype.candidates = function (n, k) {
    const t = new Map();
    this.activeRows(n).forEach(function (r) { const x = r[k]; if (x >= 0) t.set(x, (t.get(x) || 0) + 1); });
    return Array.from(t.entries()).map(function (e) { return { value: e[0], count: e[1], valid: Disk.READ[e[0]] >= 0 }; })
      .sort(function (a, b) { return b.count - a.count; });
  };

  Session.prototype.toggleRow = function (n, i) { const r = this.sec[n].rows[i]; r.incl = !r.incl; };
  Session.prototype.setPatch = function (n, k, val) { if (val == null) delete this.sec[n].patches[k]; else this.sec[n].patches[k] = val; };
  Session.prototype.clearPatches = function (n) { this.sec[n].patches = {}; };
  // XOR-fix: column k of the consensus gets XORed with the checksum's delta (the repair the checksum asks for)
  Session.prototype.xorFix = function (n, k) {
    const c = this.consensus(n);
    if (!c.dec.delta || c.nibs[k] < 0) return false;
    const nv = Disk.xorFix(c.nibs[k], c.dec.delta);
    if (nv < 0) return false;
    this.sec[n].patches[k] = nv;
    return true;
  };
  Session.prototype.realignRow = function (n, i, pos, op) { this.sec[n].rows[i].edits.push({ pos: pos, op: op }); };
  Session.prototype.undoAlign = function (n, i) { this.sec[n].rows[i].edits.pop(); };

  // Try to repair a slipped read against the other included reads. Returns number of edits made.
  Session.prototype.autoAlign = function (n, i) {
    const st = this.sec[n];
    const others = [];
    for (let j = 0; j < st.rows.length; j++) if (j !== i && st.rows[j].incl) others.push(this.rowNibs(n, j));
    if (others.length < 2) return 0;
    // reference: the medoid of the other reads (the one that agrees most with the rest), not a vote that slips pollute
    let ref = others[0], bestSum = -1;
    others.forEach(function (a) {
      let sum = 0;
      others.forEach(function (b) { if (a === b) return; for (let k = 0; k < NIBS; k++) if (a[k] === b[k]) sum++; });
      if (sum > bestSum) { bestSum = sum; ref = a; }
    });
    function agree(row) { let a = 0; for (let k = 0; k < NIBS; k++) if (row[k] === ref[k]) a++; return a; }
    let made = 0;
    for (let round = 0; round < 6; round++) {
      const row = this.rowNibs(n, i);
      const base = agree(row);
      const sp = Disk.slipPoint(row, ref);
      if (sp < 0) break;
      let best = null, bestA = base;
      for (let p = Math.max(0, sp - 3); p <= Math.min(NIBS - 1, sp + 3); p++) {
        ['ins', 'del'].forEach(function (op) {
          const a = agree(Disk.realign(row, p, op));
          if (a > bestA + 6) { bestA = a; best = { pos: p, op: op }; }
        });
      }
      if (!best) break;
      this.realignRow(n, i, best.pos, best.op); made++;
    }
    return made;
  };

  Session.prototype.commitBytes = function (n, bytes) { this.sec[n].commit = { kind: 'bytes', bytes: Uint8Array.from(bytes) }; };
  Session.prototype.commitConsensus = function (n) { const c = this.consensus(n); this.commitBytes(n, c.dec.bytes); return c.dec.ok; };
  Session.prototype.markWeak = function (n) { this.sec[n].commit = { kind: 'weak' }; };
  Session.prototype.uncommit = function (n) { this.sec[n].commit = null; };

  // Auto-vote: commit every uncommitted sector with >= 2 included reads whose consensus verifies
  Session.prototype.autoVote = function () {
    let done = 0;
    for (let n = 0; n < this.nSectors; n++) {
      const st = this.sec[n];
      if (st.commit) continue;
      const c = this.consensus(n);
      if (c.nrows >= 2 && c.dec.ok) { this.commitBytes(n, c.dec.bytes); done++; }
    }
    return done;
  };

  // disputed-ness of a sector for the wedge colours
  // returns: 'blank' (never read OK), 'committed', 'weak', 'agreed' (verified, unanimous), 'recovered' (verified after a vote),
  //          'disputed' (reads disagree, checksum bad), 'unanimous-bad' (all agree, checksum bad)
  Session.prototype.sectorState = function (n) {
    const st = this.sec[n];
    if (st.commit && st.commit.kind === 'weak') return 'weak';
    const c = st.rows.length ? this.consensus(n) : null;
    let base;
    if (!c || !c.nrows) base = 'blank';
    else {
      let unan = true;
      for (let k = 0; k < NIBS; k++) if (c.vote.status[k] !== 0) { unan = false; break; }
      if (c.dec.ok) base = (unan && !Object.keys(st.patches).length) ? 'agreed' : 'recovered';
      else base = unan && c.nrows >= 2 ? 'unanimous-bad' : 'disputed';
    }
    return st.commit ? 'committed:' + base : base;
  };

  // The best-known bytes of the whole file (committed, else consensus, else zeros) for the document view
  Session.prototype.bestBytes = function (n) {
    const st = this.sec[n];
    if (st.commit && st.commit.kind === 'bytes') return st.commit.bytes;
    if (st.commit) return new Uint8Array(256);
    if (!st.rows.length) return new Uint8Array(256);
    return this.consensus(n).dec.bytes;
  };
  Session.prototype.bestFile = function () {
    const out = new Uint8Array(this.nSectors * 256);
    for (let n = 0; n < this.nSectors; n++) out.set(this.bestBytes(n), n * 256);
    return out;
  };

  // ---------- debrief ----------
  Session.prototype.grade = function () {
    const L = this.level;
    let ok = 0, corrupt = 0, lost = 0, weakOk = 0, weakBad = 0;
    const per = [];
    for (let n = 0; n < this.nSectors; n++) {
      const st = this.sec[n];
      const truth = L.truth[n];
      let r;
      if (truth === 'weak') {
        if (st.commit && st.commit.kind === 'weak') { r = 'weak-ok'; weakOk++; }
        else if (st.commit) { r = 'weak-broken'; weakBad++; corrupt++; }
        else { r = 'lost'; lost++; }
      } else if (!st.commit) { r = 'lost'; lost++; }
      else if (st.commit.kind === 'weak') { r = 'corrupt'; corrupt++; }
      else {
        let same = true;
        for (let i = 0; i < 256; i++) if (st.commit.bytes[i] !== truth[i]) { same = false; break; }
        if (same) { r = 'ok'; ok++; } else { r = 'corrupt'; corrupt++; }
      }
      per.push(r);
    }
    const total = this.nSectors;
    const good = ok + weakOk;
    const reads = this.readsUsed;
    let stars = 0;
    if (corrupt === 0 && lost === 0) stars = reads <= L.par ? 3 : 2;
    else if (corrupt === 0 && good >= Math.ceil(total * 0.75)) stars = 1;
    const boot = L.kind === 'crack' ? (weakOk === 1 && corrupt === 0 && lost === 0) : null;
    return { per: per, ok: ok, weakOk: weakOk, corrupt: corrupt, lost: lost, total: total, reads: reads, par: L.par, stars: stars, boot: boot, weakBad: weakBad };
  };

  const Core = { Session: Session };
  if (typeof module !== 'undefined' && module.exports) module.exports = Core;
  else root.Core = Core;
})(typeof window !== 'undefined' ? window : this);
