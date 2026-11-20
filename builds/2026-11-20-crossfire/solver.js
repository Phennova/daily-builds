/* CROSSFIRE solver: seeded simulated annealing over beams / segments. Offline (node) to prove levels solvable
   and to store reference plans; also usable in the browser. */
(function (root) {
  'use strict';
  const CF = root.CF || require('./anatomy.js');
  function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
  const q = v => Math.round(v * 4) / 4;
  const clone = p => JSON.parse(JSON.stringify(p));

  CF.initialPlan = function (anat, r) {
    const n = 2 + Math.floor(r() * 3), beams = [];
    const a0 = Math.floor(r() * 72) * 5;
    for (let i = 0; i < n; i++) {
      const angle = (a0 + i * (360 / n)) % 360;
      const band = CF.bevBand(anat, 'ptv', angle);
      beams.push({ angle, energy: r() < 0.5 ? 6 : 15, segs: [{ a: q(band[0] - 0.3), b: q(band[1] + 0.3), w: 1 }] });
    }
    return { beams, gate: false };
  };

  function cost(anat, plan, lim) {
    const ev = CF.evaluate(anat, plan);
    let c = CF.penalty(ev);
    // soft shaping: reward margins slightly and prefer simple plans
    let soft = 0; for (const r of ev.results) soft += Math.max(0, 0.04 - r.margin) * 2;
    const nb = plan.beams.length;
    const segs = plan.beams.reduce((a, b) => a + b.segs.length, 0);
    c += soft + 0.03 * nb + 0.015 * segs + 0.02 * ev.mu / (nb + 1);
    if (lim && nb > lim.maxBeams) c += 1 + (nb - lim.maxBeams);
    return { c, ev };
  }

  function mutate(anat, plan, r, opt) {
    const p = clone(plan), pick = a => a[Math.floor(r() * a.length)];
    const m = r();
    const b = pick(p.beams);
    if (m < 0.18) b.angle = (b.angle + pick([-30, -15, -10, -5, 5, 10, 15, 30]) + 360) % 360;
    else if (m < 0.24) b.energy = b.energy === 6 ? 15 : 6;
    else if (m < 0.55) { const s = pick(b.segs); const k = pick(['a', 'b']); s[k] = q(s[k] + pick([-1.5, -0.75, -0.25, 0.25, 0.75, 1.5])); }
    else if (m < 0.75) { const s = pick(b.segs); s.w = Math.max(0.05, s.w * (0.7 + r() * 0.7)); }
    else if (m < 0.82 && p.beams.length < (opt.maxBeams || 7)) {
      const angle = Math.floor(r() * 72) * 5, band = CF.bevBand(anat, 'ptv', angle);
      p.beams.push({ angle, energy: r() < 0.5 ? 6 : 15, segs: [{ a: q(band[0] - 0.3), b: q(band[1] + 0.3), w: 0.5 }] });
    }
    else if (m < 0.87 && p.beams.length > 1) p.beams.splice(p.beams.indexOf(b), 1);
    else if (m < 0.94 && b.segs.length < 3 && opt.maxSegs !== 1) { // split a segment
      const s = pick(b.segs), mid = q((s.a + s.b) / 2), gap = pick([0.5, 1, 1.5]);
      if (s.b - s.a > gap + 1) { const old = s.b; s.b = q(mid - gap / 2); b.segs.push({ a: q(mid + gap / 2), b: old, w: s.w }); }
    } else if (b.segs.length > 1) { const i = Math.floor(r() * b.segs.length); b.segs.splice(i, 1); }
    for (const bm of p.beams) for (const s of bm.segs) { if (s.b - s.a < 0.5) s.b = s.a + 0.5; s.a = Math.max(-20, s.a); s.b = Math.min(20, s.b); }
    return p;
  }

  // returns best plan found; stops early after `patience` passing iterations without improvement
  CF.solve = function (anat, opt) {
    opt = opt || {};
    const r = rng(opt.seed || 1), iters = opt.iters || 2500;
    let cur = opt.start ? clone(opt.start) : CF.initialPlan(anat, r), cc = cost(anat, cur, opt);
    let best = cur, bc = cc;
    for (let i = 0; i < iters; i++) {
      const T = (opt.T0 || 0.35) * (1 - i / iters) + 0.01;
      const cand = mutate(anat, cur, r, opt), c = cost(anat, cand, opt);
      if (c.c < cc.c || r() < Math.exp((cc.c - c.c) / T)) { cur = cand; cc = c; if (c.c < bc.c) { best = cand; bc = c; } }
      if (opt.gate != null) { cur.gate = opt.gate; }
    }
    return { plan: best, ev: bc.ev, cost: bc.c };
  };
  // staged: global anneal then cooler refinements from the best plan
  CF.solveStaged = function (anat, opt) {
    let o = CF.solve(anat, opt);
    for (let k = 1; k <= (opt.refine || 2) && !(o.ev.allPass && opt.stopEarly); k++) {
      const o2 = CF.solve(anat, Object.assign({}, opt, { seed: (opt.seed || 1) * 31 + k, start: o.plan, T0: 0.08 }));
      if (o2.cost <= o.cost) o = o2;
    }
    return o;
  };
  CF.cost = cost;
  if (typeof module !== 'undefined' && module.exports) module.exports = CF;
})(typeof self !== 'undefined' ? self : this);
