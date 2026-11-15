// dev tool: print baseline, undisrupted legality and optimiser par for each level
const S = require('../sim.js'), LV = require('../levels.js');
const only = process.argv[2];
function strip(def) { const d = JSON.parse(JSON.stringify(def)); delete d.gs; delete d.extra; delete d.rate; d.tails.forEach(t => delete t.aog); return d; }
function describe(L, p) {
  const out = [];
  p.cancels.forEach(g => out.push('cancel ' + g.join('+')));
  p.reserve.forEach(id => out.push('reserve@' + id));
  Object.keys(p.ferry).forEach(t => out.push('ferry ' + t + '>' + p.ferry[t]));
  const base = S.basePlan(L);
  Object.keys(p.rot).forEach(t => { if (p.rot[t].join() !== base.rot[t].join()) out.push(t + '=[' + p.rot[t].join(' ') + ']'); });
  return out.join('; ');
}
function show(L, plan, label) {
  const e = S.evaluate(L, plan), c = e.cost;
  console.log(' ', label.padEnd(10), String(c.total).padStart(7), `delay ${c.delay.toFixed(0)} rebook ${c.rebooked.toFixed(0)} strand ${c.stranded}(${c.paxStranded}p) tmrw ${c.tomorrow} maint ${c.maint} ferry ${c.ferry} res ${c.reserve} | canc ${c.cancelledLegs} strandLegs ${c.strandedLegs}`);
  Object.keys(e.sim.legs).forEach(id => { const r = e.sim.legs[id]; if (r.status === 'stranded' && r.first) console.log('     stranded', id, r.reason, S.fmt(r.arr), 'dutyEnd', S.fmt(r.dutyEnd)); });
  return e;
}
LV.levels.forEach((def, i) => {
  if (only && def.id !== only) return;
  console.log(`== ${i + 1} ${def.title}`);
  const U = S.prepare(strip(def)); const ue = S.evaluate(U, S.basePlan(U));
  const bad = Object.keys(ue.sim.legs).filter(id => ue.sim.legs[id].status !== 'flown');
  console.log('  undisrupted not-flown:', bad.join(',') || 'none', ' tomorrow/maint cost:', ue.cost.tomorrow + ue.cost.maint);
  const L = S.prepare(def);
  show(L, S.basePlan(L), 'nothing');
  const t0 = Date.now();
  const o = S.optimise(L, { seed: 7, iters: +process.env.IT || 6000, restarts: 4 });
  show(L, o.plan, 'optimiser');
  console.log('   ', describe(L, o.plan), `(${Date.now() - t0} ms)`);
  if (def.stage2) {
    const L2 = S.nextStage(L, o.plan, def.stage2);
    show(L2, o.plan, 'opt->st2');
    const o2 = S.optimise(L2, { seed: 7, start: o.plan, iters: +process.env.IT || 6000, restarts: 4 });
    show(L2, o2.plan, 'opt st2');
    console.log('   ', describe(L2, o2.plan));
    const Lb = S.nextStage(L, S.basePlan(L), def.stage2);
    show(Lb, S.basePlan(L), 'nothing2');
  }
});
