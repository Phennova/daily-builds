/* 27 for 1 - PPM-C character model (order 5, with exclusions) over 27 symbols: a-z (0..25) and space (26).
   Trained on a corpus string, keeps learning from the text it is shown. */
(function (root) {
  'use strict';
  var N = 27, ORDER = 5;
  function idx(ch) { var c = ch.charCodeAt(0); return c === 32 ? 26 : c - 97; }
  function encodeText(t) { var a = new Array(t.length); for (var i = 0; i < t.length; i++) a[i] = idx(t[i]); return a; }
  function decodeSyms(a) { var s = ''; for (var i = 0; i < a.length; i++) s += a[i] === 26 ? ' ' : String.fromCharCode(97 + a[i]); return s; }

  function Model(order) {
    this.order = order == null ? ORDER : order;
    this.tabs = [];
    for (var k = 0; k <= this.order; k++) this.tabs.push(new Map());
    this.hist = [];
  }
  Model.prototype._key = function (k) {
    var h = this.hist, n = h.length, key = 0;
    for (var i = n - k; i < n; i++) key = key * N + h[i];
    return key;
  };
  Model.prototype.update = function (s) {
    var h = this.hist, n = h.length;
    for (var k = 0; k <= this.order && k <= n; k++) {
      var key = this._key(k), t = this.tabs[k], c = t.get(key);
      if (!c) { c = new Uint16Array(N); t.set(key, c); }
      c[s]++;
    }
    h.push(s);
  };
  Model.prototype.train = function (syms) { for (var i = 0; i < syms.length; i++) this.update(syms[i]); };
  // start of a new passage: forget the running context (counts are kept)
  Model.prototype.reset = function () { this.hist = []; };
  // probability vector (sums to 1, all > 0) for the next symbol
  Model.prototype.predict = function () {
    var p = new Float64Array(N), excluded = new Uint8Array(N), carry = 1, n = this.hist.length, k, s;
    for (k = Math.min(this.order, n); k >= 0; k--) {
      var c = this.tabs[k].get(this._key(k));
      if (!c) continue;
      var T = 0, D = 0;
      for (s = 0; s < N; s++) if (!excluded[s] && c[s]) { T += c[s]; D++; }
      if (D === 0) continue;
      var denom = T + D;
      for (s = 0; s < N; s++) if (!excluded[s] && c[s]) { p[s] += carry * c[s] / denom; excluded[s] = 1; }
      carry *= D / denom;
    }
    var rest = 0;
    for (s = 0; s < N; s++) if (!excluded[s]) rest++;
    if (rest) { for (s = 0; s < N; s++) if (!excluded[s]) p[s] += carry / rest; }
    else { for (s = 0; s < N; s++) p[s] += carry / N; }
    return p;
  };
  var api = { Model: Model, idx: idx, encodeText: encodeText, decodeSyms: decodeSyms, N: N };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PPM = api;
})(typeof self !== 'undefined' ? self : this);
