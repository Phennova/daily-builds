// node tests/optics.test.js
const O = require('../optics.js');
let fails = 0;
function ok(c, msg) { if (!c) { fails++; console.log('FAIL', msg); } else console.log('ok  ', msg); }

// Brazil test: diametric compression P on a disc of radius R: centre s1-s2 = 4P/(pi h R) = 8P/(pi D h)
const R = 1.5, P = 10;
const cs = [{ px: 0, py: R, fx: 0, fy: -P }, { px: 0, py: -R, fx: 0, fy: P }];
const d0 = O.stressDiff(0, 0, cs);
ok(Math.abs(d0 - 8 * P / (Math.PI * 2 * R * O.H)) < 1e-9, 'Brazil centre s1-s2 = 8P/(pi D h): ' + d0.toFixed(4));
// rotated loading gives the same centre value
const a = 0.7, c = Math.cos(a), s = Math.sin(a);
const cr = [{ px: -R * s, py: R * c, fx: P * s, fy: -P * c }, { px: R * s, py: -R * c, fx: -P * s, fy: P * c }];
ok(Math.abs(O.stressDiff(0, 0, cr) - d0) < 1e-9, 'rotation invariance at centre');
// symmetry: mirror points have the same value
ok(Math.abs(O.stressDiff(0.4, 0.3, cs) - O.stressDiff(-0.4, 0.3, cs)) < 1e-9, 'mirror symmetry x');
ok(Math.abs(O.stressDiff(0.4, 0.3, cs) - O.stressDiff(0.4, -0.3, cs)) < 1e-9, 'mirror symmetry y');
// no contacts -> no stress
ok(O.stressDiff(0.2, 0.1, []) === 0, 'unloaded disc is dark');
// linear in load
const cs2 = cs.map(k => ({ px: k.px, py: k.py, fx: 2 * k.fx, fy: 2 * k.fy }));
ok(Math.abs(O.stressDiff(0.3, 0.2, cs2) - 2 * O.stressDiff(0.3, 0.2, cs)) < 1e-9, 'linear in force');
// stress concentrates toward the contact
ok(O.stressDiff(0, 1.2, cs) > O.stressDiff(0, 0.5, cs), 'higher near contact');
// render produces dark disc for zero load, bright for load
const S = 40, buf = new Uint8ClampedArray(S * S * 4);
O.renderDisc(buf, S, 1, 18, [], 5, 0);
const cen = ((S / 2) * S + S / 2) * 4;
ok(buf[cen] + buf[cen + 1] + buf[cen + 2] === 0 && buf[cen + 3] === 255, 'rendered unloaded centre is black and opaque');
ok(buf[3] === 0, 'corner outside disc transparent');
const n = O.renderDisc(buf, S, 1, 18, [{ px: 0, py: 1, fx: 0, fy: -20 }, { px: 0, py: -1, fx: 0, fy: 20 }], 5, 0);
ok(n > 1, 'loaded disc shows fringes (max order near centre ' + n.toFixed(2) + ')');
console.log(fails ? fails + ' FAILED' : 'all optics tests passed');
process.exit(fails ? 1 : 0);
