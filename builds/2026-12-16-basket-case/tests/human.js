// Playability probe: a "keyboard human" (0.25 s reaction delay, on/off stick at 0.6, throttle in notches,
// deadbands) flies each leg using the briefing technique. node tests/human.js
const Sim = require('../sim.js');
const NOTCH = 0.025, KS = 0.6;
function fly(li, seed) {
  const s = new Sim(li, seed); const lag = 15, buf = [];
  let thr = s.rec.t0, T = 0, plugT = null, backing = false;
  while (T < 150 && !s.done && !s.failed) {
    // perceive delayed state
    const d = s.p[s.tk.segs], tip = s.probeTip();
    buf.push({ ex: d[0] - tip[0] - 0.08, ey: d[1] - tip[1] - 0.08, ez: tip[2] - d[2], vx: s.rec.v[0], vy: s.rec.v[1], ck: s.closureKt(), c: s.coupled, pin: s.pushedIn(), bend: s.bend });
    const o = buf.length > lag ? buf.shift() : buf[0];
    // lateral: tap toward target, counter-tap to stop drift
    const wantVx = Math.max(-0.8, Math.min(0.8, o.ex * 1.2));
    let sx = 0; if (wantVx - o.vx > 0.15) sx = KS; else if (wantVx - o.vx < -0.15) sx = -KS;
    let sy = 0; const wantVy = Math.max(-1, Math.min(1, o.ey * 1.5)); if (wantVy - o.vy > 0.15) sy = KS; else if (wantVy - o.vy < -0.15) sy = -KS;
    // closure target in knots
    let want;
    if (!o.c && o.ez < 0.4) backing = true;
    if (backing && o.ez > 3.5) backing = false;
    if (!o.c) want = backing ? -2 : o.ez > 5 ? 3 : (Math.hypot(o.ex, o.ey) < 0.25 ? 2.5 : (o.ez > 3 ? 0.5 : -1));
    else if (s.tk.reel) want = o.pin < 2.2 ? 1.2 : (o.pin > 3.5 ? -0.8 : 0);
    else want = o.bend > 0.8 ? 0.8 : o.bend < 0.6 ? -0.6 : 0;
    const target = s.rec.t0 + Math.round(want / 0.81) * NOTCH; // 1 notch ~ 0.81 kt steady
    if (Math.abs(target - thr) > 1e-6 && Math.round(T * 60) % 12 === 0) thr += Math.sign(target - thr) * NOTCH; // a tap every 0.2 s
    s.input = { sx, sy, thr };
    s.step(1 / 60); T += 1 / 60;
    if (s.coupled && plugT == null) plugT = T;
  }
  return { li, seed, done: s.done, failed: s.failWhy, T: T.toFixed(0), plugT: plugT && plugT.toFixed(0), st: s.stats };
}
for (let li = 0; li < 5; li++) {
  let ok = 0; const lines = [];
  for (let seed = 1; seed <= 6; seed++) { const r = fly(li, seed); if (r.done) ok++; lines.push((r.done ? 'done ' + r.T + 's' : 'FAIL ' + (r.failed || 'timeout')) + ' a' + r.st.attempts + ' rim' + r.st.rim + ' sp' + r.st.spokes + ' slap' + r.st.slaps + ' wh' + r.st.whips + ' po' + r.st.pulloffs); }
  console.log(Sim.LEGS[li].id, ok + '/6', '|', lines.join(' | '));
}
