// Light List - navigation geometry. Units: nautical miles (x east, y north), degrees true, knots, hours.
(function (root) {
  'use strict';
  const D2R = Math.PI / 180;

  function norm360(a) { a %= 360; return a < 0 ? a + 360 : a; }
  function bearing(from, to) { return norm360(Math.atan2(to.x - from.x, to.y - from.y) / D2R); }
  function dist(a, b) { return Math.hypot(b.x - a.x, b.y - a.y); }
  function move(p, course, d) { return { x: p.x + d * Math.sin(course * D2R), y: p.y + d * Math.cos(course * D2R) }; }
  function angDiff(a, b) { let d = norm360(a - b); return d > 180 ? d - 360 : d; }

  // A line of position: observer saw the light at (lx,ly) on true bearing b.
  // The observer lies on the ray from the light along the reciprocal bearing.
  function lop(light, b) { return { x: light.x, y: light.y, b: norm360(b) }; }

  // least-squares point closest to a set of LOP lines; null when the cut is too shallow
  function fix(lops) {
    if (lops.length < 2) return null;
    let a11 = 0, a12 = 0, a22 = 0, r1 = 0, r2 = 0;
    for (const l of lops) {
      // line direction d = (sin b, cos b); normal n = (cos b, -sin b)
      const nx = Math.cos(l.b * D2R), ny = -Math.sin(l.b * D2R);
      const c = nx * l.x + ny * l.y;
      a11 += nx * nx; a12 += nx * ny; a22 += ny * ny; r1 += nx * c; r2 += ny * c;
    }
    const det = a11 * a22 - a12 * a12;
    if (det < 0.03 * lops.length * lops.length / 4) return null; // lines nearly parallel (cut < ~10 deg)
    return { x: (a22 * r1 - a12 * r2) / det, y: (a11 * r2 - a12 * r1) / det };
  }

  // intersection of two LOP lines (null if parallel)
  function intersect(l1, l2) {
    const d1x = Math.sin(l1.b * D2R), d1y = Math.cos(l1.b * D2R);
    const d2x = Math.sin(l2.b * D2R), d2y = Math.cos(l2.b * D2R);
    const den = d1x * d2y - d1y * d2x;
    if (Math.abs(den) < 1e-6) return null;
    const t = ((l2.x - l1.x) * d2y - (l2.y - l1.y) * d2x) / den;
    return { x: l1.x + t * d1x, y: l1.y + t * d1y };
  }

  // cocked hat: the triangle from three LOPs (array of corner points), its size = longest side
  function cockedHat(lops) {
    if (lops.length < 3) return null;
    const [a, b, c] = lops.slice(-3);
    const p = [intersect(a, b), intersect(b, c), intersect(c, a)];
    if (p.some(q => !q)) return null;
    return { pts: p, size: Math.max(dist(p[0], p[1]), dist(p[1], p[2]), dist(p[2], p[0])) };
  }

  // distance from the observer to a LOP line (how far off the line a position is)
  function offLine(p, l) {
    const nx = Math.cos(l.b * D2R), ny = -Math.sin(l.b * D2R);
    return Math.abs(nx * (p.x - l.x) + ny * (p.y - l.y));
  }

  // ---- hazards: polygons [{poly:[[x,y],..]}] or circles {x,y,r}
  function pointInPoly(x, y, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  function segDist(px, py, ax, ay, bx, by) {
    const vx = bx - ax, vy = by - ay, L = vx * vx + vy * vy;
    let t = L ? ((px - ax) * vx + (py - ay) * vy) / L : 0; t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - ax - t * vx, py - ay - t * vy);
  }
  // signed-ish distance to a hazard: 0 inside, else distance to its edge
  function hazardDist(p, h) {
    if (h.r != null) return Math.max(0, Math.hypot(p.x - h.x, p.y - h.y) - h.r);
    if (pointInPoly(p.x, p.y, h.poly)) return 0;
    let d = Infinity;
    const P = h.poly;
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) d = Math.min(d, segDist(p.x, p.y, P[j][0], P[j][1], P[i][0], P[i][1]));
    return d;
  }
  function nearestHazard(p, hazards) {
    let best = { d: Infinity, h: null };
    for (const h of hazards) { const d = hazardDist(p, h); if (d < best.d) best = { d, h }; }
    return best;
  }

  // Run a leg through the water: course/distance ordered, stream {set (deg toward), drift (kn)}, speed kn.
  // Returns the true path (sampled), end point, time, grounding info and closest approach to danger.
  function runLeg(start, course, distance, speed, stream, hazards, step) {
    step = step || 0.01;
    const T = distance / speed; // hours
    const n = Math.max(1, Math.ceil(distance / step));
    const sx = stream ? stream.drift * Math.sin(stream.set * D2R) : 0, sy = stream ? stream.drift * Math.cos(stream.set * D2R) : 0;
    const vx = speed * Math.sin(course * D2R) + sx, vy = speed * Math.cos(course * D2R) + sy;
    const path = [{ x: start.x, y: start.y }];
    let minD = Infinity, aground = null;
    for (let i = 1; i <= n; i++) {
      const t = T * i / n;
      const p = { x: start.x + vx * t, y: start.y + vy * t };
      path.push(p);
      const nh = nearestHazard(p, hazards);
      if (nh.d < minD) minD = nh.d;
      if (nh.d <= 0) { aground = { at: p, hazard: nh.h, frac: i / n }; break; }
    }
    return { path, end: path[path.length - 1], hours: T, aground, minDist: minD };
  }

  // dead-reckoning end point (what the navigator believes without knowing the stream)
  function dr(start, course, distance) { return move(start, course, distance); }

  // course to steer to make good track `track` at `speed` through a stream; returns {heading, smg} or null
  function cts(track, speed, stream) {
    if (!stream || !stream.drift) return { heading: norm360(track), smg: speed };
    const rel = (stream.set - track) * D2R;
    const s = stream.drift * Math.sin(rel) / speed;
    if (Math.abs(s) >= 1) return null;
    const a = Math.asin(s);
    const smg = speed * Math.cos(a) + stream.drift * Math.cos(rel);
    if (smg <= 0.05) return null;
    return { heading: norm360(track - a / D2R), smg };
  }

  // seeded PRNG + gaussian, for bearing noise
  function rng(seed) {
    let s = (Math.imul((seed >>> 0) ^ 0x9e3779b9, 2654435761) >>> 0) || 1;
    const f = function () { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
    for (let i = 0; i < 8; i++) f();
    return f;
  }
  function gauss(r) { let u = 0; while (!u) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }

  const api = { bearing, dist, move, angDiff, norm360, lop, fix, intersect, cockedHat, offLine, pointInPoly,
    hazardDist, nearestHazard, runLeg, dr, cts, rng, gauss, D2R };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Nav = api;
})(typeof self !== 'undefined' ? self : this);
