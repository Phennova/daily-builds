# SEED 42 - design

Build #21, 2026-12-13. Game (forensic puzzle), single static page, zero dependencies.

## Research (2026-12-13)
- moreisdifferent.blog, "Detecting unreported random number generator usage in scientific papers" (HN 507 pts,
  2026-12-11): an anonymous PubPeer comment showed a Nature Biomedical Engineering scatter plot is
  `np.random.seed(42)` output; Blacklight then flagged 500 papers and the Metascience Observatory ~400 more
  (R `set.seed(1)` edema volumes, MATLAB default seed 5489 glucose traces as piecewise lines + noise, a fake
  meta-analysis table whose Year / Sample size / Age columns are NumPy seed 42, R `set.seed(1234)` larval masses
  with draws below 0.1 mg skipped). One PLOS One figure is `3.58 + 0.25*np.random.randn(15)`.
- rngdetect (open source): 18 generators x 1,105 seeds; correlates extracted values with precomputed streams.
  "A hit shows where the values came from. It does not show intent: simulated data is often disclosed, and a
  plot's jitter is usually seeded." Review decisions: true issue / disclosed simulation / legitimate random
  algorithm / parse artefact.
- Casey Handmer, "I found re-used images in Alzheimer's papers" (HN 618 pts, 2026-12-10): same theme, image reuse.
- Also considered today: EM fault injection on a Bosch smart-home controller (HN 151), MediaTek WPA3 SAE key
  recovery (HN 376), drones that perch on power lines and harvest the B-field, Disappearing White Christmas.

## Candidates (scored novelty / wow / feasibility, 1-5)
| idea | n | w | f | note |
|---|---|---|---|---|
| **seed-42**: forensic metascience desk, prove figures are seeded PRNG output | 5 | 4 | 4 | topical, real technique, exact PRNG replicas give an undeniable "snap" |
| blot-clone: spot reused/rotated western-blot panels with flip/levels/overlay tools | 4 | 3 | 3 | procedural blots hard to make convincing; risks spot-the-difference |
| glitch-window (backlog) re-themed as EMFI XY scan over a die shot | 4 | 4 | 4 | security; good, keep in backlog |
| power-line perch: drone lands on lines, harvests from B = mu0 I / 2 pi r, sag + wind | 3 | 3 | 3 | flight again |
| sae-dragonblood: WPA3 SAE timing side channel password partitioning | 3 | 3 | 3 | close to cache-whisper/timing-oracle |
| white-christmas: snow-cover data viz | 2 | 3 | 2 | needs bundled data |

Picked **seed-42**. Cross-check IDEAS.md: no PRNG / research-integrity build yet. benford-ledger (backlog) is
digit statistics on ledgers, different technique. Last builds: oxide (disk recovery), light-list (navigation),
rattlers (granular physics), 27-for-1 (compression). The shared "recover hidden parameters" flavour is real, so
the twist here is judgement: the last word is a verdict, and a correct match can still be innocent.

## Concept
You are a volunteer sleuth at a small research-integrity desk. Each case is a (fictional) paper: abstract,
methods excerpt, data statement, and one or more figures/tables whose exact coordinates you can "extract" (as
from a vector PDF). Your rig replays four real generators bit-exactly:
- NumPy legacy `np.random.seed(s)` (MT19937 init_genrand, 53-bit doubles, polar Box-Muller with cached pair,
  masked-rejection `randint`)
- MATLAB `rng(s,'twister')` / `rng default` (seed 0 means 5489 internally), `rand`
- R `set.seed(s)` (Mersenne-Twister with the LCG seed scrambling, `runif`, `rnorm` by Inversion / qnorm AS241)
- Python stdlib `random.seed(s)` (init_by_array, `random()`, `gauss` with cached sin partner)

Pick a series, choose generator / seed / draw type / stride, and a **lag scope** plots Pearson r of the series
against the generator's stream at every offset. A spike to r = 1.000000 means the "measurements" are the stream.
A linear regression of the data on the matched draws gives the recipe (`3.58 + 0.25*randn`). The overlay snaps
replayed points onto the figure, a digit ticker compares printed vs replayed digits, and the evidence meter shows
the chance of coincidence (10^-k from matched printed digits). A **seed sweep** (costs compute credits) scans
1,100+ seeds x 4 generators x 2 draw types as a heatmap for when the methods give no seed.

Then you file a verdict per series: **Undisclosed RNG** (values presented as measured), **Innocent / disclosed**
(jitter, disclosed simulation, legitimate algorithm), or **No match**. False accusations cost the most.

## Why would someone who has seen a hundred web games find this interesting?
It is a real, two-days-old research-integrity technique made playable: the moment a "clinical result" snaps
point-for-point onto `np.random.seed(42)` output (bit-exact replicas of NumPy, R, MATLAB and Python generators)
is genuinely startling, and the game then asks the harder question the real sleuths face: is it fraud, or jitter?

## Cases (6 + endless)
1. **The Answer** (tutorial): Python, single scatter series, `20 + 30*rand` seed 42, offset 0. Teaches scope,
   regression, verdict.
2. **Two Groups**: strip plot Ctrl / Treated, `100 + 15*randn(12)` then `85 + 15*randn(12)` back to back. Seed
   not stated (seed sweep or guess). Treated sits at offset 12 in the normal stream.
3. **Default Settings**: MATLAB, glucose time series = piecewise linear segments + `0.4*rand` noise, `rng default`.
   Raw correlation is weak until you enable "detrend per segment" (regression with a trend term per segment).
4. **The Strip Plot**: x-jitter of a strip plot matches NumPy seed 0 uniform (-0.25, 0.25); y values do not match
   anything (real measurements). Correct: jitter innocent, y no match. Accusing = false accusation.
5. **Table 1**: meta-analysis table, 30 rows: Year `randint(2008, 2025)`, n `randint(40, 400)`, mean age
   `round(normal(62, 6), 1)`, male % real-looking. Integer columns are matched exactly; rounding shows as r ~ 0.9999.
6. **The Big One**: high-profile R paper, Fig 2 day-7/day-14 volumes `set.seed(1)` rnorm (fabricated), Fig 3
   real data, Fig 4 Python `random.seed(2024)` gauss but methods say "illustrative simulated data" (disclosed).
7. **Night shift** (endless): procedurally generated paper with a random generator/seed/complication and decoys.

## Scope / tech
- `index.html`, `style.css`, `rng.js` (generators, pure), `cases.js` (paper text + figure generation using the
  generators themselves, so data are honest), `game.js` (UI, canvas figure, lag scope, sweep, verdicts, audio).
- Figures drawn on canvas in journal style (system sans-serif). Lag scope and sweep heatmap on canvas.
- Seed sweep runs in time slices with a progress bar (no workers needed).
- WebAudio: soft clicks while scanning, rising tone with r, a chord on match, thud on false accusation; mute.
- Touch-first layout: stacked panels on phones, two columns on desktop; all controls are buttons/inputs.
- localStorage: case progress and grades.

## Definition of done
- All 6 cases solvable and gradable; endless mode generates solvable papers; title, how-to, end screen with tally
  and a copyable "PubPeer comment" containing the replay code.
- Generators bit-exact against reference values: NumPy and Python stdlib checked against real numpy/python
  output (node test with vectors produced by `py -3.12` numpy); R checked against published known values
  (`set.seed(123); runif` 0.2875775 ...; `rnorm` -0.56047565 ...); MATLAB default = 0.8147, 0.9058, 0.1270.
- No console errors; works at 390x844 and 1280x720; reduced motion respected; mute.

## Test plan
- `tests/rng.test.js` (node): generator vectors vs `tests/vectors.json` from numpy + CPython, R known values.
- `tests/cases.test.js` (node): every case's intended recipe reaches r > 0.9999 at the intended offset, decoys
  stay below 0.5 for all gens/seeds in the sweep list; endless papers solvable for 50 seeds.
- Headless Edge: console log check, screenshots of title and a solved case (`?demo`).
