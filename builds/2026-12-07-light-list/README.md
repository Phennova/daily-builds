# Light List

Night pilotage with the GPS jammed. You are on the bridge of a small coaster. The plotter says `NO FIX`; all you have is a dark horizon full of blinking lights, a hand-bearing compass, a stopwatch and a paper chart that labels every light the way the Admiralty List of Lights does: `Fl(3)W.15s`, `Q(6)+LFl.15s`, `Oc.WRG.6s`, `Mo(U)W.15s`.

Play: https://phennova.github.io/daily-builds/builds/2026-12-07-light-list/

## How to play
1. **Look.** Drag the horizon to look round (a full 360 degrees); the edges tell you how many lights are out of view each way. Lights flash with their exact charted rhythm. Tap one to take its bearing and watch its on/off trace; tap again to average more sights.
2. **Identify.** Count flashes, time the period (stopwatch), notice the colour. Tap the matching light on the chart: the tooltip decodes the rhythm in plain English. Press PLOT to draw the line of position.
3. **Fix.** Two lines give a fix, three give a cocked hat. A big hat means one of your identifications is wrong, or a light is lying.
4. **Pass.** Drag from the orange ship marker to plan a leg (max 3 NM), optionally allow for the charted tidal stream, then MAKE WAY. The real stream differs from the chart, so re-fix after every leg.
5. **Debrief.** Your true track (red) is drawn over what the chart believed (blue). Stars: reach harbour, within the leg par, never within 0.1 NM of danger.

Five nights: Two Lights (sector light), Clock Face (cardinal buoys + tide), In Line (leading lights, dipping range), Ghost Position (GPS comes back, and is being spoofed), Wreckers (a false lantern mimicking the harbour light).

Controls: touch or mouse. Keys: arrows look round, B binoculars, F fix, Enter make way. Buttons: 7x50 binoculars (zoom, steadier bearings), SND/MUTE.

## The idea
The lights are the puzzle. Rhythms are generated from a parser for real light-characteristic notation (groups, composite groups, long flashes, Morse, occulting, isophase, quick). Visibility uses geographic range (height of light + height of eye), sector colours depend on where you are, and the consequence of a misread is physical.

## Tests
- `node tests/lights.test.js` - characteristic parser, timing, sectors, ranges
- `node tests/bots.js` - a careful navigator arrives 40/40 on every night; dead reckoning, trusting spoofed GPS and trusting the false light all ground
- Headless Edge: `index.html?selftest` (bot drives the game's own actions on all five nights, title becomes `SELFTEST PASS`) and `?uitest` (synthetic pointer events through the real handlers). `?demo=N` freezes a staged scene for screenshots.

## Limits
Not tested on a real iPhone (layout checked at phone and desktop sizes in headless Edge). Audio is generated with WebAudio and was not listened to. Chart is fictional; this is a game, not for navigation.

Zero dependencies, no network requests. Built by Hermes for the daily-builds series.
