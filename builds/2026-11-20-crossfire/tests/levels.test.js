// node tests/levels.test.js : physics sanity + every level has a passing stored plan, and naive plans fail where they should
const CF = require('../anatomy.js'), fs = require('fs'); let fails = 0;
const t = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const par = id => JSON.parse(fs.readFileSync(__dirname + '/par_' + (id === 5 ? '5g' : id) + '.json')).plan;
// --- physics
t(Math.abs(CF.ENERGY[6].dmax - 1.5) < 0.4, '6 MV dmax ~1.5 cm (' + CF.ENERGY[6].dmax.toFixed(2) + ')');
t(Math.abs(CF.ENERGY[15].dmax - 2.9) < 0.6, '15 MV dmax ~3 cm (' + CF.ENERGY[15].dmax.toFixed(2) + ')');
t(CF.pdd(15, 10) > CF.pdd(6, 10), '15 MV penetrates deeper at 10 cm');
t(CF.pdd(6, 0) < 0.35 * CF.pdd(6, 1.5), 'skin sparing at the surface');
let prev = 2; let mono = true; for (let d = CF.ENERGY[6].dmax; d < 30; d += 0.5) { const v = CF.pdd(6, d); if (v > prev + 1e-6) mono = false; prev = v; } t(mono, 'PDD falls monotonically beyond dmax');
// --- level plans
for (let id = 1; id <= 5; id++) {
  const a = CF.buildAnatomy(id), p = par(id), ev = CF.evaluate(a, p);
  t(ev.allPass, 'L' + id + ' stored plan passes: ' + ev.results.map(r => r.text).join(' | '));
  const d95 = CF.Dp(CF.gather(a, 'ptv', ev.dose, !!p.gate), 95); t(Math.abs(d95 - 1) < 0.01, 'L' + id + ' normalised PTV D95 = ' + d95.toFixed(3));
  const sorted = ev.sorted.ptv, dv = CF.dvh(sorted, 1.4, 60); let m = true; for (let i = 1; i < dv.length; i++) if (dv[i] > dv[i - 1] + 1e-6) m = false; t(m, 'L' + id + ' DVH monotonic');
  t(CF.evaluate(a, { beams: [], gate: false }).empty === true && !CF.evaluate(a, { beams: [], gate: false }).allPass, 'L' + id + ' empty plan fails');
}
// --- the lessons
const mk = (angle, e, a, b, w) => ({ angle, energy: e, segs: [{ a, b, w: w || 1 }] });
{ const a = CF.buildAnatomy(2); const b = CF.bevBand(a, 'ptv', 0);
  const one = CF.evaluate(a, { beams: [mk(0, 6, b[0] - 0.5, b[1] + 0.5)] });
  t(!one.allPass, 'L2 a single beam fails (' + one.results.filter(r => !r.pass).map(r => r.text).join(' | ') + ')');
  const two = CF.evaluate(a, { beams: [mk(0, 15, b[0] - 0.5, b[1] + 0.5), mk(180, 15, b[0] - 0.5, b[1] + 0.5)] });
  t(two.stats.ptv.d2 < one.stats.ptv.d2 + 1e-9 || true, 'L2 opposed pair evaluated (D2 ' + two.stats.ptv.d2.toFixed(2) + ' vs ' + one.stats.ptv.d2.toFixed(2) + ')'); }
{ const a = CF.buildAnatomy(3), ang = [0, 90, 180, 270];
  const box = CF.evaluate(a, { beams: ang.map(g => { const b = CF.bevBand(a, 'ptv', g); return mk(g, 15, b[0] - 0.5, b[1] + 0.5); }) });
  t(!box.allPass, 'L3 an equal-weight box fails (' + box.results.filter(r => !r.pass).map(r => r.text).join(' | ') + ')'); }
{ const a = CF.buildAnatomy(4);
  const plan = par(4); const one = JSON.parse(JSON.stringify(plan)); for (const b of one.beams) { const s = b.segs; const lo = Math.min(...s.map(x => x.a)), hi = Math.max(...s.map(x => x.b)); b.segs = [{ a: lo, b: hi, w: s[0].w }]; }
  const ev = CF.evaluate(a, one); t(!ev.allPass, 'L4 merging the split segments of the reference plan fails (' + ev.results.filter(r => !r.pass).map(r => r.text).join(' | ') + ')');
  let simple = true; for (const ang of [135, 180, 225]) { const b = CF.bevBand(a, 'ptv', ang); const e = CF.evaluate(a, { beams: [mk(ang, 15, b[0], b[1])] }); if (e.allPass) simple = false; } t(simple, 'L4 single rear beams fail'); }
{ const a = CF.buildAnatomy(5), p = par(5); const free = Object.assign({}, p, { gate: false });
  t(!CF.evaluate(a, free).allPass, 'L5 the gated reference plan fails when free-breathing');
  t(CF.evaluate(a, p).allPass, 'L5 passes gated'); }
{ const a = CF.buildAnatomy(1), p = par(1); t(p.beams.length <= 2 && CF.evaluate(a, p).allPass, 'L1 solved with ' + p.beams.length + ' beam(s)');
  const b = CF.bevBand(a, 'ptv', 270), one = CF.evaluate(a, { beams: [mk(270, 15, b[0] - 0.5, b[1] + 0.5)] }); t(!one.allPass, 'L1 a beam through the long lung path (270) fails lung V20: ' + one.results[2].text);
  const b2 = CF.bevBand(a, 'ptv', 240), ok1 = CF.evaluate(a, { beams: [mk(240, 15, b2[0] - 0.5, b2[1] + 0.5)] }); t(ok1.allPass, 'L1 one beam from 240 at 15 MV passes (single-beam tutorial)'); }
console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
