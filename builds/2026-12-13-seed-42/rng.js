// SEED 42 - bit-exact replicas of four real-world pseudo-random generators.
// NumPy legacy RandomState, MATLAB 'twister', R Mersenne-Twister (+ Inversion rnorm), CPython `random`.
// Pure functions, no DOM. Works as a browser global (window.RNG) and as a node module.
(function (root) {
  'use strict';
  var N = 624, M = 397;
  var UPPER = 0x80000000, LOWER = 0x7fffffff, MATRIX_A = 0x9908b0df;

  // ---------- MT19937 core ----------
  function MT() { this.mt = new Uint32Array(N); this.mti = N + 1; }
  MT.prototype.initGenrand = function (s) {
    var mt = this.mt;
    mt[0] = s >>> 0;
    for (var i = 1; i < N; i++) {
      var p = mt[i - 1] ^ (mt[i - 1] >>> 30);
      mt[i] = (Math.imul(1812433253, p) + i) >>> 0;
    }
    this.mti = N;
    return this;
  };
  MT.prototype.initByArray = function (key) {
    this.initGenrand(19650218);
    var mt = this.mt, i = 1, j = 0, k = Math.max(N, key.length), p;
    for (; k; k--) {
      p = mt[i - 1] ^ (mt[i - 1] >>> 30);
      mt[i] = ((mt[i] ^ Math.imul(p, 1664525)) + key[j] + j) >>> 0;
      i++; j++;
      if (i >= N) { mt[0] = mt[N - 1]; i = 1; }
      if (j >= key.length) j = 0;
    }
    for (k = N - 1; k; k--) {
      p = mt[i - 1] ^ (mt[i - 1] >>> 30);
      mt[i] = ((mt[i] ^ Math.imul(p, 1566083941)) - i) >>> 0;
      i++;
      if (i >= N) { mt[0] = mt[N - 1]; i = 1; }
    }
    mt[0] = 0x80000000;
    this.mti = N;
    return this;
  };
  MT.prototype.twist = function () {
    var mt = this.mt, kk, y;
    for (kk = 0; kk < N - M; kk++) {
      y = (mt[kk] & UPPER) | (mt[kk + 1] & LOWER);
      mt[kk] = mt[kk + M] ^ (y >>> 1) ^ ((y & 1) ? MATRIX_A : 0);
    }
    for (; kk < N - 1; kk++) {
      y = (mt[kk] & UPPER) | (mt[kk + 1] & LOWER);
      mt[kk] = mt[kk + (M - N)] ^ (y >>> 1) ^ ((y & 1) ? MATRIX_A : 0);
    }
    y = (mt[N - 1] & UPPER) | (mt[0] & LOWER);
    mt[N - 1] = mt[M - 1] ^ (y >>> 1) ^ ((y & 1) ? MATRIX_A : 0);
    this.mti = 0;
  };
  MT.prototype.u32 = function () {
    if (this.mti >= N) this.twist();
    var y = this.mt[this.mti++];
    y ^= (y >>> 11);
    y ^= (y << 7) & 0x9d2c5680;
    y ^= (y << 15) & 0xefc60000;
    y ^= (y >>> 18);
    return y >>> 0;
  };
  // 53-bit double used by NumPy, MATLAB and CPython alike
  MT.prototype.d53 = function () {
    var a = this.u32() >>> 5, b = this.u32() >>> 6;
    return (a * 67108864 + b) / 9007199254740992;
  };

  // ---------- NumPy legacy RandomState ----------
  function NumPy(seed) {
    this.mt = new MT().initGenrand(seed);
    this.hasGauss = false; this.gaussNext = 0;
  }
  NumPy.prototype.rand = function () { return this.mt.d53(); };
  NumPy.prototype.randn = function () {
    if (this.hasGauss) { this.hasGauss = false; var t = this.gaussNext; this.gaussNext = 0; return t; }
    var x1, x2, r2;
    do {
      x1 = 2 * this.mt.d53() - 1;
      x2 = 2 * this.mt.d53() - 1;
      r2 = x1 * x1 + x2 * x2;
    } while (r2 >= 1 || r2 === 0);
    var f = Math.sqrt(-2 * Math.log(r2) / r2);
    this.gaussNext = f * x1; this.hasGauss = true;
    return f * x2;
  };
  // np.random.randint(low, high): high exclusive, masked rejection on 32-bit words
  NumPy.prototype.randint = function (low, high) {
    var rng = high - 1 - low;
    if (rng <= 0) return low;
    var mask = rng;
    mask |= mask >>> 1; mask |= mask >>> 2; mask |= mask >>> 4; mask |= mask >>> 8; mask |= mask >>> 16;
    mask >>>= 0;
    var v;
    do { v = (this.mt.u32() & mask) >>> 0; } while (v > rng);
    return low + v;
  };

  // ---------- MATLAB rng(s,'twister'); rand ----------
  function Matlab(seed) { this.mt = new MT().initGenrand(seed === 0 ? 5489 : seed); }
  Matlab.prototype.rand = function () { return this.mt.d53(); };

  // ---------- R set.seed(s) with Mersenne-Twister + Inversion ----------
  var I2_32M1 = 2.328306437080797e-10;
  function R(seed) {
    var s = seed >>> 0, j;
    for (j = 0; j < 50; j++) s = (Math.imul(69069, s) + 1) >>> 0;
    var dummy = new Uint32Array(625);
    for (j = 0; j < 625; j++) { s = (Math.imul(69069, s) + 1) >>> 0; dummy[j] = s; }
    this.mt = new MT();
    this.mt.mt.set(dummy.subarray(1));
    this.mt.mti = N; // FixupSeeds: dummy[0] = 624
  }
  R.prototype.unif = function () {
    var x = this.mt.u32() * 2.3283064365386963e-10;
    if (x <= 0) return 0.5 * I2_32M1;
    if (1 - x <= 0) return 1 - 0.5 * I2_32M1;
    return x;
  };
  R.prototype.rand = R.prototype.unif;
  R.prototype.randn = function () {
    var BIG = 134217728;
    var u = this.unif();
    u = Math.trunc(BIG * u) + this.unif();
    return qnorm(u / BIG);
  };

  // Wichura AS241 (PPND16), as used by R's qnorm for lower tail, non-log p
  function qnorm(p) {
    var q = p - 0.5, r, val;
    if (Math.abs(q) <= 0.425) {
      r = 0.180625 - q * q;
      return q * (((((((r * 2509.0809287301226727 + 33430.575583588128105) * r + 67265.770927008700853) * r +
        45921.953931549871457) * r + 13731.693765509461125) * r + 1971.5909503065514427) * r +
        133.14166789178437745) * r + 3.387132872796366608) /
        (((((((r * 5226.495278852545925 + 28729.085735721942674) * r + 39307.89580009271061) * r +
          21213.794301586595867) * r + 5394.1960214247511077) * r + 687.1870074920579083) * r +
          42.313330701600911252) * r + 1.0);
    }
    r = q < 0 ? p : 1 - p;
    r = Math.sqrt(-Math.log(r));
    if (r <= 5) {
      r -= 1.6;
      val = (((((((r * 7.7454501427834140764e-4 + 0.0227238449892691845833) * r + 0.24178072517745061177) * r +
        1.27045825245236838258) * r + 3.64784832476320460504) * r + 5.7694972214606914055) * r +
        4.6303378461565452959) * r + 1.42343711074968357734) /
        (((((((r * 1.05075007164441684324e-9 + 5.475938084995344946e-4) * r + 0.0151986665636164571966) * r +
          0.14810397642748007459) * r + 0.68976733498510000455) * r + 1.6763848301838038494) * r +
          2.05319162663775882187) * r + 1.0);
    } else {
      r -= 5;
      val = (((((((r * 2.01033439929228813265e-7 + 2.71155556874348757815e-5) * r + 0.0012426609473880784386) * r +
        0.026532189526576123093) * r + 0.29656057182850489123) * r + 1.7848265399172913358) * r +
        5.4637849111641143699) * r + 6.6579046435011037772) /
        (((((((r * 2.04426310338993978564e-15 + 1.4215117583164458887e-7) * r + 1.8463183175100546818e-5) * r +
          7.868691311456132591e-4) * r + 0.0148753612908506148525) * r + 0.13692988092273580531) * r +
          0.59983220655588793769) * r + 1.0);
    }
    return q < 0 ? -val : val;
  }

  // ---------- CPython random.seed(s); random(), gauss() ----------
  function Py(seed) {
    var n = Math.abs(Math.trunc(seed)), key = [];
    if (n === 0) key = [0];
    while (n > 0) { key.push(n % 4294967296); n = Math.floor(n / 4294967296); }
    this.mt = new MT().initByArray(key);
    this.gaussNext = null;
  }
  Py.prototype.rand = function () { return this.mt.d53(); };
  Py.prototype.randn = function () {
    var z = this.gaussNext;
    this.gaussNext = null;
    if (z === null) {
      var x2pi = this.mt.d53() * 2 * Math.PI;
      var g2rad = Math.sqrt(-2 * Math.log(1 - this.mt.d53()));
      z = Math.cos(x2pi) * g2rad;
      this.gaussNext = Math.sin(x2pi) * g2rad;
    }
    return z;
  };

  // ---------- catalogue ----------
  var GENS = {
    numpy: { label: 'NumPy legacy', make: function (s) { return new NumPy(s); },
      code: { seed: 'np.random.seed(%s)', u: 'np.random.rand(%n)', n: 'np.random.randn(%n)' },
      note: 'np.random.seed(s): MT19937 seeded with init_genrand(s). rand() = 53-bit double from two 32-bit words; randn() = polar Box-Muller, the partner value is cached for the next call.' },
    matlab: { label: 'MATLAB twister', make: function (s) { return new Matlab(s); }, uniformOnly: true,
      code: { seed: 'rng(%s)', u: 'rand(%n,1)' },
      note: "rng(s,'twister'). MATLAB starts every session as rng default = seed 0, which is 5489 internally. rand uses the same 53-bit construction as NumPy. (randn uses a ziggurat we do not model.)" },
    r: { label: 'R Mersenne-Twister', make: function (s) { return new R(s); },
      code: { seed: 'set.seed(%s)', u: 'runif(%n)', n: 'rnorm(%n)' },
      note: 'set.seed(s) scrambles s with the LCG 69069*s+1 to fill the 624-word state. runif = one 32-bit word / 2^32. rnorm uses Inversion: two uniforms -> qnorm (AS241).' },
    python: { label: 'Python random', make: function (s) { return new Py(s); },
      code: { seed: 'random.seed(%s)', u: '[random.random() for _ in range(%n)]', n: '[random.gauss(0, 1) for _ in range(%n)]' },
      note: 'random.seed(s) uses init_by_array on the bytes of s (a different state from NumPy for the same s). gauss() = Box-Muller with cos/sin, the sin partner is cached.' }
  };
  var GEN_ORDER = ['numpy', 'r', 'matlab', 'python'];

  // stream(gen, seed, dist, n): array of n standardised draws (dist 'u' uniform [0,1), 'n' standard normal)
  function stream(gen, seed, dist, n) {
    var g = GENS[gen].make(seed), out = new Float64Array(n), i;
    if (dist === 'n') { for (i = 0; i < n; i++) out[i] = g.randn(); }
    else { for (i = 0; i < n; i++) out[i] = g.rand(); }
    return out;
  }

  // Seeds a sleuth would try: every seed 0..1000 plus the usual suspects (rngdetect uses 1,105)
  var COMMON = [1024, 1234, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026, 3407, 4242, 5489, 9999,
    12345, 31337, 54321, 65536, 99999, 123456, 1234567, 20240101, 42424242, 123456789, 2147483647];
  function sweepSeeds() { var a = []; for (var i = 0; i <= 1000; i++) a.push(i); return a.concat(COMMON); }

  var api = { MT: MT, NumPy: NumPy, Matlab: Matlab, R: R, Py: Py, qnorm: qnorm, GENS: GENS, GEN_ORDER: GEN_ORDER,
    stream: stream, sweepSeeds: sweepSeeds };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RNG = api;
})(typeof window !== 'undefined' ? window : this);
