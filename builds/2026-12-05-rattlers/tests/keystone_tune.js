// node tests/keystone_tune.js - Keystone robustness under the game's "ready" policy vs long settles
const S = require('../sim.js');
const L = require('../levels.js');
const base = L.LEVELS.find(l => l.id === 'keystone');
function run(def, goal, policy, mode) {
  const { W, info } = S.buildLevel(def); W.step();
  let pulls = 0;
  const waitReady = () => {
    let quiet = 0, frames = 0;
    while (frames++ < 4000) {
      for (let k = 0; k < 60; k++) W.step();
      if (W.maxSpeed() < 0.012) quiet++; else quiet = 0;
      if (quiet > 12) break;
      if (W.escaped >= goal.count) break;
    }
  };
  while (W.escaped < goal.count && pulls < goal.maxPulls) {
    let best = -1, bv = mode === 'most' ? -1 : 1e18;
    for (let i = 0; i < W.n; i++) if (W.alive[i] && W.y[i] < 6) {
      const v = W.load[i]; if (mode === 'most' ? v > bv : v < bv) { bv = v; best = i; }
    }
    if (best < 0) break;
    W.remove(best); pulls++;
    if (policy === 'game') waitReady(); else W.settle(60, 0.003);
  }
  return W.escaped + '/' + pulls + (info.prejam ? ' pre' + info.prejam : '');
}
const [o0, o1, s0, s1] = process.argv.slice(2).map(Number);
for (let o = o0; o <= o1 + 1e-9; o += 0.2) for (let seed = s0; seed <= s1; seed++) {
  const def = Object.assign({}, base.def, { outlet: +o.toFixed(1), seed });
  console.log('outlet', o.toFixed(1), 'seed', seed, 'game-most', run(def, base.goal, 'game', 'most'), 'long-most', run(def, base.goal, 'long', 'most'), 'game-least', run(def, base.goal, 'game', 'least'));
}
