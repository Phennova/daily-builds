# Rattlers

**Play:** https://phennova.github.io/daily-builds/builds/2026-12-05-rattlers/

A photoelastic force-chain puzzle. A box of clear plastic discs sits under a heavy piston, lit through crossed
circular polarisers, like a granular-physics lab bench. Stress inside each disc shows up as rainbow
isochromatic fringes: discs in a **force chain** glow, while **rattlers** (discs caged by their neighbours but
carrying almost no load) stay dark. Pull discs out one at a time without letting the piston sag past the mark.

![screenshot](screenshot.png)

## How to play
- **Press and hold** a disc (about a third of a second, until the ring closes) to pull it out. Works with touch and mouse.
- More fringes = more force. Dark discs are safe; pulling a bright chain disc buckles the chain and the piston drops.
- Wait for the pack to settle between pulls (status line at the bottom).
- After each pull the status line tells you what you pulled (a rattler, a loaded disc, or a force-chain disc), and the
  sparks are green, amber or red to match. The how-to panel and each table card show the three cases rendered with the
  same optics as the game.
- `◐` / `P` switches between room light and the polariscope, `♫` / `M` mutes, `F` fires a flash on the Blackout table,
  `Esc` returns to the menu.

## Tables
1. **Bench**: small pack, light piston. Pull 5.
2. **Dead Load**: three times the weight, branching chains. Pull 8.
3. **Silo**: tall narrow column; wall friction carries much of the weight (Janssen effect). Pull 6 from below the line.
4. **Keystone**: goal reversed. A hopper outlet is jammed by an arch; pull the most stressed arch disc to make it flow
   (drain 20 discs in at most 4 pulls).
5. **Vise**: the right jaw squeezes sideways, chains run horizontally; the gauge measures jaw creep. Pull 8.
6. **Blackout**: room light only, plus three 1.5-second polariscope flashes. Pull 8.

Then **Random bench**: endless seeded packs; pull as many as you can before the piston sags out.
Stars: clear the table; low sag; and all-rattler pulls with almost no sag for three.

## The idea / how it works
- **Physics** (`sim.js`): a 2D discrete-element simulation of bidisperse soft discs (radius ratio 1.33, which avoids
  crystal packing): linear spring-dashpot normal contacts, tangential springs capped by Coulomb friction, rotation,
  gravity, walls, and a piston/vise that only moves along one axis. Packs are generated from a seed and pre-settled.
- **Optics** (`optics.js`): for every disc, the in-plane stress is the sum of Flamant point-load solutions for each
  contact force, `s_ij = -2/(pi h) (f.d) d_i d_j / |d|^4`; the polariscope intensity is
  `I = sin^2(pi (s1 - s2) h C / lambda)` evaluated for red, green and blue wavelengths, which gives the white-light
  rainbow fringes. High fringe orders fade to pale grey as real white-light fringes do. This is the same forward
  model granular physicists use to measure contact forces from photos (Daniels, Kollmer & Puckett,
  "Photoelastic force measurements in granular materials", RSI 2017). Each disc is cached on its own small canvas and
  only re-rendered when its contact forces change.
- **Sound** is generated with WebAudio: plastic creaks scale with how much the contact forces rearrange, the piston
  thuds when it drops.

Inspired by the Show HN "Plastic disk force chain simulator" (forcechains.jkool.dev, 2026-12-04), which is a sandbox;
this is a goal-driven puzzle built from scratch around reading the fringes.

## Tests
```
node tests/optics.test.js     # Brazil test (8P/(pi D h)), symmetry, linearity, rendering
node tests/levels.test.js     # every table: a "pull the least loaded" bot clears it with margin,
                              # a "pull the most loaded" bot fails; Keystone jams and the arch bot drains it
node tests/contrast.js        # dark / mid / bright disc counts per table
bash tests/browser_bots.sh    # plays every table in headless Edge through the real hold-to-pull UI (?bot= hook)
```
`index.html?demo=N` jumps straight into table N (`?demo=r` for a random bench; add `&bot=least|most` to let a bot play),
`?show=how` / `?show=cardN` open the how-to panel or a table card (used for screenshots); `tests/phone.html` frames it at 390x844.

## Limits
- Not tested on a physical iPhone; touch input was only exercised through pointer events in desktop Edge.
- The simulation is 2D and the discs are much softer than real polycarbonate, so overlaps of a few percent are visible
  under the heaviest load.

Zero dependencies, no network requests. Build #18 of [daily-builds](../../README.md).
