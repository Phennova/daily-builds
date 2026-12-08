// node tests/content.test.js  — content sanity + writes tests/out/hornet.png for eyeballing
const fs = require('fs'), path = require('path'), zlib = require('zlib');
global.HiRes = require('../hires.js');
const C = require('../content.js');
const H = global.HiRes;
let fails = 0, passes = 0;
function ok(c, msg) { if (c) passes++; else { fails++; console.log('FAIL', msg); } }

C.WELCOME.split('\n').forEach(function (l) { ok(l.length <= 40, 'welcome <=40: ' + l.length + ' ' + l); });
C.COPYART.split('\n').forEach(function (l) { ok(l.length <= 40, 'copyart <=40: ' + l); });
C.CRACKSCREEN.split('\n').forEach(function (l) { ok(l.length === 40, 'crack ==40: ' + l.length + ' |' + l + '|'); });
const box = C.WELCOME.split('\n').slice(1, 5).map(function (l) { return l.length; });
ok(box.every(function (n) { return n === box[0]; }), 'welcome box aligned ' + box);

const t1 = C.appleText(C.WELCOME), t2 = C.appleText(C.COPYART);
console.log('welcome bytes', t1.length, 'copyart', t2.length, 'crack', C.CRACKSCREEN.length);
const prog = C.tokenize(C.NIGHTDIAL);
console.log('nightdial bytes', prog.length);
const list = C.detokenize(prog);
ok(list.length === C.NIGHTDIAL.length, 'list line count ' + list.length);
list.forEach(function (l, i) {
  const a = l.replace(/\s+/g, ''), b = C.NIGHTDIAL[i].replace(/\s+/g, '');
  ok(a === b, 'list roundtrip\n  ' + l + '\n  ' + C.NIGHTDIAL[i]);
});
console.log(list.slice(0, 6).join('\n'));

const pic = C.hornetPicture();
ok(pic.length === 8192, 'pic 8192');
const rgba = H.render(pic);
// PNG writer, 2x horizontally scaled 560x384
function png(w, h, getRGB) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; for (let x = 0; x < w; x++) { const c = getRGB(x, y); c.forEach(function (v, k) { raw[y * (w * 3 + 1) + 1 + x * 3 + k] = v; }); } }
  function chunk(t, d) { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32 ? zlib.crc32(td) : crc32(td)); return Buffer.concat([len, td, crc]); }
  function crc32(b) { let c, crc = 0xFFFFFFFF; for (let n = 0; n < b.length; n++) { c = (crc ^ b[n]) & 0xFF; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; } return (crc ^ 0xFFFFFFFF) >>> 0; }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'out', 'hornet.png'), png(560, 384, function (x, y) { const o = ((y >> 1) * 280 + (x >> 1)) * 4; return [rgba[o], rgba[o + 1], rgba[o + 2]]; }));
console.log(passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
