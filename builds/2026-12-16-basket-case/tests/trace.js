const Sim = require('../sim.js');
const li = +process.argv[2] || 0, mode = process.argv[3] || 'good', bow = process.argv[4] !== 'nobow';
const s = new Sim(li, 11);
if (!bow) Sim.GEOM.BOW_R = 0; // note: sim reads module const, so this is informational only
let mem = {}, T = 0, last = -1;
while (T < 60 && !s.done && !s.failed) {
  const c = Sim.autopilot(s, mode, mem); mem = c.mem; s.input = c; s.step(1 / 60); T += 1 / 60;
  const n = s.tk.segs, d = s.p[n], tip = s.probeTip();
  if (Math.floor(T * 4) !== last) {
    last = Math.floor(T * 4);
    const rel = s._probeRel();
    console.log(T.toFixed(2), 'd', d.map(v => v.toFixed(2)).join(','), 'tip-d', [tip[0] - d[0], tip[1] - d[1], tip[2] - d[2]].map(v => v.toFixed(2)).join(','),
      'along', rel.along.toFixed(2), 'rad', rel.radial.toFixed(2), 'vz', s.rec.v[2].toFixed(2), 'L', s.L.toFixed(2), 'cpl', s.coupled, 'in', c.sx.toFixed(2), c.sy.toFixed(2), c.thr.toFixed(2),
      s.events.filter(e => e.t > T - 0.25).map(e => e.type).join(' '));
  }
}
console.log(s.failWhy, JSON.stringify(s.stats));
