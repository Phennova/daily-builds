/* CROSSFIRE physics: a deliberately simple but honest 2D photon dose engine.
   Pure functions, no DOM. Works in browser (global CF) and node (module.exports).
   Patient coordinates: x to the patient's left (screen right), y posterior (screen down), cm.
   Gantry angle 0 = beam from the front (anterior), source at iso + SAD*(sin a, -cos a). */
(function (root) {
  'use strict';
  const CF = {};
  CF.GW = 160; CF.GH = 112; CF.PX = 0.25; CF.SAD = 100;
  CF.X0 = -20; CF.Y0 = -14; // grid origin (cm), covers 40 x 28 cm
  CF.DENS = { air: 0, lung: 0.25, fat: 0.92, tissue: 1.0, bone: 1.6 };

  // ---- depth-dose model -------------------------------------------------
  // TMR-like: skin-sparing build-up times exponential attenuation, normalised to its own maximum.
  CF.ENERGY = {
    6:  { name: '6 MV',  b: 0.34, mu: 0.0300, s0: 0.22 },
    15: { name: '15 MV', b: 0.68, mu: 0.0172, s0: 0.14 }
  };
  const PDD_STEP = 0.05, PDD_N = 1400;
  CF.pddTables = {};
  (function () {
    for (const e of [6, 15]) {
      const p = CF.ENERGY[e], t = new Float32Array(PDD_N);
      let mx = 0, dm = 0;
      for (let i = 0; i < PDD_N; i++) {
        const d = i * PDD_STEP;
        t[i] = (p.s0 + (1 - p.s0) * (1 - Math.exp(-d / p.b))) * Math.exp(-p.mu * d);
        if (t[i] > mx) { mx = t[i]; dm = d; }
      }
      for (let i = 0; i < PDD_N; i++) t[i] /= mx;
      p.dmax = dm; CF.pddTables[e] = t;
    }
  })();
  CF.pdd = function (energy, d) {
    const t = CF.pddTables[energy];
    let f = d / PDD_STEP; if (f < 0) f = 0;
    const i = Math.floor(f); if (i >= PDD_N - 1) return t[PDD_N - 1];
    return t[i] + (t[i + 1] - t[i]) * (f - i);
  };

  CF.erf = function (x) {
    const s = x < 0 ? -1 : 1; x = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * x);
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return s * y;
  };

  CF.TRANS = 0.015;      // leaf transmission
  CF.SCATTER_PX = 1.6;   // scatter blur sigma in pixels (0.4 cm)
  CF.PEN0 = 0.22;        // penumbra sigma at depth 0 (cm at isocentre plane)
  CF.PEN_K = 0.012;      // growth per cm of radiological depth

  // ---- geometry cache ---------------------------------------------------
  // For a beam angle: lateral coordinate u at the isocentre plane, inverse-square factor, radiological depth.
  CF.geometry = function (anat, angle) {
    anat._geo = anat._geo || new Map();
    const key = ((angle % 360) + 360) % 360;
    let g = anat._geo.get(key); if (g) return g;
    const W = CF.GW, H = CF.GH, PX = CF.PX, SAD = CF.SAD;
    const a = key * Math.PI / 180, sa = Math.sin(a), ca = Math.cos(a);
    const sx = anat.iso.x + SAD * sa, sy = anat.iso.y - SAD * ca; // source
    const dx = -sa, dy = ca, ex = ca, ey = sa;                      // beam axis, lateral axis
    const bi = anat.bodyIdx, n = bi.length;
    const u = new Float32Array(n), isl = new Float32Array(n), rad = new Float32Array(n), geo = new Float32Array(n);
    const dens = anat.dens;
    for (let k = 0; k < n; k++) {
      const idx = bi[k], ix = idx % W, iy = (idx / W) | 0;
      const x = CF.X0 + (ix + 0.5) * PX, y = CF.Y0 + (iy + 0.5) * PX;
      const along = (x - sx) * dx + (y - sy) * dy, lat = (x - anat.iso.x) * ex + (y - anat.iso.y) * ey;
      u[k] = lat * SAD / along;
      const r = Math.hypot(x - sx, y - sy);
      isl[k] = (SAD / r) * (SAD / r);
      // march toward the source, accumulating density
      const vx = (sx - x) / r, vy = (sy - y) / r, st = PX;
      let depth = 0.5 * dens[idx] * st, gd = 0, px = x, py = y;
      for (let s = 0; s < 260; s++) {
        px += vx * st; py += vy * st;
        const jx = Math.floor((px - CF.X0) / PX), jy = Math.floor((py - CF.Y0) / PX);
        if (jx < 0 || jx >= W || jy < 0 || jy >= H) break;
        const d = dens[jy * W + jx];
        depth += d * st; if (d > 0) gd += st;
      }
      rad[k] = depth; geo[k] = gd;
    }
    g = { u, isl, rad, geo, base: {} };
    anat._geo.set(key, g);
    return g;
  };

  // depth-dose * inverse-square per pixel for (angle, energy), cached
  CF.baseDose = function (anat, angle, energy) {
    const g = CF.geometry(anat, angle);
    let b = g.base[energy];
    if (!b) {
      const n = g.u.length; b = new Float32Array(n);
      for (let k = 0; k < n; k++) b[k] = CF.pdd(energy, g.rad[k]) * g.isl[k];
      g.base[energy] = b;
    }
    return g;
  };

  // add one segment (interval a..b at the isocentre plane, weight w) into the body-indexed array out
  CF.addSegment = function (anat, beam, seg, out) {
    const g = CF.baseDose(anat, beam.angle, beam.energy), base = g.base[beam.energy], u = g.u, rad = g.rad, n = u.length;
    const a = seg.a, b = seg.b, w = seg.w, T = CF.TRANS, R2 = Math.SQRT2;
    for (let k = 0; k < n; k++) {
      const s = (CF.PEN0 + CF.PEN_K * rad[k]) * R2;
      const F = 0.5 * (CF.erf((u[k] - a) / s) - CF.erf((u[k] - b) / s));
      out[k] += w * base[k] * (T + (1 - T) * F);
    }
  };

  const kernCache = {};
  function kernel(sig) {
    if (kernCache[sig]) return kernCache[sig];
    const r = Math.ceil(sig * 3), k = new Float32Array(2 * r + 1); let s = 0;
    for (let i = -r; i <= r; i++) { k[i + r] = Math.exp(-i * i / (2 * sig * sig)); s += k[i + r]; }
    for (let i = 0; i < k.length; i++) k[i] /= s;
    return (kernCache[sig] = { k, r });
  }
  // separable scatter blur on the full grid; air stays zero
  CF.blur = function (src, anat) {
    const W = CF.GW, H = CF.GH, { k, r } = kernel(CF.SCATTER_PX);
    const tmp = new Float32Array(W * H), out = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let s = 0;
      for (let i = -r; i <= r; i++) { const xx = x + i; if (xx >= 0 && xx < W) s += src[y * W + xx] * k[i + r]; }
      tmp[y * W + x] = s;
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const idx = y * W + x; if (!anat.body[idx]) continue;
      let s = 0;
      for (let i = -r; i <= r; i++) { const yy = y + i; if (yy >= 0 && yy < H) s += tmp[yy * W + x] * k[i + r]; }
      out[idx] = s;
    }
    return out;
  };

  // raw (un-normalised) dose grid for a plan; optionally per-beam grids
  CF.rawDose = function (anat, plan) {
    const n = anat.bodyIdx.length, acc = new Float32Array(n);
    for (const beam of plan.beams) for (const seg of beam.segs) if (seg.b > seg.a && seg.w > 0) CF.addSegment(anat, beam, seg, acc);
    const full = new Float32Array(CF.GW * CF.GH);
    for (let k = 0; k < n; k++) full[anat.bodyIdx[k]] = acc[k];
    return CF.blur(full, anat);
  };

  // ---- statistics -------------------------------------------------------
  function gather(anat, name, dose, gate) {
    const st = anat.structs[name];
    let sets = [st.idx];
    if (st.phases) sets = gate ? st.phases.slice(0, st.gatePhases || 3) : st.phases;
    let n = 0; for (const s of sets) n += s.length;
    const arr = new Float32Array(n); let o = 0;
    for (const s of sets) for (let i = 0; i < s.length; i++) arr[o++] = dose[s[i]];
    arr.sort();
    return arr;
  }
  CF.gather = gather;
  // dose (relative) received by at least p% of volume
  CF.Dp = function (sorted, p) { const n = sorted.length; if (!n) return 0; let i = Math.floor(n * (1 - p / 100)); if (i >= n) i = n - 1; if (i < 0) i = 0; return sorted[i]; };
  // % volume receiving at least d (relative)
  CF.Vd = function (sorted, d) {
    const n = sorted.length; if (!n) return 0;
    let lo = 0, hi = n; while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] < d) lo = m + 1; else hi = m; }
    return 100 * (n - lo) / n;
  };
  CF.dvh = function (sorted, maxRel, bins) {
    bins = bins || 120; const out = new Float32Array(bins + 1);
    for (let i = 0; i <= bins; i++) out[i] = CF.Vd(sorted, maxRel * i / bins);
    return out;
  };

  // full evaluation: normalise to PTV D95 = 1, compute stats and constraint results
  CF.evaluate = function (anat, plan) {
    const raw = CF.rawDose(anat, plan), gate = !!plan.gate;
    const ptvRaw = gather(anat, 'ptv', raw, gate);
    const d95raw = CF.Dp(ptvRaw, 95);
    const empty = !(d95raw > 1e-9);
    const norm = empty ? 0 : 1 / d95raw;
    const dose = new Float32Array(raw.length);
    if (!empty) for (let i = 0; i < raw.length; i++) dose[i] = raw[i] * norm;
    const sorted = {}, stats = {};
    for (const name of Object.keys(anat.structs)) {
      const s = gather(anat, name, dose, gate); sorted[name] = s;
      stats[name] = { dmax: s.length ? s[s.length - 1] : 0, dmean: s.length ? s.reduce((a, b) => a + b, 0) / s.length : 0, d2: CF.Dp(s, 2), d1: CF.Dp(s, 1), d98: CF.Dp(s, 98), d95: CF.Dp(s, 95) };
    }
    const rx = anat.rx;
    const results = anat.constraints.map(c => {
      const s = sorted[c.s]; let value, pass, text;
      if (c.t === 'V') {
        value = CF.Vd(s, c.at / rx); pass = value <= c.max;
        text = c.label + ': ' + value.toFixed(0) + '%' + ' (limit ' + c.max + '%)';
      } else {
        const key = { D2: 'd2', D1: 'd1', D98: 'd98', Dmax: 'dmax', Dmean: 'dmean' }[c.t];
        value = stats[c.s][key];
        if (c.min != null) { pass = value >= c.min; text = c.label + ': ' + (value * 100).toFixed(0) + '% (min ' + Math.round(c.min * 100) + '%)'; }
        else if (c.maxGy != null) { pass = value * rx <= c.maxGy; text = c.label + ': ' + (value * rx).toFixed(1) + ' Gy (limit ' + c.maxGy + ')'; }
        else { pass = value <= c.max; text = c.label + ': ' + (value * 100).toFixed(0) + '% (limit ' + Math.round(c.max * 100) + '%)'; }
      }
      return { c, value, pass: !empty && pass, text, margin: c.t === 'V' ? (c.max - value) / c.max : (c.min != null ? (value - c.min) : (c.maxGy != null ? (c.maxGy - value * rx) / c.maxGy : (c.max - value))) };
    });
    let mu = 0, nseg = 0; for (const b of plan.beams) for (const s of b.segs) if (s.b > s.a && s.w > 0) { mu += s.w * norm; nseg++; }
    return { dose, norm, sorted, stats, results, allPass: !empty && results.every(r => r.pass), empty, mu, nseg };
  };

  // penalty for optimisers: 0 when every constraint passes
  CF.penalty = function (ev) {
    if (ev.empty) return 1e3;
    let p = 0;
    for (const r of ev.results) {
      if (!r.pass) p += 1 + Math.max(0, -r.margin) * 8; else p -= 0; 
    }
    return p;
  };

  // BEV bands: projection of a structure onto the beam's lateral axis at the isocentre plane
  CF.bevBand = function (anat, name, angle) {
    const st = anat.structs[name], idx = st.idx, SAD = CF.SAD, W = CF.GW;
    const a = angle * Math.PI / 180, sa = Math.sin(a), ca = Math.cos(a);
    const sx = anat.iso.x + SAD * sa, sy = anat.iso.y - SAD * ca;
    let lo = 1e9, hi = -1e9;
    const sets = st.phases ? st.phases : [idx];
    for (const set of sets) for (let i = 0; i < set.length; i += 1) {
      const ix = set[i] % W, iy = (set[i] / W) | 0;
      const x = CF.X0 + (ix + 0.5) * CF.PX, y = CF.Y0 + (iy + 0.5) * CF.PX;
      const along = (x - sx) * -sa + (y - sy) * ca, lat = (x - anat.iso.x) * ca + (y - anat.iso.y) * sa;
      const u = lat * SAD / along; if (u < lo) lo = u; if (u > hi) hi = u;
    }
    return lo > hi ? null : [lo, hi];
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = CF; else root.CF = CF;
})(typeof self !== 'undefined' ? self : this);
