// node tests/trace.js <night> <strategy> [seed] - print a bot's legs (truth vs belief)
const N = require('../nav.js'), W = require('../world.js'), { NIGHTS } = require('../levels.js');
const night = NIGHTS[+process.argv[2] - 1], strat = process.argv[3] || 'good', seed = +(process.argv[4] || 1);
const world = W.prepare(night, seed);
let truth = { ...night.start }, belief = { ...night.belief }, wp = 0;
const f2 = p => p.x.toFixed(2) + ',' + p.y.toFixed(2);
for (let leg = 0; leg < 12; leg++) {
  const seen = world.lights.filter(l => W.sight(l, truth) && (l.kind !== 'false' || strat === 'fooled'));
  if (strat === 'good' || strat === 'fooled') {
    const lops = seen.map(l => N.lop(l.kind === 'false' ? world.lights.find(m => m.id === 'mawgan') : l, W.takeBearing(world, l, truth)));
    const f = N.fix(lops); if (f) belief = f;
  } else if (strat === 'gps') { const g = W.gpsPos(world, truth, leg); if (g) belief = g; }
  while (wp < night.route.length - 1 && N.dist(belief, { x: night.route[wp][0], y: night.route[wp][1] }) < 0.2) wp++;
  const tgt = { x: night.route[wp][0], y: night.route[wp][1] };
  const to = N.dist(belief, tgt) > 1.6 ? N.move(belief, N.bearing(belief, tgt), 1.6) : tgt;
  const p = W.plan(world, belief, to, strat !== 'naive');
  const r = W.execute(world, truth, p.heading, p.distWater);
  console.log(`leg ${leg + 1}: seen ${seen.map(l => l.id).join(' ')} | truth ${f2(truth)} belief ${f2(belief)} -> hdg ${p.heading.toFixed(0)} ${p.distWater.toFixed(2)}NM -> truth ${f2(r.end)} min ${r.minDist.toFixed(2)}` + (r.aground ? ' AGROUND ' + r.aground.hazard.name : '') + (r.arrived ? ' ARRIVED' : ''));
  truth = r.end; belief = to;
  if (r.aground || r.arrived) break;
}
