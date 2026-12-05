// node tests/levels.test.js  - solvability + "reading the fringes matters" for every table
const S = require('../sim.js');
const L = require('../levels.js');
let fails = 0;
function ok(c, msg) { if (!c) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); }

const { runPull, runDrain } = require('./bots.js');

const t0 = Date.now();
for (const lv of L.LEVELS) {
  if (lv.goal.type === 'drain') {
    const a = runDrain(lv, 'most'), b = runDrain(lv, 'least');
    console.log(lv.id, 'most', JSON.stringify(a), 'least', JSON.stringify(b));
    ok(a.jammed && a.prejam < 12, lv.id + ': outlet jams after the door opens (prejam ' + a.prejam + ')');
    ok(a.escaped >= lv.goal.count, lv.id + ': pulling the most loaded arch disc drains it in ' + a.pulls + ' pulls');
    ok(b.escaped < lv.goal.count, lv.id + ': pulling dark discs does not unjam it');
  } else {
    const a = runPull(lv, 'least'), b = runPull(lv, 'most');
    console.log(lv.id, 'least', JSON.stringify(a), 'most', JSON.stringify(b));
    ok(a.pulls >= lv.goal.quota && a.sag <= lv.goal.budget * 0.6, lv.id + ': rattler bot clears with margin (sag ' + a.sag.toFixed(3) + ')');
    ok(b.sag > lv.goal.budget, lv.id + ': chain-puller bot fails (sag ' + b.sag.toFixed(3) + ' after ' + b.pulls + ')');
  }
}
console.log('time', Date.now() - t0, 'ms');
console.log(fails ? fails + ' FAILED' : 'all level tests passed');
process.exit(fails ? 1 : 0);
