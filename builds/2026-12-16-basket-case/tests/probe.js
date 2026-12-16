// quick exploration harness: node tests/probe.js
const Sim = require('../sim.js');
for (let li = 0; li < Sim.LEGS.length; li++) {
  const s = new Sim(li, 7);
  const n = s.tk.segs, d = s.p[n], a = s.tk.anchor;
  console.log(Sim.LEGS[li].id, 'trail drogue', d.map(v => v.toFixed(2)).join(','), 'below anchor', (a[1] - d[1]).toFixed(2),
    'sr0', s.sr0.toFixed(3), 'drag N', s.dragN.toFixed(0));
  // drogue motion stats without receiver input (receiver drifting stays in place)
  let mx = 0, my = 0, sx = 0, sy = 0, k = 0;
  const base = d.slice();
  for (let t = 0; t < 20 * 60; t++) { s.input = { sx: 0, sy: 0, thr: 0.55 }; s.rec.v = [0, 0, 0]; s.step(1 / 60);
    const dx = s.p[n][0] - base[0], dy = s.p[n][1] - base[1]; sx += dx * dx; sy += dy * dy; k++; mx = Math.max(mx, Math.abs(dx)); my = Math.max(my, Math.abs(dy)); }
  console.log('   wander rms x', Math.sqrt(sx / k).toFixed(2), 'y', Math.sqrt(sy / k).toFixed(2), 'max', mx.toFixed(2), my.toFixed(2), 'events', s.events.map(e => e.type).join(' '));
  for (const mode of ['good', 'ram']) {
    const s2 = new Sim(li, 11);
    let mem = {};
    let T = 0;
    while (T < 150 && !s2.done && !s2.failed) { const c = Sim.autopilot(s2, mode, mem); mem = c.mem; s2.input = c; s2.step(1 / 60); T += 1 / 60; }
    console.log('  ', mode, 'T', T.toFixed(1), 'done', s2.done, 'failed', s2.failed, s2.failWhy, JSON.stringify(s2.stats), s2.events.slice(0, 12).map(e => e.type + '@' + e.t.toFixed(1)).join(' '));
  }
}
