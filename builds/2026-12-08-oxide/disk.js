// disk.js — Apple II DOS 3.3 (16-sector) disk format, physical medium + flux read simulation, vote tools.
// Pure logic, no DOM. Works in the browser (window.Disk) and in node (module.exports).
(function (root) {
  'use strict';

  // ---------- RNG ----------
  function rng(seed) {
    let a = seed >>> 0;
    const f = function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    f.gauss = function () {
      let u = 0, v = 0;
      while (u === 0) u = f();
      while (v === 0) v = f();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    };
    f.int = function (n) { return Math.floor(f() * n); };
    return f;
  }

  // ---------- GCR tables ----------
  // DOS 3.3 6-and-2 write translate table: 64 disk bytes, high bit set, at least one pair of adjacent 1s
  // among bits 6..0, no more than one pair of consecutive 0s; $AA and $D5 reserved for marks.
  const WRITE = [
    0x96, 0x97, 0x9A, 0x9B, 0x9D, 0x9E, 0x9F, 0xA6, 0xA7, 0xAB, 0xAC, 0xAD, 0xAE, 0xAF, 0xB2, 0xB3,
    0xB4, 0xB5, 0xB6, 0xB7, 0xB9, 0xBA, 0xBB, 0xBC, 0xBD, 0xBE, 0xBF, 0xCB, 0xCD, 0xCE, 0xCF, 0xD3,
    0xD6, 0xD7, 0xD9, 0xDA, 0xDB, 0xDC, 0xDD, 0xDE, 0xDF, 0xE5, 0xE6, 0xE7, 0xE9, 0xEA, 0xEB, 0xEC,
    0xED, 0xEE, 0xEF, 0xF2, 0xF3, 0xF4, 0xF5, 0xF6, 0xF7, 0xF9, 0xFA, 0xFB, 0xFC, 0xFD, 0xFE, 0xFF
  ];
  const READ = new Int16Array(256).fill(-1);
  WRITE.forEach(function (b, i) { READ[b] = i; });

  const ADDR_PRO = [0xD5, 0xAA, 0x96];
  const DATA_PRO = [0xD5, 0xAA, 0xAD];
  const EPI = [0xDE, 0xAA, 0xEB];
  const NIBS = 343;          // 342 data nibbles + checksum
  const AUX = 86;            // 2-bit groups first

  function enc44(b) { return [((b >> 1) | 0xAA) & 0xFF, (b | 0xAA) & 0xFF]; }
  function dec44(a, b) { return (((a << 1) | 1) & b) & 0xFF; }

  // Pre-nibble: 256 bytes -> 342 six-bit values. Values 0..85 hold the low two bits (swapped, as DOS 3.3 does)
  // of bytes i, i+86, i+172; values 86..341 hold the high six bits of each byte.
  function prenibble(bytes) {
    const buf = new Uint8Array(342);
    for (let i = 0; i < 256; i++) {
      const v = bytes[i];
      const low = ((v & 1) << 1) | ((v & 2) >> 1);
      buf[i % AUX] |= low << (2 * Math.floor(i / AUX));
      buf[AUX + i] = v >> 2;
    }
    return buf;
  }
  function postnibble(buf) {
    const out = new Uint8Array(256);
    for (let i = 0; i < 256; i++) {
      const low = (buf[i % AUX] >> (2 * Math.floor(i / AUX))) & 3;
      const sw = ((low & 1) << 1) | ((low & 2) >> 1);
      out[i] = ((buf[AUX + i] & 63) << 2) | sw;
    }
    return out;
  }
  // 256 bytes -> 343 disk nibbles (XOR chain + checksum)
  function encodeData(bytes) {
    const buf = prenibble(bytes);
    const out = new Uint8Array(NIBS);
    let prev = 0;
    for (let i = 0; i < 342; i++) { out[i] = WRITE[buf[i] ^ prev]; prev = buf[i]; }
    out[342] = WRITE[prev];
    return out;
  }
  // 343 disk nibbles (numbers, -1 = missing) -> decoded result.
  // delta = what the checksum nibble says the accumulated XOR error is (0 = checksum OK).
  function decodeData(nibs) {
    const buf = new Uint8Array(342);
    const invalid = [];
    let prev = 0;
    for (let i = 0; i < 342; i++) {
      const n = nibs[i];
      let v = n >= 0 ? READ[n & 0xFF] : -1;
      if (v < 0) { invalid.push(i); v = 0; }
      const x = v ^ prev;
      buf[i] = x; prev = x;
    }
    const c = nibs[342] >= 0 ? READ[nibs[342] & 0xFF] : -1;
    if (c < 0) invalid.push(342);
    const delta = (c < 0 ? 0 : c) ^ prev;
    return { buf: buf, bytes: postnibble(buf), delta: delta, ok: delta === 0 && invalid.length === 0, invalid: invalid };
  }
  // Fix a single wrong nibble k by XORing its six-bit value with delta.
  function xorFix(nib, delta) {
    const v = READ[nib & 0xFF];
    if (v < 0) return -1;
    return WRITE[v ^ delta];
  }
  // Which decoded byte indices does a single-nibble error at position k corrupt? (k < 342)
  function smearOf(k) {
    const hit = [];
    for (let i = 0; i < 256; i++) {
      if (AUX + i >= k || (i % AUX) >= k) hit.push(i);
    }
    return hit;
  }

  // ---------- Track layout ----------
  // bits: Uint8Array of 0/1 cells (4 us each). Self-sync = FF + two 0 cells.
  function buildTrack(opts) {
    const vol = opts.vol == null ? 254 : opts.vol;
    const trk = opts.track;
    const bits = [];
    const map = [];
    function nib(b) { for (let k = 7; k >= 0; k--) bits.push((b >> k) & 1); }
    function sync(n) { for (let j = 0; j < n; j++) { nib(0xFF); bits.push(0, 0); } }
    sync(opts.gap1 || 40);
    for (let s = 0; s < 16; s++) {
      const m = { sector: s };
      m.addrBit = bits.length;
      ADDR_PRO.forEach(nib);
      const fields = [vol, trk, s, vol ^ trk ^ s];
      fields.forEach(function (f) { const e = enc44(f); nib(e[0]); nib(e[1]); });
      EPI.forEach(nib);
      sync(opts.gap2 || 6);
      m.dataProBit = bits.length;
      DATA_PRO.forEach(nib);
      const data = encodeData(opts.sectors[s]);
      m.nibBit = new Int32Array(NIBS);
      for (let i = 0; i < NIBS; i++) { m.nibBit[i] = bits.length; nib(data[i]); }
      m.endBit = bits.length;
      EPI.forEach(nib);
      sync(opts.gap3 || 16);
      map.push(m);
    }
    return { bits: Uint8Array.from(bits), map: map, vol: vol, track: trk };
  }

  // ---------- Physical medium ----------
  // defects (per track):
  //   spots:     [{sector, from, to, s, grow, addr}] nibble range inside the data field (or addr:true = address field)
  //              s = per-transition dropout probability (and spurious/jitter scale); grow = added to s per read
  //   scratches: [{sector, nib, delta}] a permanent defect: the stored nibble becomes WRITE[v ^ delta]
  //   weak:      [{sector, from, to}] unmagnetised cells (from nibble 'from' to 'to' in the data field)
  function makeMedium(track, defects, opts) {
    defects = defects || {};
    opts = opts || {};
    const bits = Uint8Array.from(track.bits);
    const n = bits.length;
    const weak = new Uint8Array(n);
    const spotS = new Float32Array(n);     // dropout prob per cell
    const spots = [];
    (defects.scratches || []).forEach(function (sc) {
      const at = track.map[sc.sector].nibBit[sc.nib];
      let b = 0;
      for (let k = 0; k < 8; k++) b = (b << 1) | bits[at + k];
      const nb = xorFix(b, sc.delta);
      for (let k = 0; k < 8; k++) bits[at + k] = (nb >> (7 - k)) & 1;
    });
    (defects.weak || []).forEach(function (w) {
      const m = track.map[w.sector];
      const a = m.nibBit[w.from];
      const b = w.to >= NIBS ? m.endBit : m.nibBit[w.to];
      for (let i = a; i < b; i++) { weak[i] = 1; bits[i] = 0; }
    });
    (defects.spots || []).forEach(function (sp) {
      const m = track.map[sp.sector];
      let a, b;
      if (sp.addr) { a = m.addrBit; b = m.addrBit + 14 * 8; }
      else { a = m.nibBit[Math.max(0, sp.from)]; b = sp.to >= NIBS ? m.endBit : m.nibBit[sp.to]; }
      spots.push({ a: a, b: b, s: sp.s, grow: sp.grow || 0, sector: sp.sector, addr: !!sp.addr });
    });
    return {
      track: track, bits: bits, weak: weak, spots: spots, n: n,
      jitter: opts.jitter == null ? 0.06 : opts.jitter,   // cells, 1 sigma
      noise: opts.noise || 0,                              // background dropout prob
      reads: 0
    };
  }

  function spotAt(med) {
    const s = new Float32Array(med.n);
    med.spots.forEach(function (sp) {
      const len = sp.b - sp.a;
      for (let i = sp.a; i < sp.b; i++) {
        // soft edges
        const e = Math.min(i - sp.a, sp.b - 1 - i);
        const w = Math.min(1, (e + 4) / Math.max(8, len * 0.15));
        s[i] = Math.max(s[i], sp.s * w);
      }
    });
    return s;
  }

  // One revolution (+ overlap) through the head. Returns flux transition times (us) relative to read start.
  function readFlux(med, r, opts) {
    opts = opts || {};
    const CELL = 4;
    const n = med.n;
    const start = opts.start == null ? r.int(n) : opts.start;
    const len = n + (opts.overlap || 3600);
    const s = spotAt(med);
    const times = [];
    const speed = opts.speed || 1;
    for (let j = 0; j < len; j++) {
      const i = (start + j) % n;
      const sp = s[i] + med.noise;
      let flux = 0;
      if (med.weak[i]) {
        // AGC turns up the gain on a flux-free area: noise transitions at random
        flux = r() < 0.42 ? 1 : 0;
      } else if (med.bits[i]) {
        flux = r() < sp ? 0 : 1;
      } else {
        flux = r() < sp * 0.35 ? 1 : 0;
      }
      if (flux) {
        const jit = (med.jitter + sp * 2.2) * r.gauss();
        times.push((j + 0.5 + jit) * CELL * speed);
      }
    }
    return { times: Float64Array.from(times), start: start };
  }

  // Data separator: intervals -> bit cells; then the Disk II state machine: shift left, latch when bit 7 is set.
  function nibblize(times, cell) {
    cell = cell || 4;
    const nibs = [], at = [];
    let reg = 0, regStart = 0, prev = 0;
    for (let k = 0; k < times.length; k++) {
      const t = times[k];
      let cells = Math.round((t - prev) / cell);
      if (cells < 1) cells = 1;
      for (let z = 0; z < cells; z++) {
        const bit = z === cells - 1 ? 1 : 0;
        if (reg === 0) { if (!bit) continue; regStart = prev + z * cell; }
        reg = ((reg << 1) | bit) & 0xFF;
        if (reg & 0x80) { nibs.push(reg); at.push(regStart); reg = 0; }
      }
      prev = t;
    }
    return { nibs: Uint8Array.from(nibs), at: Float64Array.from(at) };
  }

  // Find sectors in a nibble stream. Returns array[16] of {nibs:Int16Array(343), at:Float64Array} or null.
  function extract(stream, trackNo) {
    const nibs = stream.nibs;
    const out = new Array(16).fill(null);
    const L = nibs.length;
    for (let i = 0; i + 14 < L; i++) {
      if (nibs[i] !== 0xD5 || nibs[i + 1] !== 0xAA || nibs[i + 2] !== 0x96) continue;
      const f = [];
      for (let k = 0; k < 4; k++) f.push(dec44(nibs[i + 3 + 2 * k], nibs[i + 4 + 2 * k]));
      if ((f[0] ^ f[1] ^ f[2]) !== f[3]) continue;           // address checksum
      if (f[1] !== trackNo || f[2] > 15) continue;
      if (out[f[2]]) continue;
      // data prologue must follow within a short window
      let d = -1;
      for (let j = i + 11; j < Math.min(L - 3, i + 40); j++) {
        if (nibs[j] === 0xD5 && nibs[j + 1] === 0xAA && nibs[j + 2] === 0xAD) { d = j + 3; break; }
      }
      if (d < 0 || d + NIBS > L) continue;
      const row = new Int16Array(NIBS);
      const at = new Float64Array(NIBS);
      for (let k = 0; k < NIBS; k++) { row[k] = nibs[d + k]; at[k] = stream.at[d + k]; }
      out[f[2]] = { nibs: row, at: at, vol: f[0] };
    }
    return out;
  }

  // One full read of the medium: flux -> nibbles -> sectors. Applies wear afterwards.
  function readTrack(med, r, opts) {
    const flux = readFlux(med, r, opts);
    const stream = nibblize(flux.times, 4);
    const sectors = extract(stream, med.track.track);
    med.reads++;
    med.spots.forEach(function (sp) { sp.s = Math.min(0.9, sp.s + sp.grow); });
    return { flux: flux, stream: stream, sectors: sectors };
  }

  // ---------- Vote ----------
  // rows: array of Int16Array/arrays of length 343 with values 0..255 or -1 (gap). Returns per-column results.
  // status: 0 unanimous, 1 majority, 2 tie, 3 only invalid GCR, 4 nothing
  function vote(rows) {
    const value = new Int16Array(NIBS).fill(-1);
    const status = new Uint8Array(NIBS);
    const support = new Uint8Array(NIBS);
    const voters = new Uint8Array(NIBS);
    for (let i = 0; i < NIBS; i++) {
      const tally = new Map();
      let present = 0, valid = 0;
      for (let r = 0; r < rows.length; r++) {
        const v = rows[r][i];
        if (v == null || v < 0) continue;
        present++;
        if (READ[v] < 0) continue;
        valid++;
        tally.set(v, (tally.get(v) || 0) + 1);
      }
      voters[i] = valid;
      if (!present) { status[i] = 4; continue; }
      if (!valid) { status[i] = 3; continue; }
      let best = -1, bc = 0, second = 0;
      tally.forEach(function (c, v) {
        if (c > bc) { second = bc; bc = c; best = v; } else if (c > second) second = c;
      });
      value[i] = best; support[i] = bc;
      status[i] = (tally.size === 1 && valid === present) ? 0 : (bc > second ? 1 : 2);
    }
    return { value: value, status: status, support: support, voters: voters };
  }
  // the naive approach: decode every read on its own, then vote bytes
  function byteVote(rows) {
    const dec = rows.map(function (r) { return decodeData(r).bytes; });
    const out = new Uint8Array(256);
    for (let i = 0; i < 256; i++) {
      const t = new Map(); let best = 0, bc = 0;
      dec.forEach(function (d) { const c = (t.get(d[i]) || 0) + 1; t.set(d[i], c); if (c > bc) { bc = c; best = d[i]; } });
      out[i] = best;
    }
    return out;
  }
  // realign a row: insert a gap (-1) or delete the nibble at pos; length stays 343
  function realign(row, pos, op) {
    const a = Array.from(row);
    if (op === 'ins') { a.splice(pos, 0, -1); a.length = NIBS; }
    else { a.splice(pos, 1); a.push(-1); }
    return Int16Array.from(a);
  }
  // first column from which a row disagrees with a reference for most of the remaining columns (slip finder)
  function slipPoint(row, ref) {
    let best = -1, bestScore = 0;
    let after = 0;
    const dis = new Uint8Array(NIBS);
    for (let i = 0; i < NIBS; i++) dis[i] = (row[i] >= 0 && ref[i] >= 0 && row[i] !== ref[i]) ? 1 : 0;
    const suffix = new Int32Array(NIBS + 1);
    for (let i = NIBS - 1; i >= 0; i--) suffix[i] = suffix[i + 1] + dis[i];
    for (let i = 0; i < NIBS - 8; i++) {
      after = suffix[i] / (NIBS - i);
      const before = i ? (suffix[0] - suffix[i]) / i : 0;
      const sc = after - before;
      if (after > 0.5 && sc > bestScore) { bestScore = sc; best = i; }
    }
    return best;
  }

  const Disk = {
    rng: rng, WRITE: WRITE, READ: READ, NIBS: NIBS, AUX: AUX,
    enc44: enc44, dec44: dec44, prenibble: prenibble, postnibble: postnibble,
    encodeData: encodeData, decodeData: decodeData, xorFix: xorFix, smearOf: smearOf,
    buildTrack: buildTrack, makeMedium: makeMedium, readFlux: readFlux, nibblize: nibblize,
    extract: extract, readTrack: readTrack, vote: vote, byteVote: byteVote, realign: realign, slipPoint: slipPoint
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Disk;
  else root.Disk = Disk;
})(typeof window !== 'undefined' ? window : this);
