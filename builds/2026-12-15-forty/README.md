# FORTY

Daily build #22 (2026-12-15). A crypto puzzle game: re-enact the 2001 "conspiracy attack" on HDCP 1.x, the copy
protection on every HDMI cable.

Play: https://phennova.github.io/daily-builds/builds/2026-12-15-forty/

## The idea
Every HDCP 1.x device has a public 40-bit KSV (exactly twenty 1s) and forty secret 56-bit keys. Two devices agree on a
shared secret Km by adding up their own keys at the positions where the other side's KSV has a 1, mod 2^56. Keys come from
one secret 40x40 matrix, so they are a **linear** function of the KSV. Combine KSVs and you combine keys. Collect forty
devices with independent KSVs and you can solve for a working master matrix. That is what this game makes you do, with
the real arithmetic. The feed shows snow until your Km is exactly right.

## Jobs
1. **Your own TV**: add up your TV's dumped keys at the lit positions of the player's Aksv. Link. Snow turns into a film.
2. **Next door**: find a +1/-1 combination of four key dumps that equals a stranger's Bksv. The same combination of
   your keys is their keys.
3. **Revoked**: the disc's SRM revokes every device you own. Forge a combination that is a legal, unrevoked KSV
   (exactly one exists).
4. **Forty**: a junk-shop shelf of 56 devices. Some share one KSV (same scaler firmware), some are dependent. Build a
   cart that reaches GF(2) rank 40 within budget; tear down; watch the matrix solve. Stars for the cheapest cart.
5. **Mint**: write any KSV, mint its keys, and clear a wall of six players at once. The licensor revokes you; mint another.

Controls: tap / click only. Mute button top right. Progress and stars are saved locally. `?job=N` jumps to a job,
`?seed=N` fixes the world, `?selftest` runs the in-page self-test, `?demo` shows the final wall.

## The honest bits
- The key agreement, the linear structure, the GF(2) span condition and the recovery over Z/2^56 are real.
  All KSVs have weight 20, so they only span part of Z^40; using coordinates y = (x0..x38, weight/4), forty KSVs
  determine every key exactly when their (x0..x38, 1) vectors are independent mod 2. The matrix you recover is **not**
  the licensor's matrix; it agrees with it on every legal KSV.
- The video cipher and the Ri check value are stand-ins (a seeded xorshift keystream and a 16-bit mix), not HDCP's
  real cipher. Register offsets on the DDC trace (Bksv 0x00, Ri' 0x08, Aksv 0x10, An 0x18 at I2C 0x74) are real.
- Devices, brands and prices are fictional.
- Tested in desktop Edge (headless self-test, 390 px and 1280 px layouts). Not tested on a real iPhone.

## Files
- `hdcp.js` pure math and level generators (no DOM), `game.js` UI, feeds, DDC trace, WebAudio; `style.css`, `index.html`.
- `tests/hdcp.test.js`: `node tests/hdcp.test.js` (Km symmetry, combinations, exactly-one-forgery in job 3, shelf rank,
  minted keys equal real keys on 1000+ random KSVs, GF(2) rank vs ring invertibility, matrix inverse).

## Credits / sources
- S. Crosby, I. Goldberg, R. Johnson, D. Song, D. Wagner, "A Cryptanalysis of the High-bandwidth Digital Content
  Protection System" (2001).
- R. Johnson, M. Rubnich, A. DelaCruz: HDCP master key rebuilt from 41 monitors (2011).
- Vector 35 / Binary Ninja, "Breaking HDCP 2.x, Part 1: Keys in the Firmware" (December 2026), which prompted this build.
- Everything else (code, art, sound) generated in code for this build.
