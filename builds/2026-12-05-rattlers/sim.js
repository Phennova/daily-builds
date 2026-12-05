// Rattlers - soft-disc DEM (discrete element method) for a 2D photoelastic granular pack.
// Units: length ~ disc radius (1), density 1 (mass = pi r^2), g = 1, y points UP.
// No DOM; usable from node tests and the browser.
(function (root) {
  'use strict';

  // ---------- seeded RNG ----------
  function rng(seed) {
    let s = (seed >>> 0) || 1;
    return function () {
      s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
      return s / 4294967296;
    };
  }

  const KN = 4000;          // normal stiffness
  const KT_RATIO = 0.6;     // tangential / normal stiffness
  const ZETA = 0.36;        // damping ratio (restitution ~0.3)
  const DT = 0.003;
  const G = 1;

  function World(opts) {
    opts = opts || {};
    this.cap = opts.cap || 256;
    const c = this.cap;
    this.x = new Float64Array(c); this.y = new Float64Array(c);
    this.vx = new Float64Array(c); this.vy = new Float64Array(c);
    this.w = new Float64Array(c); this.th = new Float64Array(c);
    this.r = new Float64Array(c); this.m = new Float64Array(c); this.I = new Float64Array(c);
    this.fx = new Float64Array(c); this.fy = new Float64Array(c); this.tq = new Float64Array(c);
    this.load = new Float64Array(c);   // sum of |contact force| on the disc (last step)
    this.alive = new Uint8Array(c);
    this.n = 0;
    this.segs = [];     // static/moving segments {ax,ay,bx,by, plate:index|-1, mu}
    this.plates = [];   // {axis:'x'|'y', pos, pos0, vel, mass, fext, damp, fc (contact force along axis)}
    this.mu = opts.mu == null ? 0.5 : opts.mu;
    this.muWall = opts.muWall == null ? this.mu : opts.muWall;
    this.damp = opts.damp == null ? 0.3 : opts.damp;   // background viscous damping (1/time)
    this.hist = new Map();   // tangential spring history per contact key
    this.time = 0;
    this.killY = opts.killY == null ? -1e9 : opts.killY; // discs below this are "escaped"
    this.escaped = 0;
    // contact list (filled every step): i, j (j<0 => segment -1-k), point, force on i
    this.cN = 0;
    const cc = c * 8;
    this.cI = new Int32Array(cc); this.cJ = new Int32Array(cc);
    this.cPx = new Float64Array(cc); this.cPy = new Float64Array(cc);
    this.cFx = new Float64Array(cc); this.cFy = new Float64Array(cc);
    this.rmax = 1.2;
    // grid
    this.gHead = null; this.gNext = new Int32Array(c);
  }

  World.prototype.addDisc = function (x, y, r) {
    const i = this.n++;
    this.x[i] = x; this.y[i] = y; this.r[i] = r;
    this.m[i] = Math.PI * r * r; this.I[i] = 0.5 * this.m[i] * r * r;
    this.vx[i] = this.vy[i] = this.w[i] = 0; this.th[i] = 0;
    this.alive[i] = 1;
    if (r > this.rmax) this.rmax = r;
    return i;
  };

  World.prototype.addSeg = function (ax, ay, bx, by, plate, mu) {
    this.segs.push({ ax, ay, bx, by, a0x: ax, a0y: ay, b0x: bx, b0y: by,
      plate: plate == null ? -1 : plate, mu: mu == null ? this.muWall : mu });
    return this.segs.length - 1;
  };

  // A plate moves along one axis; its segments are offset by (pos - pos0).
  World.prototype.addPlate = function (axis, pos, mass, fext, damp) {
    this.plates.push({ axis, pos, pos0: pos, vel: 0, mass, fext, damp: damp == null ? 2 : damp, fc: 0, lo: -1e9, hi: 1e9 });
    return this.plates.length - 1;
  };

  World.prototype.remove = function (i) {
    if (!this.alive[i]) return;
    this.alive[i] = 0;
    for (const k of Array.from(this.hist.keys())) {
      const a = Math.floor(k / 4096), b = k % 4096;
      if (a === i || b === i) this.hist.delete(k);
    }
  };

  World.prototype.aliveCount = function () {
    let k = 0; for (let i = 0; i < this.n; i++) k += this.alive[i]; return k;
  };

  function contact(W, i, j, nx, ny, delta, ri, rj, vjx, vjy, wj, mj, mu, key, plate, seen) {
    // n points from i toward j. relative velocity of j's surface w.r.t. i's surface at contact
    const vix = W.vx[i] - W.w[i] * ri * ny, viy = W.vy[i] + W.w[i] * ri * nx;
    const vjsx = vjx + wj * rj * ny, vjsy = vjy - wj * rj * nx;
    const rvx = vjsx - vix, rvy = vjsy - viy;
    const vn = rvx * nx + rvy * ny;
    const tx = -ny, ty = nx;
    const vt = rvx * tx + rvy * ty;
    const mi = W.m[i];
    const meff = mj > 0 ? (mi * mj) / (mi + mj) : mi;
    const gn = 2 * ZETA * Math.sqrt(meff * KN);
    let Fn = KN * delta - gn * vn;
    if (Fn < 0) Fn = 0;
    const kt = KN * KT_RATIO;
    let xi = W.hist.get(key) || 0;
    xi += vt * DT;
    let Ft = -kt * xi - 0.5 * gn * vt;   // force on j along t
    const lim = mu * Fn;
    if (Ft > lim) { Ft = lim; xi = -lim / kt; } else if (Ft < -lim) { Ft = -lim; xi = lim / kt; }
    W.hist.set(key, xi);
    seen.add(key);
    // force on j: Fn*n + Ft*t ; on i: negative
    const Fjx = Fn * nx + Ft * tx, Fjy = Fn * ny + Ft * ty;
    W.fx[i] -= Fjx; W.fy[i] -= Fjy;
    // torque on i: (ri n) x (-Fj)
    W.tq[i] += ri * (nx * -Fjy - ny * -Fjx);
    const px = W.x[i] + (ri - delta * 0.5) * nx, py = W.y[i] + (ri - delta * 0.5) * ny;
    const mag = Math.hypot(Fjx, Fjy);
    W.load[i] += mag;
    const c = W.cN;
    if (c < W.cI.length) {
      W.cI[c] = i; W.cJ[c] = j; W.cPx[c] = px; W.cPy[c] = py; W.cFx[c] = -Fjx; W.cFy[c] = -Fjy; W.cN = c + 1;
    }
    if (j >= 0) {
      W.fx[j] += Fjx; W.fy[j] += Fjy;
      W.tq[j] += rj * (-nx * Fjy + ny * Fjx);
      W.load[j] += mag;
    } else if (plate >= 0) {
      const P = W.plates[plate];
      P.fc += P.axis === 'x' ? Fjx : Fjy;
    }
  }

  World.prototype.step = function () {
    const n = this.n;
    const fx = this.fx, fy = this.fy, tq = this.tq;
    for (let i = 0; i < n; i++) { fx[i] = 0; fy[i] = -this.m[i] * G; tq[i] = 0; this.load[i] = 0; }
    for (const P of this.plates) P.fc = 0;
    this.cN = 0;
    const seen = new Set();
    // grid
    const cs = 2 * this.rmax;
    let minx = 1e9, miny = 1e9, maxx = -1e9, maxy = -1e9;
    for (let i = 0; i < n; i++) if (this.alive[i]) {
      if (this.x[i] < minx) minx = this.x[i]; if (this.x[i] > maxx) maxx = this.x[i];
      if (this.y[i] < miny) miny = this.y[i]; if (this.y[i] > maxy) maxy = this.y[i];
    }
    const gw = Math.max(1, Math.floor((maxx - minx) / cs) + 1), gh = Math.max(1, Math.floor((maxy - miny) / cs) + 1);
    const head = new Int32Array(gw * gh).fill(-1);
    const next = this.gNext;
    for (let i = 0; i < n; i++) if (this.alive[i]) {
      const gx = Math.floor((this.x[i] - minx) / cs), gy = Math.floor((this.y[i] - miny) / cs);
      const h = gy * gw + gx; next[i] = head[h]; head[h] = i;
    }
    for (let i = 0; i < n; i++) {
      if (!this.alive[i]) continue;
      const gx = Math.floor((this.x[i] - minx) / cs), gy = Math.floor((this.y[i] - miny) / cs);
      for (let oy = -1; oy <= 1; oy++) {
        const yy = gy + oy; if (yy < 0 || yy >= gh) continue;
        for (let ox = -1; ox <= 1; ox++) {
          const xx = gx + ox; if (xx < 0 || xx >= gw) continue;
          for (let j = head[yy * gw + xx]; j >= 0; j = next[j]) {
            if (j <= i) continue;
            const dx = this.x[j] - this.x[i], dy = this.y[j] - this.y[i];
            const rs = this.r[i] + this.r[j];
            const d2 = dx * dx + dy * dy;
            if (d2 >= rs * rs || d2 === 0) continue;
            const d = Math.sqrt(d2);
            contact(this, i, j, dx / d, dy / d, rs - d, this.r[i], this.r[j], this.vx[j], this.vy[j], this.w[j], this.m[j], this.mu, i * 4096 + j, -1, seen);
          }
        }
      }
      // segments
      for (let k = 0; k < this.segs.length; k++) {
        const s = this.segs[k];
        if (s.off) continue;
        const ex = s.bx - s.ax, ey = s.by - s.ay;
        const L2 = ex * ex + ey * ey;
        let t = ((this.x[i] - s.ax) * ex + (this.y[i] - s.ay) * ey) / L2;
        if (t < 0) t = 0; else if (t > 1) t = 1;
        const cx = s.ax + t * ex, cy = s.ay + t * ey;
        const dx = cx - this.x[i], dy = cy - this.y[i];
        const d2 = dx * dx + dy * dy, ri = this.r[i];
        if (d2 >= ri * ri || d2 === 0) continue;
        const d = Math.sqrt(d2);
        let vwx = 0, vwy = 0;
        if (s.plate >= 0) { const P = this.plates[s.plate]; if (P.axis === 'x') vwx = P.vel; else vwy = P.vel; }
        contact(this, i, -1 - k, dx / d, dy / d, ri - d, ri, 0, vwx, vwy, 0, 0, s.mu, i * 4096 + 2048 + k, s.plate, seen);
      }
    }
    // forget broken contacts
    if (this.hist.size > seen.size) for (const k of this.hist.keys()) if (!seen.has(k)) this.hist.delete(k);
    // integrate discs
    const dmp = Math.max(0, 1 - this.damp * DT);
    for (let i = 0; i < n; i++) {
      if (!this.alive[i]) continue;
      this.vx[i] = (this.vx[i] + fx[i] / this.m[i] * DT) * dmp;
      this.vy[i] = (this.vy[i] + fy[i] / this.m[i] * DT) * dmp;
      this.w[i] = (this.w[i] + tq[i] / this.I[i] * DT) * dmp;
      this.x[i] += this.vx[i] * DT; this.y[i] += this.vy[i] * DT; this.th[i] += this.w[i] * DT;
      if (this.y[i] < this.killY) { this.alive[i] = 0; this.escaped++; }
    }
    // integrate plates
    for (let p = 0; p < this.plates.length; p++) {
      const P = this.plates[p];
      const F = P.fext + P.fc - P.damp * P.vel * P.mass;
      P.vel += F / P.mass * DT;
      P.pos += P.vel * DT;
      if (P.pos < P.lo) { P.pos = P.lo; if (P.vel < 0) P.vel = 0; }
      if (P.pos > P.hi) { P.pos = P.hi; if (P.vel > 0) P.vel = 0; }
      const off = P.pos - P.pos0;
      for (const s of this.segs) if (s.plate === p) {
        if (P.axis === 'x') { s.ax = s.a0x + off; s.bx = s.b0x + off; } else { s.ay = s.a0y + off; s.by = s.b0y + off; }
      }
    }
    this.time += DT;
  };

  World.prototype.kinetic = function () {
    let e = 0;
    for (let i = 0; i < this.n; i++) if (this.alive[i]) {
      e += 0.5 * this.m[i] * (this.vx[i] * this.vx[i] + this.vy[i] * this.vy[i]) + 0.5 * this.I[i] * this.w[i] * this.w[i];
    }
    for (const P of this.plates) e += 0.5 * P.mass * P.vel * P.vel;
    return e;
  };

  World.prototype.maxSpeed = function () {
    let v = 0;
    for (let i = 0; i < this.n; i++) if (this.alive[i]) {
      const s = Math.hypot(this.vx[i], this.vy[i]) + Math.abs(this.w[i]) * this.r[i];
      if (s > v) v = s;
    }
    for (const P of this.plates) v = Math.max(v, Math.abs(P.vel));
    return v;
  };

  // run until quiet (max speed below vtol for a while) or tmax sim time; returns sim time used
  World.prototype.settle = function (tmax, vtol) {
    vtol = vtol || 0.004;
    const t0 = this.time;
    let quiet = 0;
    while (this.time - t0 < tmax) {
      this.step();
      if (this.maxSpeed() < vtol) { if (++quiet > 200) break; } else quiet = 0;
    }
    return this.time - t0;
  };

  // contacts of disc i as {px,py,fx,fy} with force ON disc i (world coords)
  World.prototype.contactsOf = function (i, out) {
    out = out || [];
    out.length = 0;
    for (let c = 0; c < this.cN; c++) {
      if (this.cI[c] === i) out.push({ px: this.cPx[c], py: this.cPy[c], fx: this.cFx[c], fy: this.cFy[c] });
      else if (this.cJ[c] === i) out.push({ px: this.cPx[c], py: this.cPy[c], fx: -this.cFx[c], fy: -this.cFy[c] });
    }
    return out;
  };

  // ---------- level construction ----------
  // def: {type:'box'|'silo'|'hopper'|'vise', W, H, fillH, pistonMass, seed, mu, muWall, frac}
  function fillDiscs(W, rand, x0, x1, y0, y1, rS, rL, fracL, maxN) {
    const sp = 2 * rL + 0.12;
    let row = 0;
    for (let y = y0 + rL; y < y1 - rL; y += sp * 0.9, row++) {
      const off = (row % 2) * sp * 0.5;
      for (let x = x0 + rL + 0.05 + off; x < x1 - rL; x += sp) {
        if (W.aliveCount() >= maxN) return;
        const r = rand() < fracL ? rL : rS;
        const jx = (rand() - 0.5) * (sp - 2 * r) * 0.9, jy = (rand() - 0.5) * (sp * 0.9 - 2 * r) * 0.9;
        W.addDisc(Math.min(x1 - r - 0.01, Math.max(x0 + r + 0.01, x + jx)), y + jy, r);
      }
    }
  }

  function topOfPack(W) {
    let t = -1e9;
    for (let i = 0; i < W.n; i++) if (W.alive[i]) t = Math.max(t, W.y[i] + W.r[i]);
    return t;
  }

  function buildLevel(def) {
    const rand = rng(def.seed || 1);
    const rS = def.rS || 0.9, rL = def.rL || 1.2;
    const W = new World({ mu: def.mu, muWall: def.muWall, damp: 1.0, cap: (def.maxN || 160) + 8 });
    const info = { def, piston: -1, vise: -1 };
    if (def.type === 'hopper') {
      // funnel: vertical walls above, sloped walls to an outlet at y=0
      const Wd = def.W, out = def.outlet, hy = def.funnelH;
      const cx = Wd / 2;
      W.addSeg(0, hy, 0, def.H);
      W.addSeg(Wd, hy, Wd, def.H);
      W.addSeg(0, hy, cx - out / 2, 0);
      W.addSeg(Wd, hy, cx + out / 2, 0);
      // a trapdoor holds the outlet shut while the pack forms
      info.door = W.addSeg(cx - out / 2 - 0.5, 0, cx + out / 2 + 0.5, 0);
      W.killY = -6;
      fillDiscs(W, rand, 0.2, Wd - 0.2, hy + 0.2, def.H + def.fillExtra, rS, rL, 0.5, def.maxN || 160);
      W.settle(60, 0.01);
      W.damp = 0.3;
      W.settle(30, 0.004);
      // open the trapdoor: a few discs fall, then an arch jams the outlet
      openDoor(W, info);
      W.settle(60, 0.003);
      info.prejam = W.escaped;
      W.escaped = 0;
      info.H = def.H;
      return { W, info };
    }
    const Wd = def.W;
    W.addSeg(0, 0, Wd, 0);        // floor
    if (def.type === 'vise') {
      W.addSeg(0, 0, 0, def.H);   // left wall
      const p = W.addPlate('x', Wd, def.viseMass, 0, 3);
      W.addSeg(Wd, 0, Wd, def.H, p);
      info.vise = p;
    } else {
      W.addSeg(0, 0, 0, def.H);
      W.addSeg(Wd, 0, Wd, def.H);
    }
    fillDiscs(W, rand, 0.02, Wd - 0.02, 0, def.fillH, rS, rL, 0.5, def.maxN || 160);
    W.settle(40, 0.01);
    if (def.pistonMass > 0) {
      const top = topOfPack(W) + 0.3;
      const p = W.addPlate('y', top, def.pistonMass, -def.pistonMass * G, 3);
      W.addSeg(0.02, top, Wd - 0.02, top, p, def.muPiston == null ? 0.3 : def.muPiston);
      info.piston = p;
    }
    if (info.vise >= 0) {
      const P = W.plates[info.vise];
      P.fext = -def.viseForce;
    }
    W.settle(40, 0.004);
    W.damp = 0.3;
    W.settle(20, 0.003);
    // reset displacement references for scoring
    for (const P of W.plates) P.start = P.pos;
    info.H = def.H;
    return { W, info };
  }

  function openDoor(W, info) {
    if (info.door == null) return;
    const s = W.segs[info.door];
    s.off = true;
  }

  // sag: how far the loading plate has moved from its start (positive = toward the pack)
  function sag(W, info) {
    if (info.piston >= 0) { const P = W.plates[info.piston]; return P.start - P.pos; }
    if (info.vise >= 0) { const P = W.plates[info.vise]; return P.start - P.pos; }
    return 0;
  }

  const api = { World, rng, buildLevel, openDoor, sag, topOfPack, DT, KN, G };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Sim = api;
})(typeof self !== 'undefined' ? self : this);
