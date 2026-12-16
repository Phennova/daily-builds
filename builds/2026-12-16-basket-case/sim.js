// Basket Case - simulation core (pure, deterministic, no DOM). Runs in browser and node.
// Frame: tanker body frame. x = right, y = up, z = aft. Air streams aft (+z) at V relative to the tanker.
(function (root) {
  'use strict';
  const G = 9.81, KT = 1.943844; // m/s -> knots
  const SUB = 1 / 240;           // physics substep

  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function gauss(r) { let u = 0; while (u === 0) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  // Tankers. anchor = hose exit (pod / buddy store / boom tip) in the tanker frame.
  const TANKERS = {
    kc46: { name: 'KC-46 wing pod', shape: 'heavy', anchor: [11.3, -1.7, 4.0], L: 24, segs: 16, lam: 3.2,
      dia: 0.067, md: 32, cda: 0.40, reel: true, rmax: 2.3, rout: 4.0, aReel: 7, lmin: 14,
      range: [1.5, 6.0], lights: true },
    kc130: { name: 'KC-130J wing pod', shape: 'herc', anchor: [9.0, -1.2, 3.0], L: 24, segs: 16, lam: 3.2,
      dia: 0.067, md: 30, cda: 0.40, reel: true, rmax: 2.0, rout: 4.0, aReel: 6, lmin: 14,
      range: [1.5, 6.0], lights: true },
    buddy: { name: 'Super Hornet buddy store', shape: 'hornet', anchor: [0, -1.25, 2.0], L: 15.2, segs: 12, lam: 2.6,
      dia: 0.055, md: 22, cda: 0.30, reel: true, rmax: 1.7, rout: 3.5, aReel: 6, lmin: 8,
      range: [1.2, 4.5], lights: true },
    bda: { name: 'KC-135 boom drogue adapter', shape: 'kc135', anchor: [0, -6.2, 13.5], L: 2.9, segs: 6, lam: 4.0,
      dia: 0.07, md: 40, cda: 0.42, reel: false, hard: true, lights: false, bend: [0.45, 0.93] }
  };

  const LEGS = [
    { id: 'pax', name: 'Pax River', where: 'Over the Chesapeake, 20,000 ft', tanker: 'kc46', turb: 0.25, sky: 'day',
      V: 150, rho: 0.65, goal: 1200, flow: 2400, limit: 0, coach: true, turn: 0,
      brief: 'Calm air behind a KC-46. Stabilise about 4 m behind the basket, line the probe up, then close at 2-3 knots. Keep pushing until the light turns green and hold there.' },
    { id: 'buddy', name: 'Buddy Store', where: 'Off Bermuda, 18,000 ft', tanker: 'buddy', turb: 0.55, sky: 'day',
      V: 140, rho: 0.69, goal: 1000, flow: 2000, limit: 240, turn: 0,
      brief: 'Another Super Hornet with a buddy pod. Shorter hose, lighter basket, a little chop. The basket moves more: fly the tanker, not the basket.' },
    { id: 'bda', name: 'Iron Maiden', where: 'Mid-Atlantic, 22,000 ft', tanker: 'bda', turb: 0.55, sky: 'day',
      V: 145, rho: 0.62, goal: 1500, flow: 2600, limit: 240, turn: 0,
      brief: 'KC-135 boom with a drogue adapter: a short hose, a hard steel basket and no reel. No lights either. Close gently (over 4 kt bends the probe), then push in until the hose bows into a gentle curve.' },
    { id: 'night', name: 'Night Atlantic', where: 'West of the Azores, 21,000 ft', tanker: 'kc130', turb: 0.8, sky: 'night',
      V: 135, rho: 0.63, goal: 1200, flow: 2000, limit: 240, turn: 0,
      brief: 'KC-130J at night in rough air. You get the basket lights, the pod lights and the tanker\'s formation lights. Small corrections. Fly the references.' },
    { id: 'bingo', name: 'Bingo', where: 'Over the Gulf, 19,000 ft', tanker: 'kc46', turb: 0.95, sky: 'dusk',
      V: 150, rho: 0.66, goal: 900, flow: 2400, limit: 90, turn: 1.6,
      brief: 'Fuel is at bingo. The tanker is in a gentle left turn in its orbit, so the basket trails outside the turn. Plug before the divert timer runs out.' }
  ];

  // Receiver geometry relative to the pilot's eye (E).
  const PROBE = [0.88, -0.18, -2.6];     // probe tip (right side of the nose)
  const PROBE_ROOT = [0.75, -0.55, -0.6];
  const NOSE_SRC = [0, -0.85, -4.3];     // Rankine point source for the bow wave
  const BOW_R = 0.45;                    // effective half-body radius (m)
  const CANOPY = { c: [0, 0.05, 0.35], r: 0.62 };
  const NOSE_A = [0, -0.55, -1.3], NOSE_B = [0, -0.85, -4.8], NOSE_R = 0.55;
  const BASKET_R = 0.305, THROAT_R = 0.13;

  function Sim(legIndex, seed, opts) {
    opts = opts || {};
    this.legIndex = legIndex;
    this.leg = Object.assign({}, LEGS[legIndex], opts.legOverride || {});
    this.tk = Object.assign({}, TANKERS[this.leg.tanker]);
    this.r = rng(seed == null ? 1234 : seed);
    this.t = 0;
    this.events = [];
    this.stats = { attempts: 0, rim: 0, spokes: 0, soft: 0, slaps: 0, whips: 0, pulloffs: 0, maxSlack: 0,
      contactKt: null, plugT: null, greenT: 0, broken: false, brokenWhy: '' };
    this.fuel = 0; this.done = false; this.failed = false; this.failWhy = '';
    const tk = this.tk, n = tk.segs;
    this.L = tk.L; this.Lv = 0;
    // hose nodes: 0 = anchor ... n = drogue
    this.p = []; this.q = [];
    for (let i = 0; i <= n; i++) {
      const s = i / n;
      const pt = [tk.anchor[0], tk.anchor[1] - 0.15 * tk.L * s, tk.anchor[2] + tk.L * s * 0.99];
      this.p.push(pt); this.q.push(pt.slice());
    }
    this.mass = [];
    const segL = tk.L / n;
    for (let i = 0; i <= n; i++) this.mass.push(i === n ? tk.md + tk.lam * segL / 2 : tk.lam * segL);
    // turbulence state (OU), history ring for convection down the stream
    this.gu = [0, 0, 0]; this.hist = []; this.histMax = 64;
    this.coupled = false; this.armed = true; this.flowing = false;
    this.turnPhase = 0;
    // settle the hose to steady trail with no receiver nearby
    this.rec = null;
    for (let k = 0; k < 240 * 6; k++) this._hoseStep(SUB, true);
    const d = this.p[n], a = tk.anchor;
    this.sr0 = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]) / this.L;
    // receiver: start in a loose trail position behind and below the basket
    const e = [d[0] - PROBE[0] - 0.6, d[1] - PROBE[1] - 1.4, d[2] - PROBE[2] + 11];
    this.rec = { e: e, v: [0, 0, 0], phi: 0, gam: 0, eng: 0.55, thr: 0.55, t0: 0.55 };
    this.input = { sx: 0, sy: 0, thr: 0.55 };
    for (let k = 0; k < 60; k++) this._hoseStep(SUB, false);
  }

  Sim.TANKERS = TANKERS; Sim.LEGS = LEGS; Sim.KT = KT; Sim.DRAG = 0.3; // fore-aft speed damping (1/s)
  Sim.GEOM = { PROBE, PROBE_ROOT, NOSE_SRC, CANOPY, NOSE_A, NOSE_B, NOSE_R, BASKET_R, THROAT_R, BOW_R };

  const P = Sim.prototype;
  P.emit = function (type, msg) { this.events.push({ type, msg: msg || '', t: this.t }); };

  P.probeTip = function () { const e = this.rec.e; return [e[0] + PROBE[0], e[1] + PROBE[1], e[2] + PROBE[2]]; };

  // Air velocity relative to the tanker at point x (with time lag for convected gusts).
  P.air = function (x, out) {
    const lv = this.leg;
    let vx = 0, vy = 0, vz = lv.V;
    // convected turbulence: sample history delayed by z / V
    const h = this.hist, delay = Math.max(0, Math.round((x[2] + 5) / lv.V / SUB / 4));
    const g = h.length ? h[Math.max(0, h.length - 1 - Math.min(delay, h.length - 1))] : this.gu;
    vx += g[0]; vy += g[1]; vz += g[2] * 0.5;
    // tanker turn: in a frame yawing left at w, air at distance z aft drifts outboard (to the right)
    if (lv.turn) { const w = this.turnRate(); vx += w * x[2]; }
    // receiver bow wave: 3D point source, u = V R^2 / (4 r^2) along r-hat
    if (this.rec) {
      const e = this.rec.e;
      const dx = x[0] - (e[0] + NOSE_SRC[0]), dy = x[1] - (e[1] + NOSE_SRC[1]), dz = x[2] - (e[2] + NOSE_SRC[2]);
      const r2 = dx * dx + dy * dy + dz * dz + 0.25, r = Math.sqrt(r2);
      const R = Sim.GEOM.BOW_R, k = Math.min(lv.V * R * R / (4 * r2), 3.0) / r;
      vx += k * dx; vy += k * dy; vz += k * dz;
    }
    out[0] = vx; out[1] = vy; out[2] = vz; return out;
  };
  P.turnRate = function () { return this.leg.turn ? (this.leg.turn * Math.PI / 180) * (0.8 + 0.2 * Math.sin(this.t * 0.11)) : 0; };

  P._turb = function (dt) {
    const s = this.leg.turb, tau = 1.4;
    const k = Math.sqrt(2 * dt / tau) * s;
    for (let i = 0; i < 3; i++) this.gu[i] += -this.gu[i] * dt / tau + k * gauss(this.r);
  };

  P._hoseStep = function (dt, settle) {
    const tk = this.tk, lv = this.leg, n = tk.segs, p = this.p, q = this.q, m = this.mass;
    const rho = lv.rho, segL = this.L / n;
    const F = []; for (let i = 0; i <= n; i++) F.push([0, -G * m[i], 0]);
    const wa = [0, 0, 0];
    // hose segment drag (cross-flow + skin friction), shared by the two end nodes
    for (let i = 0; i < n; i++) {
      const a = p[i], b = p[i + 1];
      let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2];
      const len = Math.hypot(tx, ty, tz) || 1e-6; tx /= len; ty /= len; tz /= len;
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
      this.air(mid, wa);
      const vx = ((a[0] - q[i][0]) + (b[0] - q[i + 1][0])) / (2 * dt);
      const vy = ((a[1] - q[i][1]) + (b[1] - q[i + 1][1])) / (2 * dt);
      const vz = ((a[2] - q[i][2]) + (b[2] - q[i + 1][2])) / (2 * dt);
      const wx = wa[0] - vx, wy = wa[1] - vy, wz = wa[2] - vz;
      const wt = wx * tx + wy * ty + wz * tz;
      const nx = wx - wt * tx, ny = wy - wt * ty, nz = wz - wt * tz;
      const wn = Math.hypot(nx, ny, nz);
      const cn = 0.5 * rho * 1.1 * tk.dia * segL * wn, ct = 0.5 * rho * 0.012 * Math.PI * tk.dia * segL * Math.abs(wt);
      const fx = cn * nx + ct * wt * tx, fy = cn * ny + ct * wt * ty, fz = cn * nz + ct * wt * tz;
      F[i][0] += fx / 2; F[i][1] += fy / 2; F[i][2] += fz / 2;
      F[i + 1][0] += fx / 2; F[i + 1][1] += fy / 2; F[i + 1][2] += fz / 2;
    }
    // drogue drag
    const d = p[n];
    this.air(d, wa);
    const dvx = (d[0] - q[n][0]) / dt, dvy = (d[1] - q[n][1]) / dt, dvz = (d[2] - q[n][2]) / dt;
    const wx = wa[0] - dvx, wy = wa[1] - dvy, wz = wa[2] - dvz, w = Math.hypot(wx, wy, wz);
    const cd = 0.5 * rho * tk.cda * w;
    F[n][0] += cd * wx; F[n][1] += cd * wy; F[n][2] += cd * wz;
    this.dragN = cd * w;
    // Verlet integrate (node 0 is fixed; drogue pinned when coupled)
    for (let i = 1; i <= n; i++) {
      if (i === n && this.coupled) continue;
      const a = p[i], b = q[i], im = 1 / m[i];
      const damp = settle ? 0.96 : 0.9995;
      const nx = a[0] + (a[0] - b[0]) * damp + F[i][0] * im * dt * dt;
      const ny = a[1] + (a[1] - b[1]) * damp + F[i][1] * im * dt * dt;
      const nz = a[2] + (a[2] - b[2]) * damp + F[i][2] * im * dt * dt;
      b[0] = a[0]; b[1] = a[1]; b[2] = a[2];
      a[0] = nx; a[1] = ny; a[2] = nz;
    }
    if (this.coupled) {
      const tip = this.probeTip();
      q[n][0] = p[n][0]; q[n][1] = p[n][1]; q[n][2] = p[n][2];
      p[n][0] = tip[0]; p[n][1] = tip[1]; p[n][2] = tip[2];
    }
    // distance constraints, mass weighted (anchor and pinned drogue are immovable)
    for (let it = 0; it < 14; it++) {
      for (let i = 0; i < n; i++) {
        const a = p[i], b = p[i + 1];
        const wA = i === 0 ? 0 : 1 / m[i];
        const wB = (i + 1 === n && this.coupled) ? 0 : 1 / m[i + 1];
        const ws = wA + wB; if (ws === 0) continue;
        const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
        const len = Math.hypot(dx, dy, dz) || 1e-9;
        // the hose can bend and go slack but cannot stretch; compress-resistance is tiny
        let diff = (len - segL) / len;
        if (diff < 0) diff *= 0.35;
        const cA = diff * wA / ws, cB = diff * wB / ws;
        a[0] += dx * cA; a[1] += dy * cA; a[2] += dz * cA;
        b[0] -= dx * cB; b[1] -= dy * cB; b[2] -= dz * cB;
      }
    }
  };

  P._reel = function (dt) {
    const tk = this.tk; if (!tk.reel) return;
    const d = this.p[tk.segs], a = tk.anchor;
    const D = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
    const Lt = clamp(D / this.sr0, tk.lmin, tk.L);
    let want = clamp(6 * (Lt - this.L), -tk.rmax, tk.rout);
    const dv = clamp(want - this.Lv, -tk.aReel * dt, (want > 0 ? 25 : tk.aReel) * dt);
    this.Lv += dv;
    this.L += this.Lv * dt;
    if (this.L >= tk.L) { this.L = tk.L; if (this.Lv > 0) this.Lv = 0; }
    if (this.L <= tk.lmin) { this.L = tk.lmin; if (this.Lv < 0) this.Lv = 0; }
  };

  // receiver relative-motion model
  P._receiver = function (dt) {
    const r = this.rec, inp = this.input, lv = this.leg;
    const sx = clamp(inp.sx, -1, 1), sy = clamp(inp.sy, -1, 1);
    const phiCmd = sx * 12 * Math.PI / 180;
    r.phi += (phiCmd - r.phi) * dt / 0.35;
    const gamCmd = sy * 2.2 * Math.PI / 180;
    r.gam += (gamCmd - r.gam) * dt / 0.45;
    r.thr = clamp(inp.thr, 0, 1);
    r.eng += (r.thr - r.eng) * dt / 0.9;
    const g = this.gu;
    const ax = G * Math.tan(r.phi) - 0.5 * r.v[0] + 0.45 * g[0];
    const vyCmd = lv.V * Math.sin(r.gam);
    const ay = (vyCmd - r.v[1]) / 0.35 + 0.7 * g[1];
    const az = -5.0 * (r.eng - r.t0) - Sim.DRAG * r.v[2] + 0.25 * g[2];
    r.v[0] += ax * dt; r.v[1] += ay * dt; r.v[2] += az * dt;
    r.e[0] += r.v[0] * dt; r.e[1] += r.v[1] * dt; r.e[2] += r.v[2] * dt;
  };

  P.basketAxis = function () {
    const n = this.tk.segs, a = this.p[n - 1], b = this.p[n];
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = Math.hypot(dx, dy, dz) || 1;
    return [dx / l, dy / l, dz / l];
  };

  P._probeRel = function () {
    const tip = this.probeTip(), d = this.p[this.tk.segs], ax = this.basketAxis();
    const rx = tip[0] - d[0], ry = tip[1] - d[1], rz = tip[2] - d[2];
    const along = rx * ax[0] + ry * ax[1] + rz * ax[2];
    const px = rx - along * ax[0], py = ry - along * ax[1], pz = rz - along * ax[2];
    return { along, radial: Math.hypot(px, py, pz), px, py, pz, ax };
  };

  P.closureKt = function () { return -this.rec.v[2] * KT; };

  P._contacts = function (prevAlong, dt) {
    const tk = this.tk, n = tk.segs, st = this.stats;
    const rel = this._probeRel();
    const d = this.p[n], q = this.q[n];
    // relative closure of the probe on the basket, along the basket axis
    const dv = [(d[0] - q[0]) / dt, (d[1] - q[1]) / dt, (d[2] - q[2]) / dt];
    const rv = this.rec.v;
    const cl = -((rv[0] - dv[0]) * rel.ax[0] + (rv[1] - dv[1]) * rel.ax[1] + (rv[2] - dv[2]) * rel.ax[2]);
    this.relClosure = cl;
    if (!this.coupled) {
      if (rel.along > 0.6) this.armed = true;
      if (this.armed && prevAlong > 0 && rel.along <= 0) {
        this.armed = false;
        const kt = cl * KT, r = rel.radial;
        if (r < BASKET_R) st.attempts++;
        if (r < BASKET_R) {
          if (kt < 1.0) { st.soft++; this.emit('soft', 'Soft contact - no latch. Close a bit faster.'); this._kick(rel, 0.6); }
          else if (tk.hard && kt > 4.0) { this._break('Probe bent on the steel basket (' + kt.toFixed(1) + ' kt).'); }
          else if (r > 0.22 && kt > 3.5) { st.spokes++; this.emit('spokes', 'Spoke hit at ' + kt.toFixed(1) + ' kt - basket bounced off.'); this._kick(rel, 2.2); }
          else {
            this.coupled = true; st.contactKt = kt;
            if (st.plugT == null) st.plugT = this.t;
            if (r > THROAT_R) this.emit('plug', 'Plugged (rode the canopy in) at ' + kt.toFixed(1) + ' kt.');
            else this.emit('plug', 'Clean plug at ' + kt.toFixed(1) + ' kt.');
          }
        } else if (r < BASKET_R + 0.16) {
          st.rim++; this.emit('rim', 'Rim strike - missed.'); this._kick(rel, 2.8);
        } else if (r < 1.2) {
          this.emit('miss', 'Missed - back off to pre-contact and try again.');
        }
      }
      this._bodyHits();
    } else {
      // coupled: disconnect conditions
      const a = tk.anchor;
      const D = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
      const ax = rel.ax;
      const off = Math.acos(clamp(ax[2], -1, 1)) * 180 / Math.PI; // hose end angle vs probe axis
      if (tk.reel) {
        const slack = this.L - D / this.sr0;
        this.slack = slack;
        st.maxSlack = Math.max(st.maxSlack, slack);
        if (slack > 0.75 && !this.whipping) { this.whipping = true; st.whips++; this.emit('whip', 'Hose whip! Too much closure for the reel.'); }
        if (slack < 0.3) this.whipping = false;
        if (slack > 1.7) return this._break('Hose whip snapped the probe tip.');
        if (D > this.L + 0.5 || (this.L >= tk.L - 1e-6 && D / this.sr0 > tk.L + 0.15)) {
          this.coupled = false; st.pulloffs++; this.emit('pulloff', 'Disconnected at full trail.');
        }
      } else {
        const ratio = D / (this.L * this.sr0);
        this.bend = ratio;
        if (ratio < 0.36) return this._break('Hose kinked against the probe.');
        if (D > this.L * this.sr0 + 0.12) { this.coupled = false; st.pulloffs++; this.emit('pulloff', 'Pulled off - hose straight.'); }
      }
      this.sideT = (off > 50 && tk.reel) ? (this.sideT || 0) + dt : 0;
      if (this.coupled && this.sideT > 0.25) { this.coupled = false; this.emit('sideload', 'Side load - the coupling let go. Stay in line.'); }
      if (!this.coupled) { this.armed = false; this._kick(rel, 0.4); }
    }
  };

  P._kick = function (rel, sp) {
    const n = this.tk.segs, d = this.p[n], q = this.q[n];
    let ux = -rel.px, uy = -rel.py, uz = -rel.pz; const l = Math.hypot(ux, uy, uz);
    if (l < 1e-4) { ux = 1; uy = 0; uz = 0; } else { ux /= l; uy /= l; uz /= l; }
    // set a velocity away from the probe (and slightly aft) via the Verlet previous position
    q[0] = d[0] - ux * sp * SUB; q[1] = d[1] - uy * sp * SUB; q[2] = d[2] - 0.3 * sp * SUB;
  };

  P._bodyHits = function () {
    const n = this.tk.segs, d = this.p[n], q = this.q[n], e = this.rec.e;
    const c = [e[0] + CANOPY.c[0], e[1] + CANOPY.c[1], e[2] + CANOPY.c[2]];
    let hit = null, nrm = null, dist = 0, lim = 0;
    let dx = d[0] - c[0], dy = d[1] - c[1], dz = d[2] - c[2];
    dist = Math.hypot(dx, dy, dz); lim = CANOPY.r + BASKET_R;
    if (dist < lim) { hit = 'canopy'; nrm = [dx / dist, dy / dist, dz / dist]; }
    else {
      const A = [e[0] + NOSE_A[0], e[1] + NOSE_A[1], e[2] + NOSE_A[2]], B = [e[0] + NOSE_B[0], e[1] + NOSE_B[1], e[2] + NOSE_B[2]];
      const ab = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], ad = [d[0] - A[0], d[1] - A[1], d[2] - A[2]];
      const tt = clamp((ad[0] * ab[0] + ad[1] * ab[1] + ad[2] * ab[2]) / (ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2]), 0, 1);
      const cp = [A[0] + ab[0] * tt, A[1] + ab[1] * tt, A[2] + ab[2] * tt];
      dx = d[0] - cp[0]; dy = d[1] - cp[1]; dz = d[2] - cp[2];
      dist = Math.hypot(dx, dy, dz); lim = NOSE_R + BASKET_R;
      if (dist < lim) { hit = 'nose'; nrm = [dx / dist, dy / dist, dz / dist]; }
    }
    if (!hit) { this.slapCool = Math.max(0, (this.slapCool || 0) - SUB); return; }
    const rv = this.rec.v;
    const vrel = [(d[0] - q[0]) / SUB - rv[0], (d[1] - q[1]) / SUB - rv[1], (d[2] - q[2]) / SUB - rv[2]];
    const vn = vrel[0] * nrm[0] + vrel[1] * nrm[1] + vrel[2] * nrm[2];
    // push the basket out of the body and reflect its normal velocity
    const push = lim - dist;
    for (let k = 0; k < 3; k++) { d[k] += nrm[k] * push; }
    const out = Math.max(0.5, -vn * 0.5);
    for (let k = 0; k < 3; k++) q[k] = d[k] - (rv[k] + nrm[k] * out) * SUB;
    if (!(this.slapCool > 0)) {
      this.slapCool = 0.6;
      this.stats.slaps++;
      const sp = Math.abs(vn);
      if (hit === 'canopy' && sp > 3.2) return this._break('The basket smashed the canopy (' + (sp * KT).toFixed(1) + ' kt).');
      this.emit('slap', hit === 'canopy' ? 'Basket slapped the canopy!' : 'Basket bounced off the nose.');
    }
  };

  P._break = function (why) {
    this.coupled = false; this.stats.broken = true; this.stats.brokenWhy = why;
    this.failed = true; this.failWhy = why; this.emit('break', why);
  };

  P.lights = function () {
    // pod lights: 'red' | 'amber' | 'green' | 'amberflash' | 'none'
    const tk = this.tk;
    if (!tk.lights) return 'none';
    if (this.failed) return 'red';
    if (!this.coupled) return this.L >= tk.L - 0.05 ? 'amber' : 'red';
    const pin = tk.L - this.L;
    if (pin > tk.range[1]) return 'amberflash';
    if (pin >= tk.range[0]) return 'green';
    return 'amber';
  };
  P.pushedIn = function () { return this.tk.reel ? this.tk.L - this.L : 0; };

  P._fuel = function (dt) {
    const tk = this.tk; let flow = false;
    if (this.coupled) {
      if (tk.reel) flow = this.lights() === 'green' && (this.slack || 0) < 0.5;
      else flow = this.bend >= tk.bend[0] && this.bend <= tk.bend[1];
    }
    if (flow !== this.flowing) { this.flowing = flow; this.emit(flow ? 'flow' : 'noflow', flow ? 'Fuel flowing.' : 'Flow stopped.'); }
    if (flow) { this.fuel += this.leg.flow / 60 * dt; this.stats.greenT += dt; }
    if (!this.done && this.fuel >= this.leg.goal) { this.fuel = this.leg.goal; this.done = true; this.emit('done', 'Fuel on board.'); }
  };

  // advance by dt seconds (any size; integrates with fixed substeps)
  P.step = function (dt) {
    if (this.failed) return;
    this.acc = (this.acc || 0) + Math.min(dt, 0.1);
    while (this.acc >= SUB) {
      this.acc -= SUB;
      this.t += SUB;
      this._turb(SUB);
      if ((this._hc = (this._hc || 0) + 1) % 4 === 0) { this.hist.push(this.gu.slice()); if (this.hist.length > this.histMax) this.hist.shift(); }
      const prevAlong = this._probeRel().along;
      this._receiver(SUB);
      this._reel(SUB);
      this._hoseStep(SUB, false);
      this._contacts(prevAlong, SUB);
      if (this.failed) return;
      this._fuel(SUB);
      if (!this.done && this.leg.limit && this.t > this.leg.limit && !this.coupled) {
        this.failed = true; this.failWhy = 'Bingo - divert. You ran out of time to plug.'; this.emit('bingo', this.failWhy); return;
      }
    }
  };

  // Score 0-3 stars plus a debrief line.
  P.grade = function () {
    const s = this.stats;
    if (!this.done) return { stars: 0, line: this.failWhy || 'Not complete.' };
    let stars = 3;
    if (s.attempts > 2) stars--;
    if (s.whips || s.slaps > 1 || s.spokes) stars--;
    if (s.contactKt != null && (s.contactKt < 1.5 || s.contactKt > 4.0)) stars--;
    stars = Math.max(1, stars);
    const parts = [];
    parts.push(s.attempts <= 1 ? 'first-try plug' : s.attempts + ' attempts');
    if (s.contactKt != null) parts.push('contact ' + s.contactKt.toFixed(1) + ' kt');
    if (s.rim) parts.push(s.rim + ' rim');
    if (s.spokes) parts.push(s.spokes + ' spoke');
    if (s.slaps) parts.push(s.slaps + ' slap');
    if (s.whips) parts.push(s.whips + ' whip');
    if (s.pulloffs) parts.push(s.pulloffs + ' disconnect');
    return { stars, line: parts.join(', ') };
  };

  // Autopilot used by tests and the attract demo. mode: 'good' | 'ram' | 'chase'
  Sim.autopilot = function (sim, mode, mem) {
    mem = mem || {};
    const n = sim.tk.segs, d = sim.p[n], tip = sim.probeTip(), r = sim.rec;
    // low-pass the basket position (do not chase every wiggle)
    if (!mem.f) mem.f = d.slice();
    const tc = mode === 'chase' ? 0.05 : 0.35;
    for (let k = 0; k < 3; k++) mem.f[k] += (d[k] - mem.f[k]) * Math.min(1, (1 / 60) / tc);
    const tgt = mode === 'chase' ? d : mem.f;
    const ex = tgt[0] - tip[0], ey = tgt[1] - tip[1], ez = tgt[2] - tip[2];
    // lateral: desired accel -> bank
    const axd = 3.2 * ex - 2.8 * r.v[0];
    const sx = clamp(Math.atan(axd / G) / (12 * Math.PI / 180), -1, 1);
    const vyd = clamp(3.0 * ey, -3, 3);
    const sy = clamp(Math.asin(clamp(vyd / sim.leg.V, -1, 1)) / (2.2 * Math.PI / 180), -1, 1);
    let vzd; // aft-positive velocity wanted
    const lined = Math.hypot(ex, ey) < (mode === 'good' ? 0.16 : 0.3);
    const closeKt = mode === 'ram' ? 7 : 2.6;
    if (!sim.coupled) {
      if (ez < -4.5) vzd = -1.2;                  // far back: move up to pre-contact
      else if (lined || ez > -0.5 || mem.going) { vzd = -closeKt / KT; mem.going = ez < -0.5 || mem.going; if (ez > 0.6) mem.going = false; }
      else vzd = clamp(-(ez + 3.8) * 0.8, -1.2, 1.2); // hold pre-contact
      if (mem.going && ez > -1.6 && Math.hypot(ex, ey) > 0.4 && mode === 'good') { mem.going = false; mem.abort = 1.5; }
      if (mem.abort > 0) { mem.abort -= 1 / 60; vzd = 1.0; }
      if (ez > 0.4) { vzd = 1.2; mem.going = false; } // passed through: back off
    } else {
      mem.going = false;
      if (sim.tk.reel) { const want = (sim.tk.range[0] + sim.tk.range[1]) / 2 - 0.6; vzd = clamp(-(want - sim.pushedIn()) * 0.7, -1.0, 0.8); }
      else { const want = 0.72; vzd = clamp((want - sim.bend) * sim.L * 0.8, -0.8, 0.8); }
      if (mode === 'ram') vzd = -closeKt / KT;
    }
    const azd = (vzd - r.v[2]) * 1.4;
    const thr = clamp(r.t0 - (azd + Sim.DRAG * r.v[2]) / 5.0 + (r.eng - r.thr) * 0, 0, 1);
    return { sx, sy, thr, mem };
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = Sim;
  else root.BasketSim = Sim;
})(this);
