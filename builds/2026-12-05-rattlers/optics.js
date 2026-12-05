// Rattlers - photoelastic optics: isochromatic fringes from contact forces on a disc.
// Stress from point loads (Flamant solution), stress-optic law I = I0 sin^2(pi (s1 - s2) h C / lambda).
// The isotropic correction term for a finite disc does not change s1 - s2, so it is omitted.
(function (root) {
  'use strict';
  const H = 1; // disc thickness (units)
  // relative phase per channel: C/lambda for R(650nm), G(550nm), B(450nm), normalised to green
  const K = [550 / 650, 1, 550 / 450];

  // principal stress difference at (x,y) given contacts [{px,py,fx,fy}] (force ON the disc)
  function stressDiff(x, y, cs) {
    let sxx = 0, syy = 0, sxy = 0;
    for (let k = 0; k < cs.length; k++) {
      const c = cs[k];
      const dx = x - c.px, dy = y - c.py;
      const r2 = dx * dx + dy * dy;
      if (r2 < 1e-9) continue;
      const a = (-2 / (Math.PI * H)) * (c.fx * dx + c.fy * dy) / (r2 * r2);
      sxx += a * dx * dx; syy += a * dy * dy; sxy += a * dx * dy;
    }
    const d = sxx - syy;
    return Math.sqrt(d * d + 4 * sxy * sxy);
  }

  // Render one disc into an RGBA buffer of size S x S (S = 2*ceil(R*scale)+2).
  // cs: contacts relative to the disc centre (units). fsig: stress per fringe order.
  // Returns maximum fringe order seen at the disc centre region (for gameplay hints / tests).
  function renderDisc(buf, S, R, scale, cs, fsig, mode) {
    const half = S / 2;
    const inv = 1 / scale;
    const rpx = R * scale;
    let maxN = 0;
    for (let j = 0; j < S; j++) {
      const ly = (half - (j + 0.5)) * inv;   // y up
      for (let i = 0; i < S; i++) {
        const lx = ((i + 0.5) - half) * inv;
        const o = (j * S + i) * 4;
        const dist = Math.sqrt(lx * lx + ly * ly) * scale;
        let cov = rpx - dist + 0.5;
        if (cov <= 0) { buf[o + 3] = 0; continue; }
        if (cov > 1) cov = 1;
        const rim = Math.max(0, 1 - (rpx - dist) / 2.2); // faint edge glow so dark discs stay visible
        let r, g, b;
        if (mode === 0) {
          const dsig = stressDiff(lx, ly, cs);
          const n = dsig / fsig;
          if (n > maxN && dist < rpx * 0.5) maxN = n;
          const fade = n <= 4 ? 0 : n >= 9 ? 1 : (n - 4) / 5;
          const s0 = Math.sin(Math.PI * n * K[0]), s1 = Math.sin(Math.PI * n * K[1]), s2 = Math.sin(Math.PI * n * K[2]);
          r = s0 * s0; g = s1 * s1; b = s2 * s2;
          r = r * (1 - fade) + 0.62 * fade; g = g * (1 - fade) + 0.6 * fade; b = b * (1 - fade) + 0.66 * fade;
          r = Math.min(1, r + rim * 0.16); g = Math.min(1, g + rim * 0.17); b = Math.min(1, b + rim * 0.2);
        } else {
          // plain room light: clear amber-ish plastic, slight vignette
          const t = dist / rpx;
          const sh = 0.78 - 0.18 * t * t + rim * 0.15;
          r = sh * 0.93; g = sh * 0.9; b = sh * 0.82;
        }
        buf[o] = r * 255; buf[o + 1] = g * 255; buf[o + 2] = b * 255; buf[o + 3] = cov * 255;
      }
    }
    return maxN;
  }

  const api = { stressDiff, renderDisc, K, H };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Optics = api;
})(typeof self !== 'undefined' ? self : this);
