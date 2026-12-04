# 27 for 1

You sit at Thomas Cover's 1978 betting table. A hidden text appears one character at a time (a-z and space: 27 symbols).
Before each character you spread chips over the letters you think come next. The house pays 27 for 1 on the letter that
actually appears, so capital is multiplied by 27 x (your share on that letter). log2 of your capital is the bits you saved.

Your bets drive a real arithmetic coder. At the end you own a compressed file of the passage, and "Decode" replays your bets
to unpack it. A good guesser is a compressor. You race a PPM order-5 character model and real deflate on the same text.

Live: https://phennova.github.io/daily-builds/builds/2026-12-04-27-for-1/

## How to play
- Tap letters on the on-screen keyboard (or type) to add chips. Spread = a chip split over all 27 symbols. Bet locks them in.
- Bet with no chips = pure spread (capital unchanged). A 1% house floor keeps every symbol possible.
- Keyboard: letters and space add chips, Backspace removes one, Enter bets.
- Six tables: motorcycle, proverbs, static (random letters: nothing beats uniform), countdown, Shannon's room, endless held-out sentences.
- Results show bits/char for you, Markov, gzip (deflate), uniform (4.75) and ASCII (8), plus the file as hex. "Corrupt one bit" shows why the stream has no slack.

## Limits
- The Markov rival is trained on public-domain Sherlock Holmes text, so it is weak on unusual vocabulary.
- gzip comparison needs `CompressionStream`; without it that row shows "...".
- Tested in headless Edge only (tests, layout at 390 px width, decode and corruption paths). Not tested on iOS Safari; audio not listened to; the screenshot was not visually inspected.

## Tests
    node tests/coder.test.js; node tests/model.test.js; node tests/levels.test.js
    index.html?selftest     # in-page: 60 random coder round trips, model sums to 1 (prints SELFTEST PASS)
    index.html?demo=5       # autoplay bot, for screenshots

Credits: Cover and King, "A convergent gambling estimate of the entropy of English" (1978); Shannon 1951; texts from Project Gutenberg (public domain).
