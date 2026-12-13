// SEED 42 - analysis engine: decode generator streams at a word position, lag scope, seed sweep, fit, evidence.
// Pure, no DOM. Browser global window.ENGINE, or node module.
(function (root) {
  'use strict';
  var RNG = (typeof module !== 'undefined' && module.exports) ? require('./rng.js') : root.RNG;

  // ---- raw 32-bit word source for (gen, seed) ----
  // Every generator here is MT19937 underneath; what differs is seeding and how words become draws.
  function words(gen, seed, count) {
    var g = RNG.GENS[gen].make(seed), mt = g.mt, out = new Uint32Array(count);
    for (var i = 0; i < count; i++) out[i] = mt.u32();
    return out;
  }
  function d53(w, i) { return ((w[i] >>> 5) * 67108864 + (w[i + 1] >>> 6)) / 9007199254740992; }
  function runif(w, i) {
    var x = w[i] * 2.3283064365386963e-10;
    if (x <= 0) return 0.5 * 2.328306437080797e-10;
    if (1 - x <= 0) return 1 - 0.5 * 2.328306437080797e-10;
    return x;
  }

  // decode(gen, dist, W, p, n, opt) -> Float64Array of n draws starting at word p, or null if words run out.
  // opt.skip: drop this many draws first (1 = series begins on a cached Box-Muller partner)
  // opt.stride: keep every stride-th draw; opt.lo/opt.hi: randint bounds (numpy only, hi exclusive)
  function decode(gen, dist, W, p, n, opt) {
    opt = opt || {};
    var stride = opt.stride || 1, skip = opt.skip || 0, need = skip + (n - 1) * stride + 1;
    var raw = new Float64Array(need), k = 0, i = p, L = W.length;
    if (dist === 'u') {
      if (gen === 'r') { while (k < need) { if (i >= L) return null; raw[k++] = runif(W, i); i += 1; } }
      else { while (k < need) { if (i + 1 >= L) return null; raw[k++] = d53(W, i); i += 2; } }
    } else if (dist === 'n') {
      if (gen === 'numpy') {
        while (k < need) {
          var x1, x2, r2;
          do {
            if (i + 3 >= L) return null;
            x1 = 2 * d53(W, i) - 1; x2 = 2 * d53(W, i + 2) - 1; i += 4;
            r2 = x1 * x1 + x2 * x2;
          } while (r2 >= 1 || r2 === 0);
          var f = Math.sqrt(-2 * Math.log(r2) / r2);
          raw[k++] = f * x2; if (k < need) raw[k++] = f * x1;
        }
      } else if (gen === 'python') {
        while (k < need) {
          if (i + 3 >= L) return null;
          var a = d53(W, i) * 2 * Math.PI, g2 = Math.sqrt(-2 * Math.log(1 - d53(W, i + 2))); i += 4;
          raw[k++] = Math.cos(a) * g2; if (k < need) raw[k++] = Math.sin(a) * g2;
        }
      } else if (gen === 'r') {
        while (k < need) {
          if (i + 1 >= L) return null;
          var u = Math.trunc(134217728 * runif(W, i)) + runif(W, i + 1); i += 2;
          raw[k++] = RNG.qnorm(u / 134217728);
        }
      } else return null; // MATLAB randn not modelled
    } else if (dist === 'i') {
      if (gen !== 'numpy') return null;
      var rng = opt.hi - 1 - opt.lo, mask = rng;
      mask |= mask >>> 1; mask |= mask >>> 2; mask |= mask >>> 4; mask |= mask >>> 8; mask |= mask >>> 16; mask >>>= 0;
      while (k < need) {
        var v;
        do { if (i >= L) return null; v = (W[i++] & mask) >>> 0; } while (v > rng);
        raw[k++] = opt.lo + v;
      }
    }
    if (stride === 1 && skip === 0) return raw;
    var out = new Float64Array(n);
    for (var j = 0; j < n; j++) out[j] = raw[skip + j * stride];
    return out;
  }
  // words used by a decode starting at p (so the next series can be predicted to start there)
  function wordsUsed(gen, dist, W, p, n, opt) {
    var count = { i: p };
    var o = Object.assign({}, opt || {});
    var stride = o.stride || 1, skip = o.skip || 0, need = skip + (n - 1) * stride + 1, k = 0, i = p;
    if (dist === 'u') i = p + need * (gen === 'r' ? 1 : 2);
    else if (dist === 'n' && gen === 'r') i = p + need * 2;
    else if (dist === 'n' && gen === 'python') i = p + Math.ceil(need / 2) * 4;
    else if (dist === 'n' && gen === 'numpy') {
      while (k < need) {
        var x1, x2, r2;
        do { x1 = 2 * d53(W, i) - 1; x2 = 2 * d53(W, i + 2) - 1; i += 4; r2 = x1 * x1 + x2 * x2; } while (r2 >= 1 || r2 === 0);
        k += 2;
      }
    } else if (dist === 'i') {
      var rng = o.hi - 1 - o.lo, mask = rng;
      mask |= mask >>> 1; mask |= mask >>> 2; mask |= mask >>> 4; mask |= mask >>> 8; mask |= mask >>> 16; mask >>>= 0;
      while (k < need) { var v; do { v = (W[i++] & mask) >>> 0; } while (v > rng); k++; }
    }
    count.i = i;
    return count.i;
  }

  // ---- linear algebra for "data = basis + scale * draw" ----
  // basis: array of column vectors (Float64Array n). Orthonormalise once (modified Gram-Schmidt).
  function orthonormal(basis) {
    var Q = [];
    for (var b = 0; b < basis.length; b++) {
      var v = Float64Array.from(basis[b]);
      for (var q = 0; q < Q.length; q++) { var d = dot(Q[q], v); for (var i = 0; i < v.length; i++) v[i] -= d * Q[q][i]; }
      var nv = Math.sqrt(dot(v, v));
      if (nv > 1e-9) { for (var j = 0; j < v.length; j++) v[j] /= nv; Q.push(v); }
    }
    return Q;
  }
  function dot(a, b) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }
  function residual(Q, v) {
    var r = Float64Array.from(v);
    for (var q = 0; q < Q.length; q++) { var d = dot(Q[q], r); for (var i = 0; i < r.length; i++) r[i] -= d * Q[q][i]; }
    return r;
  }
  // basis for a series: constant, or piecewise linear trend with given segment starts
  function makeBasis(n, segments) {
    if (!segments || !segments.length) { var one = new Float64Array(n).fill(1); return [one]; }
    var cols = [], starts = [0].concat(segments).concat([n]);
    for (var s = 0; s < starts.length - 1; s++) {
      var a = new Float64Array(n), t = new Float64Array(n);
      for (var i = starts[s]; i < starts[s + 1]; i++) { a[i] = 1; t[i] = i - starts[s]; }
      cols.push(a, t);
    }
    return cols;
  }

  // Prepared target: data residualised against its basis
  function prepare(values, segments) {
    var n = values.length, Q = orthonormal(makeBasis(n, segments));
    var y = Float64Array.from(values), yr = residual(Q, y), ny = Math.sqrt(dot(yr, yr));
    return { n: n, Q: Q, y: y, yr: yr, ny: ny, segments: segments || null };
  }
  function corr(T, d) {
    if (!d) return 0;
    var dr = residual(T.Q, d), nd = Math.sqrt(dot(dr, dr));
    if (nd < 1e-12 || T.ny < 1e-12) return 0;
    return dot(T.yr, dr) / (T.ny * nd);
  }
  // fit data = basis*beta + scale*draw ; returns scale, basis coefficients, fitted values
  function fit(T, values, d) {
    var dr = residual(T.Q, d), scale = dot(T.yr, dr) / dot(dr, dr);
    var rest = new Float64Array(T.n);
    for (var i = 0; i < T.n; i++) rest[i] = values[i] - scale * d[i];
    var proj = new Float64Array(T.n);
    for (var q = 0; q < T.Q.length; q++) { var c = dot(T.Q[q], rest); for (var j = 0; j < T.n; j++) proj[j] += c * T.Q[q][j]; }
    var yhat = new Float64Array(T.n);
    for (var k = 0; k < T.n; k++) yhat[k] = proj[k] + scale * d[k];
    return { scale: scale, offset: T.segments ? null : proj[0], trend: proj, yhat: yhat };
  }

  // ---- lag scope: r at every word position (and cached-partner variant for Box-Muller generators) ----
  function scope(T, spec, maxPos) {
    var W = words(spec.gen, spec.seed, maxPos + spec.n * 8 * (spec.stride || 1) + 64);
    var rs = new Float64Array(maxPos + 1), best = { r: 0, p: 0, skip: 0 };
    var partner = spec.dist === 'n' && (spec.gen === 'numpy' || spec.gen === 'python');
    for (var p = 0; p <= maxPos; p++) {
      var o = { stride: spec.stride, lo: spec.lo, hi: spec.hi };
      var r = corr(T, decode(spec.gen, spec.dist, W, p, spec.n, o)), skip = 0;
      if (partner) {
        o.skip = 1;
        var r1 = corr(T, decode(spec.gen, spec.dist, W, p, spec.n, o));
        if (Math.abs(r1) > Math.abs(r)) { r = r1; skip = 1; }
      }
      rs[p] = r;
      if (Math.abs(r) > Math.abs(best.r)) best = { r: r, p: p, skip: skip };
    }
    return { rs: rs, best: best, W: W };
  }

  // ---- sweep: best |r| over positions 0..maxPos for one (gen, seed, dist) ----
  function sweepOne(T, gen, seed, dist, maxPos, opt) {
    var W = words(gen, seed, maxPos + T.n * 8 + 64), best = { r: 0, p: 0, skip: 0 };
    var partner = dist === 'n' && (gen === 'numpy' || gen === 'python');
    for (var p = 0; p <= maxPos; p++) {
      var o = { lo: opt && opt.lo, hi: opt && opt.hi };
      var r = corr(T, decode(gen, dist, W, p, T.n, o));
      if (Math.abs(r) > Math.abs(best.r)) best = { r: r, p: p, skip: 0 };
      if (partner) {
        o.skip = 1;
        r = corr(T, decode(gen, dist, W, p, T.n, o));
        if (Math.abs(r) > Math.abs(best.r)) best = { r: r, p: p, skip: 1 };
      }
    }
    return best;
  }

  // ---- replay check: how many printed values are reproduced to their printed precision ----
  function replay(values, decimals, spec, segments, W) {
    var T = prepare(values, segments);
    W = W || words(spec.gen, spec.seed, spec.p + spec.n * 8 * (spec.stride || 1) + 64);
    var d = decode(spec.gen, spec.dist, W, spec.p, values.length, { skip: spec.skip, stride: spec.stride, lo: spec.lo, hi: spec.hi });
    if (!d) return null;
    var r = corr(T, d), F, yhat;
    if (spec.dist === 'i') { F = { scale: 1, offset: 0, yhat: d }; }
    else F = fit(T, values, d);
    yhat = F.yhat;
    var tol = 0.5 * Math.pow(10, -decimals) + 1e-9, hits = 0;
    // try to snap the recipe to short numbers (e.g. 3.58 + 0.25*randn); a snapped recipe must reproduce every
    // printed digit, a raw regression fit (trend models) is allowed one printed unit of fitting error
    var nice = null, lim = tol * 2;
    if (spec.dist !== 'i' && !segments) nice = snap(values, d, F.offset, F.scale, tol);
    if (nice) { yhat = new Float64Array(d.length); for (var j = 0; j < d.length; j++) yhat[j] = nice.a + nice.s * d[j]; lim = tol * 1.02; }
    if (spec.dist === 'i') lim = 0.01;
    for (var i = 0; i < values.length; i++) if (Math.abs(values[i] - yhat[i]) <= lim) hits++;
    return { r: r, hits: hits, n: values.length, draws: d, yhat: yhat, scale: F.scale, offset: F.offset, nice: nice,
      wordsEnd: wordsUsed(spec.gen, spec.dist, W, spec.p, values.length, { skip: spec.skip, stride: spec.stride, lo: spec.lo, hi: spec.hi }) };
  }
  function snap(values, d, a, s, tol) {
    for (var da = 0; da <= 6; da++) {
      for (var ds = 0; ds <= 6; ds++) {
        var A = round(a, da), S = round(s, ds), ok = true;
        for (var i = 0; i < values.length && ok; i++) if (Math.abs(values[i] - (A + S * d[i])) > tol * 1.02) ok = false;
        if (ok) return { a: A, s: S, da: da, ds: ds };
      }
    }
    return null;
  }
  function round(x, k) { var m = Math.pow(10, k); return Math.round(x * m) / m; }

  // chance-of-coincidence estimate (log10). Each reproduced value had ~(printed unit / spread) chance of
  // landing within half a printed unit by accident; multiply by the number of hypotheses searched.
  function evidenceLog10(values, decimals, hits, trials) {
    var n = values.length, mean = 0, v = 0, i;
    for (i = 0; i < n; i++) mean += values[i] / n;
    for (i = 0; i < n; i++) v += (values[i] - mean) * (values[i] - mean) / Math.max(1, n - 1);
    var spread = Math.max(Math.sqrt(v) * 4, Math.pow(10, -decimals));
    var per = Math.log10(Math.min(1, Math.pow(10, -decimals) / spread));
    return hits * per + Math.log10(Math.max(1, trials || 1));
  }

  var api = { words: words, decode: decode, wordsUsed: wordsUsed, prepare: prepare, corr: corr, fit: fit, scope: scope,
    sweepOne: sweepOne, replay: replay, evidenceLog10: evidenceLog10, makeBasis: makeBasis };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ENGINE = api;
})(typeof window !== 'undefined' ? window : this);
