# 27 for 1 — design

Daily build #17, 2026-12-04. Game. Slug `27-for-1`.

## Concept
You sit at Thomas Cover's 1978 betting table. A hidden text is revealed one character at a time
(alphabet: a-z + space = 27 symbols). Before each character you spread chips over the symbols you
think come next. The house pays **27 for 1** on the symbol that actually appears, so your capital is
multiplied by `27 * p(actual)`. Bet all-in on the right letter and your stack grows 26x; bet on the
wrong one and it nearly evaporates. This is exactly the Cover & King "convergent gambling estimate of
the entropy of English" (IEEE Trans. IT, 1978): their subjects reached ~1.3 bits/char.

The twist that makes it more than a guessing game: **your bets drive a real arithmetic coder**.
A coder bar shows the current interval split by your bet; when the character lands, its slice zooms
to fill the bar and the bits that became certain drop onto a bit tape. At the end of each table you
own a real compressed file of the passage, and "Decode" replays your bets to unpack it character by
character — proof that a good guesser *is* a compressor (log2 capital = bits saved).

Rivals at the table:
- **Markov**, a PPM-C order-5 character model trained on public-domain Sherlock Holmes, betting its
  own distribution on the same text (its capital and bets shown after each reveal).
- **gzip** (real `CompressionStream('deflate-raw')` on the same passage, measured in the browser).
- Reference lines: plain ASCII 8 bits/char, uniform 4.75, Shannon's 1951 subject, Cover-King ~1.3.

Why would someone who has seen a hundred web games find this interesting? Because you become a
compression algorithm: your hunches are turned into actual bits live, you race a statistical
language model and real gzip on the same text, and the file you produce really decodes.

## Tables (levels)
1. **Motorcycle** — "there is no reverse on a motorcycle" (Shannon 1951's own example). Tutorial:
   one chip, Bet, see capital and bits. Goal: finish with capital > 1 (beat uniform).
2. **Proverbs** — a few well-known proverbs. Goal: beat gzip and finish ahead of Markov.
3. **Static** — 40 random letters. Lesson: no betting strategy beats uniform; going all-in ruins you.
   Goal: lose less than 2 bits total versus uniform (i.e. hedge with Spread). Markov goes broke-ish.
4. **Countdown** — "ten nine eight seven six five four three two one zero" style structured text:
   knowledge beats statistics. Goal: under 1.0 bits/char and beat Markov by a wide margin.
5. **The room** — Shannon's 129-letter "the room was not very light..." passage. Goal: beat Markov;
   stars for reaching Cover-King 1.3 bits/char.
6. **Endless** — random held-out sentences from The War of the Worlds (not in Markov's training
   text); best bits/char saved locally.

Each table ends with a results card: bits/char for You / Markov / gzip / uniform / ASCII, capital
(scientific notation), stars (1-3), the compressed bitstream (hex, N bits) and a Decode button.
After table 5, a finale summarises all tables. Restart any table.

## Betting controls (speed matters: ~40-130 bets per table)
- On-screen keyboard (QWERTY, wide space bar). Tap a key = +1 chip on it (chip count on key; key glow
  ∝ share). Keyboard: type letters / space to add chips, Backspace removes last chip, Enter = BET.
- **Spread** chip: one chip spread uniformly over all 27 symbols (hedge).
- **Clear**. **BET** with no chips = pure Spread (capital unchanged).
- Always a fixed 1% house floor spread uniformly, so no symbol has probability 0 (keeps the coder valid
  and bounds the worst loss to ~11.4 bits per char).
- Probabilities quantised to integer frequencies summing to 2^16 (each >= 1); capital, bit costs and the
  coder all use the same quantised numbers, so displays are self-consistent.

## Tech
- Static `index.html` + `style.css` + JS modules as plain scripts: `coder.js` (32-bit integer arithmetic
  coder, encode + decode, bit callbacks), `model.js` (PPM-C order 5 with exclusions over 27 symbols),
  `corpus.js` (training text, normalised, ~300-400 KB), `texts.js` (levels + held-out sentences),
  `game.js` (UI, canvas coder bar + capital chart, WebAudio).
- No dependencies, no network. Corpus downloaded once at dev time from Project Gutenberg, stripped of the
  PG header/footer, normalised to a-z + space.
- WebAudio: chip clicks, payout chime pitched by multiplier, loss thud, soft bit ticks; mute button.
- `prefers-reduced-motion`: no zoom animation, instant updates.

## Definition of done
- Tables 1-6 playable start to finish on touch and keyboard; results card, stars, decode replay, finale.
- Coder round-trips exactly (tests); total coded bits within 2-3 bits of the sum of -log2 p.
- Markov achieves a plausible ~2-2.6 bits/char on held-out English (test prints it).
- Title/intro, short how-to, mute, no console errors, works at 390x844 and 1280x720.
- README, screenshot showing a table mid-game, index + IDEAS updated, Pages live, Telegram sent.

## Test plan
- `tests/coder.test.js` (node): random distributions + random symbols round-trip; bit length vs ideal.
- `tests/model.test.js` (node): distributions sum to 65536 with all >= 1; bits/char on held-out text;
  level-text sanity (only a-z and space).
- In-page `?selftest` that runs coder round-trip in the browser; headless Edge `--dump-dom` for errors.
- `?demo` autoplay (scripted bets) for screenshots.
- Manual playtest via headless screenshots at 390x844 and 1280x720.
