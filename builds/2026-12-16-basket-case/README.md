# Basket Case

Daily build #23 (2026-12-16). A game: probe-and-drogue air-to-air refuelling in an F/A-18E Super Hornet,
five tanker legs of a ferry flight east to Kuwait.

Play: https://phennova.github.io/daily-builds/builds/2026-12-16-basket-case/

## The idea
The basket is not a target sprite. It hangs off a simulated hose (a chain of point masses with drag and gravity)
in the tanker's turbulent wake, and a reel winds hose in and out to keep it taut. Your own jet's nose pushes air
ahead of it (a point-source bow wave), so the basket moves up and out just as you arrive. Close too fast and the
reel can't take up the slack: the hose loops and whips, and you can see it in the side-view chase cam. Close too
slowly and the latches don't engage. What works is the real technique: stabilise a few metres back, aim off,
fly the tanker rather than the basket, and close at a steady 2-3 knots.

## Legs
1. Pax River: KC-46 wing pod, calm air, coached callouts.
2. Buddy Store: another Super Hornet with a buddy pod. Shorter hose, lighter basket, some chop.
3. Iron Maiden: KC-135 boom drogue adapter. Short hose, hard steel basket, no reel, no lights. Push the hose into
   a gentle bow to get fuel; push too hard and it kinks.
4. Night Atlantic: KC-130J at night in rough air. You only get the basket, pod and formation lights.
5. Bingo: dusk, rough air, tanker in a turn, and a divert timer.

Pod lights: red = not ready, amber = ready / plugged, green = fuel flowing (hose pushed into its range).
White bands on the hose show how far you have pushed it in. The debrief grades closure speed, attempts, rim strikes,
whips and slaps (1-3 stars, saved locally).

## Controls
- Keyboard: WASD or arrows = stick. R / + = throttle up a notch, F / - = down (hold to keep moving).
  Space = back off. P / Esc = pause. M = mute.
- Touch: left thumb throttle slider, drag anywhere on the right for the stick (it springs back), BACK OFF button.
- Options: invert pitch, reduced motion (no screen shake; follows `prefers-reduced-motion` by default).
- URL: `?demo` autopilot attract (`&leg=N` picks leg 0-4, `&ff=S` fast-forwards S seconds), `?test` in-page self-test.

## Honest limits
- The flight model is a relative-motion formation model tuned to feel like a heavy fighter, not a 6-DOF simulation.
  Hose, drogue, reel and bow-wave numbers are plausible, not certified data.
- Iron Maiden is the hardest leg. A scripted "keyboard human" bot plugs pax/night most of the time and the BDA
  rarely; the in-game autopilot plugs every leg.
- Tested in desktop Edge (headless self-test, unit tests, layout checks at 390 px and 1280 px). The visuals were
  checked from screenshots without a human looking at them in a real browser. Not tested on a real iPhone.

## Files
- `sim.js` pure, seeded simulation (hose chain, reel, turbulence, bow wave, receiver, contacts, fuel, legs).
- `render.js` canvas cockpit view, tanker models, hose and basket, HUD, chase-cam inset, particles.
- `audio.js` WebAudio sound generated in code. `game.js` screens, input, scoring. `index.html`, `style.css`.
- Tests: `node tests/sim.test.js` (47 checks: steady trail for every tanker, bow wave pushes the basket up/out,
  autopilot plugs every leg, ramming at 7 kt fails, pushing 7 kt while plugged whips, flow only in range, determinism).
  `node tests/human.js` is the keyboard-human playability probe; `node tests/layout.js` prints HUD positions.

## Credits / sources
- NATO ATP-56(B) air-to-air refuelling procedures; the HAVE GAS II flight test reports on probe-and-drogue contact dynamics.
- News that prompted it: US Navy plans to ferry Super Hornets to Kuwait (December 2026).
- Code, art and sound all generated in code for this build. No dependencies, no network.
