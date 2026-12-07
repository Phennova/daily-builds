# Light List — design (daily build #19, 2026-12-07)

## Concept
Night pilotage with the satnav jammed. You are on the bridge of a small coaster at night. GPS reads
`NO FIX` (region-wide jamming, as in the Baltic since 2024). All you have is the dark horizon full of blinking
lights, a hand-bearing compass, a stopwatch, and a paper chart whose every light is labelled the way the Admiralty
List of Lights does it: `Fl(3)WRG.15s 21m 18M`, `Q(6)+LFl.15s`, `Oc(2)R.8s`, `Iso.G.4s`, `Mo(U)W.15s`.

The loop, as a real navigator does it:
1. **Look** around the horizon (drag/swipe). Lights flash with their *exact* charted rhythm, colour depends on the
   sector you are in, faint lights dip below the horizon when too far away (geographic range from height of
   light + height of eye).
2. **Time & identify**: tap a light: you get a compass bearing (with realistic ±1° noise) and a live on/off trace
   with a stopwatch. Decode the rhythm, then tap the light on the chart you think it is.
3. **Plot**: each identification becomes a line of position (LOP) on the chart. Two or three LOPs give a fix
   (a cocked hat when they disagree).
4. **Pass**: drag a leg on the chart from your fixed position (course + distance) and execute it. An unknown
   tidal stream sets you off your dead-reckoning track, so you must re-fix.
5. **Arrive** in harbour, or ground on the reef. The debrief overlays your **true track** on your **believed
   track**: the reveal of how wrong you were (or weren't).

## Why would someone who has seen a hundred web games find this interesting?
Because the lights are the puzzle: you read real-world light characteristics by eye and timing, and the
consequence of a misread is physical (an LOP through the wrong lighthouse puts your fix a mile off and the
debrief shows the hull on the rocks), ending with a GPS-spoofing night and a "wreckers' false light" mimic you
can only unmask by timing it to the second and by the cocked hat it produces. No web game I know of teaches
light characteristics, sector lights, cardinal marks, leading lights and dipping ranges through actual
pilotage.

## Nights (5)
1. **Two Lights** — tutorial. Two lighthouses, no stream. Fix, then enter on a WRG sector light (stay in the
   white sector; red = port danger, green = starboard danger).
2. **Clock Face** — a reef guarded by the four cardinal buoys (N `Q`, E `Q(3)10s`, S `Q(6)+LFl.15s`,
   W `Q(9)15s`: the clock-face mnemonic). 1 kn tidal stream.
3. **In Line** — narrow channel with leading lights (front low, rear high: aligned vertically = on the line).
   A tall offshore light visible far away while a low light only rises over the horizon when close (dipping).
4. **Ghost Position** — GPS comes back, looks healthy, and is being spoofed: it slides off the truth. Following
   it walks you onto a shoal. Your visual fixes disagree with it — trust them.
5. **Wreckers** — a lighthouse is reported EXTINGUISHED in the Notices to Mariners. Someone ashore shows a false
   light mimicking a nearby real characteristic, slightly off in period. Time it, cross-check with a third LOP.

Scoring per night: arrive (1 star), within leg budget (2), never closer than 0.1 NM to danger (3).

## Tech
- Single static page, canvas 2D: horizon view (top) + chart (bottom) on phone (portrait), side by side on desktop.
- `lights.js`: characteristic parser (F, Fl, LFl, Fl(n), Fl(a+b), Oc, Oc(n), Iso, Q, VQ, Q(n), VQ(n),
  Q(n)+LFl, Mo(X); colours incl. sector strings; period) -> phase list -> `isOn(t)`; geographic range;
  sector colour by bearing; plain-English decoding for the chart tooltip.
- `nav.js`: geometry (NM / degrees true), LOP least-squares fix, cocked hat, leg execution with stream,
  grounding check against hazard polygons, closest approach.
- `levels.js`: hand-made charts (coast, rocks, reefs, depth tints, lights, buoys, harbour, stream, GPS model).
- `game.js`: UI, rendering (sky, stars, sea glints, light bloom with incandescent rise/fall, sea reflection
  streaks), WebAudio (sea noise, engine, click, crunch, bell), state.
- Zero dependencies, no network.

## Definition of done
- 5 nights playable start to end on touch and mouse; title, how-to, debrief with true vs believed track, stars,
  restart/next; mute; reduced motion respected; no console errors.
- Characteristics render with correct rhythm (unit-tested phase lists); chart tooltips decode labels.
- A scripted bot that fixes properly and re-fixes after every leg completes every night; a bot that trusts DR /
  GPS grounds on nights 2-5 (proves the mechanics matter).
- README, screenshot of real gameplay (lights on horizon + chart with LOPs).

## Test plan
- `tests/lights.test.js`: parser + timing for every characteristic used; sector lookup; geographic range.
- `tests/nav.test.js`: fix maths (exact intersection, noisy cocked hat), grounding, stream drift.
- `tests/bots.js`: good bot vs naive bot per night.
- Headless Edge: dump-dom for console errors; screenshots at phone and desktop sizes (`?demo`).
