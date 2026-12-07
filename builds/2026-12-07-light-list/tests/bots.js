// node tests/bots.js  - navigation bots per night: a careful navigator must arrive; careless ones must not.
const N = require('../nav.js');
const W = require('../world.js');
const { NIGHTS } = require('../levels.js');

function sightedLights(world, p, opts) {
  const out = [];
  for (const l of world.lights) {
    const s = W.sight(l, p);
    if (!s) continue;
    if (l.kind === 'false') {
      if (!opts.fooled) continue;
      const twin = world.lights.find(m => m.id === 'mawgan'); // mistaken for its charted look-alike
      out.push({ chart: twin, real: l, s });
    } else out.push({ chart: l, real: l, s });
  }
  return out;
}

// pick up to 3 lights with the widest spread of bearings
function pick(list) {
  if (list.length <= 3) return list;
  let best = null, bs = -1;
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) for (let k = j + 1; k < list.length; k++) {
    const t = [list[i], list[j], list[k]];
    let sc = 0;
    for (let a = 0; a < 3; a++) for (let b = a + 1; b < 3; b++) sc += Math.abs(Math.sin((t[a].s.b - t[b].s.b) * N.D2R));
    if (sc > bs) { bs = sc; best = t; }
  }
  return best;
}

function run(night, strategy, seed) {
  const world = W.prepare(night, seed);
  let truth = { x: night.start.x, y: night.start.y }, belief = { x: night.belief.x, y: night.belief.y };
  let wp = 0, legs = 0, minDist = Infinity, fixErr = [];
  const cap = night.id === 3 ? 0.9 : 1.6;
  while (legs < 16) {
    // observe
    if (strategy === 'gps') {
      const g = W.gpsPos(world, truth, legs); if (g) belief = g;
    } else if (strategy === 'good' || strategy === 'fooled') {
      let seen = sightedLights(world, truth, { fooled: strategy === 'fooled' });
      const fake = seen.find(o => o.real.kind === 'false');
      if (fake) {
        // a hurried navigator trusts "the harbour light" and crosses it with one other bearing: no cocked hat to check
        const others = seen.filter(o => o !== fake && o.chart.id !== 'mawgan');
        others.sort((a, b) => Math.abs(Math.sin((b.s.b - fake.s.b) * N.D2R)) - Math.abs(Math.sin((a.s.b - fake.s.b) * N.D2R)));
        seen = [fake].concat(others.slice(0, 1));
      } else seen = pick(seen);
      const lops = seen.map(o => N.lop(o.chart, W.takeBearing(world, o.real, truth)));
      const f = N.fix(lops);
      if (f) { belief = f; fixErr.push(N.dist(f, truth)); }
    }
    while (wp < night.route.length - 1 && N.dist(belief, { x: night.route[wp][0], y: night.route[wp][1] }) < 0.2) wp++;
    const tgt = { x: night.route[wp][0], y: night.route[wp][1] };
    let to = tgt;
    const D = N.dist(belief, tgt);
    if (D > cap) to = N.move(belief, N.bearing(belief, tgt), cap);
    const p = W.plan(world, belief, to, strategy !== 'naive');
    if (!p) return { ok: false, why: 'no plan' };
    const res = W.execute(world, truth, p.heading, p.distWater);
    legs++;
    minDist = Math.min(minDist, res.minDist);
    truth = res.end;
    belief = to;
    if (res.aground) return { ok: false, why: 'aground on ' + res.aground.hazard.name, legs, minDist };
    if (res.arrived) return { ok: true, legs, minDist, fixErr: fixErr.length ? Math.max(...fixErr) : 0 };
  }
  return { ok: false, why: 'lost', legs, minDist };
}

const expect = {
  good: [1, 1, 1, 1, 1],       // must arrive (almost) always
  naive: [null, 0, 0, null, null],
  gps: [null, null, null, 0, null],
  fooled: [null, null, null, null, 0]
};
let fail = 0;
for (const night of NIGHTS) {
  const line = [];
  for (const strat of ['good', 'naive', 'gps', 'fooled']) {
    if (strat === 'gps' && night.gps === 'jammed') continue;
    if (strat === 'fooled' && !night.lights.some(l => l.kind === 'false')) continue;
    let ok = 0, legs = 0, why = {}, md = Infinity, fe = 0;
    const SEEDS = 40;
    for (let s = 1; s <= SEEDS; s++) {
      const r = run(night, strat, s);
      if (r.ok) { ok++; legs += r.legs; fe = Math.max(fe, r.fixErr || 0); } else why[r.why] = (why[r.why] || 0) + 1;
      md = Math.min(md, r.minDist == null ? Infinity : r.minDist);
    }
    const rate = ok / SEEDS;
    line.push(`${strat}: ${ok}/${SEEDS}` + (ok ? ` avg legs ${(legs / ok).toFixed(1)}` : '') + (strat === 'good' ? ` minDist ${md.toFixed(2)} maxFixErr ${fe.toFixed(2)}` : '') +
      (Object.keys(why).length ? ' ' + JSON.stringify(why) : ''));
    const e = expect[strat][night.id - 1];
    if (e === 1 && rate < 0.95) { fail++; line.push('  <-- careful bot should arrive'); }
    if (e === 0 && rate > 0.25) { fail++; line.push('  <-- careless bot should fail'); }
  }
  console.log(`Night ${night.id} ${night.name}\n  ` + line.join('\n  '));
}
if (fail) { console.log(fail + ' expectation(s) failed'); process.exit(1); }
console.log('bots ok');
