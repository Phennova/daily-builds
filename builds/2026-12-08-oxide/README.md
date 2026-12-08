# Oxide

Rescue five dying 1986 Apple II floppies by re-reading them and voting on what is true.

Play: https://phennova.github.io/daily-builds/builds/2026-12-08-oxide/ (or open index.html locally; no network, no dependencies).

## The idea
Disks are encoded honestly: DOS 3.3 16-sector tracks, self-sync gaps, 4-and-4 address fields, 6-and-2 GCR data fields
with the XOR-chained checksum. Every read (one revolution) sheds a bit more oxide. You vote at the nibble level, inspect
disputed sectors, realign bit-slipped reads, XOR-fix consistent defects (scratches) using the checksum delta, and on the
last disk mark copy-protection weak bits as WEAK rather than "fixing" them. Content recovered includes text, an Applesoft
BASIC listing and a hi-res picture with NTSC artifact colours.

Inspired by "Trust no single read" (Heilemann, HN 2026-12-08).

## Controls
Tap/click: read a track, auto-vote, open a sector in the inspector, include/exclude reads, choose nibbles, realign, commit,
mark weak, image the disk. Mute button on the title/HUD. Reduced motion is respected.

## Tests
`node tests/disk.test.js`, `node tests/content.test.js`, `node tests/bots.js [seeds]` (solver and naive bots),
`index.html?selftest`, `index.html?demo=N` (jump to disk N mid-rescue).

## Limits
Not tested on real iOS Safari; audio only checked for errors, not by ear.
