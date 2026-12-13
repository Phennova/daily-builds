// node tests/cases.test.js [--full]  - every intended replay locks; sweeps find the right seed; real data stays clean
'use strict';
const path = require('path');
const RNG = require(path.join(__dirname, '..', 'rng.js'));
const E = require(path.join(__dirname, '..', 'engine.js'));
const { CASES, nightCase } = require(path.join(__dirname, '..', 'cases.js'));

const SWEEP_POS = 64, SCOPE_POS = 1200;
let fails = 0;
function check(ok, msg) { console.log((ok ? 'ok   ' : 'FAIL ') + msg); if (!ok) fails++; }

function combos(dist) {
  // the sweep the UI runs for a chosen draw type: every generator that supports it
  return RNG.GEN_ORDER.filter(g => !(dist === 'n' && g === 'matlab') && !(dist === 'i' && g !== 'numpy'));
}
function sweep(T, dist, opt) {
  const hits = [];
  for (const gen of combos(dist)) for (const seed of RNG.sweepSeeds()) {
    const b = E.sweepOne(T, gen, seed, dist, SWEEP_POS, opt);
    hits.push({ gen, seed, r: Math.abs(b.r), p: b.p });
  }
  hits.sort((a, b) => b.r - a.r);
  return hits;
}

function solveCase(c, full) {
  console.log(`\n== ${c.code}: ${c.name}`);
  for (const f of c.figures) for (const s of f.series) {
    const t = s.truth;
    if (t.v === 'none') {
      const T = E.prepare(s.values, s.segments);
      let worst = 0;
      for (const d of ['u', 'n']) { const h = sweep(T, d); worst = Math.max(worst, h[0].r); }
      check(worst < 0.999, `${f.id} ${s.label}: real data, best sweep |r| ${worst.toFixed(3)} < 0.999 (cannot lock)`);
      continue;
    }
    const T = E.prepare(s.values, t.segments ? s.segments : null);
    const spec = { gen: t.gen, seed: t.seed, dist: t.dist, n: s.values.length, lo: t.lo, hi: t.hi };
    const sc = E.scope(T, spec, SCOPE_POS);
    const rep = E.replay(s.values, s.dec, Object.assign({}, spec, { p: sc.best.p, skip: sc.best.skip }), t.segments ? s.segments : null);
    check(Math.abs(sc.best.r) > 0.9999 && rep.hits === rep.n,
      `${f.id} ${s.label}: ${t.gen} seed ${t.seed} ${t.dist} -> word ${sc.best.p}${sc.best.skip ? ' (partner)' : ''}, r=${sc.best.r.toFixed(6)}, replay ${rep.hits}/${rep.n}` +
      (rep.nice ? `, recipe ${rep.nice.a} + ${rep.nice.s}*draw` : '') + `, evidence 1e${E.evidenceLog10(s.values, s.dec, rep.hits, 1).toFixed(0)}`);
    // without the trend removal, case 3 should look weak
    if (t.segments) {
      const T0 = E.prepare(s.values, null), sc0 = E.scope(T0, spec, 50);
      check(Math.abs(sc0.best.r) < 0.5, `${f.id} ${s.label}: without detrend best r ${sc0.best.r.toFixed(3)} (weak)`);
    }
    if (t.dist === 'i') {
      const mn = Math.min(...s.values), mx = Math.max(...s.values);
      console.log(`     (column min ${mn}, max ${mx}; true randint(${t.lo}, ${t.hi}))`);
    }
    if (full && sc.best.p <= SWEEP_POS) {
      const ts = Date.now();
      const h = sweep(T, t.dist, { lo: t.lo, hi: t.hi });
      const ms = Date.now() - ts;
      const locks = h.filter(x => x.r >= 0.999);
      // every lock must be a genuine replay (equivalent streams exist: MATLAB rng(s) == NumPy seed(s) for rand,
      // R set.seed(0) is set.seed(1) shifted by one word)
      let genuine = 0;
      for (const x of locks) {
        const sc2 = E.scope(T, { gen: x.gen, seed: x.seed, dist: t.dist, n: s.values.length, lo: t.lo, hi: t.hi }, SWEEP_POS);
        const rp = E.replay(s.values, s.dec, { gen: x.gen, seed: x.seed, dist: t.dist, n: s.values.length, lo: t.lo, hi: t.hi, p: sc2.best.p, skip: sc2.best.skip }, t.segments ? s.segments : null);
        if (rp.hits === rp.n) genuine++;
      }
      const hasTruth = locks.some(x => (x.gen === t.gen && x.seed === t.seed) || (t.gen === 'matlab' && t.seed === 0 && x.gen === 'numpy' && x.seed === 5489));
      check(locks.length > 0 && genuine === locks.length && hasTruth,
        `${f.id} ${s.label}: sweep (${ms} ms) locks: ${locks.map(x => x.gen + ' ' + x.seed + '@' + x.p).join(', ')}; all genuine replays`);
    }
  }
}

const full = process.argv.includes('--full');
const t0 = Date.now();
for (const c of CASES) solveCase(c, full);
const nights = full ? 12 : 4;
for (let i = 1; i <= nights; i++) solveCase(nightCase(i), full);
console.log(`\n${fails ? fails + ' FAILED' : 'all passed'} in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
process.exit(fails ? 1 : 0);
