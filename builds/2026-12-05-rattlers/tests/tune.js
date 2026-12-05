// node tests/tune.js <levelId> <seed0> <seed1> [key=value ...]  - scan seeds for a table
const L = require('../levels.js');
const B = require('./bots.js');
const [id, s0, s1, ...kv] = process.argv.slice(2);
const base = L.LEVELS.find(l => l.id === id);
for (let seed = +s0; seed <= +s1; seed++) {
  const lv = JSON.parse(JSON.stringify(base));
  lv.def.seed = seed;
  for (const p of kv) { const [k, v] = p.split('='); if (k.startsWith('g.')) lv.goal[k.slice(2)] = +v; else lv.def[k] = +v; }
  if (lv.goal.type === 'drain') {
    console.log(seed, 'most', JSON.stringify(B.runDrain(lv, 'most')), 'least', JSON.stringify(B.runDrain(lv, 'least')));
  } else {
    console.log(seed, 'least', JSON.stringify(B.runPull(lv, 'least')), 'most', JSON.stringify(B.runPull(lv, 'most')));
  }
}
