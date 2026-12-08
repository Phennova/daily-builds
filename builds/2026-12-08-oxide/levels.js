// levels.js — the shoebox: five disks.
(function (root) {
  'use strict';
  const Disk = root.Disk || require('./disk.js');
  const Content = root.Content || require('./content.js');
  const HiRes = root.HiRes || require('./hires.js');

  // unallocated sectors hold remnants of deleted files (pseudo-random bytes): long runs of identical nibbles
  // would never let a slipped read re-frame itself, which real disks avoid the same way
  function remnant(seed) {
    const r = Disk.rng(seed);
    return new Uint8Array(256).map(function () { return r.int(256); });
  }
  function pad(sectors, total, seed) {
    const out = sectors.slice();
    while (out.length < total) out.push(remnant((seed || 1) * 97 + out.length));
    return out;
  }
  function truthOf(sectors) { return sectors.map(function (s) { return s; }); }

  function build() {
    const L = [];

    // 1. WELCOME.MAT
    (function () {
      const sectors = pad(Content.toSectors(Content.appleText(Content.WELCOME), 3), 16, 1);
      L.push({
        id: 1, name: 'WELCOME.MAT', label: 'DISK 1 / WELCOME.MAT', kind: 'text', fileSectors: 3,
        tag: 'tutorial', seed: 1986,
        intro: 'The top disk in the shoebox: the board\'s welcome screen. A little dust, nothing worse. Read it a few times, let AUTO-VOTE take what agrees, then look at what is left.',
        hint: 'Each READ is one revolution. Sectors that fail to read at all (address field unreadable) are just retried. A sector is safe when the checksum lamp is green.',
        sectors: sectors, truth: truthOf(sectors), par: 4,
        tracks: [{
          no: 3,
          defects: { spots: [
            { sector: 0, from: 20, to: 330, s: 0.0012 },
            { sector: 1, from: 60, to: 300, s: 0.0015 },
            { sector: 2, from: 10, to: 340, s: 0.0015 },
            { sector: 2, addr: true, s: 0.012 },
            { sector: 5, from: 0, to: 343, s: 0.002 },
            { sector: 9, addr: true, s: 0.01 },
            { sector: 12, from: 100, to: 343, s: 0.002 }
          ] },
          medium: { noise: 0.00008 }
        }]
      });
    })();

    // 2. SCRATCH
    (function () {
      const sectors = pad(Content.toSectors(Content.appleText(Content.COPYART), 4), 16, 2);
      L.push({
        id: 2, name: 'SCRATCH', label: 'DISK 2 / SCRATCH', kind: 'text', fileSectors: 4,
        tag: 'a scratch',
        seed: 2217,
        intro: 'Someone carried this one in a pocket. A radial scratch has rewritten a few nibbles for good: every read agrees, and every read is wrong.',
        hint: 'A unanimous vote can be wrong. When the checksum lamp shows a DELTA, find the first garbled character: the bad nibble is the one that starts the garbage. Tap that character, then XOR-FIX.',
        sectors: sectors, truth: truthOf(sectors), par: 5,
        tracks: [{
          no: 17,
          defects: {
            scratches: [
              { sector: 1, nib: 86 + 77, delta: 0x0A },
              { sector: 2, nib: 86 + 140, delta: 0x15 },
              { sector: 3, nib: 86 + 12, delta: 0x03 }
            ],
            spots: [
              { sector: 0, from: 10, to: 330, s: 0.0015 },
              { sector: 2, from: 30, to: 300, s: 0.0015 },
              { sector: 6, addr: true, s: 0.01 },
              { sector: 7, from: 0, to: 343, s: 0.002 }
            ]
          },
          medium: { noise: 0.00008 }
        }]
      });
    })();

    // 3. SLIPPED
    (function () {
      const sectors = pad(Content.toSectors(Content.tokenize(Content.NIGHTDIAL), 3), 16, 3);
      L.push({
        id: 3, name: 'SLIPPED', label: 'DISK 3 / SLIPPED', kind: 'list', fileSectors: 3,
        tag: 'bit slips',
        seed: 3141,
        intro: 'NIGHTDIAL, a war-dialler in Applesoft BASIC, from a drive that was out of alignment. Its reads sometimes lose a bit of framing and a nibble shifts out of line.',
        hint: 'A slipped read disagrees with everyone from one column on. Select the read and ALIGN it, or exclude it. Nibble voting cares about columns: one lost nibble ruins every column after it.',
        sectors: sectors, truth: truthOf(sectors), par: 6,
        tracks: [{
          no: 21,
          defects: { spots: [
            { sector: 0, from: 20, to: 330, s: 0.0022 },
            { sector: 1, from: 20, to: 330, s: 0.0022 },
            { sector: 2, from: 20, to: 330, s: 0.002 },
            { sector: 4, from: 0, to: 343, s: 0.0015 },
            { sector: 8, from: 0, to: 343, s: 0.0015 },
            { sector: 11, addr: true, s: 0.012 },
            { sector: 14, from: 100, to: 343, s: 0.0018 }
          ] },
          medium: { noise: 0.0001, jitter: 0.08 }
        }]
      });
    })();

    // 4. MOLD
    (function () {
      const pic = Content.hornetPicture();
      const sectors = Content.toSectors(pic, 32);
      L.push({
        id: 4, name: 'MOLD', label: 'DISK 4 / MOLD', kind: 'pic', fileSectors: 32,
        tag: 'shedding oxide', seed: 4004,
        intro: 'HORNET.PIC, a hi-res picture on two tracks. Mould is eating the coating: every revolution knocks off more oxide, and weak spots get weaker.',
        hint: 'Reads are the budget. Take a few on each track, AUTO-VOTE, then spend the remaining reads only where they help. Errors show up as streaks in the picture.',
        sectors: sectors, truth: truthOf(sectors), par: 9,
        tracks: [0, 1].map(function (t) {
          const spots = [];
          for (let s = 0; s < 16; s++) {
            if ((s * 5 + t * 3) % 4 === 0) spots.push({ sector: s, from: 10, to: 335, s: 0.0012, grow: 0.0004 });
            else if ((s * 7 + t) % 5 === 0) spots.push({ sector: s, addr: true, s: 0.004, grow: 0.003 });
            else if (s % 3 === 1) spots.push({ sector: s, from: 100, to: 343, s: 0.001, grow: 0.0002 });
          }
          return { no: 9 + t, defects: { spots: spots }, medium: { noise: 0.00006 } };
        })
      });
    })();

    // 5. CRACKED
    (function () {
      const screenB = Content.appleText(Content.CRACKSCREEN);
      const boot = Content.bootBytes(86);
      const sectors = new Array(16);
      Content.toSectors(screenB, 4).forEach(function (s, i) { sectors[i] = s; });
      const bs = Content.toSectors(boot, 4);
      for (let i = 0; i < 4; i++) sectors[4 + i] = bs[i];
      for (let i = 8; i < 15; i++) sectors[i] = remnant(500 + i);
      sectors[15] = new Uint8Array(256).map(function (_, i) { return (i * 37 + 11) & 255; });
      const truth = sectors.map(function (s, i) { return i === 15 ? 'weak' : s; });
      L.push({
        id: 5, name: 'CRACKED', label: 'DISK 5 / CRACKED', kind: 'crack', fileSectors: 4,
        tag: 'copy protection', seed: 5150,
        intro: 'A cracked game disk, boots into a screen from the Midnight Trio. The original protection survives on it: one sector the drive reads differently every time. The boot code reads it twice and demands a difference.',
        hint: 'Mixed damage on top. A sector whose reads disagree over a long stretch, with no checksum ever settling, is not damaged: it is deliberate. Do not vote it clean. MARK WEAK, then IMAGE DISK to run the boot test.',
        sectors: sectors, truth: truth, par: 5,
        tracks: [{
          no: 0,
          defects: {
            weak: [{ sector: 15, from: 200, to: 343 }],
            scratches: [{ sector: 3, nib: 86 + 40, delta: 0x21 }],
            spots: [
              { sector: 0, from: 10, to: 330, s: 0.0015 },
              { sector: 1, from: 10, to: 330, s: 0.0015 },
              { sector: 2, addr: true, s: 0.01 },
              { sector: 4, from: 10, to: 330, s: 0.0018 },
              { sector: 6, from: 0, to: 343, s: 0.002 },
              { sector: 7, from: 10, to: 330, s: 0.002 }
            ]
          },
          medium: { noise: 0.0001, jitter: 0.07 }
        }]
      });
    })();

    // global dust factor per disk (tuned with tests/bots.js)
    const DUST = { 1: 0.5, 2: 0.5, 3: 1, 4: 0.7, 5: 0.6 };
    L.forEach(function (lv) {
      lv.tracks.forEach(function (t) {
        (t.defects.spots || []).forEach(function (sp) { sp.s *= DUST[lv.id]; if (sp.grow) sp.grow *= 1; });
        if (t.medium && t.medium.noise) t.medium.noise *= DUST[lv.id];
      });
    });
    return L;
  }

  const Levels = { build: build };
  if (typeof module !== 'undefined' && module.exports) module.exports = Levels;
  else root.Levels = Levels;
})(typeof window !== 'undefined' ? window : this);
