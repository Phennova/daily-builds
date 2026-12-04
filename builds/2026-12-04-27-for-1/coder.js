/* 27 for 1 - 32-bit arithmetic coder (Witten-Neal-Cleary style, bitwise output).
   All frequency tables sum to TOTAL = 65536 with every entry >= 1.
   Plain arithmetic is used (no bit ops) so values stay exact doubles (< 2^48). */
(function (root) {
  'use strict';
  var TOTAL = 65536, N = 27;
  var FULL = 4294967296, HALF = 2147483648, QUARTER = 1073741824, THREEQ = 3221225472;

  // positive weights -> integer freqs summing to TOTAL, each >= 1
  function quantize(p) {
    var n = p.length, s = 0, i;
    for (i = 0; i < n; i++) s += p[i];
    var f = new Array(n), used = 0, spare = TOTAL - n;
    for (i = 0; i < n; i++) { f[i] = 1 + Math.floor(p[i] / s * spare); used += f[i]; }
    var rem = TOTAL - used;
    var order = f.map(function (_, k) { return k; }).sort(function (a, b) { return f[b] - f[a] || a - b; });
    for (i = 0; rem > 0; i = (i + 1) % n, rem--) f[order[i]]++;
    return f;
  }
  function cumulative(f) {
    var c = new Array(f.length + 1); c[0] = 0;
    for (var i = 0; i < f.length; i++) c[i + 1] = c[i] + f[i];
    return c;
  }

  function Encoder() { this.low = 0; this.high = FULL - 1; this.pending = 0; this.bits = []; this.ideal = 0; }
  Encoder.prototype._emit = function (b) {
    this.bits.push(b);
    var o = 1 - b;
    while (this.pending > 0) { this.bits.push(o); this.pending--; }
  };
  Encoder.prototype.encode = function (f, s) {
    var lo = 0, i;
    for (i = 0; i < s; i++) lo += f[i];
    var hi = lo + f[s];
    var range = this.high - this.low + 1;
    this.high = this.low + Math.floor(range * hi / TOTAL) - 1;
    this.low = this.low + Math.floor(range * lo / TOTAL);
    this.ideal += -Math.log2(f[s] / TOTAL);
    for (;;) {
      if (this.high < HALF) this._emit(0);
      else if (this.low >= HALF) { this._emit(1); this.low -= HALF; this.high -= HALF; }
      else if (this.low >= QUARTER && this.high < THREEQ) { this.pending++; this.low -= QUARTER; this.high -= QUARTER; }
      else break;
      this.low = this.low * 2; this.high = this.high * 2 + 1;
    }
  };
  // bits that are already certain (emitted + pending carry-run)
  Encoder.prototype.settled = function () { return this.bits.length + this.pending; };
  Encoder.prototype.finish = function () {
    this.pending++;
    if (this.low < QUARTER) this._emit(0); else this._emit(1);
    return this.bits;
  };

  function Decoder(bits) {
    this.bits = bits; this.pos = 0; this.low = 0; this.high = FULL - 1; this.value = 0;
    for (var i = 0; i < 32; i++) this.value = this.value * 2 + this._next();
  }
  Decoder.prototype._next = function () { return this.pos < this.bits.length ? this.bits[this.pos++] : (this.pos++, 0); };
  Decoder.prototype.decode = function (f) {
    var range = this.high - this.low + 1;
    var target = Math.floor(((this.value - this.low + 1) * TOTAL - 1) / range);
    var s = 0, lo = 0;
    while (lo + f[s] <= target) { lo += f[s]; s++; }
    var hi = lo + f[s];
    this.high = this.low + Math.floor(range * hi / TOTAL) - 1;
    this.low = this.low + Math.floor(range * lo / TOTAL);
    for (;;) {
      if (this.high < HALF) { /* nothing */ }
      else if (this.low >= HALF) { this.low -= HALF; this.high -= HALF; this.value -= HALF; }
      else if (this.low >= QUARTER && this.high < THREEQ) { this.low -= QUARTER; this.high -= QUARTER; this.value -= QUARTER; }
      else break;
      this.low = this.low * 2; this.high = this.high * 2 + 1; this.value = this.value * 2 + this._next();
    }
    return s;
  };

  function bitsToHex(bits) {
    var h = '';
    for (var i = 0; i < bits.length; i += 4) {
      var v = 0;
      for (var j = 0; j < 4; j++) v = v * 2 + (bits[i + j] || 0);
      h += v.toString(16);
    }
    return h;
  }
  function hexToBits(h, n) {
    var b = [];
    for (var i = 0; i < h.length; i++) { var v = parseInt(h[i], 16); b.push((v >> 3) & 1, (v >> 2) & 1, (v >> 1) & 1, v & 1); }
    return n == null ? b : b.slice(0, n);
  }

  var api = { TOTAL: TOTAL, N: N, quantize: quantize, cumulative: cumulative, Encoder: Encoder, Decoder: Decoder, bitsToHex: bitsToHex, hexToBits: hexToBits };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Coder = api;
})(typeof self !== 'undefined' ? self : this);
