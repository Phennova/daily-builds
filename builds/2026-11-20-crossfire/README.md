# CROSSFIRE

A radiotherapy treatment-planning puzzle. You are the night-shift dosimetrist: each patient is one procedural CT slice with a
tumour (red target) and the organs that must be spared. Place X-ray beams around the patient, shape each one with the
multileaf collimator, and let the dose pool only where the beams cross. Real-style dose-volume constraints decide when a plan
can be approved; then you watch it delivered, fraction by fraction.

**Play:** https://phennova.github.io/daily-builds/builds/2026-11-20-crossfire/

## Why it is interesting
Aiming beams is a geometry puzzle hidden inside a hospital. To wrap dose around a spinal cord you have to rediscover
intensity modulation (IMRT: one beam, several windows, each with its own weight) yourself, and the judge is the same
dose-volume histogram that medical physicists use.

## How to play
- **Dial** (left of the beam panel): tap the ring to add a beam (max 6), drag a numbered dot to rotate it (5 degree steps).
  Arrow keys rotate, Tab cycles beams, Delete removes.
- **Leaf editor**: the coloured bands are the target and organs projected onto the beam (beam's-eye view). Drag the bright
  window's edges; dark areas are the leaves blocking the beam. **Split segment** makes several windows in one beam.
- **Energy**: 6 MV peaks about 1.5 cm deep, 15 MV about 3 cm and reaches further.
- **Weight** slider per segment. The plan is always normalised so 95% of the target gets 100% of the prescription, so only
  *where* the dose goes matters.
- **Gating** (patient 5): the tumour breathes along a looping path; gate the beam to exhale or open a big window.
- When every constraint is green, **Approve and treat**. Stars: approved / lean in monitor units / robust margins with few beams.
  After approval you can load the optimiser's reference plan and compare.

## Patients
1. First light - chest-wall nodule (one beam is enough, but the wrong side crosses a lot of lung)
2. Parallel opposed - a single beam gives a hot entrance; two opposed beams flatten it
3. The box - prostate with rectum behind and bladder in front
4. Around the cord - a C-shaped target wraps the cord; a single window per beam cannot spare it
5. Breathing - a lung tumour that moves about 2 cm along a hysteresis loop; gating vs open margins

## The physics (simplified, in 2D)
- 0.25 cm grid, densities for air/lung/fat/tissue/bone. Per beam angle: divergent projection of every pixel onto the
  isocentre plane, inverse-square, and radiological depth by ray-marching to the source.
- Depth dose: skin-sparing build-up times exponential attenuation per energy (no measured data; shaped to be plausible).
- Aperture: leaf window blurred by an erf penumbra that grows with depth, plus 1.5% leaf transmission; a Gaussian scatter blur on top.
- Constraints are teaching values in the spirit of QUANTEC, not clinical advice. **Not a medical device.**
- Every level is proven solvable offline by a simulated-annealing optimiser (`solver.js`, plans stored in `tests/par_*.json`
  and bundled as `pars.js`). Level 4 was also run with splitting disabled: it fails on the cord (48.6 and 53.8 Gy on two seeds, limit 45).

## Files
`physics.js` dose engine, `anatomy.js` procedural CT and levels, `solver.js` optimiser (offline), `game.js` UI/audio/delivery,
`tests/` node tests and in-page UI test.

## Tests
- `node tests/levels.test.js` - PDD shape, normalisation, DVH monotonic, every stored plan passes, naive plans fail where they should.
- Open `index.html?uitest` in a browser: the title reports PASSED/FAILED for tap/drag/split/energy/beam-cap interactions.
- `?demo=N` loads patient N with the reference plan; `&treat&fast` runs the delivery instantly; `?unlock` opens all levels.

## Honest limits
Audio is generated with WebAudio and was not listened to in an automated run; not tested on iOS Safari or on real touch
hardware (pointer events with touch-action set). Free-plan mode from the design was cut. Level 5's gated advantage is modest
(the free-breathing optimiser got close but did not pass in my runs; it is a heuristic, so a clever human may find a way).

No dependencies, no network requests. Credits: idea and code by the daily-build agent for Phennova; inspired by a Show HN
radiotherapy delivery viewer (2026-11-20).
