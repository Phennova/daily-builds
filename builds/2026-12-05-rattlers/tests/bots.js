// shared bots for tests and tuning
const S = require('../sim.js');
function pullable(W, info, lv, i) {
  if (!W.alive[i]) return false;
  if (lv.goal.zoneMaxY != null && W.y[i] > lv.goal.zoneMaxY * info.H) return false;
  return true;
}
function runPull(lv, mode, n) {
  const { W, info } = S.buildLevel(lv.def);
  W.step();
  let pulls = 0, worst = 0;
  const quota = n || lv.goal.quota;
  for (let k = 0; k < quota; k++) {
    let best = -1, bv = mode === 'most' ? -1 : 1e18;
    for (let i = 0; i < W.n; i++) if (pullable(W, info, lv, i)) {
      const v = W.load[i];
      if (mode === 'most' ? v > bv : v < bv) { bv = v; best = i; }
    }
    if (best < 0) break;
    W.remove(best); pulls++;
    W.settle(30, 0.003);
    worst = Math.max(worst, S.sag(W, info));
    if (worst > lv.goal.budget) break;
  }
  return { pulls, sag: +worst.toFixed(3) };
}
function runDrain(lv, mode) {
  const { W, info } = S.buildLevel(lv.def);
  W.step();
  const jammed = W.maxSpeed() < 0.05;
  let pulls = 0;
  while (W.escaped < lv.goal.count && pulls < lv.goal.maxPulls) {
    let best = -1, bv = mode === 'most' ? -1 : 1e18;
    for (let i = 0; i < W.n; i++) if (W.alive[i] && W.y[i] < 6) {
      const v = W.load[i];
      if (mode === 'most' ? v > bv : v < bv) { bv = v; best = i; }
    }
    if (best < 0) break;
    W.remove(best); pulls++;
    W.settle(60, 0.003);
  }
  return { jammed, prejam: info.prejam, pulls, escaped: W.escaped, left: W.aliveCount() };
}
module.exports = { runPull, runDrain, pullable };
