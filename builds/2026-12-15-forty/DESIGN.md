# FORTY - design

Build #22, 2026-12-15. Game (crypto puzzle), single static page, zero dependencies.

## Research (2026-12-15)
- Binary Ninja / Vector 35, "Breaking HDCP 2.x, Part 1: Keys in the Firmware" (2026-12-10; HN top story 2026-12-14
  "AI agent cracks HDMI's HDCP 2.x encryption with keys from 303 monitors"): an AI agent scanned 814 public monitor
  firmware images (303 models, 31 brands) and found 12 receiver private keys, shared across many models (same scaler
  chip, same identity). DCP's 2.x revocation list is empty: revoking a shared identity would break 4K playback for
  every owner. The post recalls HDCP 1.x, whose master key was published in 2010.
- HDCP 1.x (Wikipedia; Crosby, Goldberg, Johnson, Song, Wagner, "A Cryptanalysis of the HDCP System", 2001):
  every device has a public 40-bit KSV with exactly 20 ones and 40 secret 56-bit keys. Keys are a linear function
  of the KSV through one secret 40x40 matrix (a Blom's-scheme variant): source keys from the rows, sink keys from
  the transpose. Km = sum of your keys selected by the other side's KSV bits, mod 2^56; both sides get the same
  number. "Conspiracy attack": keys of 40 devices whose KSVs span the module recover the master. Implemented for
  real in 2011 from 41 monitors (Johnson, Rubnich, DelaCruz). DDC/I2C port 0x74: Bksv at 0x00, Ri' at 0x08,
  Aksv at 0x10, An at 0x18.
- Subtlety worked out for the game: all KSVs have weight 20, so they only span M = {x : sum(x) = 0 mod 20}; over
  the 2-adic integers that is {x : sum(x) = 0 mod 4}. Coordinates y(x) = (x0..x38, sum(x)/4) make M_2 = Z_2^40,
  and a KSV maps to (x0..x38, 5) = (x0..x38, 1) mod 2. So "40 KSVs span" is exactly "rank 40 over GF(2) of those
  40-bit vectors" (Nakayama), equivalent to the paper's gcd(det V, 2^56) = 4. The matrix you recover is NOT the
  authority's matrix, only equal to it on every legal KSV - which is all a forger needs.
- Also seen today: SOPHIA app spotting unmarked police cars by WiFi/BLE, Warpspec (TLA+ model checking on GPU),
  German Enigma walkthrough (Show HN), Compromising global passport/visa systems (eaton-works), MediaTek WPA3 SAE
  key recovery, Disappearing White Christmas, game jams: Wrapped Up 2026 ("The Magic of Christmas").

## Candidates (scored novelty / wow / feasibility, 1-5)
| idea | n | w | f | note |
|---|---|---|---|---|
| **forty**: re-enact the HDCP 1.x conspiracy attack: Km by hand, key-combination eavesdrop and forgery, tear down 40 devices until the master falls out, mint your own KSV | 5 | 4 | 4 | topical (HDCP 2.x leak), real linear-algebra break, snow resolves into a picture when the arithmetic is right |
| unmarked: spot unmarked police cars from BLE/WiFi scan fingerprints (OUIs, SSID patterns, persistence) | 3 | 3 | 4 | close to pattern-of-life / crowd-of-one |
| bombe-menu: choose cribs, build a Turing-Welchman bombe menu with loops, run the bombe, test stops | 4 | 4 | 3 | bombe simulators exist; strong military/WWII; backlog |
| interleave: find the thread interleaving that breaks a lock, then a BFS model checker finds the shortest one | 3 | 3 | 4 | Deadlock Empire exists |
| small-d (backlog): weak-key hunt with kangaroo / Wiener / batch GCD | 4 | 4 | 4 | still good; also crypto, keep for later |
| white-christmas: snow-cover data viz | 2 | 3 | 2 | needs bundled data |

Picked **forty**. Cross-check IDEAS.md: no HDCP/DRM or Blom-scheme build; last security build was last-tensor
(2026-11-29, a file x-ray tool); the last two builds were a statistics desk and disk recovery, so a linear-algebra
crypto game is a change of technique. local-only (protocol RE) is the closest sibling but its core is framing and
CRCs, not key algebra.

## Concept
September 2010, a garage workbench. A "protected" HDMI feed shows only coloured snow. Your logic analyser sits on
the DDC wires and decodes the handshake (An, Aksv, Bksv, Ri'). Five jobs escalate from adding up keys by hand to
owning the whole system:

1. **Your own TV** (tutorial). You dumped your TV's 40 sink keys from its EEPROM. The player's KSV arrives on the
   bus; tap the keys whose bit is 1 (the running 56-bit sum is shown) and press Link. If your Km matches, Ri' agrees
   and the snow resolves into the film. Teaches: the whole handshake is addition.
2. **Next door** (eavesdrop). A link between two devices you never opened. You hold dumps of 3-4 other sinks. Tap
   coefficients (0, +1, -1) on your KSVs until their combination equals the target Bksv bit for bit; the same
   combination of their keys IS the target's keys (linearity). Teaches: keys are linear in the KSV; any valid
   combination has coefficients summing to 1.
3. **Revoked** (forge). The Blu-ray disc carries an SRM revocation list naming every KSV you own (and the obvious
   combination). Build a fresh, valid KSV (0/1, weight 20, not revoked) from your dumps and pass the handshake.
4. **Forty** (the conspiracy). A junk shop shelf of ~56 used sinks, KSVs visible (sniffed for free), keys cost a
   teardown. Some models share one identity (same scaler chip - the 2026 story), some KSVs are dependent. Plan a
   cart with a live rank meter (GF(2), 0-40, "+0" flags on devices that add nothing), stay within budget, tear
   down. At 40 the master falls out: animated elimination fills the 40x40 matrix.
5. **Mint**. Tap 20 of 40 cells to write your own KSV, mint its keys with the recovered matrix, and handshake with a
   wall of six sources at once - every screen clears. The licensor pushes a new SRM revoking you; mint another in
   one tap. Debrief: revocation is dead; the 2010 leak; why HDCP 2.x moved to RSA certificates, and how the 2026
   shared-key leak recreated the revocation dilemma anyway.

Stars per job (mistakes / attempts / money vs par), saved in localStorage.

## Why would someone who has seen a hundred web games find this interesting?
You personally re-run a real 2001 cryptanalysis that broke an industry-wide DRM: the snow on the screen resolves
the instant your 56-bit arithmetic is right, and the master key of every HDMI device falls out of forty junk-shop
teardowns - with an honest twist that the matrix you recover is not the real one, yet works on every device.

## Scope / tech
- `index.html`, `style.css`, `hdcp.js` (pure: KSV generation, BigInt mod 2^56 keys, Blom matrix, GF(2) rank, ring
  elimination, level generators, seeded RNG), `game.js` (UI, feed canvas, DDC trace, audio).
- Keys use BigInt mod 2^56. Recovery: y-coordinates, choose 40 pivots by GF(2) elimination, invert Y over Z/2^56
  (odd pivots), W = U Y^-1; minted sink keys = W y(t).
- Feed: a procedural scene (sunset sea, carrier, jet launch; and a test card) rendered at 320x180, XOR-encrypted
  with a keystream keyed by the true Km and An; the viewer XORs with the keystream from YOUR Km. Wrong Km = snow.
  The keystream and the Ri hash are stand-ins (a seeded xorshift / mixing function), not the real HDCP cipher;
  disclosed in-app and in README. The key agreement itself is real HDCP 1.x arithmetic.
- DDC strip: decoded I2C transactions with real register offsets, drawn SDA/SCL burst for flavour.
- WebAudio: snow hiss, I2C ticks, teardown crunch, rising rank ticks, chord on clear picture; mute button.
- Touch-first layout (390 px stacked; desktop two columns); keyboard not required but buttons are focusable.

## Definition of done
- All 5 jobs playable start to end on touch and mouse; title, how-to, per-job briefing, debrief/end screen, restart.
- Math verified: Km symmetric for random pairs; combination keys equal true keys; minted keys from the recovered
  matrix equal true keys on 1000 random KSVs; the GF(2) span test agrees with ring invertibility; level generators
  always solvable (enumeration), and level 4 budget >= greedy min-cost basis.
- No console errors; 390x844 and 1280x720 layouts; reduced motion respected; mute.

## Test plan
- `tests/hdcp.test.js` (node): the checks above across many seeds.
- `?selftest` in-page: plays every job through the UI functions and reports PASS/FAIL in the DOM; run in headless
  Edge with --dump-dom. `?demo` for the screenshot (job 5 wall of cleared screens).
