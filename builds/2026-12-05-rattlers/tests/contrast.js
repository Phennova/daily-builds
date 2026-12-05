// node tests/contrast.js - per table: how many discs look dark (rattlers) vs bright (chains) with the chosen fsig
const S = require('../sim.js'), O = require('../optics.js'), L = require('../levels.js');
for (const lv of L.LEVELS) {
  const { W } = S.buildLevel(lv.def); W.step();
  const ord = [];
  for (let i = 0; i < W.n; i++) if (W.alive[i]) {
    const cs = W.contactsOf(i).map(c => ({ px: c.px - W.x[i], py: c.py - W.y[i], fx: c.fx, fy: c.fy }));
    // mean fringe order over the inner disc (r < 0.7R)
    let sum = 0, k = 0;
    for (let a = 0; a < 12; a++) for (const rr of [0, 0.35, 0.7]) {
      const x = Math.cos(a) * rr * W.r[i], y = Math.sin(a) * rr * W.r[i];
      sum += O.stressDiff(x, y, cs) / lv.fsig; k++;
    }
    ord.push(sum / k);
  }
  ord.sort((a, b) => a - b);
  const dark = ord.filter(o => o < 0.25).length, mid = ord.filter(o => o >= 0.25 && o < 1).length, hot = ord.filter(o => o >= 1).length;
  console.log(lv.id.padEnd(9), 'n', ord.length, 'dark', dark, 'mid', mid, 'bright', hot, 'median', ord[ord.length >> 1].toFixed(2), 'max', ord[ord.length - 1].toFixed(2));
}
