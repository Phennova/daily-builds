/* FORTY - HDCP 1.x key algebra + level generators. Pure, no DOM. Works in the browser (window.HDCP) and node. */
(function (root) {
  'use strict';
  const N = 40;
  const MOD = 1n << 56n;
  const MASK = MOD - 1n;
  const md = (x) => ((x % MOD) + MOD) % MOD;

  // ---------- seeded RNG ----------
  function rng(seed) {
    let a = seed >>> 0;
    const f = function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    f.int = (n) => Math.floor(f() * n);
    f.big56 = () => (BigInt(Math.floor(f() * 2 ** 28)) << 28n) | BigInt(Math.floor(f() * 2 ** 28));
    f.shuffle = (arr) => { for (let i = arr.length - 1; i > 0; i--) { const j = f.int(i + 1); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };
    f.pick = (arr) => arr[f.int(arr.length)];
    return f;
  }

  // ---------- KSVs (arrays of 40 small ints, bit i = index i) ----------
  function randomKsv(r) {
    const idx = r.shuffle([...Array(N).keys()]);
    const v = new Array(N).fill(0);
    for (let i = 0; i < 20; i++) v[idx[i]] = 1;
    return v;
  }
  const weight = (v) => v.reduce((s, x) => s + x, 0);
  const isValidKsv = (v) => v.length === N && v.every((x) => x === 0 || x === 1) && weight(v) === 20;
  function ksvHex(v) { // bit 0 = least significant, printed as 10 hex digits like a real Bksv
    let s = '';
    for (let d = 9; d >= 0; d--) {
      let n = 0;
      for (let b = 3; b >= 0; b--) n = n * 2 + (v[d * 4 + b] ? 1 : 0);
      s += n.toString(16).toUpperCase();
    }
    return s;
  }
  const ksvKey = (v) => v.join('');
  const sameKsv = (a, b) => a.every((x, i) => x === b[i]);
  function combine(coeffs, vecs) {
    const out = new Array(N).fill(0);
    coeffs.forEach((c, k) => { if (c) for (let i = 0; i < N; i++) out[i] += c * vecs[k][i]; });
    return out;
  }
  function combineKeys(coeffs, keySets) {
    const out = new Array(N).fill(0n);
    coeffs.forEach((c, k) => { if (c) for (let i = 0; i < N; i++) out[i] = md(out[i] + BigInt(c) * keySets[k][i]); });
    return out;
  }

  // ---------- the licensing authority ----------
  // Secret S (40x40, entries mod 2^56). Source keys = S a, sink keys = S^T b; Km = b^T S a on both sides.
  function authority(r) {
    const S = [];
    for (let i = 0; i < N; i++) { S.push([]); for (let j = 0; j < N; j++) S[i].push(r.big56()); }
    return S;
  }
  function sourceKeys(S, a) {
    const k = new Array(N).fill(0n);
    for (let j = 0; j < N; j++) { let s = 0n; for (let i = 0; i < N; i++) if (a[i]) s += S[j][i]; k[j] = md(s); }
    return k;
  }
  function sinkKeys(S, b) {
    const k = new Array(N).fill(0n);
    for (let i = 0; i < N; i++) { let s = 0n; for (let j = 0; j < N; j++) if (b[j]) s += S[j][i]; k[i] = md(s); }
    return k;
  }
  // Km = sum of my keys picked by the other side's KSV bits, mod 2^56
  function km(myKeys, otherKsv) { let s = 0n; for (let i = 0; i < N; i++) if (otherKsv[i]) s += myKeys[i]; return md(s); }
  const hex56 = (x) => md(x).toString(16).toUpperCase().padStart(14, '0');

  // Stand-in for HDCP's Ri (NOT the real cipher): 16-bit mix of Km and An.
  function ri(kmv, an) {
    let h = Number(kmv & 0xFFFFFFFn) ^ Math.imul(Number(kmv >> 28n), 0x9E3779B1) ^ Math.imul(an >>> 0, 0x85EBCA6B);
    h ^= h >>> 16; h = Math.imul(h, 0x7FEB352D); h ^= h >>> 15; h = Math.imul(h, 0x846CA68B); h ^= h >>> 16;
    return (h >>> 0) & 0xFFFF;
  }
  // Stand-in keystream seed (NOT the real cipher)
  function streamSeed(kmv, an, frame) {
    let h = Number(kmv & 0xFFFFFFFn) ^ Math.imul(Number(kmv >> 28n) | 1, 0x27D4EB2D) ^ Math.imul((an ^ frame) >>> 0, 0x165667B1);
    h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12;
    return (h >>> 0) || 1;
  }

  // ---------- GF(2) span bookkeeping ----------
  // All KSVs have weight 20, so they live in M = {x : sum = 0 mod 20}. Coordinates y = (x0..x38, sum/4) make M (over
  // the 2-adics) free of rank 40; y mod 2 = (x0..x38, 1) for a KSV. 40 KSVs determine every key iff these are
  // independent over GF(2).
  function gf2(v) { let m = 0n; for (let i = 0; i < 39; i++) if (v[i] & 1) m |= 1n << BigInt(i); return m | (1n << 39n); }
  class Basis {
    constructor() { this.rows = new Map(); } // pivot bit -> row
    reduce(m) {
      for (let b = 39; b >= 0; b--) { if ((m >> BigInt(b)) & 1n) { const r = this.rows.get(b); if (r === undefined) return m; m ^= r; } }
      return 0n;
    }
    add(m) {
      m = this.reduce(m);
      if (m === 0n) return false;
      let b = 39; while (!((m >> BigInt(b)) & 1n)) b--;
      this.rows.set(b, m); return true;
    }
    get rank() { return this.rows.size; }
    clone() { const c = new Basis(); c.rows = new Map(this.rows); return c; }
  }
  function rankOf(ksvs) { const B = new Basis(); ksvs.forEach((v) => B.add(gf2(v))); return B.rank; }

  function yCoord(x) {
    const s = weight(x);
    const y = x.slice(0, 39).map(BigInt);
    y.push(BigInt(s / 4));
    return y;
  }
  function invOdd(a) { a = md(a); let x = a; for (let i = 0; i < 6; i++) x = md(x * (2n - a * x)); return x; }
  function matInv(A) { // over Z/2^56; returns null if not invertible
    const n = A.length;
    const M = A.map((row, i) => row.map(md).concat(Array.from({ length: n }, (_, j) => (i === j ? 1n : 0n))));
    for (let c = 0; c < n; c++) {
      let p = -1; for (let r = c; r < n; r++) if (M[r][c] & 1n) { p = r; break; }
      if (p < 0) return null;
      [M[c], M[p]] = [M[p], M[c]];
      const iv = invOdd(M[c][c]);
      for (let j = 0; j < 2 * n; j++) M[c][j] = md(M[c][j] * iv);
      for (let r = 0; r < n; r++) {
        if (r === c || M[r][c] === 0n) continue;
        const f = M[r][c];
        for (let j = 0; j < 2 * n; j++) M[r][j] = md(M[r][j] - f * M[c][j]);
      }
    }
    return M.map((row) => row.slice(n));
  }
  // devices: [{ksv, keys}] (sink keys). Returns {W, used} with sink keys(t) = W y(t), or null if rank < 40.
  function recover(devices) {
    const B = new Basis(); const used = [];
    for (const d of devices) { if (used.length === N) break; if (B.add(gf2(d.ksv))) used.push(d); }
    if (used.length < N) return null;
    const Y = []; // Y[i][k] = y_k[i]
    const ys = used.map((d) => yCoord(d.ksv));
    for (let i = 0; i < N; i++) Y.push(ys.map((y) => y[i]));
    const Yi = matInv(Y);
    if (!Yi) return null;
    const W = [];
    for (let i = 0; i < N; i++) {
      W.push([]);
      for (let j = 0; j < N; j++) { let s = 0n; for (let k = 0; k < N; k++) s += used[k].keys[i] * Yi[k][j]; W[i].push(md(s)); }
    }
    return { W, used };
  }
  function mint(W, t) { const y = yCoord(t); return W.map((row) => { let s = 0n; for (let j = 0; j < N; j++) s += row[j] * y[j]; return md(s); }); }

  // ---------- level generators ----------
  // Assign one pattern (tuple of 0/1 per vector) to each of 40 bit positions so every vector has weight 20.
  function patternSolve(r, patterns, m) {
    for (let restart = 0; restart < 200; restart++) {
      const asg = Array.from({ length: N }, () => r.int(patterns.length));
      const w = new Array(m).fill(0);
      asg.forEach((p) => patterns[p].forEach((x, k) => { w[k] += x; }));
      const cost = (ww) => ww.reduce((s, x) => s + Math.abs(x - 20), 0);
      let c = cost(w);
      for (let it = 0; it < 4000 && c > 0; it++) {
        const pos = r.int(N), np = r.int(patterns.length), op = asg[pos];
        const w2 = w.map((x, k) => x - patterns[op][k] + patterns[np][k]);
        const c2 = cost(w2);
        if (c2 <= c || r() < 0.02) { asg[pos] = np; w.splice(0, m, ...w2); c = c2; }
      }
      if (c === 0) {
        const vecs = Array.from({ length: m }, () => new Array(N).fill(0));
        asg.forEach((p, i) => patterns[p].forEach((x, k) => { vecs[k][i] = x; }));
        const keys = new Set(vecs.map(ksvKey));
        if (keys.size === m) return vecs;
      }
    }
    throw new Error('patternSolve failed');
  }
  function allPatterns(m, ok) {
    const out = [];
    for (let b = 0; b < (1 << m); b++) { const p = []; for (let k = 0; k < m; k++) p.push((b >> k) & 1); if (ok(p)) out.push(p); }
    return out;
  }
  const bit = (x) => x === 0 || x === 1;
  const an64 = (r) => (r.int(2 ** 31) * 2 + r.int(2)) >>> 0;

  // all coefficient vectors in {-1,0,1}^n (excluding unit vectors and zero) whose combination is a valid KSV
  function validCombos(vecs) {
    const n = vecs.length, out = [];
    const total = 3 ** n;
    for (let code = 0; code < total; code++) {
      const c = []; let x = code;
      for (let k = 0; k < n; k++) { c.push((x % 3) - 1); x = Math.floor(x / 3); }
      const nz = c.filter((v) => v !== 0).length;
      if (nz < 2) continue;
      const v = combine(c, vecs);
      if (isValidKsv(v)) out.push({ coeffs: c, ksv: v });
    }
    return out;
  }

  function world(seed) {
    const r = rng(seed);
    const S = authority(r);
    const dev = (ksv) => ({ ksv, sink: sinkKeys(S, ksv), source: sourceKeys(S, ksv) });
    return { seed, r, S, dev };
  }

  function job1(w) {
    const r = w.r;
    const tv = w.dev(randomKsv(r));
    let player; do { player = w.dev(randomKsv(r)); } while (sameKsv(player.ksv, tv.ksv));
    const an = an64(r);
    const trueKm = km(player.source, tv.ksv);
    return { tv, player, an, trueKm };
  }

  function job2(w) {
    const r = w.r;
    // (d1, d2, d3, t) with t = d1 + d2 - d3 in {0,1}
    const pats = allPatterns(3, ([a, b, c]) => bit(a + b - c)).map(([a, b, c]) => [a, b, c, a + b - c]);
    const [d1, d2, d3, t] = patternSolve(r, pats, 4);
    let decoy; do { decoy = randomKsv(r); } while ([d1, d2, d3, t].some((v) => sameKsv(v, decoy)));
    const order = r.shuffle([0, 1, 2, 3]);
    const raw = [d1, d2, d3, decoy];
    const dumps = order.map((i) => w.dev(raw[i]));
    const solution = order.map((i) => [1, 1, -1, 0][i]);
    const target = w.dev(t);
    const source = w.dev(randomKsv(r));
    const an = an64(r);
    return { dumps, target, source, an, solution, trueKm: km(source.source, target.ksv) };
  }

  function job3(w) {
    const r = w.r;
    // (d1..d4) with t1 = d1 + d2 - d3 and t2 = d2 + d4 - d1 both valid
    const pats = allPatterns(4, ([a, b, c, d]) => bit(a + b - c) && bit(b + d - a)).map(([a, b, c, d]) => [a, b, c, d, a + b - c, b + d - a]);
    for (let tries = 0; tries < 50; tries++) {
      const [d1, d2, d3, d4, t1, t2] = patternSolve(r, pats, 6);
      const raw = [d1, d2, d3, d4];
      const order = r.shuffle([0, 1, 2, 3]);
      const dumpsK = order.map((i) => raw[i]);
      const combos = validCombos(dumpsK).filter((c) => !dumpsK.some((d) => sameKsv(d, c.ksv)));
      const revoked = dumpsK.slice();
      revoked.push(t1);
      // revoke every forgeable combination except one, so exactly one way out remains
      const uniq = []; combos.forEach((c) => { if (!uniq.some((u) => sameKsv(u.ksv, c.ksv))) uniq.push(c); });
      const keep = uniq.find((c) => sameKsv(c.ksv, t2));
      if (!keep || sameKsv(t1, t2)) continue;
      uniq.forEach((c) => { if (c !== keep && !revoked.some((v) => sameKsv(v, c.ksv))) revoked.push(c.ksv); });
      for (let i = 0; i < 3; i++) revoked.push(randomKsv(r)); // unrelated revoked devices, as in a real SRM
      const revokedSorted = r.shuffle(revoked.slice());
      const dumps = dumpsK.map((k) => w.dev(k));
      const source = w.dev(randomKsv(r));
      return { dumps, source, revoked: revokedSorted, an: an64(r), solution: keep.coeffs, answer: keep.ksv };
    }
    throw new Error('job3 failed');
  }

  const BRANDS = ['Vexa', 'Lumora', 'Kinsho', 'Orbis', 'Tamura', 'Nordel', 'Halcyon', 'Brisk', 'Sanwa', 'Petrov', 'Aurel', 'Moku'];
  const KINDS = ['32" LCD TV', '24" monitor', 'projector', 'AV receiver', 'HDMI switch', 'capture box', '40" LCD TV', '22" monitor', 'set-top box', 'HD recorder'];
  const SCALERS = ['SC-2210', 'MX-88', 'RT-2660', 'TV-5L', 'GM-1601'];

  // A junk-shop shelf of sinks: shared identities (same scaler firmware = same KSV), dependent KSVs, prices.
  function job4(w, size) {
    const r = w.r;
    size = size || 56;
    for (let tries = 0; tries < 100; tries++) {
      const uniq = [];
      while (uniq.length < 42) { const v = randomKsv(r); if (!uniq.some((u) => sameKsv(u, v))) uniq.push(v); }
      const items = uniq.map((ksv) => ({ ksv, shared: null }));
      // dependent over GF(2): XOR of three shelf KSVs that happens to have weight 20
      let dep = 0, guard = 0;
      while (dep < 6 && guard++ < 5000) {
        const [a, b, c] = [r.pick(uniq), r.pick(uniq), r.pick(uniq)];
        if (a === b || b === c || a === c) continue;
        const x = a.map((v, i) => v ^ b[i] ^ c[i]);
        if (!isValidKsv(x) || items.some((it) => sameKsv(it.ksv, x))) continue;
        items.push({ ksv: x, shared: null }); dep++;
      }
      // shared identities: several models running the same scaler firmware, one KSV
      const sharedSrc = r.shuffle(items.slice()).slice(0, size - items.length);
      sharedSrc.forEach((it, k) => {
        const chip = SCALERS[k % SCALERS.length];
        it.shared = chip;
        items.push({ ksv: it.ksv, shared: chip });
      });
      if (rankOf(items.map((i) => i.ksv)) < N) continue;
      r.shuffle(items);
      items.forEach((it, i) => {
        it.id = i;
        it.name = r.pick(BRANDS) + ' ' + r.pick(KINDS);
        it.price = 5 * (2 + r.int(9)); // $10..$50
        it.scaler = it.shared || r.pick(SCALERS) + '-' + (r.int(9) + 1);
        Object.assign(it, w.dev(it.ksv));
      });
      const opt = minCostBasis(items);
      if (!opt) continue;
      const budget = Math.ceil((opt.cost * 1.12) / 5) * 5;
      return { items, optCost: opt.cost, budget };
    }
    throw new Error('job4 failed');
  }
  // greedy is optimal for a min-cost basis of a matroid
  function minCostBasis(items) {
    const B = new Basis(); let cost = 0; const ids = [];
    items.slice().sort((a, b) => a.price - b.price || a.id - b.id).forEach((it) => { if (B.rank < N && B.add(gf2(it.ksv))) { cost += it.price; ids.push(it.id); } });
    return B.rank === N ? { cost, ids } : null;
  }

  function job5(w) {
    const r = w.r;
    const sources = [];
    while (sources.length < 6) { const v = randomKsv(r); if (!sources.some((s) => sameKsv(s.ksv, v))) sources.push(w.dev(v)); }
    return { sources, ans: sources.map(() => an64(r)) };
  }

  const api = {
    N, MOD, MASK, rng, randomKsv, weight, isValidKsv, ksvHex, ksvKey, sameKsv, combine, combineKeys, authority, sourceKeys,
    sinkKeys, km, hex56, ri, streamSeed, gf2, Basis, rankOf, yCoord, invOdd, matInv, recover, mint, patternSolve,
    validCombos, world, job1, job2, job3, job4, job5, minCostBasis, md,
  };
  root.HDCP = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
