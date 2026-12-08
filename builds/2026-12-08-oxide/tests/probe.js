// node tests/probe.js  — calibration: error statistics vs spot strength
const D = require('../disk.js');
const r = D.rng(7);
const sectors = [];
for (let s = 0; s < 16; s++) sectors.push(new Uint8Array(256).map(function () { return r.int(256); }));
const trk = D.buildTrack({ track: 17, sectors: sectors });
const ref = D.encodeData(sectors[3]);
[0.002, 0.004, 0.008, 0.015, 0.03].forEach(function (s) {
  let slips = 0, iso = 0, fills = 0, N = 60;
  for (let t = 0; t < N; t++) {
    const med = D.makeMedium(trk, { spots: [{ sector: 3, from: 120, to: 180, s: s }] });
    const q = D.readTrack(med, r).sectors[3];
    if (!q) { fills++; continue; }
    const sp = D.slipPoint(q.nibs, ref);
    if (sp >= 0) slips++;
    else for (let i = 0; i < 343; i++) if (q.nibs[i] !== ref[i]) iso++;
  }
  console.log('s=' + s, 'slip reads', slips + '/' + N, 'isolated nibble errs/read', (iso / N).toFixed(2), 'fills', fills);
});
// address spot -> fill rate
[0.01, 0.03, 0.08].forEach(function (s) {
  let fills = 0, N = 60;
  for (let t = 0; t < N; t++) {
    const med = D.makeMedium(trk, { spots: [{ sector: 3, addr: true, s: s }] });
    if (!D.readTrack(med, r).sectors[3]) fills++;
  }
  console.log('addr s=' + s, 'fills', fills + '/' + N);
});
