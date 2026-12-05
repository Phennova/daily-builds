// Rattlers - table definitions (shared by the game and node tests)
(function (root) {
  'use strict';
  const MM = 5; // 1 sim unit = 5 mm (small discs ~9 mm, large ~12 mm across)
  const LEVELS = [
    { id: 'bench', name: 'Bench', fsig: 20,
      text: 'A small pack under a light piston. Find the dark discs: they are rattlers, caged by their neighbours but carrying almost no load.',
      def: { type: 'box', W: 12, H: 30, fillH: 22, pistonMass: 60, seed: 11, maxN: 44 },
      goal: { type: 'pull', quota: 5, budget: 0.4 } },
    { id: 'load', name: 'Dead Load', fsig: 34,
      text: 'Three times the weight. The force chains are now bright, branching paths from piston to floor. Everything off the paths is fair game.',
      def: { type: 'box', W: 16, H: 34, fillH: 26, pistonMass: 180, seed: 25, maxN: 74 },
      goal: { type: 'pull', quota: 8, budget: 0.45 } },
    { id: 'silo', name: 'Silo', fsig: 24,
      text: 'A tall narrow column. Wall friction carries much of the weight (the Janssen effect), so the bottom of the silo is quieter than you would think. Pull from below the line.',
      def: { type: 'silo', W: 7.4, H: 44, fillH: 40, pistonMass: 90, seed: 4, maxN: 64, muWall: 0.6 },
      goal: { type: 'pull', quota: 6, budget: 0.6, zoneMaxY: 0.5 } },
    { id: 'keystone', name: 'Keystone', fsig: 14,
      text: 'The hopper is jammed: an arch of discs spans the outlet and holds up everything above it. This time you WANT the loaded disc. Find the keystone and break the arch.',
      def: { type: 'hopper', W: 16, H: 32, funnelH: 9, outlet: 4.6, fillExtra: 4, seed: 1, maxN: 100 },
      goal: { type: 'drain', count: 20, maxPulls: 4 } },
    { id: 'vise', name: 'Vise', fsig: 24,
      text: 'The right jaw squeezes the pack sideways. Chains now run left to right, and the gauge measures how far the jaw creeps in.',
      def: { type: 'vise', W: 16, H: 22, fillH: 20, pistonMass: 0, viseMass: 60, viseForce: 260, seed: 41, maxN: 66 },
      goal: { type: 'pull', quota: 8, budget: 0.45 } },
    { id: 'blackout', name: 'Blackout', fsig: 34,
      text: 'The polariscope is on a timer. You only get three flashes of polarised light; in between you see plain plastic. Remember where the chains were.',
      def: { type: 'box', W: 16, H: 34, fillH: 26, pistonMass: 180, seed: 77, maxN: 74 },
      goal: { type: 'pull', quota: 8, budget: 0.45, flashes: 3 } }
  ];

  function randomLevel(seed) {
    const r = (seed * 9301 + 49297) % 233280 / 233280;
    const W = 12 + Math.round(r * 6);
    const mass = 80 + Math.round(r * 160);
    return { id: 'random', name: 'Random bench #' + seed, fsig: 12 + mass / 9,
      text: 'A fresh pack from seed ' + seed + '. Pull as many as you dare: the table ends when the gauge passes the mark.',
      def: { type: 'box', W, H: 34, fillH: 24, pistonMass: mass, seed, maxN: Math.round(W * 4.4) },
      goal: { type: 'endless', budget: 0.5 } };
  }

  const api = { LEVELS, randomLevel, MM };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Levels = api;
})(typeof self !== 'undefined' ? self : this);
