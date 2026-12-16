# Basket Case - design

Build #23, 2026-12-16. Game. Probe-and-drogue air-to-air refuelling in an F/A-18E Super Hornet.

## Hook (why now)
- 2026-12-08: the US Navy posted plans to ferry 28 Super Hornets to Kuwait, a long over-water ferry that lives on tankers.
- 2026-12-07: Royal Navy announced autonomous carrier jets (Project Vanquish); autonomous probe-and-drogue refuelling
  is an open research problem precisely because of the effects this game simulates.
- Phennova wants to fly the Super Hornet. "Tanking" at night in rough air is the skill naval aviators talk about most.

## Concept
You fly formation behind a tanker and must put the Hornet's refuelling probe into a 60 cm basket that is
trailing on a 15-25 m hose in the tanker's wake. Then you have to stay plugged inside the hose's refuelling range
until your fuel is on board. Five legs of a ferry flight east, ending in Kuwait.

The basket is not a target sprite. It is the end of a simulated hose (lumped-mass chain, aerodynamic drag, gravity)
hanging in a turbulent wake, held out by the drogue's drag, wound in and out by a reel "response system".
The game's lessons are the real ones from the manuals (ATP-56, HAVE GAS II test report):
- Stabilise in pre-contact 3-5 m behind the basket, then close at 2-3 kt. Over ~5 kt the reel cannot take up the
  slack, the hose forms a loop and whips (sine-wave whip), which can snap the probe.
- Too slow and the latches do not engage ("soft contact"), or you sit in the bow wave and the basket walks away.
- The receiver's own nose pushes air ahead of it (bow wave). As you close, the basket moves up and outboard by
  tens of cm. Pilots aim off and fly references on the tanker. Chasing the basket is the classic mistake.
- Pod lights: red = no contact, amber = ready, green = fuel flowing once the hose is pushed 1.5 m into its range;
  push too far and flow stops (amber again). Hose has white bands every 0.6 m so you can see how far it is in.

## Why would someone who has seen a hundred web games find this interesting?
Because the thing you are aiming at is a live physics system that reacts to you: your own nose's potential-flow
bow wave shoves the basket away as you arrive, and closing too fast visibly throws a whip down a simulated hose,
so the real pilot technique (aim off, fly the tanker, steady 2-3 kt) is the only thing that works, not twitch aim.

## Not basic because
- Emergent hose behaviour (droop, trail, slack loop, whip, re-tension spike) from a chain sim, not animation.
- Point-source (Rankine) bow wave field from the receiver's nose acting on the drogue.
- A side-view "chase cam" inset shows the hose shape, so you can watch the whip you caused.
- Five tankers/conditions that change the problem: hose length, drogue drag, reel response, wake, turbulence, light.

## Levels (ferry east)
1. Pax River - KC-46-style wing pod, calm, day. Coached callouts. Plug and take 2,000 lb.
2. Buddy store - another Super Hornet with an ARS buddy pod: shorter hose, smaller/lighter basket, light chop.
3. Iron Maiden - KC-135 Boom Drogue Adapter: short hose on the boom, hard steel basket, NO reel response.
   You must push the hose into a gentle bend to get flow; closing fast = probe damage.
4. Night over the Atlantic - only drogue rim lights, pod lights and tanker formation lights; moderate turbulence.
5. Bingo - fuel nearly gone, tanker in a gentle turn (basket trails off to the outside), dusk, rough air. A time
   limit before you must divert. Land in Kuwait = finish screen with your logbook.

## Controls
- Touch: left thumb vertical throttle slider (absolute). Right side: drag-anywhere virtual stick (relative, springs
  back to centre). Optional "invert pitch".
- Keyboard: WASD / arrows = stick, R/F or Shift/Ctrl = throttle, Space = disconnect/back off, P pause, M mute.
- Formation model: bank lag -> lateral accel, pitch -> vertical speed, throttle -> fore/aft accel with engine lag.
  It is a relative-motion model tuned to feel like a heavy fighter, not a full 6-DOF flight model.

## Scoring
Per leg: plugged / not, attempts, contact closure (ideal 2-3 kt), rim/spoke strikes, whips, time in green,
fuel taken. Short debrief line in tanker-pilot language ("Clean plug, 2.4 kt, 1 attempt"). Ferry logbook at the end.
Failure states: probe broken (whip or too-hard hit), bingo time expired, basket slapped the canopy hard.

## Tech
- `sim.js` pure, deterministic (seeded): hose chain (Verlet + distance constraints, substeps), drogue drag,
  reel model with take-up rate and tension set point, Dryden-ish filtered turbulence, bow wave point source,
  receiver relative dynamics, contact detection (probe tip vs basket throat / rim / canopy), fuel logic, levels.
- `render.js` canvas 2D with a small perspective projection: sky/ocean/clouds, tanker silhouette (3D polys),
  hose with bands, basket (projected ring + spokes + lights), probe from the Hornet's right nose, minimal HUD
  (closure kt, pod lights, fuel, hose-in meter), chase-cam inset.
- `audio.js` WebAudio only: engine tone/noise by throttle, wind, latch clunk, rim clang, fuel flow, whip snap.
- `game.js` UI flow: title, briefing, leg, debrief, logbook, pause, mute, reduced motion (no shake).
- URL: `?demo` autopilot attract (`&leg=N&ff=S`), `?leg=N`, `?test` in-page self-test.

## Definition of done
- 5 legs playable on phone touch and keyboard, title + instructions + debrief + finish screen, restart.
- Hose never explodes numerically on any leg; whip and bow wave visibly happen for the right reasons.
- No console errors; zero network; mute + reduced motion; README, screenshot of real gameplay, tests green.

## Test plan
- node tests: hose reaches a steady trail (finite, plausible droop) for every tanker; bow wave displaces the drogue
  up/out when the receiver approaches; an autopilot that aims off and closes at 2.5 kt plugs on every leg; one that
  rams at 7 kt causes a whip/break on reel legs; fuel flows only inside the range; deterministic replays.
- Headless Edge: load each leg, check console, screenshot `?demo`, mobile viewport 390x844.
