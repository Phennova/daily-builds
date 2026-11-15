# IROPS - design

Build #14, 2026-11-15. Type: game (airline operations control / recovery puzzle).

## Hook
On Friday 13 Nov 2026 at 15:54 ET the FAA stopped every departure in the United States after its telecom
network flooded during a copper-to-fiber upgrade. The stop was lifted at 20:15 ET. 3,500 aircraft were airborne
when it started. It lasted about four hours, yet airlines were still cancelling flights on Saturday (6,400+) and
Sunday. Why does a four-hour stop take two days to recover? Because aircraft and crews end up in the wrong
places, crews time out, curfews close and tomorrow's first wave has no aircraft. IROPS puts you in an airline's
operations control centre (OCC) on that Friday and lets you find out.

## Concept
You are the duty controller for a small fictional airline (Ridgeline Air, hub PIT). The day's schedule is a
Gantt chart: one row per aircraft (tail), legs as blocks. A disruption hits (late inbound, mechanical,
thunderstorm ground stop, then the nationwide stop). Every edit you make is re-simulated instantly and the
consequences ripple across the chart: delays propagate through turn times, crews hit their duty limit and their
later legs turn red, curfews close, and the end-of-day panel shows where each aircraft will sleep versus where
tomorrow's first wave needs it.

Recovery tools (the real OCC vocabulary):
- Cancel a round trip (the minimal cycle starting at a leg that returns the aircraft to where it was).
- Tail swap: exchange the rest of two aircraft's days at a shared station (crews travel with the aircraft
  in this simplified model).
- Call a reserve crew at the hub (limited, available from a set time): fresh duty clock from that leg.
- Ferry: add an empty positioning flight at the end of an aircraft's day to fix tomorrow.
- Restore any of the above.

Score: passenger-hours lost (one honest unit): delay minutes x pax, rebooked passengers' delay, stranded
passengers (overnight = 14 h each), tomorrow's broken first wave (out-of-position aircraft, missed maintenance),
plus small fixed costs for ferries and reserve call-outs. An in-page optimiser (local search over the same
moves) runs at the end of each level as a par; you can view its plan. Beating it is possible.

## Why would someone who has seen a hundred web games find this interesting?
It turns yesterday's front-page news into a real combinatorial recovery puzzle where every edit visibly
ripples through aircraft rotations, crew clocks and tomorrow's schedule, and an honest optimiser scores you -
and at the end you can answer "why did a four-hour stop take until Sunday?" from your own Gantt chart.

## Candidate ideas considered (novelty / wow / feasibility, 1-5)
1. irops - airline OCC recovery after the Nov 13 nationwide ground stop (this) - 4/4/3. Steam has an upcoming
   "Ops Normal" OCC sim, but a short browser puzzle with an optimiser par and the real-event framing is distinct.
2. ground-delay - ATCSCC traffic manager plans a Ground Delay Program (rate, scope, duration) under a stochastic
   storm-clearance forecast, deterministic queue diagram, over-control vs airborne holding - 4/3/4. Backlog.
3. brocot - Achille Brocot's 1861 gear-ratio method (Stern-Brocot tree): hit astronomical ratios (moon phase,
   sidereal day, Antikythera Metonic 235/19) with factorable tooth counts, procedurally drawn meshing gears
   (cf. Show HN Carton Clock, 2026-11-15) - 4/4/4, but rational approximation repeats hoot (2026-11-12). Backlog.
4. chopsticks - Starship booster tower catch (Flight 15, HN 2026-11-15) - 2/4/4, lander-clone risk. Rejected.
5. escapement - design a cardboard pendulum clock escapement and gear train (Carton Clock) - 3/4/3. Backlog.
6. ir-decode - decode raw IR remote timings (HN 2026-11-15) - 3/2/4, repeats yesterday's protocol RE. Rejected.
7. pwm-flicker - phone-camera rolling-shutter PWM flicker meter (OLED PWM story) - 3/3/2, untestable here.

irops wins: topical, aviation (user interest) without being another flight sim, and a new technique cluster for
this repo (scheduling / discrete-event simulation / local search) after audio (hoot) and protocols (local-only).

## Model (all times in ET, minutes since 00:00)
- Stations with optional curfew (game rule, last arrival time). Hub PIT.
- Leg: id, from, to, sched dep, block minutes, pax, seats (150 on all aircraft).
- Plan: per-tail ordered rotations (leg ids), cancelled set, reserve crew starts (leg id -> reserve), ferries.
- Discrete-event simulation, earliest-desired-departure first across tails:
  - ready = previous arrival + min turn (35 min); desired = max(sched, ready, plan "now" lock).
  - Ground stops: {start, end, dest?}: a departure (to dest, or anywhere when nationwide) cannot start inside
    [start, end); it slides to end. Airborne flights continue.
  - Departure rate restriction at a station after release: departures spaced >= k minutes.
  - Crew: report = first dep of the crew's sequence - 60; legal only if block-in <= report + duty limit (13 h,
    simplified FAR 117). Reserve crew takes over at a hub departure.
  - Curfew: arrival after curfew is illegal.
  - An illegal leg strands the aircraft: it and all later legs on that tail do not operate.
  - Mechanical (AOG): a tail unavailable until time t at a station.
  - Legs already departed before "now" are locked as flown.
- Passengers of cancelled/stranded legs are rebooked greedily onto later operating legs on the same city pair
  with spare seats; the rest are stranded overnight.
- End of day: tails' final stations vs tomorrow's originator needs (count per station, cost per missing
  aircraft); maintenance-due tail must overnight at PIT.

## Levels
1. Late Inbound - 3 tails; a 2 h ATC delay at LGA; learn propagation and cancel-a-round-trip.
2. Timed Out - 4 tails; crew duty limit; one reserve crew at PIT from 17:00.
3. Swap - 5 tails; mechanical at BOS until 20:00; tail swap at PIT; maintenance due; DCA curfew.
4. Storm Cell - 6 tails; thunderstorm ground stop for PIT arrivals 15:00-17:30 + hub departure rate.
5. Friday the 13th - 8 tails; nationwide stop at 15:54. Stage 1 at 16:05 with advisory "release expected 18:30";
   stage 2 at 18:20 the stop is extended to 20:15 and flown legs lock; replan. Epilogue: what Saturday looks like.
Levels unlock in order; best scores saved in localStorage.

## UI
- Title/intro (real event facts), level brief, Gantt (DOM blocks, sticky tail labels, horizontal scroll on phone,
  fit on desktop), ground-stop band hatched, "now" line, crew-duty bar per row, end-of-day badge per row,
  tomorrow panel, metrics bar (passenger-hours with breakdown), leg sheet with actions (bottom sheet on mobile).
- Edits animate: blocks slide to their new times with a ripple stagger from the edited leg.
- End screen: your cost vs optimiser par, stars, view optimiser plan, next level. Mute button, reduced motion.
- WebAudio: soft UI ticks, alert tone for new illegal legs, chime when the plan gets cheaper, level-complete chord.

## Tech
Static index.html + sim.js (pure model: simulation, cost, moves, optimiser; UMD so node tests can require it),
levels.js, game.js (UI), audio.js, style.css. Zero dependencies, no network.

## Definition of done
- 5 levels playable start to finish on touch and mouse; title, instructions, end screen, restart.
- Optimiser par per level; in each level the do-nothing plan is clearly worse than par, and a plan with a
  sensible human move set reaches near par (tests prove it).
- No console errors in headless Edge; ?demo shows a mid-game Gantt for the screenshot.
- README, screenshot, IDEAS/README index updated, live on Pages.

## Test plan
- node tests/sim.test.js: turn propagation, ground stop sliding, departure rate spacing, crew legality, curfew,
  stranding, cancel-cycle detection, swap continuity, rebooking capacity, tomorrow cost, maintenance, lock-before-now,
  optimiser determinism and par < do-nothing for every level; each level has a scripted human solution near par.
- In-page ?selftest runs the same core checks.
- Headless Edge dump-dom + stderr logging for errors; screenshots at 1280x720 and 390x844.
