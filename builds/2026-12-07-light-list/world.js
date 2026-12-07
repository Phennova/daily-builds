// Light List - world rules shared by the game and the test bots: visibility, GPS, legs, arrival.
(function (root) {
  'use strict';
  const L = root.Lights || (typeof require !== 'undefined' && require('./lights.js'));
  const N = root.Nav || (typeof require !== 'undefined' && require('./nav.js'));

  const SPEED = 8;          // knots through the water
  const BEARING_SD = 0.7;   // hand-bearing compass noise, degrees (1 sigma)
  const MAX_LEG = 3;        // NM

  function prepare(night, seed) {
    const r = N.rng(seed || night.id * 101);
    const lights = night.lights.map(l => Object.assign({}, l, { parsed: L.parse(l.ch), offset: r() * 30 }));
    const hazards = night.hazards.concat(night.land.map(p => ({ poly: p, name: 'the shore', land: true })));
    return { night, lights, hazards, rng: r };
  }

  // what an observer at p sees of a light: null if out of range / obscured
  function sight(light, p) {
    const d = N.dist(p, light);
    const range = Math.min(light.range, L.geoRange(light.h));
    if (d > range || d < 0.02) return null;
    const b = N.bearing(p, light);
    const col = L.sectorColour(light, b);
    if (!col) return null;
    return { d, b, col, range };
  }

  function gpsPos(world, p, legs) {
    const g = world.night.gps;
    if (!g || g === 'jammed') return null;
    if (g.mode === 'spoof') {
      const k = Math.max(0, legs - g.after + 1);
      const ramp = k * g.perLeg;
      return N.move(p, g.dir, ramp);
    }
    return { x: p.x, y: p.y };
  }

  // plan: track from belief to target, optionally allowing for the charted stream.
  // returns {heading, distWater, track, distGround} or null if it can't be made good
  function plan(world, from, to, allowStream) {
    const track = N.bearing(from, to), D = N.dist(from, to);
    const st = allowStream ? world.night.charted : null;
    const c = N.cts(track, SPEED, st);
    if (!c) return null;
    const hours = D / c.smg;
    return { heading: c.heading, distWater: SPEED * hours, track, distGround: D, hours };
  }

  // run a leg for real; returns result incl. arrived/aground and the new true position
  function execute(world, truePos, heading, distWater) {
    const res = N.runLeg(truePos, heading, distWater, SPEED, world.night.stream, world.hazards);
    const H = world.night.harbour;
    let arrived = null;
    if (!res.aground) {
      for (let i = 0; i < res.path.length; i++) {
        if (N.dist(res.path[i], H) <= H.r) { arrived = res.path[i]; res.path.length = i + 1; res.end = arrived; break; }
      }
    }
    res.arrived = !!arrived;
    return res;
  }

  // noisy bearing of a light from p
  function takeBearing(world, light, p) { return N.norm360(N.bearing(p, light) + N.gauss(world.rng) * BEARING_SD); }

  const api = { prepare, sight, gpsPos, plan, execute, takeBearing, SPEED, BEARING_SD, MAX_LEG };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.World = api;
})(typeof self !== 'undefined' ? self : this);
