// hires.js — Apple II hi-res graphics: memory layout, a tiny painter, and an NTSC artifact-colour renderer.
(function (root) {
  'use strict';
  const W = 280, H = 192;
  // colour indices: 0 black, 1 violet, 2 green, 3 white, 4 blue, 5 orange
  const PAL = [[0, 0, 0], [214, 82, 247], [61, 213, 74], [255, 255, 255], [64, 140, 255], [245, 120, 40]];

  function rowAddr(y) { return ((y & 7) << 10) | (((y >> 3) & 7) << 7) | ((y >> 6) * 40); }  // offset from $2000

  // Paint buffer: one colour index per pixel, then encode to 8192 bytes of hi-res memory.
  function Painter() { this.px = new Uint8Array(W * H); }
  Painter.prototype.set = function (x, y, c) {
    x = Math.round(x); y = Math.round(y);
    if (x >= 0 && x < W && y >= 0 && y < H) this.px[y * W + x] = c;
  };
  Painter.prototype.get = function (x, y) { return this.px[y * W + x]; };
  Painter.prototype.rect = function (x0, y0, x1, y1, c) {
    for (let y = Math.max(0, y0); y < Math.min(H, y1); y++) for (let x = Math.max(0, x0); x < Math.min(W, x1); x++) this.px[y * W + x] = c;
  };
  // filled polygon (even-odd scanline)
  Painter.prototype.poly = function (pts, c) {
    let y0 = H, y1 = 0;
    pts.forEach(function (p) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); });
    for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(H - 1, Math.ceil(y1)); y++) {
      const xs = [];
      const yc = y + 0.5;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        if ((a[1] <= yc && b[1] > yc) || (b[1] <= yc && a[1] > yc)) xs.push(a[0] + (yc - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
      }
      xs.sort(function (p, q) { return p - q; });
      for (let k = 0; k + 1 < xs.length; k += 2)
        for (let x = Math.max(0, Math.round(xs[k])); x < Math.min(W, Math.round(xs[k + 1])); x++) this.px[y * W + x] = c;
    }
  };
  Painter.prototype.disc = function (cx, cy, r, c) {
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++)
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r) this.set(x, y, c);
  };
  // 5x7 font text (uppercase, digits, few symbols)
  const FONT = {
    A: '01110100011000111111100011000110001', B: '11110100011000111110100011000111110', C: '01110100011000010000100001000101110',
    D: '11110100011000110001100011000111110', E: '11111100001000011110100001000011111', F: '11111100001000011110100001000010000',
    G: '01110100011000010111100011000101111', H: '10001100011000111111100011000110001', I: '01110001000010000100001000010001110',
    J: '00111000100001000010000101001001100', K: '10001100101010011000101001001010001', L: '10000100001000010000100001000011111',
    M: '10001110111010110101100011000110001', N: '10001100011100110101100111000110001', O: '01110100011000110001100011000101110',
    P: '11110100011000111110100001000010000', Q: '01110100011000110001101011001001101', R: '11110100011000111110101001001010001',
    S: '01111100001000001110000010000111110', T: '11111001000010000100001000010000100', U: '10001100011000110001100011000101110',
    V: '10001100011000110001100010101000100', W: '10001100011000110101101011010101010', X: '10001100010101000100010101000110001',
    Y: '10001100010101000100001000010000100', Z: '11111000010001000100010001000011111', '0': '01110100011001110101110011000101110',
    '1': '00100011000010000100001000010001110', '2': '01110100010000100010001000100011111', '3': '11111000100010000010000011000101110',
    '4': '00010001100101010010111110001000010', '5': '11111100001111000001000011000101110', '6': '00110010001000011110100011000101110',
    '7': '11111000010001000100010000100001000', '8': '01110100011000101110100011000101110', '9': '01110100011000101111000010001001100',
    '-': '00000000000000011111000000000000000', '.': '00000000000000000000000000110001100', ' ': '00000000000000000000000000000000000',
    '/': '00001000010001000100010001000010000', "'": '00100001000100000000000000000000000', '!': '00100001000010000100001000000000100'
  };
  Painter.prototype.text = function (s, x, y, c, scale) {
    scale = scale || 1;
    for (let i = 0; i < s.length; i++) {
      const g = FONT[s[i]] || FONT[' '];
      for (let gy = 0; gy < 7; gy++) for (let gx = 0; gx < 5; gx++)
        if (g[gy * 5 + gx] === '1') this.rect(x + (i * 6 + gx) * scale, y + gy * scale, x + (i * 6 + gx + 1) * scale, y + (gy + 1) * scale, c);
    }
  };

  // colour painter -> hi-res bytes. Violet/green use palette 0, blue/orange palette 1.
  function encode(p) {
    const mem = new Uint8Array(8192);
    for (let y = 0; y < H; y++) {
      const base = rowAddr(y);
      for (let b = 0; b < 40; b++) {
        let g1 = 0, g0 = 0;
        for (let k = 0; k < 7; k++) {
          const c = p.px[y * W + b * 7 + k];
          if (c === 4 || c === 5) g1++; else if (c === 1 || c === 2) g0++;
        }
        let v = g1 > g0 ? 0x80 : 0;
        for (let k = 0; k < 7; k++) {
          const x = b * 7 + k, c = p.px[y * W + x];
          let on = 0;
          if (c === 3) on = 1;
          else if (c === 1 || c === 4) on = (x % 2 === 0) ? 1 : 0;
          else if (c === 2 || c === 5) on = (x % 2 === 1) ? 1 : 0;
          if (on) v |= 1 << k;
        }
        mem[base + b] = v;
      }
    }
    return mem;
  }

  // hi-res bytes -> RGBA ImageData-like buffer (W x H), NTSC artifact colour approximation
  function render(mem, out) {
    out = out || new Uint8ClampedArray(W * H * 4);
    const on = new Uint8Array(W), pal = new Uint8Array(W);
    for (let y = 0; y < H; y++) {
      const base = rowAddr(y);
      for (let b = 0; b < 40; b++) {
        const v = mem[base + b];
        for (let k = 0; k < 7; k++) { on[b * 7 + k] = (v >> k) & 1; pal[b * 7 + k] = v >> 7; }
      }
      for (let x = 0; x < W; x++) {
        let c = 0;
        const l = x > 0 && on[x - 1], r = x < W - 1 && on[x + 1];
        if (on[x]) {
          if (l || r) c = 3;
          else c = pal[x] ? (x % 2 ? 5 : 4) : (x % 2 ? 2 : 1);
        } else if (l && r) {
          c = pal[x] ? (x % 2 ? 4 : 5) : (x % 2 ? 1 : 2);
        }
        const o = (y * W + x) * 4, rgb = PAL[c];
        out[o] = rgb[0]; out[o + 1] = rgb[1]; out[o + 2] = rgb[2]; out[o + 3] = 255;
      }
    }
    return out;
  }

  const HiRes = { W: W, H: H, PAL: PAL, rowAddr: rowAddr, Painter: Painter, encode: encode, render: render };
  if (typeof module !== 'undefined' && module.exports) module.exports = HiRes;
  else root.HiRes = HiRes;
})(typeof window !== 'undefined' ? window : this);
