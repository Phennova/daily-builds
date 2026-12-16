// Basket Case - canvas renderer: cockpit view from the pilot's eye + HUD + chase-cam inset.
(function (root) {
  'use strict';
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  // ---------- tanker models (tanker frame: x right, y up, z aft) ----------
  function tube(faces, st, opt) {
    // st: [[z, rx, ry, yc]], opt: {sides, col, x}
    const sides = opt.sides || 8, x0 = opt.x || 0, rings = [];
    for (const s of st) {
      const ring = [];
      for (let k = 0; k < sides; k++) {
        const a = (k + 0.5) / sides * TAU;
        ring.push([x0 + Math.cos(a) * s[1], s[3] + Math.sin(a) * s[2], s[0]]);
      }
      rings.push(ring);
    }
    for (let i = 0; i < rings.length - 1; i++)
      for (let k = 0; k < sides; k++) {
        const k2 = (k + 1) % sides;
        faces.push({ v: [rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k]], col: opt.col });
      }
  }
  function quad(faces, pts, col, mirror) {
    faces.push({ v: pts, col });
    if (mirror) faces.push({ v: pts.map(p => [-p[0], p[1], p[2]]).reverse(), col });
  }
  const shift = (faces, dz) => faces.forEach(f => { f.v = f.v.map(p => [p[0], p[1], p[2] + dz]); });

  function heavy(dz, four) {
    const f = [], body = [200, 204, 210], dark = [150, 156, 164];
    quad(f, [[2.4, -1.2, -8], [24, 0.3, 4], [24, 0.3, 6.5], [2.4, -1.2, 1.5]], [178, 183, 190], true);
    quad(f, [[1.5, 0.9, 13], [8.5, 1.6, 17.5], [8.5, 1.6, 19], [1.5, 0.9, 18.4]], [182, 187, 194], true);
    const eng = four ? [6.5, 12.5] : [7.5];
    for (const x of eng) for (const sx of [-1, 1])
      tube(f, [[-11, 0.9, 0.9, -2.1], [-10, 1.2, 1.2, -2.1], [-5, 1.1, 1.1, -2.0], [-3.5, 0.6, 0.6, -1.8]], { x: x * sx, col: dark, sides: 7 });
    tube(f, [[-34, 0.3, 0.3, -0.4], [-32, 1.6, 1.5, -0.2], [-29, 2.4, 2.4, 0], [-25, 2.6, 2.6, 0], [8, 2.6, 2.6, 0], [14, 2.0, 2.0, 0.5], [19, 0.9, 0.9, 1.2], [20.5, 0.3, 0.3, 1.5]], { col: body, sides: 10 });
    quad(f, [[0, 2.5, 10], [0, 10.5, 17], [0, 10.5, 19.5], [0, 2.0, 19.3]], [190, 195, 202], false);
    if (dz) shift(f, dz);
    return f;
  }
  function herc() {
    const f = [], body = [120, 132, 120], dark = [86, 96, 88];
    tube(f, [[-14, 0.4, 0.4, 0], [-12.5, 1.8, 1.8, 0], [-10, 2.2, 2.2, 0.1], [6, 2.2, 2.2, 0.2], [12, 1.2, 1.4, 1.2], [15, 0.4, 0.4, 1.8]], { col: body, sides: 10 });
    quad(f, [[1.8, 2.0, -3], [20, 2.3, -1.2], [20, 2.3, 0.9], [1.8, 2.0, 2.5]], [110, 122, 110], true);
    for (const x of [5, 10]) for (const sx of [-1, 1])
      tube(f, [[-5.2, 0.4, 0.4, 1.6], [-4.5, 0.65, 0.65, 1.6], [1, 0.6, 0.6, 1.7], [2.5, 0.3, 0.3, 1.8]], { x: x * sx, col: dark, sides: 7 });
    quad(f, [[1.2, 1.9, 11], [7, 2.0, 12.5], [7, 2.0, 14], [1.2, 1.9, 14.3]], [112, 124, 112], true);
    quad(f, [[0, 2.2, 8], [0, 9.2, 12.5], [0, 9.2, 14.8], [0, 1.8, 15]], [116, 128, 116], false);
    for (const sx of [-1, 1]) quad(f, [[9 * sx - 0.08, 2.0, 0], [9 * sx + 0.08, 2.0, 0], [9 * sx + 0.08, -0.4, 1.5], [9 * sx - 0.08, -0.4, 1.5]], dark, false);
    f.props = [[-10, 1.6, -5.3], [-5, 1.6, -5.3], [5, 1.6, -5.3], [10, 1.6, -5.3]];
    return f;
  }
  function hornet() {
    const f = [], body = [150, 158, 168], dark = [108, 114, 124];
    quad(f, [[1.0, 0, 6.2], [3.4, -0.1, 7.6], [3.4, -0.1, 8.7], [1.0, 0, 8.7]], dark, true);
    quad(f, [[1.2, -0.1, -1.5], [6.7, -0.2, 2.2], [6.7, -0.2, 3.2], [1.2, -0.1, 3.8]], [140, 148, 158], true);
    quad(f, [[0.6, 0.1, -6], [1.2, 0, -1.5], [1.2, 0, 1], [0.6, 0.1, 1]], [140, 148, 158], true);
    tube(f, [[-9, 0.12, 0.12, 0], [-7, 0.55, 0.5, 0.05], [-4, 0.9, 0.7, 0.1], [2, 1.1, 0.75, 0], [6.5, 0.95, 0.6, 0], [8.3, 0.85, 0.5, 0]], { col: body, sides: 10 });
    quad(f, [[1.4, 0.6, 3], [2.6, 3.2, 6.5], [2.6, 3.2, 7.6], [1.5, 0.6, 7.8]], [134, 142, 152], true);
    tube(f, [[-2.4, 0.1, 0.1, -1.25], [-1.8, 0.33, 0.33, -1.25], [1.6, 0.33, 0.33, -1.25], [2.0, 0.22, 0.22, -1.25]], { col: [196, 200, 206], sides: 8 });
    quad(f, [[-0.05, -0.6, -1], [0.05, -0.6, -1], [0.05, -0.95, 0], [-0.05, -0.95, 0]], dark, false);
    f.nozzles = [[-0.45, 0, 8.35], [0.45, 0, 8.35]];
    return f;
  }
  function pod(f, a, wingY, len) {
    tube(f, [[a[2] - len, 0.1, 0.1, a[1] + 0.2], [a[2] - len + 0.6, 0.38, 0.38, a[1] + 0.2], [a[2] - 0.4, 0.38, 0.38, a[1] + 0.2], [a[2], 0.24, 0.24, a[1] + 0.12]], { x: a[0], col: [205, 208, 212], sides: 8 });
    quad(f, [[a[0] - 0.06, wingY, a[2] - len + 0.8], [a[0] + 0.06, wingY, a[2] - len + 0.8], [a[0] + 0.06, a[1] + 0.4, a[2] - 1.2], [a[0] - 0.06, a[1] + 0.4, a[2] - 1.2]], [170, 175, 182], false);
  }
  function model(tk) {
    let f;
    if (tk.shape === 'heavy') { f = heavy(0); pod(f, tk.anchor, -0.6, 5); const m = tk.anchor.slice(); m[0] = -m[0]; pod(f, m, -0.6, 5); }
    else if (tk.shape === 'herc') { f = herc(); pod(f, tk.anchor, -0.4, 4.5); const m = tk.anchor.slice(); m[0] = -m[0]; pod(f, m, -0.4, 4.5); }
    else if (tk.shape === 'hornet') f = hornet();
    else {
      f = heavy(-18, true);
      const a = tk.anchor;
      // the boom: a sloped tube from the tail to the drogue adapter
      const A = [0, -1.9, -0.5], B = a, sides = 6, r = [0.42, 0.26];
      const ringAt = (P, rr) => { const out = []; for (let k = 0; k < sides; k++) { const t = (k + 0.5) / sides * TAU; out.push([P[0] + Math.cos(t) * rr, P[1] + Math.sin(t) * rr, P[2]]); } return out; };
      const r0 = ringAt(A, r[0]), r1 = ringAt(B, r[1]);
      for (let k = 0; k < sides; k++) { const k2 = (k + 1) % sides; f.push({ v: [r0[k], r0[k2], r1[k2], r1[k]], col: [172, 176, 182] }); }
      const rv = [0, a[1] + 1.6, a[2] - 4.5];
      quad(f, [[0, rv[1], rv[2]], [2.3, rv[1] + 1.2, rv[2] + 0.6], [2.3, rv[1] + 1.2, rv[2] + 1.6], [0, rv[1], rv[2] + 1.5]], [160, 165, 172], true);
    }
    return f;
  }

  // ---------- renderer ----------
  function Renderer(canvas) {
    this.c = canvas; this.g = canvas.getContext('2d');
    this.models = {}; this.fx = []; this.shake = 0; this.reduced = false;
    const r = mulberry(77);
    this.stars = []; for (let i = 0; i < 260; i++) this.stars.push([r() * TAU, Math.asin(r()) * 0.9 + 0.02, r() * 1.4 + 0.3, r()]);
    this.clouds = []; for (let i = 0; i < 46; i++) this.clouds.push([(r() - 0.5) * 9000, -1100 - r() * 900, r() * 12000, 300 + r() * 700, r()]);
  }
  function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  const R = Renderer.prototype;

  R.resize = function (w, h, dpr) {
    this.W = w; this.H = h; this.dpr = dpr;
    this.c.width = Math.round(w * dpr); this.c.height = Math.round(h * dpr);
  };

  // camera from pilot's eye, rolled by bank and pitched by flight path
  R._cam = function (sim) {
    const r = sim.rec, W = this.W, H = this.H;
    const portrait = H > W;
    const f = portrait ? W / (2 * Math.tan(31 * Math.PI / 180)) : Math.max(W / (2 * Math.tan(40 * Math.PI / 180)), H / (2 * Math.tan(27 * Math.PI / 180)));
    // aim the view slightly right and low so the probe and basket sit near centre
    return { e: r.e, cr: Math.cos(r.phi), sr: Math.sin(r.phi), cp: Math.cos(r.gam * 0.6 - 0.03), sp: Math.sin(r.gam * 0.6 - 0.03),
      yaw: 0.16, f, cx: W * 0.5, cy: H * (portrait ? 0.5 : 0.46) };
  };
  R.proj = function (cam, P, out) {
    let x = P[0] - cam.e[0], y = P[1] - cam.e[1], z = -(P[2] - cam.e[2]);
    // yaw right
    const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
    const x1 = x * cy - z * sy, z1 = z * cy + x * sy; x = x1; z = z1;
    const y2 = y * cam.cp - z * cam.sp, z2 = z * cam.cp + y * cam.sp;
    const x3 = x * cam.cr - y2 * cam.sr, y3 = y2 * cam.cr + x * cam.sr;
    out = out || [0, 0, 0];
    out[2] = z2;
    if (z2 < 0.05) { out[0] = out[1] = NaN; return out; }
    out[0] = cam.cx + cam.f * x3 / z2; out[1] = cam.cy - cam.f * y3 / z2;
    return out;
  };
  // direction-only projection (sky objects), dir = [x,y,z] in tanker frame, horizon rolled by extra bank
  R.projDir = function (cam, d, out) {
    const P = [cam.e[0] + d[0], cam.e[1] + d[1], cam.e[2] + d[2]];
    return this.proj(cam, P, out);
  };

  R.palette = function (sky) {
    if (sky === 'night') return { top: '#02040b', mid: '#07101f', hor: '#0e1a2c', sea0: '#03060c', sea1: '#060b14', light: 0.12, tank: 0.18, cloud: 'rgba(30,40,60,', haze: 'rgba(20,30,50,0.0)' };
    if (sky === 'dusk') return { top: '#1b2346', mid: '#6a4a6e', hor: '#f0965a', sea0: '#2a2333', sea1: '#4a3540', light: 0.75, tank: 0.62, cloud: 'rgba(240,170,140,', haze: 'rgba(255,170,110,0.18)' };
    return { top: '#2f6fb8', mid: '#6fa6dc', hor: '#cfe3f3', sea0: '#1f4f78', sea1: '#5f8fb4', light: 1, tank: 1, cloud: 'rgba(255,255,255,', haze: 'rgba(220,235,250,0.10)' };
  };

  R.draw = function (sim, st) {
    const g = this.g, W = this.W, H = this.H, dpr = this.dpr;
    const pal = this.palette(sim.leg.sky);
    const cam = this._cam(sim);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    // shake
    let sx = 0, sy = 0;
    if (this.shake > 0 && !this.reduced) { sx = (Math.random() - 0.5) * this.shake * 14; sy = (Math.random() - 0.5) * this.shake * 14; }
    g.save(); g.translate(sx, sy);
    this._sky(cam, sim, pal);
    this._tanker(cam, sim, pal);
    this._hose(cam, sim, pal);
    this._fx(cam, st.dt || 0);
    this._probe(cam, sim, pal);
    g.restore();
    this._cockpit(sim, pal);
    if (st.hud) this._hud(sim, st, pal);
    if (st.inset) this._inset(sim, st, pal);
    this.shake = Math.max(0, this.shake - (st.dt || 0) * 2.5);
  };

  R._sky = function (cam, sim, pal) {
    const g = this.g, W = this.W, H = this.H;
    // horizon: roll includes the tanker's bank in a turn (the tanker frame is banked with it)
    const w = sim.turnRate(), bank = Math.atan(sim.leg.V * w / 9.81);
    const roll = sim.rec.phi + bank;
    const pitch = sim.rec.gam * 0.6 - 0.03;
    const hy = cam.cy + cam.f * Math.tan(pitch) / Math.cos(roll);
    const hx = cam.cx;
    g.save();
    g.translate(hx, hy); g.rotate(roll);
    const D = Math.hypot(W, H) * 1.2;
    let gr = g.createLinearGradient(0, -D * 0.6, 0, 0);
    gr.addColorStop(0, pal.top); gr.addColorStop(0.65, pal.mid); gr.addColorStop(1, pal.hor);
    g.fillStyle = gr; g.fillRect(-D, -D, 2 * D, D + 1);
    gr = g.createLinearGradient(0, 0, 0, D * 0.5);
    gr.addColorStop(0, pal.sea1); gr.addColorStop(1, pal.sea0);
    g.fillStyle = gr; g.fillRect(-D, 0, 2 * D, D);
    if (sim.leg.sky === 'dusk') { // low sun glow
      const sg = g.createRadialGradient(-W * 0.35, -6, 2, -W * 0.35, -6, W * 0.5);
      sg.addColorStop(0, 'rgba(255,214,150,0.85)'); sg.addColorStop(0.08, 'rgba(255,170,90,0.5)'); sg.addColorStop(1, 'rgba(255,140,80,0)');
      g.fillStyle = sg; g.fillRect(-D, -D, 2 * D, 2 * D);
    }
    if (sim.leg.sky === 'night') {
      for (const s of this.stars) {
        const ax = (s[0] / TAU - 0.5) * D * 2, ay = -Math.tan(s[1]) * cam.f * 0.6;
        const tw = 0.6 + 0.4 * Math.sin(sim.t * 3 + s[3] * 40);
        g.fillStyle = 'rgba(220,230,255,' + (0.35 + 0.5 * s[3]) * tw + ')';
        g.fillRect(ax, ay, s[2], s[2]);
      }
      // faint moonlit sea glint band
      const mg = g.createLinearGradient(0, 0, 0, 60); mg.addColorStop(0, 'rgba(120,140,180,0.10)'); mg.addColorStop(1, 'rgba(120,140,180,0)');
      g.fillStyle = mg; g.fillRect(-D, 0, 2 * D, 60);
    }
    g.restore();
    // cloud deck far below, streaming aft at airspeed
    if (sim.leg.sky !== 'night' || true) {
      const V = sim.leg.V, pt = [0, 0, 0];
      const cosb = Math.cos(bank), sinb = Math.sin(bank);
      const list = [];
      for (const c of this.clouds) {
        let z = ((c[2] + V * sim.t) % 12000) - 10000; // ahead (-) to behind
        // place in the tanker frame including its bank (world down is rotated)
        const wx = c[0], wy = c[1];
        const P = [cam.e[0] + wx * cosb + wy * sinb, cam.e[1] + wy * cosb - wx * sinb, cam.e[2] + z];
        this.proj(cam, P, pt);
        if (!Number.isFinite(pt[0])) continue;
        const rr = c[3] * cam.f / pt[2];
        if (rr < 0.6) continue;
        list.push([pt[0], pt[1], rr, c[4], pt[2]]);
      }
      list.sort((a, b) => b[4] - a[4]);
      const night = sim.leg.sky === 'night';
      for (const c of list) {
        const a = (night ? 0.10 : 0.5) * clamp((12000 - c[4]) / 6000, 0, 1) * clamp(W * 0.12 / c[2], 0.15, 1);
        g.fillStyle = pal.cloud + a.toFixed(3) + ')';
        g.beginPath(); g.ellipse(c[0], c[1], c[2] * 1.6, c[2] * 0.28, -roll, 0, TAU); g.fill();
      }
    }
  };

  R._tanker = function (cam, sim, pal) {
    const g = this.g, tk = sim.tk;
    const key = tk.shape + ':' + tk.anchor.join(',');
    if (!this.models[key]) this.models[key] = model(tk);
    const faces = this.models[key];
    const L = [0.3, 0.85, -0.42], ll = Math.hypot(L[0], L[1], L[2]);
    const list = [], pt = [0, 0, 0];
    for (const fc of faces) {
      const sp = []; let dz = 0, bad = false;
      for (const v of fc.v) { this.proj(cam, v, pt); if (!Number.isFinite(pt[0])) { bad = true; break; } sp.push(pt[0], pt[1]); dz += pt[2]; }
      if (bad) continue;
      const a = fc.v[0], b = fc.v[1], c = fc.v[2];
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const nl = Math.hypot(n[0], n[1], n[2]) || 1;
      const lam = Math.abs(n[0] * L[0] + n[1] * L[1] + n[2] * L[2]) / (nl * ll);
      list.push({ sp, d: dz / fc.v.length, col: fc.col, lam });
    }
    list.sort((p, q) => q.d - p.d);
    const tv = pal.tank, night = sim.leg.sky === 'night';
    for (const f of list) {
      const k = (0.45 + 0.55 * f.lam) * tv;
      let r = f.col[0] * k, gg = f.col[1] * k, b = f.col[2] * k;
      if (sim.leg.sky === 'dusk') { r *= 1.08; b *= 0.85; }
      if (night) { r = 10 + r * 0.25; gg = 12 + gg * 0.25; b = 18 + b * 0.3; }
      g.fillStyle = 'rgb(' + (r | 0) + ',' + (gg | 0) + ',' + (b | 0) + ')';
      g.strokeStyle = g.fillStyle; g.lineWidth = 0.6;
      g.beginPath(); g.moveTo(f.sp[0], f.sp[1]);
      for (let i = 2; i < f.sp.length; i += 2) g.lineTo(f.sp[i], f.sp[i + 1]);
      g.closePath(); g.fill(); g.stroke();
    }
    // props / nozzles
    if (faces.props) for (const p of faces.props) {
      this.proj(cam, p, pt); if (!Number.isFinite(pt[0])) continue;
      const r = 2.1 * cam.f / pt[2];
      g.fillStyle = night ? 'rgba(80,90,110,0.10)' : 'rgba(40,40,40,0.16)';
      g.beginPath(); g.ellipse(pt[0], pt[1], r, r * 0.95, 0, 0, TAU); g.fill();
    }
    if (faces.nozzles) for (const p of faces.nozzles) {
      this.proj(cam, p, pt); if (!Number.isFinite(pt[0])) continue;
      const r = 0.42 * cam.f / pt[2];
      g.fillStyle = '#2a2622'; g.beginPath(); g.arc(pt[0], pt[1], r, 0, TAU); g.fill();
      g.fillStyle = 'rgba(255,150,70,0.35)'; g.beginPath(); g.arc(pt[0], pt[1], r * 0.6, 0, TAU); g.fill();
    }
    // lights: nav (red left, green right), beacon, formation strips
    const lights = [];
    const span = tk.shape === 'heavy' ? 24 : tk.shape === 'herc' ? 20 : tk.shape === 'hornet' ? 6.7 : 24;
    const wy = tk.shape === 'herc' ? 2.3 : tk.shape === 'hornet' ? -0.2 : 0.3;
    const wz = tk.shape === 'herc' ? 0 : tk.shape === 'hornet' ? 2.7 : tk.shape === 'kc135' ? 5 - 18 : 5;
    lights.push([[-span, wy, wz], '255,40,40', 0.25], [[span, wy, wz], '40,255,90', 0.25]);
    const blink = Math.sin(sim.t * 6.3) > 0.7;
    const tailZ = tk.shape === 'hornet' ? 8 : tk.shape === 'herc' ? 15 : tk.shape === 'kc135' ? 2.4 : 20.4;
    lights.push([[0, tk.shape === 'herc' ? 1.8 : 1.4, tailZ], '255,255,255', 0.2]);
    if (blink) lights.push([[0, tk.shape === 'hornet' ? -0.7 : -2.6, tk.shape === 'kc135' ? -20 : 0], '255,60,40', 0.35]);
    const glow = night ? 1 : sim.leg.sky === 'dusk' ? 0.6 : 0.25;
    for (const [p, c, s] of lights) this._glow(cam, p, c, s, glow);
    if (night || sim.leg.sky === 'dusk') {
      // formation "slime" strips along the fuselage and wingtips
      const strips = tk.shape === 'herc' ? [[[2.25, 0.5, -6], [2.25, 0.5, 4]], [[-2.25, 0.5, -6], [-2.25, 0.5, 4]]]
        : tk.shape === 'hornet' ? [[[1.15, 0.1, -3], [1.15, 0.1, 3]], [[-1.15, 0.1, -3], [-1.15, 0.1, 3]], [[2.7, 3.0, 6.6], [1.6, 0.8, 4]], [[-2.7, 3.0, 6.6], [-1.6, 0.8, 4]]]
        : [[[2.65, 0.2, -12 + (tk.shape === 'kc135' ? -18 : 0)], [2.65, 0.2, 2 + (tk.shape === 'kc135' ? -18 : 0)]], [[-2.65, 0.2, -12 + (tk.shape === 'kc135' ? -18 : 0)], [-2.65, 0.2, 2 + (tk.shape === 'kc135' ? -18 : 0)]]];
      const a = [0, 0, 0], b = [0, 0, 0];
      g.lineCap = 'round';
      for (const s of strips) {
        this.proj(cam, s[0], a); this.proj(cam, s[1], b);
        if (!Number.isFinite(a[0]) || !Number.isFinite(b[0])) continue;
        g.strokeStyle = 'rgba(150,255,170,' + (night ? 0.55 : 0.3) + ')'; g.lineWidth = Math.max(1.2, 0.18 * cam.f / a[2]);
        g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
      }
    }
    // pod lights on the hose exit
    const pl = sim.lights();
    if (pl !== 'none') {
      const on = pl === 'amberflash' ? Math.sin(sim.t * 12) > 0 : true;
      const col = pl === 'red' ? '255,50,40' : pl === 'green' ? '60,255,110' : '255,185,40';
      const a = tk.anchor;
      if (on) this._glow(cam, [a[0], a[1] + 0.05, a[2] - 0.5], col, 0.22, night ? 1.2 : 0.9);
    }
  };

  R._glow = function (cam, P, col, size, k) {
    const g = this.g, pt = this.proj(cam, P);
    if (!Number.isFinite(pt[0])) return;
    const r = Math.max(2, size * cam.f / pt[2]) * (1 + k * 2.5);
    const gr = g.createRadialGradient(pt[0], pt[1], 0, pt[0], pt[1], r);
    gr.addColorStop(0, 'rgba(255,255,255,' + Math.min(1, 0.6 * k + 0.3) + ')');
    gr.addColorStop(0.18, 'rgba(' + col + ',' + Math.min(1, 0.8 * k + 0.2) + ')');
    gr.addColorStop(1, 'rgba(' + col + ',0)');
    g.fillStyle = gr; g.beginPath(); g.arc(pt[0], pt[1], r, 0, TAU); g.fill();
  };

  R._hose = function (cam, sim, pal) {
    const g = this.g, tk = sim.tk, n = tk.segs, p = sim.p;
    const night = sim.leg.sky === 'night';
    const pts = [];
    for (let i = 0; i <= n; i++) pts.push(this.proj(cam, p[i], [0, 0, 0]));
    const segL = sim.L / n;
    const hoseCol = night ? 'rgb(26,28,34)' : sim.leg.sky === 'dusk' ? 'rgb(52,44,48)' : 'rgb(48,50,56)';
    g.lineCap = 'round'; g.lineJoin = 'round';
    // drawn segment by segment so width follows depth
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[i + 1];
      if (!Number.isFinite(a[0]) || !Number.isFinite(b[0])) continue;
      const w = Math.max(1, tk.dia * cam.f / ((a[2] + b[2]) / 2));
      g.strokeStyle = hoseCol; g.lineWidth = w;
      g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
      if (!night) { g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = w * 0.3; g.beginPath(); g.moveTo(a[0], a[1] - w * 0.25); g.lineTo(b[0], b[1] - w * 0.25); g.stroke(); }
    }
    // white bands every 0.6 m of hose, counted from the pod end of the fully trailed hose
    if (tk.reel) {
      const pin = sim.pushedIn();
      g.strokeStyle = night ? 'rgba(200,210,220,0.35)' : 'rgba(250,250,250,0.95)';
      for (let k = 1; k <= 14; k++) {
        const s = 0.6 * k - pin; if (s <= 0.05 || s >= sim.L) continue;
        const i = Math.min(n - 1, Math.floor(s / segL)), t = s / segL - i;
        const A = p[i], B = p[i + 1];
        const P1 = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t];
        const t2 = Math.min(1, t + 0.18 / segL);
        const P2 = [A[0] + (B[0] - A[0]) * t2, A[1] + (B[1] - A[1]) * t2, A[2] + (B[2] - A[2]) * t2];
        const a = this.proj(cam, P1), b = this.proj(cam, P2);
        if (!Number.isFinite(a[0]) || !Number.isFinite(b[0])) continue;
        g.lineWidth = Math.max(1.2, tk.dia * 1.15 * cam.f / a[2]);
        g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke();
      }
    }
    this._basket(cam, sim, pal);
  };

  R._basket = function (cam, sim, pal) {
    const g = this.g, tk = sim.tk, n = tk.segs, d = sim.p[n], ax = sim.basketAxis();
    const night = sim.leg.sky === 'night';
    // orthonormal basis around the axis
    let ux = [0, 1, 0]; const dt = ux[0] * ax[0] + ux[1] * ax[1] + ux[2] * ax[2];
    ux = [ux[0] - dt * ax[0], ux[1] - dt * ax[1], ux[2] - dt * ax[2]]; let l = Math.hypot(ux[0], ux[1], ux[2]); ux = ux.map(v => v / l);
    const vx = [ax[1] * ux[2] - ax[2] * ux[1], ax[2] * ux[0] - ax[0] * ux[2], ax[0] * ux[1] - ax[1] * ux[0]];
    const Rr = sim.constructor.GEOM.BASKET_R, Rt = sim.constructor.GEOM.THROAT_R;
    const rimC = [d[0] + ax[0] * 0.22, d[1] + ax[1] * 0.22, d[2] + ax[2] * 0.22];
    const thC = [d[0] - ax[0] * 0.35, d[1] - ax[1] * 0.35, d[2] - ax[2] * 0.35];
    const K = 16, rim = [], th = [];
    for (let k = 0; k < K; k++) {
      const a = k / K * TAU, c = Math.cos(a), s = Math.sin(a);
      rim.push(this.proj(cam, [rimC[0] + (ux[0] * c + vx[0] * s) * Rr, rimC[1] + (ux[1] * c + vx[1] * s) * Rr, rimC[2] + (ux[2] * c + vx[2] * s) * Rr]));
      th.push(this.proj(cam, [thC[0] + (ux[0] * c + vx[0] * s) * Rt, thC[1] + (ux[1] * c + vx[1] * s) * Rt, thC[2] + (ux[2] * c + vx[2] * s) * Rt]));
    }
    if (rim.some(p => !Number.isFinite(p[0])) || th.some(p => !Number.isFinite(p[0]))) return;
    const dep = rim[0][2], lw = Math.max(1, 0.025 * cam.f / dep);
    const hard = tk.hard;
    // canopy fabric (or steel) between throat and rim
    if (!night) {
      g.fillStyle = hard ? 'rgba(90,94,100,0.55)' : 'rgba(225,225,220,0.30)';
      g.beginPath(); rim.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill();
    }
    // spokes
    g.strokeStyle = night ? 'rgba(60,64,72,0.9)' : hard ? '#55585e' : '#d8d8d4'; g.lineWidth = lw;
    g.beginPath();
    for (let k = 0; k < K; k += hard ? 2 : 1) { g.moveTo(th[k][0], th[k][1]); g.lineTo(rim[k][0], rim[k][1]); }
    g.stroke();
    // throat / coupling
    g.fillStyle = night ? '#111' : hard ? '#3a3c40' : '#6a6c70';
    g.beginPath(); th.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill();
    // rim
    g.strokeStyle = night ? 'rgba(50,55,60,0.9)' : hard ? '#2e3034' : '#f2f2ee'; g.lineWidth = lw * (hard ? 2.2 : 1.6);
    g.beginPath(); rim.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.stroke();
    if (!night && !hard) { // dayglo stripes on the drogue canopy (real drogues are often banded)
      g.strokeStyle = 'rgba(255,120,40,0.85)'; g.lineWidth = lw * 1.2;
      for (let k = 0; k < K; k += 4) { g.beginPath(); g.moveTo(rim[k][0], rim[k][1]); g.lineTo(rim[k + 1][0], rim[k + 1][1]); g.stroke(); }
    }
    // rim lights (night/dusk, not on the steel BDA)
    if (tk.lights && (night || sim.leg.sky === 'dusk')) {
      for (let k = 0; k < K; k += 2) {
        const p = rim[k];
        const r = Math.max(1.5, 0.05 * cam.f / dep);
        const gr = g.createRadialGradient(p[0], p[1], 0, p[0], p[1], r * 3);
        gr.addColorStop(0, 'rgba(235,255,240,0.95)'); gr.addColorStop(0.3, 'rgba(150,255,190,0.55)'); gr.addColorStop(1, 'rgba(150,255,190,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(p[0], p[1], r * 3, 0, TAU); g.fill();
      }
    }
  };

  R._probe = function (cam, sim, pal) {
    const g = this.g, e = sim.rec.e, G = sim.constructor.GEOM;
    const A = this.proj(cam, [e[0] + G.PROBE_ROOT[0], e[1] + G.PROBE_ROOT[1], e[2] + G.PROBE_ROOT[2]]);
    const B = this.proj(cam, sim.probeTip());
    if (!Number.isFinite(A[0]) || !Number.isFinite(B[0])) return;
    const night = sim.leg.sky === 'night';
    const wA = 0.065 * cam.f / A[2], wB = 0.04 * cam.f / B[2];
    // tapered probe as a quad
    const dx = B[0] - A[0], dy = B[1] - A[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    g.fillStyle = night ? '#15171c' : sim.leg.sky === 'dusk' ? '#5a5358' : '#8d939b';
    g.beginPath();
    g.moveTo(A[0] + nx * wA, A[1] + ny * wA); g.lineTo(B[0] + nx * wB, B[1] + ny * wB);
    g.lineTo(B[0] - nx * wB, B[1] - ny * wB); g.lineTo(A[0] - nx * wA, A[1] - ny * wA); g.closePath(); g.fill();
    if (!night) { g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = Math.max(1, wB * 0.5); g.beginPath(); g.moveTo(A[0] - nx * wA * 0.5, A[1] - ny * wA * 0.5); g.lineTo(B[0] - nx * wB * 0.5, B[1] - ny * wB * 0.5); g.stroke(); }
    // nozzle tip
    g.fillStyle = night ? '#2a2d33' : '#c9ccd0';
    g.beginPath(); g.arc(B[0], B[1], wB * 1.25, 0, TAU); g.fill();
    // probe light at night (the Hornet has a light that shines on the probe)
    if (night) { g.fillStyle = 'rgba(255,240,200,0.08)'; g.beginPath(); g.arc(B[0], B[1], wB * 9, 0, TAU); g.fill(); }
  };

  // cockpit framing: canopy bow, rails, glareshield + HUD combiner
  R._cockpit = function (sim, pal) {
    const g = this.g, W = this.W, H = this.H;
    const night = sim.leg.sky === 'night';
    const c = night ? '#05060a' : '#1d2026';
    g.fillStyle = c;
    // glareshield
    g.beginPath(); g.moveTo(0, H); g.lineTo(0, H * 0.9); g.quadraticCurveTo(W * 0.5, H * 0.82, W, H * 0.9); g.lineTo(W, H); g.closePath(); g.fill();
    // canopy bow arch (thin, top) and side rails
    g.strokeStyle = c; g.lineWidth = Math.max(6, W * 0.012);
    g.beginPath(); g.moveTo(-10, H * 0.62); g.quadraticCurveTo(W * 0.04, -H * 0.05, W * 0.3, -H * 0.04); g.stroke();
    g.beginPath(); g.moveTo(W + 10, H * 0.62); g.quadraticCurveTo(W * 0.96, -H * 0.05, W * 0.7, -H * 0.04); g.stroke();
    // HUD combiner glass
    const hw = H > W ? Math.min(W * 0.56, 260) : Math.min(W * 0.26, 260), hx = W * 0.5 - hw / 2, hy = H * 0.86 - hw * 0.62;
    g.fillStyle = 'rgba(140,200,160,0.05)'; g.strokeStyle = 'rgba(120,130,140,0.35)'; g.lineWidth = 1.5;
    g.beginPath(); g.rect(hx, hy, hw, hw * 0.62); g.fill(); g.stroke();
    // canopy reflection streak
    if (!night) { const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0.2, 'rgba(255,255,255,0)'); gr.addColorStop(0.27, 'rgba(255,255,255,0.05)'); gr.addColorStop(0.32, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, H); }
    this.hudBox = { x: hx, y: hy, w: hw, h: hw * 0.62 };
  };

  R._hud = function (sim, st, pal) {
    const g = this.g, W = this.W, H = this.H, hb = this.hudBox;
    const green = 'rgba(120,255,150,0.92)';
    g.font = '600 ' + Math.round(clamp(hb.w / 15, 11, 17)) + 'px ui-monospace, Menlo, Consolas, monospace';
    g.fillStyle = green; g.textBaseline = 'middle';
    // flight path marker drift (lateral/vertical rate)
    const cx = hb.x + hb.w / 2, cy = hb.y + hb.h * 0.5;
    const vx = clamp(sim.rec.v[0] * 18, -hb.w * 0.4, hb.w * 0.4), vy = clamp(-sim.rec.v[1] * 18, -hb.h * 0.4, hb.h * 0.4);
    g.strokeStyle = green; g.lineWidth = 1.5;
    g.beginPath(); g.arc(cx + vx, cy + vy, 5, 0, TAU); g.moveTo(cx + vx - 13, cy + vy); g.lineTo(cx + vx - 5, cy + vy); g.moveTo(cx + vx + 5, cy + vy); g.lineTo(cx + vx + 13, cy + vy); g.moveTo(cx + vx, cy + vy - 5); g.lineTo(cx + vx, cy + vy - 11); g.stroke();
    // closure
    const ck = sim.closureKt();
    g.textAlign = 'left';
    const good = ck > 1.5 && ck < 4.0;
    g.fillStyle = ck > 5 ? 'rgba(255,120,90,0.95)' : good ? green : 'rgba(200,255,200,0.75)';
    g.fillText((ck >= 0 ? 'CLS ' : 'OPN ') + Math.abs(ck).toFixed(1) + ' KT', hb.x + 6, hb.y + hb.h * 0.15);
    g.fillStyle = green; g.textAlign = 'right';
    const tn = Math.round((sim.input.thr - sim.rec.t0) / 0.025);
    g.fillText('THR ' + (tn > 0 ? '+' + tn : tn === 0 ? 'TRIM' : tn), hb.x + hb.w - 6, hb.y + hb.h * 0.15);
    // closure tape: 0..6 kt, ideal band 2-3
    const tx = hb.x + 8, ty0 = hb.y + hb.h * 0.3, th = hb.h * 0.6;
    g.strokeStyle = 'rgba(120,255,150,0.5)'; g.strokeRect(tx, ty0, 6, th);
    g.fillStyle = 'rgba(120,255,150,0.25)'; g.fillRect(tx, ty0 + th * (1 - 3 / 6), 6, th / 6);
    const yk = ty0 + th * (1 - clamp(ck, 0, 6) / 6);
    g.fillStyle = green; g.beginPath(); g.moveTo(tx + 8, yk); g.lineTo(tx + 15, yk - 4); g.lineTo(tx + 15, yk + 4); g.fill();
    // bottom line: fuel and state
    g.textAlign = 'center';
    const tag = sim.coupled ? (sim.flowing ? 'FUEL FLOW' : sim.tk.reel ? (sim.lights() === 'amberflash' ? 'TOO FAR IN' : 'PUSH IN') : (sim.bend < sim.tk.bend[0] ? 'TOO FAR IN' : 'PUSH IN')) : 'PRE-CONTACT';
    g.fillText(tag, cx, hb.y + hb.h * 0.88);

    // side panel: fuel + hose-in (outside the HUD, top-right)
    const pw = clamp(W * 0.2, 130, 210), px = W - pw - 12 - (st.safeR || 0), py = 12 + (st.safeT || 0);
    g.fillStyle = 'rgba(8,12,18,0.55)'; roundRect(g, px, py, pw, 74, 8); g.fill();
    g.font = '600 11px ui-monospace, Menlo, Consolas, monospace'; g.textAlign = 'left'; g.fillStyle = '#cfe';
    g.fillText('FUEL ' + Math.round(sim.fuel) + ' / ' + sim.leg.goal + ' LB', px + 10, py + 14);
    g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(px + 10, py + 22, pw - 20, 6);
    g.fillStyle = sim.flowing ? '#6f6' : '#9bb'; g.fillRect(px + 10, py + 22, (pw - 20) * clamp(sim.fuel / sim.leg.goal, 0, 1), 6);
    // hose meter
    const lab = sim.tk.reel ? 'HOSE IN ' + sim.pushedIn().toFixed(1) + ' M' : 'HOSE BEND ' + (sim.coupled ? Math.round((1 - sim.bend) * 100) + '%' : '--');
    g.fillStyle = '#cfe'; g.fillText(lab, px + 10, py + 42);
    const mx = px + 10, mw = pw - 20, my = py + 50;
    g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(mx, my, mw, 6);
    if (sim.tk.reel) {
      const max = sim.tk.range[1] + 2, r0 = sim.tk.range[0] / max, r1 = sim.tk.range[1] / max;
      g.fillStyle = 'rgba(80,255,120,0.35)'; g.fillRect(mx + mw * r0, my, mw * (r1 - r0), 6);
      g.fillStyle = '#fff'; g.fillRect(mx + mw * clamp(sim.pushedIn() / max, 0, 1) - 1, my - 2, 3, 10);
    } else {
      const b0 = 1 - sim.tk.bend[1], b1 = 1 - sim.tk.bend[0], max = 0.7;
      g.fillStyle = 'rgba(80,255,120,0.35)'; g.fillRect(mx + mw * b0 / max, my, mw * (b1 - b0) / max, 6);
      if (sim.coupled) { g.fillStyle = '#fff'; g.fillRect(mx + mw * clamp((1 - sim.bend) / max, 0, 1) - 1, my - 2, 3, 10); }
    }
    // pod light indicator
    const pl = sim.lights();
    if (pl !== 'none') {
      const on = pl !== 'amberflash' || Math.sin(sim.t * 12) > 0;
      g.fillStyle = !on ? '#333' : pl === 'red' ? '#f43' : pl === 'green' ? '#4f7' : '#fb3';
      g.beginPath(); g.arc(px + pw - 16, py + 14, 6, 0, TAU); g.fill();
    }
    // bingo timer
    if (sim.leg.limit) {
      const left = Math.max(0, sim.leg.limit - sim.t);
      g.font = '700 13px ui-monospace, Menlo, Consolas, monospace';
      g.fillStyle = left < 20 && !sim.coupled ? (Math.sin(sim.t * 8) > 0 ? '#f66' : '#fcc') : '#fdd';
      g.textAlign = 'right';
      g.fillText((sim.done || sim.stats.plugT != null) && sim.coupled ? 'PLUGGED' : 'DIVERT ' + Math.floor(left / 60) + ':' + String(Math.floor(left % 60)).padStart(2, '0'), px + pw - 10, py + 66);
    }
  };

  // side-view chase camera: shows the hose shape (whips!) and the receiver
  R._inset = function (sim, st, pal) {
    const g = this.g, W = this.W, H = this.H;
    const iw = clamp(W * 0.26, 150, 280), ih = iw * 0.5;
    const ix = 12 + (st.safeL || 0), iy = 12 + (st.safeT || 0);
    g.fillStyle = 'rgba(6,10,16,0.62)'; roundRect(g, ix, iy, iw, ih, 8); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 1; g.stroke();
    const tk = sim.tk, a = tk.anchor, e = sim.rec.e, n = tk.segs;
    const z0 = a[2] - 3, z1 = Math.max(e[2] + 5, sim.p[n][2] + 6);
    const ymid = (a[1] + e[1]) / 2;
    const sc = Math.min((iw - 16) / (z1 - z0), (ih - 16) / 10);
    const X = z => ix + 8 + (z - z0) * sc, Y = y => iy + ih / 2 - (y - ymid) * sc;
    g.save(); g.beginPath(); g.rect(ix, iy, iw, ih); g.clip();
    // pod
    g.fillStyle = '#b8bec6'; g.fillRect(X(a[2] - 3), Y(a[1] + 0.5), 3 * sc, Math.max(2, 0.6 * sc));
    // hose
    g.strokeStyle = sim.whipping ? '#ff7a5a' : '#e8ecf0'; g.lineWidth = 1.6;
    g.beginPath();
    for (let i = 0; i <= n; i++) { const p = sim.p[i]; i ? g.lineTo(X(p[2]), Y(p[1])) : g.moveTo(X(p[2]), Y(p[1])); }
    g.stroke();
    // drogue
    const d = sim.p[n], ax = sim.basketAxis();
    g.strokeStyle = '#f2f2ee'; g.lineWidth = 1.5;
    const rimz = d[2] + ax[2] * 0.22, rimy = d[1] + ax[1] * 0.22;
    g.beginPath(); g.moveTo(X(d[2] - 0.35 * ax[2]), Y(d[1] - 0.35 * ax[1])); g.lineTo(X(rimz), Y(rimy + 0.3)); g.moveTo(X(d[2] - 0.35 * ax[2]), Y(d[1] - 0.35 * ax[1])); g.lineTo(X(rimz), Y(rimy - 0.3)); g.stroke();
    // receiver side silhouette (nose to the left)
    const pts = [[-5.2, -0.85], [-3.6, -0.5], [-1.2, -0.2], [0.2, 0.35], [1.3, 0.15], [5.5, -0.1], [9, 0.0], [12.5, 0.05], [13, 2.6], [14, 2.6], [14.2, -0.5], [10, -1.0], [3, -1.3], [-2, -1.25], [-4, -1.1]];
    g.fillStyle = '#8a929c'; g.beginPath();
    pts.forEach((q, i) => { const xx = X(e[2] + q[0]), yy = Y(e[1] + q[1]); i ? g.lineTo(xx, yy) : g.moveTo(xx, yy); });
    g.closePath(); g.fill();
    const G = sim.constructor.GEOM, tip = sim.probeTip();
    g.strokeStyle = '#c9ced4'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(X(e[2] + G.PROBE_ROOT[2]), Y(e[1] + G.PROBE_ROOT[1])); g.lineTo(X(tip[2]), Y(tip[1])); g.stroke();
    g.restore();
    g.font = '600 10px ui-monospace, Menlo, Consolas, monospace'; g.fillStyle = 'rgba(220,235,245,0.7)'; g.textAlign = 'left'; g.textBaseline = 'top';
    g.fillText('CHASE CAM', ix + 8, iy + 6);
    if (sim.whipping) { g.fillStyle = '#ff7a5a'; g.fillText('WHIP', ix + iw - 40, iy + 6); }
    g.textBaseline = 'middle';
    this.insetBox = { x: ix, y: iy, w: iw, h: ih };
  };

  // ---------- particles (world space) ----------
  R.spawn = function (kind, P, n) {
    if (this.reduced) n = Math.ceil(n / 3);
    for (let i = 0; i < n; i++) {
      const r = () => Math.random() - 0.5;
      if (kind === 'spark') this.fx.push({ p: P.slice(), v: [r() * 6, r() * 6 + 1, r() * 3 + 2], life: 0.4 + Math.random() * 0.3, t: 0, col: '255,210,120', s: 0.03 });
      else if (kind === 'fuel') this.fx.push({ p: P.slice(), v: [r() * 1.5, r() * 1.5, 6 + Math.random() * 20], life: 0.9 + Math.random() * 0.6, t: 0, col: '235,240,255', s: 0.12 + Math.random() * 0.2, mist: true });
      else if (kind === 'chunk') this.fx.push({ p: P.slice(), v: [r() * 5, r() * 5, r() * 3 + 8], life: 1.2, t: 0, col: '90,90,96', s: 0.06 });
    }
  };
  R._fx = function (cam, dt) {
    const g = this.g, pt = [0, 0, 0];
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.t += dt; if (f.t > f.life) { this.fx.splice(i, 1); continue; }
      for (let k = 0; k < 3; k++) f.p[k] += f.v[k] * dt;
      f.v[1] -= (f.mist ? 0.5 : 6) * dt;
      this.proj(cam, f.p, pt); if (!Number.isFinite(pt[0])) continue;
      const a = 1 - f.t / f.life, r = Math.max(1, f.s * (f.mist ? 1 + f.t * 3 : 1) * cam.f / pt[2]);
      g.fillStyle = 'rgba(' + f.col + ',' + (f.mist ? a * 0.35 : a) + ')';
      g.beginPath(); g.arc(pt[0], pt[1], r, 0, TAU); g.fill();
    }
  };

  function roundRect(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  Renderer.roundRect = roundRect;

  root.BasketRenderer = Renderer;
})(this);
