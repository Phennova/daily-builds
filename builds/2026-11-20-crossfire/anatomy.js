/* CROSSFIRE anatomy: procedural CT slices + structure masks for each patient. Needs physics.js (CF). */
(function (root) {
  'use strict';
  const CF = root.CF || (typeof require !== 'undefined' ? require('./physics.js') : null);

  function ell(x, y, rx, ry, rot) {
    const c = Math.cos(rot || 0), s = Math.sin(rot || 0);
    return (px, py) => { const dx = px - x, dy = py - y; const u = dx * c + dy * s, v = -dx * s + dy * c; return (u * u) / (rx * rx) + (v * v) / (ry * ry) <= 1; };
  }
  const circ = (x, y, r) => ell(x, y, r, r, 0);
  const any = (...f) => (x, y) => f.some(g => g(x, y));
  const sub = (a, b) => (x, y) => a(x, y) && !b(x, y);
  const and = (a, b) => (x, y) => a(x, y) && b(x, y);

  function raster(fn) {
    const W = CF.GW, H = CF.GH, out = [];
    for (let iy = 0; iy < H; iy++) for (let ix = 0; ix < W; ix++) {
      if (fn(CF.X0 + (ix + 0.5) * CF.PX, CF.Y0 + (iy + 0.5) * CF.PX)) out.push(iy * W + ix);
    }
    return Int32Array.from(out);
  }

  // rib / bone dots around an ellipse outline
  function ribs(cx, cy, rx, ry, n, a0, a1) {
    const out = [];
    for (let i = 0; i < n; i++) { const a = a0 + (a1 - a0) * i / (n - 1); out.push(circ(cx + rx * Math.cos(a), cy + ry * Math.sin(a), 0.5)); }
    return any(...out);
  }

  const D = CF.DENS;
  const COL = { ptv: '#ff5a4d', cord: '#ffd23f', rectum: '#c98a3c', bladder: '#4db8ff', lung: '#7fd6c2', heart: '#e86aa6', heads: '#b69cff', body: '#888' };

  // template builders -----------------------------------------------------
  function thorax(opts) {
    const L = [];
    L.push({ fn: ell(0, 0, 16, 10.5), d: D.fat });
    L.push({ fn: ell(0, 0, 14.7, 9.2), d: D.tissue });
    const lungL = ell(-8, -0.8, 6.4, 7.3), lungR = ell(8, -0.8, 6.4, 7.3);
    L.push({ fn: any(lungL, lungR), d: D.lung });
    L.push({ fn: ell(1.2, -0.6, 4.3, 3.9, 0.3), d: D.tissue, tag: 'heart' }); // heart displaces lung
    L.push({ fn: any(ribs(-8, -0.8, 6.9, 7.8, 8, -2.6, 2.2), ribs(8, -0.8, 6.9, 7.8, 8, Math.PI - 2.2, Math.PI + 2.6)), d: D.bone });
    L.push({ fn: ell(0, 4.9, 2.3, 1.9), d: D.bone });                     // vertebral body
    L.push({ fn: any(ell(0, 8.3, 0.6, 1.5), ell(-2.6, 7.2, 1.0, 0.6, 0.4), ell(2.6, 7.2, 1.0, 0.6, -0.4)), d: D.bone }); // arch
    L.push({ fn: ell(0, 7.0, 0.8, 0.8), d: D.tissue, tag: 'cord' });
    return { layers: L, bodyFn: ell(0, 0, 16, 10.5), lungFn: any(lungL, lungR), heartFn: ell(1.2, -0.6, 4.3, 3.9, 0.3), cordFn: ell(0, 7.0, 0.8, 0.8) };
  }
  function pelvis() {
    const L = [];
    L.push({ fn: ell(0, 0, 17, 11.5), d: D.fat });
    L.push({ fn: ell(0, 0, 15.4, 10), d: D.tissue });
    const heads = any(circ(-10.8, 3.2, 2.5), circ(10.8, 3.2, 2.5));
    L.push({ fn: any(heads, ell(0, 8.4, 3.4, 1.6), ell(-6.6, 4, 1.0, 3.2, -0.5), ell(6.6, 4, 1.0, 3.2, 0.5), ell(-4, -6.6, 1.0, 2.4, 0.6), ell(4, -6.6, 1.0, 2.4, -0.6)), d: D.bone });
    return { layers: L, bodyFn: ell(0, 0, 17, 11.5), headsFn: heads };
  }

  const LEVELS = {
    1: {
      name: 'First light', sub: 'Chest-wall nodule', rx: 60, fractions: 30,
      build() {
        const t = thorax(), ptv = circ(-11.3, -4.4, 1.7);
        return { t, ptv, iso: { x: -11.3, y: -4.4 }, oars: { cord: t.cordFn, lung: and(t.lungFn, (x, y) => !ptv(x, y)) } };
      },
      constraints: [
        { s: 'ptv', t: 'D98', min: 0.90, label: 'Target covered (D98)' },
        { s: 'ptv', t: 'D2', max: 1.20, label: 'Target hot spot (D2)' },
        { s: 'lung', t: 'V', at: 20, max: 16, label: 'Lung V20' },
        { s: 'cord', t: 'Dmax', maxGy: 45, label: 'Spinal cord max' }
      ],
      par: { beams: 1, mu: 1.6 }
    },
    2: {
      name: 'Parallel opposed', sub: 'Central pelvic mass', rx: 50, fractions: 25,
      build() {
        const t = pelvis(), ptv = ell(0, 1.2, 3.4, 2.9);
        return { t, ptv, iso: { x: 0, y: 1.2 }, oars: { heads: t.headsFn } };
      },
      constraints: [
        { s: 'ptv', t: 'D98', min: 0.93, label: 'Target covered (D98)' },
        { s: 'ptv', t: 'D2', max: 1.07, label: 'Target hot spot (D2)' },
        { s: 'body', t: 'D1', max: 1.10, label: 'Hot spot in healthy tissue' },
        { s: 'heads', t: 'Dmax', maxGy: 40, label: 'Femoral heads max' }
      ],
      par: { beams: 2, mu: 2.3 }
    },
    3: {
      name: 'The box', sub: 'Prostate, rectum behind', rx: 78, fractions: 39,
      build() {
        const t = pelvis(), ptv = ell(0, 2.4, 2.7, 2.2);
        return { t, ptv, iso: { x: 0, y: 2.4 }, oars: { rectum: ell(0, 6.3, 1.8, 1.4), bladder: ell(0, -2.9, 3.6, 2.4), heads: t.headsFn } };
      },
      constraints: [
        { s: 'ptv', t: 'D98', min: 0.93, label: 'Target covered (D98)' },
        { s: 'ptv', t: 'D2', max: 1.07, label: 'Target hot spot (D2)' },
        { s: 'rectum', t: 'V', at: 65, max: 15, label: 'Rectum V65' },
        { s: 'bladder', t: 'V', at: 65, max: 50, label: 'Bladder V65' },
        { s: 'heads', t: 'Dmax', maxGy: 52, label: 'Femoral heads max' },
        { s: 'body', t: 'D1', max: 1.10, label: 'Hot spot in healthy tissue' }
      ],
      par: { beams: 4, mu: 3.2 }
    },
    4: {
      name: 'Around the cord', sub: 'Vertebral target wrapped about the cord', rx: 54, fractions: 30,
      build() {
        const t = thorax();
        const cordC = { x: 0, y: 7.0 };
        const ptv = and(and(ell(0, 6.2, 4.6, 3.6), (x, y) => y < 8.0), (x, y) => Math.hypot(x - cordC.x, y - cordC.y) > 1.8);
        return { t, ptv, iso: { x: 0, y: 6.2 }, oars: { cord: t.cordFn, lung: sub(t.lungFn, ptv), heart: t.heartFn } };
      },
      constraints: [
        { s: 'ptv', t: 'D98', min: 0.93, label: 'Target covered (D98)' },
        { s: 'ptv', t: 'D2', max: 1.15, label: 'Target hot spot (D2)' },
        { s: 'cord', t: 'Dmax', maxGy: 45, label: 'Spinal cord max' },
        { s: 'lung', t: 'V', at: 20, max: 20, label: 'Lung V20' },
        { s: 'heart', t: 'Dmean', maxGy: 28, label: 'Heart mean' }
      ],
      par: { beams: 5, mu: 4.5 }
    },
    5: {
      name: 'Breathing', sub: 'Lung tumour that moves 2 cm', rx: 60, fractions: 30,
      motion: { dx: 0.9, dy: 1.8 },
      build() {
        const t = thorax(), c = { x: -7.6, y: -1.6 };
        const ptv = circ(c.x, c.y, 1.7);
        return { t, ptv, iso: { x: c.x, y: c.y }, motion: LEVELS[5].motion, oars: { cord: t.cordFn, lung: sub(t.lungFn, ell(c.x + 0.45, c.y + 0.9, 1.7 + 0.5, 1.7 + 1.0)), heart: t.heartFn } };
      },
      constraints: [
        { s: 'ptv', t: 'D98', min: 0.93, label: 'Target covered through the breath (D98)' },
        { s: 'ptv', t: 'D2', max: 1.10, label: 'Target hot spot (D2)' },
        { s: 'lung', t: 'V', at: 20, max: 22, label: 'Lung V20' },
        { s: 'cord', t: 'Dmax', maxGy: 45, label: 'Spinal cord max' },
        { s: 'heart', t: 'Dmean', maxGy: 26, label: 'Heart mean' }
      ],
      par: { beams: 3, mu: 2.6 }
    }
  };

  CF.LEVELS = LEVELS;

  CF.buildAnatomy = function (id) {
    const lv = LEVELS[id], b = lv.build(), W = CF.GW, H = CF.GH;
    const dens = new Float32Array(W * H), body = new Uint8Array(W * H);
    const bodyIdxArr = [];
    for (let iy = 0; iy < H; iy++) for (let ix = 0; ix < W; ix++) {
      const x = CF.X0 + (ix + 0.5) * CF.PX, y = CF.Y0 + (iy + 0.5) * CF.PX, i = iy * W + ix;
      let d = 0;
      for (const l of b.t.layers) if (l.fn(x, y)) d = l.d;
      dens[i] = d;
      if (b.t.bodyFn(x, y)) { body[i] = 1; bodyIdxArr.push(i); }
    }
    const structs = {};
    structs.ptv = { name: 'Target (PTV)', color: COL.ptv, idx: raster(b.ptv), role: 'ptv' };
    const names = { cord: 'Spinal cord', rectum: 'Rectum', bladder: 'Bladder', lung: 'Lungs', heart: 'Heart', heads: 'Femoral heads' };
    for (const k of Object.keys(b.oars)) structs[k] = { name: names[k] || k, color: COL[k] || '#aaa', idx: raster(b.oars[k]), role: 'oar' };
    if (b.motion) {
      const order = [0, 1, 7, 2, 6, 3, 5, 4], phases = [];
      for (const k of order) {
        const f = 0.5 * (1 - Math.cos(2 * Math.PI * k / 8)); // 0 = exhale
        const mlen = Math.hypot(b.motion.dx, b.motion.dy), h = 0.9 * Math.sin(2 * Math.PI * k / 8); // hysteresis loop: the tumour returns by a different path
        const ox = b.motion.dx * f - b.motion.dy / mlen * h, oy = b.motion.dy * f + b.motion.dx / mlen * h;
        const base = circ(0, 0, 1.5);
        void base;
        phases.push(raster((x, y) => b.ptv(x - ox, y - oy)));
      }
      structs.ptv.phases = phases; structs.ptv.gatePhases = 3; structs.ptv.idx = phases[0];
    }
    // healthy-tissue hot-spot structure = body minus all target phases
    const ptvSet = new Set(); for (const s of (structs.ptv.phases || [structs.ptv.idx])) for (const i of s) ptvSet.add(i);
    structs.body = { name: 'Healthy tissue', color: COL.body, idx: Int32Array.from(bodyIdxArr.filter(i => !ptvSet.has(i))), role: 'body', hidden: true };
    const anat = {
      id, name: lv.name, sub: lv.sub, rx: lv.rx, fractions: lv.fractions, iso: b.iso, dens, body, bodyIdx: Int32Array.from(bodyIdxArr),
      structs, constraints: lv.constraints, motion: b.motion || null, par: lv.par
    };
    return anat;
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = CF;
})(typeof self !== 'undefined' ? self : this);
