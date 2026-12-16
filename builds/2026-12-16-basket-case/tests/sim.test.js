// node tests/sim.test.js  - core physics + game logic tests for Basket Case
const Sim = require('../sim.js');
let pass = 0, fail = 0;
function ok(cond, name, extra) { if (cond) { pass++; console.log('ok  ', name); } else { fail++; console.log('FAIL', name, extra || ''); } }
const finite = a => a.every(p => p.every(Number.isFinite));

function fly(li, mode, seed, maxT, over) {
  const s = new Sim(li, seed, over ? { legOverride: over } : undefined);
  let mem = {}, T = 0;
  while (T < maxT && !s.done && !s.failed) { const c = Sim.autopilot(s, mode, mem); mem = c.mem; s.input = c; s.step(1 / 60); T += 1 / 60; }
  return s;
}

// 1. steady trail is finite and plausible for every tanker
for (let li = 0; li < Sim.LEGS.length; li++) {
  const s = new Sim(li, 5, { legOverride: { turb: 0 } });
  for (let k = 0; k < 600; k++) { s.rec.v = [0, 0, 0]; s.step(1 / 60); }
  const n = s.tk.segs, d = s.p[n], a = s.tk.anchor;
  const drop = a[1] - d[1], aft = d[2] - a[2];
  ok(finite(s.p), 'hose finite in trail: ' + Sim.LEGS[li].id);
  ok(aft > 0.85 * s.tk.L && drop > 0 && drop < 0.3 * s.tk.L, 'trail geometry plausible: ' + Sim.LEGS[li].id, 'aft ' + aft.toFixed(2) + ' drop ' + drop.toFixed(2));
  ok(s.dragN > 1500 && s.dragN < 4500, 'drogue drag in kN range: ' + Sim.LEGS[li].id, s.dragN.toFixed(0));
}

// 2. bow wave pushes the basket up and outboard (right of the nose) as the receiver closes
{
  const s = new Sim(0, 3, { legOverride: { turb: 0 } });
  const n = s.tk.segs, d0 = s.p[n].slice(), P = Sim.GEOM.PROBE;
  const place = along => { s.rec.e = [d0[0] - P[0], d0[1] - P[1], d0[2] - P[2] + along]; s.rec.v = [0, 0, 0]; s.rec.phi = 0; s.rec.gam = 0; };
  for (let k = 0; k < 240; k++) { place(1.5); s.input = { sx: 0, sy: 0, thr: 0.55 }; s.step(1 / 60); }
  const dx = s.p[n][0] - d0[0], dy = s.p[n][1] - d0[1];
  ok(dx > 0.1 && dx < 0.6 && dy > 0.03 && dy < 0.6, 'bow wave displaces basket up/outboard by tens of cm', 'dx ' + dx.toFixed(2) + ' dy ' + dy.toFixed(2));
  const sOff = new Sim(0, 3, { legOverride: { turb: 0 } });
  const R = Sim.GEOM.BOW_R; Sim.GEOM.BOW_R = 0;
  for (let k = 0; k < 240; k++) { sOff.rec.e = [d0[0] - P[0], d0[1] - P[1], d0[2] - P[2] + 1.5]; sOff.rec.v = [0, 0, 0]; sOff.step(1 / 60); }
  Sim.GEOM.BOW_R = R;
  ok(Math.abs(sOff.p[n][0] - d0[0]) < 0.05, 'without bow wave the basket stays put', (sOff.p[n][0] - d0[0]).toFixed(3));
}

// 3. a disciplined autopilot (filtered target, 2.6 kt) completes every leg
for (let li = 0; li < Sim.LEGS.length; li++) {
  for (const seed of [11, 23]) {
    const s = fly(li, 'good', seed, 200);
    ok(s.done && !s.failed, 'good technique completes ' + Sim.LEGS[li].id + ' seed ' + seed, s.failWhy + ' ' + JSON.stringify(s.stats));
    ok(finite(s.p), 'hose stays finite ' + Sim.LEGS[li].id + ' seed ' + seed);
  }
}

// 4. ramming at 7 kt ends badly on every leg (whip, broken probe or smashed canopy)
for (let li = 0; li < Sim.LEGS.length; li++) {
  const s = fly(li, 'ram', 11, 200);
  ok(!s.done && (s.stats.broken || s.stats.whips > 0), 'ramming at 7 kt fails ' + Sim.LEGS[li].id, JSON.stringify(s.stats));
}

// 5. reel: a hard push after contact builds slack and a whip; a gentle one does not
{
  const s = fly(0, 'good', 11, 12);
  ok(s.coupled, 'coupled before reel test');
  const g = s.stats.whips;
  for (let k = 0; k < 120; k++) { s.input = { sx: 0, sy: 0, thr: 1 }; s.rec.v[2] = Math.min(s.rec.v[2], -3.6); s.step(1 / 60); if (s.failed) break; }
  ok(s.stats.whips > g || s.stats.broken, 'pushing at 7 kt while plugged whips the hose', JSON.stringify(s.stats));
}

// 6. fuel only flows inside the refuelling range
{
  const s = fly(0, 'good', 11, 12);
  let flowedOut = false, flowedIn = false;
  for (let k = 0; k < 600 && s.coupled; k++) {
    const pin = s.pushedIn();
    const want = k < 300 ? 0.6 : 3.0;
    s.input = Sim.autopilot(s, 'good', {});
    const vzd = -(want - pin) * 0.8; s.input.thr = Math.max(0, Math.min(1, 0.55 - ((vzd - s.rec.v[2]) * 1.4) / 5));
    s.step(1 / 60);
    if (s.flowing && s.pushedIn() < s.tk.range[0] - 0.05) flowedOut = true;
    if (s.flowing) flowedIn = true;
  }
  ok(!flowedOut && flowedIn, 'flow only within range', 'out ' + flowedOut + ' in ' + flowedIn);
}

// 7. determinism
{
  const a = fly(3, 'good', 99, 40), b = fly(3, 'good', 99, 40);
  ok(JSON.stringify(a.p) === JSON.stringify(b.p) && a.events.length === b.events.length, 'same seed, same flight');
}

// 8. grading
{
  const s = fly(0, 'good', 11, 200);
  const g = s.grade();
  ok(g.stars >= 2 && /plug/.test(g.line), 'clean completion grades 2-3 stars', JSON.stringify(g));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
