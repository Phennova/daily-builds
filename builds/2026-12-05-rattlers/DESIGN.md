# Rattlers - design

Build #18, 2026-12-05. Game (physics puzzle).

## Concept
A box of clear plastic discs sits under a weighted piston, lit through a crossed circular polariscope, exactly like a
granular-physics lab bench. Stress inside each disc shows up as rainbow isochromatic fringes: discs in a **force chain**
glow with dense fringes, while **rattlers** (discs that carry no load) stay dark. Your job is to pull discs out of the
pack one at a time without letting the piston sag past its budget. Reading the light is the whole skill: pull a dark
rattler and nothing happens; pull a bright chain disc and the chain buckles, the pack rearranges, the piston drops,
glass-like creaks and a shake. Later tables flip the goal (find and pull the *keystone* of an arch that jams a hopper)
or take the light away (only a few polariscope flashes).

## Why would someone who has seen a hundred web games find this interesting?
The fringes are not decoration: every frame they are computed from the actual contact forces of a soft-disc (DEM)
simulation with the same stress-optic law and Flamant point-load solution that physicists use to measure force chains,
so the game is literally reading real (simulated) stress the way a lab does, and white-light fringes give
Michel-Levy-style colours for free.

## Inspiration (research 2026-12-05)
- Show HN "Plastic disk force chain simulator" (forcechains.jkool.dev, 2026-12-04): a sandbox. This build turns the
  phenomenon into a goal-driven puzzle with levels and scoring (rattlers vs keystones, Janssen silo, blind flashes).
- Daniels, Kollmer, Puckett, "Photoelastic force measurements in granular materials" (RSI 2017, arXiv 1612.03525):
  I = I0 sin^2(pi (s1 - s2) h C / lambda), stress field from Flamant point loads on a disc.

## Scope (finishable)
- Engine: 2D DEM, 50-130 bidisperse discs (radius ratio ~1.3, avoids crystals), linear spring-dashpot normal force,
  tangential spring with Coulomb friction (mu ~0.5) and rotation, gravity, static walls, a piston (rigid bar, vertical
  only, mass = load). Fixed dt, substeps per frame, seeded deterministic pack generation and pre-settling.
- Optics: per disc, sum Flamant terms over its contacts (normal + tangential force vectors at contact points):
  s_ij = sum -2/(pi h) (f.d) d_i d_j / |d|^4 with d = pixel - contact point; s1 - s2 = sqrt((sxx-syy)^2 + 4 sxy^2).
  The isotropic correction term does not change s1 - s2, so it is skipped. Three wavelengths (R,G,B with C/lambda
  dispersion) give white-light fringe colours; high orders fade toward pale grey (as real white-light fringes do),
  which also hides aliasing near contacts. Each disc is cached on its own small canvas and only re-rendered when its
  contact forces change.
- Interaction: press-and-hold a disc (~0.35 s ring fills) to pull it out (prevents accidental taps on phones).
  After each pull the sim settles; the piston gauge shows sag in mm against the budget.
- Tables (campaign, 6):
  1. Bench: small pack, light piston. Pull 5, sag budget generous. Teaches dark = safe.
  2. Load: heavier piston, bigger pack. Pull 8.
  3. Silo: tall narrow column, Janssen effect (walls carry the weight). Pull 8 from the lower half.
  4. Keystone (goal reversed): a hopper outlet is jammed by an arch. Unjam it so N discs pour out, with as few pulls as
     possible (pulling bright arch discs is the right move).
  5. Vise: the right wall squeezes sideways; chains run horizontally. Pull 10.
  6. Blackout: room lights only; you get 3 polariscope flashes (1.5 s each). Pull 8.
  Stars per table: pass quota, then bonus pulls / low sag. Then "Random bench" endless mode with seed.
- UI: title screen, short how-to with a picture of a chain vs rattler, HUD (pulls / quota, sag gauge, stars),
  result screen with retry/next, polarizer toggle (plain light vs polariscope) for the wow comparison, mute,
  reduced-motion (no shake). Mobile-first canvas with safe areas.
- Audio (WebAudio, generated): soft "pluck" on pull, creaks/cracks scaled by rearrangement energy, clack of discs,
  low thud when the piston drops, chime on success.

## Tech
Static `index.html` + `style.css` + `sim.js` (DEM, pack generation, levels; no DOM, node-testable) +
`optics.js` (stress field and colour; node-testable) + `game.js` (render, input, UI, audio). Zero deps.

## Definition of done
- All 6 tables playable start to finish on touch and mouse, results + retry + next, random mode.
- Fringes visibly track force (chains bright, rattlers dark), 30+ fps with ~120 discs on a laptop.
- No console errors in headless Edge; screenshot shows real fringes.
- README, screenshot, tests pass, index/IDEAS updated, Pages live.

## Test plan
- `tests/optics.test.js`: Brazil test (diametric compression P on disc of diameter D): centre s1 - s2 = 8P/(pi D h);
  zero field for no contacts; symmetry.
- `tests/sim.test.js`: settled pack is static (KE tiny), force balance (floor + wall vertical reactions ~ total
  weight + piston), Janssen: in the silo the floor carries clearly less than the total weight; determinism by seed.
- `tests/levels.test.js`: for each table, a greedy "pull the least-loaded disc" bot reaches the quota within the
  budget (solvable), and a "pull the most-loaded" bot fails (reading fringes matters). Keystone: pulling the most
  loaded arch disc unjams within the pull budget.
- Headless Edge `--dump-dom` / logging for console errors; screenshot of a `?demo` state.
