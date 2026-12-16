const Sim = require('../sim.js');
for (const R of [0.2, 0.3, 0.4]) {
  Sim.GEOM.BOW_R = R;
  for (const li of [0, 1]) {
    const out = [];
    for (const along of [4, 3, 2, 1.5, 1, 0.5]) {
      const s = new Sim(li, 3, { legOverride: { turb: 0 } });
      const n = s.tk.segs, d0 = s.p[n].slice();
      const P = Sim.GEOM.PROBE;
      s.rec.e = [d0[0] - P[0], d0[1] - P[1], d0[2] - P[2] + along];
      for (let k = 0; k < 240; k++) { s.rec.v = [0, 0, 0]; s.input = { sx: 0, sy: 0, thr: 0.55 }; s.rec.phi = 0; s.rec.gam = 0; s.step(1 / 60); s.rec.e = [d0[0] - P[0], d0[1] - P[1], d0[2] - P[2] + along]; }
      const d = s.p[n];
      out.push(along + ': ' + [d[0] - d0[0], d[1] - d0[1], d[2] - d0[2]].map(v => v.toFixed(2)).join(','));
    }
    console.log('R', R, Sim.LEGS[li].id, out.join(' | '));
  }
}
