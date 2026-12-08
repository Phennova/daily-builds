// node tests/disk.test.js
const D = require('../disk.js');
let fails = 0, passes = 0;
function ok(c, msg) { if (c) passes++; else { fails++; console.log('FAIL', msg); } }

// GCR table rules
ok(D.WRITE.length === 64 && new Set(D.WRITE).size === 64, '64 unique entries');
D.WRITE.forEach(function (b) {
  ok(b & 0x80, 'high bit ' + b.toString(16));
  const s = b.toString(2);
  ok(!/000/.test(s), 'no 3 zeros ' + s);
  ok((s.match(/00/g) || []).length <= 1, 'max one 00 pair ' + s);
  ok(/11/.test(s.slice(1)), 'adjacent ones in bits 6..0 ' + s);
  ok(b !== 0xAA && b !== 0xD5, 'reserved');
});
// every byte that satisfies the rules (except reserved) is in the table
let cand = 0;
for (let b = 0x80; b < 256; b++) {
  const s = b.toString(2);
  if (!/000/.test(s) && (s.match(/00/g) || []).length <= 1 && /11/.test(s.slice(1)) && b !== 0xAA && b !== 0xD5) cand++;
}
ok(cand === 64, 'exactly 64 legal disk bytes, got ' + cand);

// 4-and-4
for (let b = 0; b < 256; b++) { const e = D.enc44(b); ok(D.dec44(e[0], e[1]) === b, '44 ' + b); }

// 6-and-2 round trip
const r = D.rng(42);
for (let t = 0; t < 50; t++) {
  const data = new Uint8Array(256).map(function () { return r.int(256); });
  const nibs = D.encodeData(data);
  ok(nibs.length === 343, 'len');
  const dec = D.decodeData(Array.from(nibs));
  ok(dec.ok && dec.delta === 0, 'checksum ok');
  ok(dec.bytes.every(function (v, i) { return v === data[i]; }), 'roundtrip');
}

// smear + delta repair
const text = new Uint8Array(256);
for (let i = 0; i < 256; i++) text[i] = 0xA0 + (i % 26) + 1;
const good = Array.from(D.encodeData(text));
const k = 86 + 100, delta = 0x15;
const bad = good.slice(); bad[k] = D.xorFix(bad[k], delta);
const db = D.decodeData(bad);
ok(db.delta === delta, 'checksum reports delta ' + db.delta);
ok(db.bytes.slice(0, 100).every(function (v, i) { return v === text[i]; }), 'before k intact');
ok(db.bytes.slice(100).every(function (v, i) { return v === (text[100 + i] ^ (delta << 2)); }), 'after k all xor delta<<2');
ok(D.smearOf(k).length === 156 && D.smearOf(k)[0] === 100, 'smearOf main');
ok(D.smearOf(10).length === 256, 'smearOf aux hits all');
const fixed = bad.slice(); fixed[k] = D.xorFix(fixed[k], db.delta);
ok(D.decodeData(fixed).ok, 'xor fix restores checksum');
// wrong place also zeroes the checksum but leaves garbage: checksum is not proof
const wrong = bad.slice(); wrong[k + 20] = D.xorFix(wrong[k + 20], db.delta);
const dw = D.decodeData(wrong);
ok(dw.delta === 0 && !dw.bytes.every(function (v, i) { return v === text[i]; }), 'misplaced fix passes checksum but is wrong');

// nibble vote vs byte vote: three reads each with one error at a different place
const rows = [good.slice(), good.slice(), good.slice()];
rows[0][90] = D.xorFix(rows[0][90], 3);
rows[1][150] = D.xorFix(rows[1][150], 9);
rows[2][250] = D.xorFix(rows[2][250], 33);
const v = D.vote(rows);
const vd = D.decodeData(Array.from(v.value));
ok(vd.ok && vd.bytes.every(function (x, i) { return x === text[i]; }), 'nibble vote perfect');
const bv = D.byteVote(rows);
const bvWrong = Array.from(bv).filter(function (x, i) { return x !== text[i]; }).length;
ok(bvWrong > 50, 'byte vote fails on many bytes: ' + bvWrong);

// track build + clean read
const sectors = [];
for (let s = 0; s < 16; s++) sectors.push(new Uint8Array(256).map(function () { return r.int(256); }));
const trk = D.buildTrack({ track: 17, sectors: sectors });
console.log('track bits', trk.bits.length);
const med = D.makeMedium(trk, {}, { jitter: 0.06 });
for (let t = 0; t < 5; t++) {
  const rd = D.readTrack(med, r);
  let good16 = 0;
  rd.sectors.forEach(function (sec, s) {
    if (!sec) return;
    const d = D.decodeData(Array.from(sec.nibs));
    if (d.ok && d.bytes.every(function (x, i) { return x === sectors[s][i]; })) good16++;
  });
  ok(good16 === 16, 'clean read decodes all 16 sectors, got ' + good16);
}

// spots cause errors, wear increases them
const med2 = D.makeMedium(trk, { spots: [{ sector: 3, from: 120, to: 220, s: 0.01, grow: 0.01 }] });
const errs = [];
for (let t = 0; t < 8; t++) {
  const rd = D.readTrack(med2, r);
  const sec = rd.sectors[3];
  if (!sec) { errs.push(343); continue; }
  let e = 0; const ref = D.encodeData(sectors[3]);
  for (let i = 0; i < 343; i++) if (sec.nibs[i] !== ref[i]) e++;
  errs.push(e);
  ok(rd.sectors.every(function (q, s) { return s === 3 || (q && D.decodeData(Array.from(q.nibs)).ok); }), 'other sectors unaffected');
}
console.log('spot errors per read (wearing):', errs.join(' '));
ok(errs.slice(5).reduce((a, b) => a + b) >= errs.slice(0, 3).reduce((a, b) => a + b), 'wear increases errors');

// scratch: consistent defect
const med3 = D.makeMedium(trk, { scratches: [{ sector: 5, nib: 200, delta: 0x21 }] });
const sc = [];
for (let t = 0; t < 3; t++) sc.push(D.readTrack(med3, r).sectors[5].nibs);
const v3 = D.vote(sc);
ok(v3.status[200] === 0, 'scratch is unanimous');
ok(D.decodeData(Array.from(v3.value)).delta === 0x21, 'scratch shows as delta');

// weak bits: reads differ every time
const med4 = D.makeMedium(trk, { weak: [{ sector: 9, from: 200, to: 343 }] });
const wk = [];
for (let t = 0; t < 3; t++) { const q = D.readTrack(med4, r).sectors[9]; ok(!!q, 'weak sector still found'); if (q) wk.push(q.nibs); }
let diff = 0;
for (let i = 200; i < 343; i++) if (wk[0][i] !== wk[1][i]) diff++;
ok(diff > 80, 'weak area differs between reads: ' + diff);
let same = 0;
for (let i = 0; i < 200; i++) if (wk[0][i] === wk[1][i]) same++;
ok(same === 200, 'before weak area identical');

// realign / slip finder
const slipped = D.realign(Int16Array.from(good), 120, 'del');
const sp = D.slipPoint(slipped, good);
ok(Math.abs(sp - 120) <= 2, 'slip found near 120: ' + sp);
const back = D.realign(slipped, sp, 'ins');
let match = 0; for (let i = 0; i < 343; i++) if (back[i] === good[i]) match++;
ok(match >= 340, 'realign restores: ' + match);

console.log(passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
