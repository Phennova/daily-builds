# Oxide — design (daily build #20, 2026-12-08)

"Trust no single read." Rescue five dying 1986 Apple II floppies, one shedding read at a time.

Inspiration: Michael Heilemann, "Trust no single read: repairing 40-year-old Apple II floppies by majority vote"
(norsewanderer.com, HN front page 2026-12-08): re-read the same physical disk several times, let the disk be its own
reference, merge by majority vote; sectors come out agreed / recovered / disputed / unrecoverable.

## Concept
You are a volunteer at a software archive. A shoebox of 5.25" disks from a 1986 pirate BBS sysop arrives; some are
moldy, one is scratched, one is copy-protected. A disk can be read many times, but every revolution sheds a little
oxide. Each disk is a real DOS 3.3 16-sector track layout encoded honestly down to flux: self-sync gaps, `D5 AA 96`
address fields in 4-and-4, `D5 AA AD` data fields in 6-and-2 GCR with the XOR-chained checksum. You take reads,
the tool lines them up, and you decide what is true.

The loop on each disk:
1. **Read**: spin a track (one revolution = one read). The disk graphic shows the head over the track; WebAudio makes
   the Disk II spindle hum, stepper clack and the recalibration chatter. Each read wears weak spots a bit more.
2. **Auto-vote**: the archive tool votes every sector at the nibble level and commits those whose checksum verifies.
3. **Inspect the disputes** (the game): a sector inspector shows the consensus nibble grid (unanimous / majority /
   tie / invalid GCR / missing), each read as a row you can include/exclude, the checksum lamp with the error
   *delta*, and the decoded content (text, BASIC listing or hi-res picture) of the consensus and of each read.
4. **Repair & commit**: pick a candidate nibble, realign a read that slipped a bit, XOR-fix a consistent defect,
   or mark a sector WEAK. Then image the disk.
5. **Verify**: the debrief compares your image to the ground truth: recovered, silently corrupt (worst), lost,
   reads used, and boots the result (protection check on the last disk).

## The honest mechanics that make the puzzles
- **6-and-2 XOR chain**: the disk stores `x[i] ^ x[i-1]`. One wrong nibble at k makes *every* decoded value after k
  wrong by the same delta, and the final checksum nibble reveals that delta. So a single bad nibble turns the rest of
  a text sector into garbage from one exact character on: you can SEE where the error is and the checksum tells you
  what to XOR. Also why voting must happen on nibbles, not decoded bytes (three reads each with one error at
  different places: byte vote fails everywhere after the last error; nibble vote is perfect). The game shows both.
- **Consistent defects** (a scratch): all reads agree on the wrong nibble. The vote is unanimous and wrong; only the
  checksum objects. Trust no single read, and no unanimous vote either.
- **Bit slips**: a dropped/extra flux transition shifts the Disk II shift-register framing; after a few nibbles it
  resyncs (every nibble starts with a 1) with one nibble lost or gained. That read's row disagrees with everyone from
  one point on. Realign it (insert/delete at the slip) or exclude it.
- **Failed reads** (fill): the address field never decodes; nothing to vote with.
- **Weak bits** (copy protection): a deliberately unmagnetised stretch makes the drive's AGC amplify noise, so it
  reads differently every time. The protection check reads it twice and demands a difference. Voting it into
  "clean" data breaks the protection: mark it WEAK instead.
- **Wear**: weak spots grow with every revolution; reads are the budget.

## Why would someone who has seen a hundred web games find this interesting?
Because it is a data-recovery puzzle built on the real Apple II disk format where the "aha" is genuine information
theory you can see: a single flipped nibble smearing garbage over the rest of a sector until you XOR it back with the
checksum's delta, a unanimous vote that is wrong, a read that slipped one bit, and copy-protection weak bits that you
must *not* fix — capped by recovered text, a BASIC listing and a hi-res picture with NTSC artifact colours appearing
out of the noise. No web game I know of lets you do floppy forensics at flux level.

## Disks (5)
1. **WELCOME.MAT** — tutorial. One track, light random dropouts, a read that fails some sectors (fill).
   Content: the BBS welcome screen (40-column text, ASCII art). Teaches read, vote, checksum, commit.
2. **SCRATCH** — a radial scratch writes a consistent defect into 3 sectors. Unanimous, wrong. Use the garbage onset
   + checksum delta to XOR-fix. Content: the sysop's text file (fictional 1986 board news / phone-list style).
3. **SLIPPED** — a tired drive: reads with bit slips and more noise. Realign or exclude. Content: an Applesoft BASIC
   program (real tokenised bytes, detokenised LIST view).
4. **MOLD** — shedding disk, two tracks, a tight read budget (weak spots grow fast; read too often and sectors go to
   fill). Content: an 8 KB hi-res picture; errors show as streaks across interleaved rows until repaired.
5. **CRACKED** — a cracked game disk with a weak-bit protection sector plus mixed damage. Vote it and the boot test
   crashes; mark it WEAK and the title screen appears. Ending.

Scoring per disk: sectors recovered correctly, silent corruptions (heavy penalty), reads used vs par; stars.
Optional if time: random shoebox (seeded endless disk).

## Candidates considered (novelty / wow / feasibility, 1-5)
- **oxide** (this): Apple II floppy rescue by multi-read vote at nibble level — 5/4/4. Picked: unexplored, visible
  maths, retro + security-adjacent (copy protection), different from the last builds (navigation, DEM, compression).
- **u8-wrap**: IPv6 parser-differential packet crafting (CVE-2026-139281, conntrack u8 offset wraps past 255 bytes
  of extension headers; HN 2026-12-07) — 4/3/4. Close to local-only (packet forging); details of the CVE are thin.
- **fibre-ear**: dark-fibre DAS surveillance waterfall (rats, footsteps, trams; Nature urban DAS papers) — 4/4/4.
  Too close to blade-rate / fade-stripes waterfall cluster.
- **port-steal**: SO_REUSEPORT cached-socket TCP port hijack (CVE-2026-143532) as a socket-table puzzle — 3/3/4.
- **abc-hunter**: hunt high-quality abc triples (Alpöge ABC claim, HN 2026-12-08) — 3/2/5.
- **composer-512**: Nokia Composer ringtone tracker in 512 bytes (zserge, HN 2026-12-08) — 2/3/5.

## Tech
- Single static page (`index.html`, `style.css`, JS files), zero deps, canvas 2D + DOM.
- `disk.js` (pure, node-testable): GCR write/read tables, 4-and-4, DOS 3.3 prenibble/postnibble (incl. swapped low
  bits), XOR chain + checksum, track builder (gap1/gap2/gap3 self-sync 10-bit FF, prologues/epilogues), physical
  medium (bitstream + defects), flux simulation per read (jitter, dropouts, spurious transitions, weak areas, wear),
  data separator, Disk II LSS-style nibbler (shift until bit 7), sector extraction, nibble vote, delta, realign.
- `content.js`: level payloads (texts, Applesoft tokeniser/detokeniser, procedural hi-res art written into the hi-res
  memory layout with interleaved rows).
- `hires.js`: hi-res renderer with NTSC artifact colour (palette bit, adjacent-pixel rules).
- `levels.js`: disk definitions (tracks, contents, defects, seed, read par).
- `game.js`: UI (disk view, inspector, debrief), WebAudio, state, `?selftest` and `?demo` hooks.

## Definition of done
- 5 disks playable start to end on touch and mouse; title, how-to, debrief with stars, next/retry; mute button;
  `prefers-reduced-motion` respected; no console errors; works in portrait phone and desktop.
- Encoding round-trips exactly (unit tests); zero-noise flux read decodes every sector; vote/delta/realign/XOR-fix
  are correct; weak sector reads differ between reads.
- A solver bot finishes every disk with all sectors correct; a naive bot (auto-vote only, commit everything)
  demonstrably leaves silent corruption / broken boot on disks 2-5.
- README, screenshot showing real gameplay, index + IDEAS updated, Pages live.

## Test plan
- `tests/disk.test.js` (node): GCR table validity (64 entries, high bit set, <=1 pair of consecutive zeros rule),
  4-and-4 and 6-and-2 round trip on random sectors, full track encode -> clean flux -> decode = identity,
  XOR-chain single-error smear + delta repair, nibble vote beats byte vote example, slip detection/realign,
  weak-bit sector differs across reads, wear increases error rate.
- `tests/bots.js` (node): solver bot and naive bot on all 5 levels with fixed seeds.
- Headless Edge: load `index.html?selftest` (dump DOM, check pass marker and no console errors), screenshots of
  title, inspector, picture reveal at 390x844 and 1280x720.
