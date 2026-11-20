# CROSSFIRE - design

Build #15, 2026-11-20. Game (radiotherapy treatment planning puzzle, dose physics, procedural CT).

## Research this morning (what fed the idea)
- Show HN "Radiotherapy Delivery Demo" (tps.neuralrad.com, UTSW/NeuralRad, 2026-11-20): a linac delivery viewer. Nobody
  has made the *planning* side into a game: aiming the beams is a beautiful geometry puzzle hidden inside a hospital.
- HN "Why the A321XLR gets stuck climbing" (step climbs vs weight), "The Making of Oxygene" (VCS3 pin-matrix synth),
  "World's strongest Sokoban solver", "I can't believe it's 1" (mixed-radix 0.123456...), OpenSSL EVP_EncodeBlock
  overflow (CVE-2026-121481), Synology advisory, Leonids peak (17 Nov), first Starship ship catch (15 Nov), F-35C cleared
  for Ford-class carriers (EMALS + Advanced Arresting Gear, 19 Nov), MQ-25 carrier tests, PROCJAM starts 4 Dec.

## Candidates (novelty / wow / feasibility, 1-5)
| idea | pitch | N | W | F |
|---|---|---|---|---|
| **crossfire** | plan radiotherapy: aim X-ray beams through a procedural CT slice, shape the multileaf collimator, watch dose pool where beams cross; real DVH constraints decide approval | 5 | 4 | 4 |
| trap-profile | be the Ford-class Advanced Arresting Gear: shape the braking-force curve per trap (Super Hornet, F-35C, MQ-25), cable wave spike, runout limit | 4 | 3 | 4 |
| vcs3-patch | rebuild Oxygene-era sounds on a VCS3 pin matrix; spectrogram match scoring | 4 | 4 | 3 (audio puzzle too close to hoot) |
| step-climb | A321XLR oceanic crossing: request step climbs as fuel burns, buffet margin, NAT tracks, winds | 3 | 3 | 4 (aviation ops again after irops) |
| radiant | triangulate Leonid meteors from two all-sky cameras, recover the radiant and the orbit back to 55P/Tempel-Tuttle | 4 | 4 | 3 |
| encode-block | off-by-one base64 output sizing to heap overflow (OpenSSL CVE) as an exploit puzzle | 3 | 3 | 4 (security streak; local-only was 7 days ago) |

Pick: **crossfire**. Different domain (medical physics) and technique cluster (ray-cast dose engine, inverse planning)
from everything in IDEAS.md; not a "tune hidden parameters to recover a signal" game like pregroove/bare-earth/blade-rate.

## Why would someone who has seen a hundred web games find this interesting?
You aim invisible X-ray beams through a living-looking CT slice and watch the dose pool only where they cross, and to
wrap a C-shaped tumour around a spinal cord you have to rediscover intensity modulation (splitting a beam into
segments) yourself, judged by the same dose-volume constraints real physicists use.

## Concept
You are a dosimetrist on the night shift. Each patient is one axial CT slice with the target (PTV, red) and organs at
risk (spinal cord, rectum, bladder, lungs, parotids, eyes...). The linac rotates around the patient (isocentric,
SAD 100 cm). You:
1. Place beams on the gantry ring (tap the ring, drag to rotate, 5 degree snap).
2. Pick energy per beam (6 MV or 15 MV: different build-up and penetration).
3. Shape each beam with the multileaf collimator. In one axial slice a beam's aperture is one leaf pair = one interval
   in the beam's-eye-view lateral coordinate. A beam may have several **segments** (step-and-shoot IMRT), each its own
   leaf-pair interval with its own weight (MU). The leaf editor shows the beam's-eye-view projection of the target and
   each organ as coloured bands so you can see what you are shooting through.
4. The dose is recomputed live. The plan is auto-normalised so 95% of the PTV receives the prescription (D95 = 100%),
   like a real planner normalising. So the puzzle is about *where* dose goes, not absolute numbers.
5. Constraints list (pass/fail live) + DVH chart. When everything passes, "Approve and treat" runs the delivery:
   gantry swings beam to beam, leaves slide segment to segment, beam-on hum, dose accumulates on screen in glowing
   layers, fraction counter (e.g. 30 x 2 Gy) fast-forwards. Score = stars from plan quality (conformity index, cord
   margin, monitor units / delivery time) vs a solver-computed par.

## Physics (honest, simplified, explained in-app)
- Grid: 0.25 cm pixels over a ~40 x 28 cm slice (160 x 112). Densities: air 0, lung 0.25, fat 0.92, tissue 1.0,
  bone 1.6.
- Per beam angle (cached): for every pixel, lateral coordinate u projected to the isocentre plane (divergent beam),
  distance to source, and **radiological depth** by ray-marching toward the source through the density map.
- Primary dose: D = sum over segments of w * F(u) * PDD_E(d_rad) * (SAD / r)^2, with F the leaf-pair opening blurred
  by a penumbra erf (sigma grows with depth) plus ~1.5% leaf transmission. PDD: build-up 1-exp(-d/b_E), attenuation
  exp(-mu_E d) (6 MV: dmax ~1.5 cm, ~67% at 10 cm; 15 MV: dmax ~2.9 cm, ~77% at 10 cm).
- Scatter: separable Gaussian blur of the primary dose (sigma ~0.5 cm) mixed with an unblurred core. Lung lowers
  attenuation, so beams through lung reach further (a teaching moment in the lung level).
- Normalisation: scale so PTV D95 = Rx. DVH per structure (cumulative). Metrics: Dmax (D2%), Dmean, Vx.
- Constraints (QUANTEC / ICRU-flavoured, stated in-app as "teaching values, not clinical advice"):
  PTV D95 = 100% (by normalisation), PTV D2 <= 107%, cord Dmax < 45 Gy, rectum V65 < 25%, bladder V65 < 50%,
  lung V20 < 30%, parotid mean < 26 Gy, brainstem Dmax < 54 Gy, body hot spot outside PTV < 105%.

## Levels (5 patients + free plan)
1. **First light** - shallow chest-wall nodule. One beam. Learn: tap ring, drag, open the leaves to the red band,
   switch energy, see the build-up skin sparing. Guided step-by-step walkthrough.
2. **Parallel opposed** - central pelvic mass. One beam gives a hot entrance (fails the 107% hot spot); two opposed
   beams make it flat. Learn weights.
3. **The box** - prostate, rectum just behind, bladder in front. Four-field box with tight apertures; the lateral beams
   must carry more weight to spare the rectum.
4. **Around the cord** - vertebral-body / paraspinal target shaped like a C wrapping the spinal cord. No single
   interval can cover it from behind without hitting the cord: you must split posterior-oblique beams into two
   segments (IMRT). The game reveals the term IMRT when you first split a beam.
5. **Breathing** - lung tumour moves 1.5 cm with respiration (animated). Dose is averaged over 8 breathing phases.
   Either open margins (lung V20 suffers) or enable gating (beam only in exhale: costs delivery time, scored). Lung
   density lets beams travel further.
6. **Free plan** - seeded random patient from the anatomies above with a random target; endless mode.

## Tech
- Static folder, zero deps: index.html, style.css, physics.js (geometry, density, dose engine, DVH, constraints,
  normalisation; pure functions, node-testable), anatomy.js (procedural CT + structure masks per level), solver.js
  (simulated annealing over beams/segments used offline for pars and in-game "show a reference plan" after
  approval), game.js (UI, input, render, delivery animation), audio.js (WebAudio: linac beam-on hum with 2.9 GHz
  magnetron flavour as a filtered buzz, gantry motor whine, MLC leaf clicks, interlock chime, approval stamp).
- Rendering: canvas 2D. CT as greyscale ImageData with procedural noise and smooth organ edges; dose colour wash
  (jet-ish but tasteful: blue->green->yellow->red, alpha by dose) + isodose lines (marching squares at 50/80/95/107%)
  + beam fans. Gantry ring with linac head icons. Reduced motion: delivery animation becomes instant fades.
- Mobile-first: portrait layout (canvas on top, beam/leaf editor and constraints below), landscape/desktop side
  panel. Leaf editor uses pointer events with big handles. Keyboard: arrows rotate selected beam, [ ] move leaves.

## Scope guard (finishable)
Must: dose engine + levels 1-4 + delivery + scoring + intro/instructions + mute + restart. Should: level 5 breathing,
free plan, reference plan reveal. Won't: 3D, real DICOM, VMAT arcs, electrons, heterogeneity-correct kernels.

## Definition of done
- All 6 modes playable on touch and mouse; every level proven solvable by the solver (par stored), with honest
  constraints and a clear success/approve/deliver/score loop and restart.
- No console errors in headless Edge; physics unit tests pass in node; screenshot shows a real plan with dose wash.
- README with the idea, controls, physics notes, and a "not a medical device" note.

## Test plan
- tests/physics.test.js (node): PDD shape (dmax position, 10 cm values per energy), divergent projection symmetry,
  opposed-beam flatness vs single beam, normalisation gives D95 = 100%, DVH monotonic, lung raises dose behind it,
  leaf interval excludes the cord (cord dose drop with split segments).
- tests/levels.test.js: solver finds a passing plan for each level within budget; naive one-beam plans fail where they
  should (levels 2-5), so each level teaches its lesson.
- Headless Edge: dump DOM + stderr for errors; `?demo=4` auto-loads a solved plan for the screenshot.
- Manual-in-headless: touch layout at 390x844 screenshot.
