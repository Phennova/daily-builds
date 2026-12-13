// node tests/rng.test.js  - generators vs real NumPy / CPython output and published R / MATLAB values
'use strict';
const path = require('path');
const fs = require('fs');
const RNG = require(path.join(__dirname, '..', 'rng.js'));
const V = JSON.parse(fs.readFileSync(path.join(__dirname, 'vectors.json'), 'utf8'));

let fails = 0, checks = 0;
function close(a, b, tol) { return Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)); }
function cmpArr(name, got, want, tol) {
  checks++;
  let worst = 0, at = -1;
  for (let i = 0; i < want.length; i++) {
    const d = Math.abs(got[i] - want[i]);
    if (!(d <= worst)) { worst = d; at = i; }
    if (!close(got[i], want[i], tol)) {
      fails++;
      console.log(`FAIL ${name}[${i}] got ${got[i]} want ${want[i]}`);
      return;
    }
  }
  console.log(`ok   ${name} (${want.length} values, max |diff| ${worst.toExponential(1)})`);
}

// NumPy legacy
for (const s of Object.keys(V.numpy)) {
  const v = V.numpy[s], seed = Number(s);
  cmpArr(`numpy ${s} rand`, RNG.stream('numpy', seed, 'u', v.u.length), v.u, 0);
  cmpArr(`numpy ${s} randn`, RNG.stream('numpy', seed, 'n', v.n.length), v.n, 1e-14);
  let g = new RNG.NumPy(seed);
  const ints = [];
  for (let i = 0; i < 40; i++) ints.push(g.randint(2008, 2025));
  for (let i = 0; i < 40; i++) ints.push(g.randint(40, 400));
  cmpArr(`numpy ${s} randint`, ints, v.ints, 0);
  g = new RNG.NumPy(seed);
  cmpArr(`numpy ${s} mixed`, [g.rand(), g.randn(), g.rand(), g.randn(), g.randn(), g.rand()], v.mixed, 1e-14);
}
// CPython random
for (const s of Object.keys(V.python)) {
  const v = V.python[s], seed = Number(s);
  cmpArr(`python ${s} random`, RNG.stream('python', seed, 'u', v.u.length), v.u, 0);
  cmpArr(`python ${s} gauss`, RNG.stream('python', seed, 'n', v.n.length), v.n, 1e-14);
}
// R (published outputs, printed to 7 significant digits by R)
const RK = [
  [1, 'u', [0.2655087, 0.3721239, 0.5728534, 0.9082078, 0.2016819]],
  [42, 'u', [0.9148060, 0.9370754, 0.2861395, 0.8304476, 0.6417455]],
  [123, 'u', [0.2875775, 0.7883051, 0.4089769, 0.8830174, 0.9404673]],
  [123, 'n', [-0.56047565, -0.23017749, 1.55870831, 0.07050839, 0.12928774]],
  [42, 'n', [1.37095845, -0.56469817, 0.36312841, 0.63286260, 0.40426832]],
  [1, 'n', [-0.6264538, 0.1836433, -0.8356286, 1.5952808, 0.3295078]],
];
for (const [seed, d, want] of RK) cmpArr(`R set.seed(${seed}) ${d === 'u' ? 'runif' : 'rnorm'}`, RNG.stream('r', seed, d, want.length), want, 6e-7);
// MATLAB rng default (documented: rand(1,3) after rng default)
cmpArr('MATLAB rng default rand', RNG.stream('matlab', 0, 'u', 3), [0.8147236863931789, 0.9057919370756192, 0.1269868162935061], 1e-15);

console.log(`\n${checks - fails}/${checks} checks passed` + (V.numpy_version ? ` (numpy ${V.numpy_version}, python ${V.python_version})` : ''));
process.exit(fails ? 1 : 0);
