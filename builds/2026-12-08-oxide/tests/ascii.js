// node tests/ascii.js — coarse text view of the hi-res picture (no image viewer available here)
global.HiRes = require('../hires.js');
const C = require('../content.js');
const rgba = HiRes.render(C.hornetPicture());
const names = { '0,0,0': '_', '214,82,247': 'v', '61,213,74': 'g', '255,255,255': '#', '64,140,255': '.', '245,120,40': 'o' };
let out = '';
const X0 = +(process.argv[2] || 0), X1 = +(process.argv[3] || 280), SX = +(process.argv[4] || 2), SY = +(process.argv[5] || 4);
const Y0 = +(process.argv[6] || 0), Y1 = +(process.argv[7] || 192);
for (let y = Y0; y < Y1; y += SY) {
  let line = '';
  for (let x = X0; x < X1; x += SX) {
    const cnt = {};
    for (let dy = 0; dy < SY; dy++) for (let dx = 0; dx < SX; dx++) {
      const o = ((y + dy) * 280 + x + dx) * 4;
      const k = names[rgba[o] + ',' + rgba[o + 1] + ',' + rgba[o + 2]] || '?';
      cnt[k] = (cnt[k] || 0) + 1;
    }
    let best = ' ', bc = -1;
    for (const k in cnt) if (cnt[k] > bc) { bc = cnt[k]; best = k; }
    line += best;
  }
  out += line + '\n';
}
console.log(out);
