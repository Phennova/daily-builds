const assert = require('assert');
const C = require('../coder.js');
let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
function randDist(sharp) { const w = []; for (let i = 0; i < 27; i++) w.push(Math.pow(rnd(), sharp) + 1e-6); return C.quantize(w); }
function pick(f) { let r = rnd() * 65536, s = 0; while (s < 26 && r >= f[s]) { r -= f[s]; s++; } return s; }
for (let t = 0; t < 200; t++) { const f = randDist(1 + t % 12); assert.strictEqual(f.reduce((a, b) => a + b), 65536); assert(f.every(x => x >= 1)); }
let maxOver = 0;
for (let t = 0; t < 300; t++) {
  const n = 1 + Math.floor(rnd() * 200), dists = [], syms = [];
  const enc = new C.Encoder();
  for (let i = 0; i < n; i++) {
    const f = randDist(1 + Math.floor(rnd() * 30)); const s = rnd() < 0.3 ? Math.floor(rnd() * 27) : pick(f);
    dists.push(f); syms.push(s); enc.encode(f, s);
  }
  const bits = enc.finish();
  maxOver = Math.max(maxOver, bits.length - enc.ideal);
  assert(bits.length <= enc.ideal + 3, `length ${bits.length} vs ideal ${enc.ideal}`);
  const back = C.hexToBits(C.bitsToHex(bits), bits.length);
  assert.deepStrictEqual(back, bits);
  const dec = new C.Decoder(back);
  for (let i = 0; i < n; i++) assert.strictEqual(dec.decode(dists[i]), syms[i], `trial ${t} sym ${i}`);
}
{ const f = new Array(27).fill(1); f[5] = 65536 - 26; const e = new C.Encoder(); for (let i = 0; i < 1000; i++) e.encode(f, 5); const b = e.finish(); assert(b.length < 8, 'certain stream ' + b.length); }
{ const f = new Array(27).fill(1); f[5] = 65536 - 26; const e = new C.Encoder(); const syms = []; for (let i = 0; i < 50; i++) { const s = i % 2 ? 5 : 7; syms.push(s); e.encode(f, s); } const b = e.finish(); const d = new C.Decoder(b); syms.forEach(s => assert.strictEqual(d.decode(f), s)); }
console.log('coder ok; max overhead over ideal bits =', maxOver.toFixed(2));
