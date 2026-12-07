// node tests/lights.test.js
const assert = require('assert');
const L = require('../lights.js');
const N = require('../nav.js');
let n = 0;
function t(name, f) { f(); n++; console.log('ok', name); }

function pattern(ch) { return L.parse(ch).phases.map(p => (p[1] ? '+' : '-') + p[0]).join(' '); }
function sum(p) { return Math.round(p.phases.reduce((a, x) => a + x[0], 0) * 1000) / 1000; }

t('every characteristic parses and fills its period exactly', () => {
  const chs = ['Fl.5s', 'FlW.10s', 'Fl(3)WRG.15s', 'Fl(2)R.10s', 'Fl(2+1)W.15s', 'LFl.10s', 'Oc.4s', 'Oc(2)R.8s',
    'Iso.G.4s', 'Q', 'VQ', 'Q(3)10s', 'Q(6)+LFl.15s', 'Q(9)15s', 'VQ(3)5s', 'Mo(U)W.15s', 'Mo(A)8s', 'F.R', 'Fl.G.3s', 'Fl(4)Y.12s'];
  for (const c of chs) {
    const p = L.parse(c);
    assert.ok(Math.abs(sum(p) - p.period) < 1e-6, c + ' sums ' + sum(p) + ' vs ' + p.period);
    assert.ok(L.describe(p).length > 10);
  }
});

t('flash counts per period', () => {
  const want = { 'Fl.5s': 1, 'Fl(3)WRG.15s': 3, 'Fl(2+1)W.15s': 3, 'Q(3)10s': 3, 'Q(6)+LFl.15s': 7, 'Q(9)15s': 9,
    'Mo(U)W.15s': 3, 'Oc(2)R.8s': 1 /* light is one merged on-phase around 2 eclipses... */ };
  for (const c in want) {
    const p = L.parse(c);
    if (p.kind === 'Oc') { assert.strictEqual(p.phases.filter(x => !x[1]).length, 2, c + ' eclipses'); continue; }
    assert.strictEqual(L.onCount(p), want[c], c + ' ' + pattern(c));
  }
});

t('exact rhythms', () => {
  assert.strictEqual(pattern('Fl(3)W.15s'), '+0.5 -1 +0.5 -1 +0.5 -11.5');
  assert.strictEqual(pattern('Q(6)+LFl.15s'), '+0.3 -0.7 +0.3 -0.7 +0.3 -0.7 +0.3 -0.7 +0.3 -0.7 +0.3 -0.7 +2 -7');
  assert.strictEqual(pattern('Iso.G.4s'), '+2 -2');
  assert.strictEqual(pattern('Mo(U)W.15s'), '+0.5 -0.5 +0.5 -0.5 +1.5 -11.5');
  assert.strictEqual(pattern('Oc(2)R.8s'), '-1 +1 -1 +5');
  assert.strictEqual(pattern('Fl(2+1)W.15s'), '+0.5 -1 +0.5 -2 +0.5 -10.5');
  assert.strictEqual(pattern('LFl.10s'), '+2 -8');
  assert.strictEqual(pattern('Q'), '+0.3 -0.7');
  assert.strictEqual(pattern('VQ'), '+0.15 -0.35');
});

t('colours and sectors parse', () => {
  assert.deepStrictEqual(L.parse('Fl(3)WRG.15s').cols, ['W', 'R', 'G']);
  assert.deepStrictEqual(L.parse('Oc(2)R.8s').cols, ['R']);
  assert.deepStrictEqual(L.parse('Q(9)15s').cols, ['W']);
  const light = { parsed: L.parse('Fl(3)WRG.15s'), sectors: [{ from: 350, to: 2, col: 'G' }, { from: 2, to: 6, col: 'W' }, { from: 6, to: 20, col: 'R' }] };
  assert.strictEqual(L.sectorColour(light, 355), 'G');
  assert.strictEqual(L.sectorColour(light, 4), 'W');
  assert.strictEqual(L.sectorColour(light, 10), 'R');
  assert.strictEqual(L.sectorColour(light, 90), null);
});

t('isOn follows phases with offset', () => {
  const p = L.parse('Fl(2)R.10s');
  const on = []; for (let i = 0; i < 100; i++) on.push(L.isOn(p, i * 0.1 + 0.05) ? 1 : 0);
  assert.strictEqual(on.reduce((a, b) => a + b, 0), 10); // 2 x 0.5 s
  assert.strictEqual(L.isOn(p, 0.2), true); assert.strictEqual(L.isOn(p, 1.0), false); assert.strictEqual(L.isOn(p, 1.7), true);
  assert.strictEqual(L.isOn(p, 0.2 + 3, 7), true); assert.strictEqual(L.isOn(p, 3.7, 7), false);
  assert.strictEqual(L.isOn(p, -9.8), true);
});

t('bad characteristics throw', () => {
  for (const c of ['Xyz', 'Fl(3)', 'Fl(9)5s']) assert.throws(() => L.parse(c), c);
});

t('geographic range', () => {
  // 21 m light, 5 m eye: 2.08 (4.58 + 2.24) = 14.2 NM
  assert.ok(Math.abs(L.geoRange(21) - 14.18) < 0.05);
  assert.ok(L.geoRange(4) < L.geoRange(40));
});

// ---------- nav
t('bearings and moves', () => {
  assert.ok(Math.abs(N.bearing({ x: 0, y: 0 }, { x: 1, y: 1 }) - 45) < 1e-9);
  assert.ok(Math.abs(N.bearing({ x: 0, y: 0 }, { x: -1, y: 0 }) - 270) < 1e-9);
  const p = N.move({ x: 0, y: 0 }, 90, 2); assert.ok(Math.abs(p.x - 2) < 1e-9 && Math.abs(p.y) < 1e-9);
});

t('exact fix from two and three bearings', () => {
  const ship = { x: 1.3, y: -0.7 };
  const lights = [{ x: 4, y: 3 }, { x: -2, y: 2.5 }, { x: 0.5, y: 4.5 }];
  const lops = lights.map(l => N.lop(l, N.bearing(ship, l)));
  const f2 = N.fix(lops.slice(0, 2)), f3 = N.fix(lops);
  assert.ok(N.dist(f2, ship) < 1e-9 && N.dist(f3, ship) < 1e-9);
  const hat = N.cockedHat(lops); assert.ok(hat.size < 1e-9);
  for (const l of lops) assert.ok(N.offLine(ship, l) < 1e-9);
});

t('noisy bearings give a small cocked hat; parallel LOPs refuse to fix', () => {
  const ship = { x: 0, y: 0 }, r = N.rng(7);
  const lights = [{ x: 3, y: 3 }, { x: -3, y: 3 }, { x: 0, y: -4 }];
  const lops = lights.map(l => N.lop(l, N.bearing(ship, l) + N.gauss(r) * 1));
  const f = N.fix(lops); assert.ok(N.dist(f, ship) < 0.2, 'fix err ' + N.dist(f, ship));
  assert.ok(N.cockedHat(lops).size < 0.4);
  assert.strictEqual(N.fix([N.lop({ x: 0, y: 2 }, 0), N.lop({ x: 0, y: 5 }, 0.5)]), null);
});

t('stream sets the ship off its DR; grounding is detected', () => {
  const hz = [{ poly: [[0.4, 2], [3, 2], [3, 3], [0.4, 3]] }, { x: -1, y: 5, r: 0.2 }];
  const leg = N.runLeg({ x: 0, y: 0 }, 0, 4, 8, { set: 90, drift: 2 }, hz);
  // 0.5 h at 2 kn east = 1 NM east of DR, which crosses x=0.4 by y=2..3
  assert.ok(leg.aground, 'should ground');
  const clean = N.runLeg({ x: 0, y: 0 }, 0, 4, 8, null, hz);
  assert.ok(!clean.aground && Math.abs(clean.end.y - 4) < 1e-9 && Math.abs(clean.minDist - 0.4) < 1e-6);
  assert.strictEqual(N.hazardDist({ x: -1, y: 5.1 }, hz[1]), 0);
});

console.log(n + ' tests passed');
