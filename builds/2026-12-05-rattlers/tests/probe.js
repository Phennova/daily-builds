// quick probe: build a box level, report timing and force balance
const S = require('../sim.js');
const t0 = Date.now();
const { W, info } = S.buildLevel({ type: 'box', W: 14, H: 30, fillH: 26, pistonMass: 100, seed: 7, maxN: 60 });
const t1 = Date.now();
console.log('n', W.aliveCount(), 'build ms', t1 - t0, 'simtime', W.time.toFixed(1), 'maxSpeed', W.maxSpeed().toExponential(2));
let wsum = 0; for (let i = 0; i < W.n; i++) if (W.alive[i]) wsum += W.m[i];
// floor reaction: contacts with seg 0
let floorF = 0, wallF = 0, pist = 0;
W.step();
for (let c = 0; c < W.cN; c++) {
  const j = W.cJ[c];
  if (j === -1) floorF += -W.cFy[c];
  else if (j === -2 || j === -3) wallF += -W.cFy[c];
  else if (j < -3) pist += -W.cFy[c];
}
console.log('weight', wsum.toFixed(1), 'piston', W.plates[0].mass, 'floor', floorF.toFixed(1), 'walls(vertical)', wallF.toFixed(1), 'pistonContact', pist.toFixed(1));
console.log('top', S.topOfPack(W).toFixed(2), 'piston pos', W.plates[0].pos.toFixed(3));
const loads = []; for (let i = 0; i < W.n; i++) if (W.alive[i]) loads.push(W.load[i]);
loads.sort((a, b) => a - b);
console.log('loads min/med/max', loads[0].toFixed(2), loads[loads.length >> 1].toFixed(2), loads[loads.length - 1].toFixed(2), 'zero-ish', loads.filter(l => l < 1).length);
// pull least-loaded 5 and most-loaded
function pull(order) {
  const r = S.buildLevel({ type: 'box', W: 14, H: 30, fillH: 26, pistonMass: 100, seed: 7, maxN: 60 });
  const w = r.W; w.step();
  const sags = [];
  for (let k = 0; k < 8; k++) {
    let best = -1, bl = order > 0 ? -1 : 1e9;
    for (let i = 0; i < w.n; i++) if (w.alive[i]) { const l = w.load[i]; if (order > 0 ? l > bl : l < bl) { bl = l; best = i; } }
    w.remove(best);
    w.settle(30, 0.003);
    sags.push(S.sag(w, r.info).toFixed(3) + '@' + bl.toFixed(1));
  }
  return sags.join(' ');
}
console.log('least', pull(-1));
console.log('most ', pull(1));
console.log('total ms', Date.now() - t0);
