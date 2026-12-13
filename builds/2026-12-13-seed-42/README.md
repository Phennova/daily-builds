# SEED 42

Daily build #21 (2026-12-13). A forensic puzzle game: you work a research-integrity desk and prove that a paper's
"measurements" are really the output of `np.random.seed(42)`, or `set.seed(1)`, or MATLAB's `rng default`.
Then comes the harder part: decide whether it is fraud or perfectly innocent jitter.

Play: https://phennova.github.io/daily-builds/builds/2026-12-13-seed-42/

![screenshot](screenshot.png)

## How to play
1. Open a case. Each one is a made-up paper with an abstract, methods, a data statement and one or more figures or tables.
2. Tap a series: dots or legend chips on a figure, or a column header in a table. Its exact values are "extracted"
   for you, the way you would pull them out of a vector PDF.
3. Set up the rig: pick a generator (NumPy, MATLAB, R, Python), a seed, and a draw type (uniform, normal, integer
   with lo/hi). Turn on detrending when the figure has protocol segments.
4. Press **Scope**. The lag scope plots the correlation between the series and the generator's stream at every offset.
   A spike to r = 1.000000 is a lock: replayed points snap onto the figure as rings, a digit ticker compares printed and
   replayed digits, and the regression gives you the recipe (for example `3.58 + 0.25*randn`).
5. No seed in the methods? Run a **Seed sweep**. It costs a compute credit and scans 1,100+ seeds x 4 generators as a heatmap.
6. Give every series a verdict: **Undisclosed RNG**, **Innocent / disclosed** (plot jitter, a disclosed simulation),
   or **No match**. Then **File report**. A false accusation costs more than a miss.
7. The debrief shows the truth and a ready-to-copy PubPeer-style comment with the replay code.

There are 6 hand-made cases (case 1 has a step-by-step coach), followed by an endless **Night shift** of generated papers.
Progress is saved in localStorage.

Controls: touch or mouse everywhere. Enter in the seed box runs the scope. ♪ mutes. Reduced motion is respected.

## The idea
On 2026-12-11 Hacker News picked up "Detecting unreported random number generator usage in scientific papers"
(moreisdifferent.blog). An anonymous PubPeer commenter had shown that a scatter plot in a Nature-family paper was
exactly NumPy seed 42 output. Tools like rngdetect then matched hundreds of other papers against precomputed
generator streams. As the rngdetect authors put it, a hit shows where numbers came from, not whether anyone cheated.
SEED 42 turns that technique into a game and makes the judgement call part of the score.

## What is real
- The generators are bit-exact reimplementations in plain JS (`rng.js`):
  - NumPy legacy `np.random.seed`: MT19937, 53-bit doubles, polar Box-Muller with a cached partner, masked-rejection `randint`
  - MATLAB `rng(s,'twister')`: seed 0 maps to 5489
  - R `set.seed`: the initial scrambling, `runif`, and `rnorm` by inversion (AS241)
  - CPython `random.seed`: `init_by_array`, `random()`, and `gauss` with its cached partner
- Some equivalences are real, not bugs: MATLAB `rng(s)` and NumPy `seed(s)` give identical `rand` streams, and
  R `set.seed(0)` equals `set.seed(1)` shifted by one word. The sweep can show more than one lock, and your verdict
  does not depend on which one you picked.
- All case data is produced by these generators, plus "real-looking" decoy data that does not match any stream.

## Files and tests
- `index.html`, `style.css`, `game.js` (UI), `rng.js` (generators), `engine.js` (lag scope, sweep, replay, evidence), `cases.js`.
- `node tests/rng.test.js`: 55 checks against vectors from real NumPy 2.x and CPython (`tests/make_vectors.py`)
  and against published R and MATLAB values.
- `node tests/cases.test.js [--full]`: every case solves at its intended offset and decoys stay unmatched.
- `index.html?selftest` plays all 6 cases and 2 night shifts through the UI and shows SELFTEST PASS.
- `?demo=N` opens case N with a lock already shown (used for the screenshot). `?case=N` jumps to a case.

## Credits and limits
The papers, authors and journals are fictional. The technique comes from the PubPeer sleuths, the moreisdifferent.blog
write-up and rngdetect. Zero dependencies, no network requests, sound made with WebAudio.
Tested in desktop Edge (including narrow widths) and headless Edge. Not tested on a real iPhone.
