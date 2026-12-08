// content.js — what is on the five disks: Apple text files, an Applesoft program, a hi-res picture, a crack screen.
(function (root) {
  'use strict';
  const HiRes = root.HiRes || (typeof require !== 'undefined' ? require('./hires.js') : null);

  // ---------- Apple text ----------
  function appleText(str) {
    const out = [];
    for (const ch of str.toUpperCase()) {
      if (ch === '\n') out.push(0x8D);
      else { const c = ch.charCodeAt(0); out.push((c >= 32 && c < 96 ? c : 32) | 0x80); }
    }
    return Uint8Array.from(out);
  }
  // display: Apple byte -> character (high-bit ASCII; control/low bytes shown as glitch glyphs)
  const GLITCH = '░▒▓█▚▞▙▟▛▜▗▖▝▘■□';
  function appleChar(b) {
    if (b === 0x8D) return '\n';
    if (b === 0) return '';
    const c = b & 0x7F;
    if (b >= 0xA0 && b < 0xE0) return String.fromCharCode(c);
    if (b >= 0xE0) return String.fromCharCode(c & 0x5F);      // lower-case range -> shown upper
    return GLITCH[b & 15];
  }

  // pack bytes into n sectors of 256 (zero padded)
  function toSectors(bytes, n) {
    const out = [];
    for (let s = 0; s < n; s++) {
      const sec = new Uint8Array(256);
      sec.set(bytes.subarray(Math.min(bytes.length, s * 256), Math.min(bytes.length, s * 256 + 256)));
      out.push(sec);
    }
    return out;
  }

  // ---------- Applesoft ----------
  const TOKENS = ['END', 'FOR', 'NEXT', 'DATA', 'INPUT', 'DEL', 'DIM', 'READ', 'GR', 'TEXT', 'PR#', 'IN#', 'CALL', 'PLOT',
    'HLIN', 'VLIN', 'HGR2', 'HGR', 'HCOLOR=', 'HPLOT', 'DRAW', 'XDRAW', 'HTAB', 'HOME', 'ROT=', 'SCALE=', 'SHLOAD', 'TRACE',
    'NOTRACE', 'NORMAL', 'INVERSE', 'FLASH', 'COLOR=', 'POP', 'VTAB', 'HIMEM:', 'LOMEM:', 'ONERR', 'RESUME', 'RECALL',
    'STORE', 'SPEED=', 'LET', 'GOTO', 'RUN', 'IF', 'RESTORE', '&', 'GOSUB', 'RETURN', 'REM', 'STOP', 'ON', 'WAIT', 'LOAD',
    'SAVE', 'DEF', 'POKE', 'PRINT', 'CONT', 'LIST', 'CLEAR', 'GET', 'NEW', 'TAB(', 'TO', 'FN', 'SPC(', 'THEN', 'AT', 'NOT',
    'STEP', '+', '-', '*', '/', '^', 'AND', 'OR', '>', '=', '<', 'SGN', 'INT', 'ABS', 'USR', 'FRE', 'SCRN(', 'PDL', 'POS',
    'SQR', 'RND', 'LOG', 'EXP', 'COS', 'SIN', 'TAN', 'ATN', 'PEEK', 'LEN', 'STR$', 'VAL', 'ASC', 'CHR$', 'LEFT$', 'RIGHT$',
    'MID$'];   // $80..$EA
  const BYOLEN = TOKENS.map(function (t, i) { return [t, 0x80 + i]; }).sort(function (a, b) { return b[0].length - a[0].length; });

  function tokenizeLine(src) {
    const out = [];
    let i = 0, inStr = false, rest = false;
    while (i < src.length) {
      const ch = src[i];
      if (rest) { out.push(ch.charCodeAt(0)); i++; continue; }
      if (inStr) { out.push(ch.charCodeAt(0)); if (ch === '"') inStr = false; i++; continue; }
      if (ch === '"') { inStr = true; out.push(34); i++; continue; }
      if (ch === ' ') { i++; continue; }
      let hit = null;
      for (let k = 0; k < BYOLEN.length; k++) {
        const t = BYOLEN[k][0];
        if (src.substr(i, t.length) === t) { hit = BYOLEN[k]; break; }
      }
      if (hit) {
        out.push(hit[1]); i += hit[0].length;
        if (hit[0] === 'REM' || hit[0] === 'DATA') rest = true;
        continue;
      }
      out.push(ch.charCodeAt(0)); i++;
    }
    return out;
  }
  // lines: ["10 HOME", ...] -> bytes as stored at $0801
  function tokenize(lines) {
    const bytes = [];
    let addr = 0x0801;
    lines.forEach(function (ln) {
      const m = /^(\d+)\s*(.*)$/.exec(ln);
      const body = tokenizeLine(m[2]);
      const num = +m[1];
      const len = 4 + body.length + 1;
      const next = addr + len;
      bytes.push(next & 255, next >> 8, num & 255, num >> 8);
      body.forEach(function (b) { bytes.push(b); });
      bytes.push(0);
      addr = next;
    });
    bytes.push(0, 0);
    return Uint8Array.from(bytes);
  }
  // LIST: walks the line links like Applesoft does; garbage shows as garbage
  function detokenize(bytes, maxLines) {
    const lines = [];
    let p = 0, guard = 0;
    maxLines = maxLines || 80;
    while (p + 4 <= bytes.length && guard++ < maxLines) {
      const link = bytes[p] | (bytes[p + 1] << 8);
      if (link === 0) break;
      const num = bytes[p + 2] | (bytes[p + 3] << 8);
      let q = p + 4, s = '';
      let inStr = false;
      while (q < bytes.length && bytes[q] !== 0 && q < p + 260) {
        const b = bytes[q];
        if (b >= 0x80 && !inStr) {
          const t = b - 0x80 < TOKENS.length ? TOKENS[b - 0x80] : '?';
          s += ' ' + t + ' ';
        } else if (b >= 32 && b < 127) {
          if (b === 34) inStr = !inStr;
          s += String.fromCharCode(b);
        } else s += GLITCH[b & 15];
        q++;
      }
      lines.push(num + ' ' + s.replace(/\s+/g, ' ').trim());
      const np = link - 0x0801;
      if (np <= p || np > bytes.length) { if (q + 1 < bytes.length && bytes[q] === 0) { lines.push('?SYNTAX ERROR (broken line link $' + link.toString(16).toUpperCase() + ')'); } break; }
      p = np;
    }
    return lines;
  }

  // ---------- the shoebox ----------
  const WELCOME = [
    '',
    '   *******************************',
    '   *  N I G H T   F R E I G H T  *',
    '   *      B  B  S  -  1 9 8 6    *',
    '   *******************************',
    '',
    ' 300/1200 BAUD  -  10PM TO 6AM ONLY',
    ' SYSOP: KESTREL     CO-SYSOP: TALLY',
    '',
    ' WELCOME ABOARD, CALLER. THIS BOARD',
    ' RUNS ON AN APPLE //E WITH TWO DISK',
    ' II DRIVES AND A LOT OF PRAYER.',
    '',
    ' RULES:',
    '  1. NO LAMERS. NO RIPPED-OFF WAREZ',
    '     WITHOUT CREDITS.',
    '  2. UPLOAD 3 FILES, DOWNLOAD 1.',
    '  3. IF YOU HEAR THE DRIVE GRIND,',
    '     HANG UP AND CALL BACK LATER.',
    '',
    ' NEW THIS WEEK:',
    '  - G-PHILES: THE ART OF THE COPY',
    '  - NIGHTDIAL 1.2 (BASIC SOURCE!)',
    '  - HORNET.PIC BY TALLY (HI-RES)',
    '',
    ' THE MESSAGE BASE IS IN THE BACK.',
    ' MIND THE OXIDE. -K',
    ''
  ].join('\n');

  const COPYART = [
    'THE ART OF THE COPY  (G-PHILE #7)',
    'BY KESTREL  /  NIGHT FREIGHT BBS',
    '',
    'A DISK II TRACK IS ONE LONG RING OF',
    'BITS, ABOUT 50,000 OF THEM. THERE IS',
    'NO INDEX HOLE THE APPLE CARES ABOUT,',
    'SO EACH SECTOR CARRIES ITS OWN',
    'ADDRESS: D5 AA 96, THEN VOLUME,',
    'TRACK, SECTOR AND A CHECKSUM, EACH',
    'SPLIT INTO TWO "4 AND 4" NIBBLES.',
    '',
    'THEN COMES THE DATA: D5 AA AD AND 342',
    'NIBBLES. 6 BITS RIDE IN EACH ONE.',
    'BUT HERE IS THE TRICK: DOS WRITES',
    'EVERY VALUE XORED WITH THE ONE BEFORE',
    'IT, AND THE LAST NIBBLE IS THE',
    'CHECKSUM. FLIP ONE NIBBLE AND',
    'EVERYTHING AFTER IT IS WRONG BY THE',
    'SAME XOR. THE CHECKSUM TELLS YOU',
    'WHICH XOR. IT DOES NOT TELL YOU WHERE.',
    '',
    'COPY PROTECTION LIVES IN THE GAPS.',
    'NIBBLE COUNTS. HALF TRACKS. FUNNY',
    'PROLOGUES. AND THE NASTY ONE: WEAK',
    'BITS. LEAVE A STRETCH UNMAGNETISED',
    'AND THE DRIVE HEARS NOISE THERE,',
    'DIFFERENT NOISE EVERY TIME. THE',
    'GAME READS IT TWICE. IF BOTH READS',
    'MATCH, YOU ARE A COPY. GOODBYE.',
    '',
    'SO IF YOU EVER ARCHIVE AN ORIGINAL:',
    'DO NOT "FIX" THE UGLY SECTOR.',
    'IT IS SUPPOSED TO BE UGLY.',
    '',
    '-K'
  ].join('\n');

  const NIGHTDIAL = [
    '10 REM NIGHTDIAL 1.2 BY KESTREL 1986',
    '20 HOME : HTAB 12 : INVERSE : PRINT " NIGHTDIAL 1.2 " : NORMAL',
    '30 DIM C$(99) : N = 0 : D$ = CHR$ (4)',
    '40 VTAB 4 : INPUT "EXCHANGE: ";X$',
    '50 INPUT "FIRST,LAST: ";F,L',
    '60 PRINT D$;"PR#2" : PRINT "ATZ" : PRINT D$;"PR#0"',
    '70 FOR I = F TO L',
    '80 N$ = RIGHT$ ("000" + STR$ (I),4)',
    '90 VTAB 8 : PRINT "DIALING ";X$;"-";N$;"    "',
    '100 PRINT D$;"PR#2" : PRINT "ATDT";X$;N$ : PRINT D$;"PR#0"',
    '110 FOR T = 1 TO 900',
    '120 S = PEEK (49321) : IF INT (S / 8) - INT (S / 16) * 2 THEN 200',
    '130 NEXT T',
    '140 GOSUB 500 : NEXT I',
    '150 GOTO 300',
    '200 K = PEEK (49320) : R$ = R$ + CHR$ (K - 128 * (K > 127))',
    '210 IF LEN (R$) < 7 THEN 110',
    '220 IF LEFT$ (R$,7) = "CONNECT" THEN N = N + 1 : C$(N) = X$ + "-" + N$ : PRINT CHR$ (7);"CARRIER!"',
    '230 R$ = "" : GOSUB 500 : NEXT I',
    '300 HOME : PRINT "CARRIERS FOUND: ";N',
    '310 FOR I = 1 TO N : PRINT C$(I) : NEXT I',
    '320 END',
    '500 PRINT D$;"PR#2" : PRINT "+++"',
    '510 FOR W = 1 TO 600 : NEXT W',
    '520 PRINT "ATH0" : PRINT D$;"PR#0" : RETURN',
    '600 REM USE AT NIGHT. DO NOT DIAL 911.',
    '610 REM GREETS TO TALLY AND THE NIGHT FREIGHT CREW'
  ];

  const CRACKSCREEN = [
    '########################################',
    '#                                      #',
    '#   C R A C K E D   B Y   T H E        #',
    '#     M I D N I G H T   T R I O        #',
    '#                                      #',
    '#  ----------------------------------  #',
    '#   "DEEP SONAR" (C) 1986 HALYARD SOFT #',
    '#  ----------------------------------  #',
    '#                                      #',
    '#  PROTECTION: WEAK BITS ON T00 S0F    #',
    '#  STATUS: LEFT INTACT ON THIS IMAGE   #',
    '#  SO THE ORIGINAL BOOT CHECK PASSES.  #',
    '#                                      #',
    '#  GREETS: KESTREL - TALLY - THE       #',
    '#  ARCHIVISTS WHO READ IT TWICE.       #',
    '#                                      #',
    '#  CALL NIGHT FREIGHT BBS              #',
    '#  10PM-6AM  300/1200                  #',
    '#                                      #',
    '#        PRESS ANY KEY TO DIVE         #',
    '#                                      #',
    '########################################'
  ].join('\n');

  // ---------- hi-res: HORNET.PIC ----------
  function hornetPicture() {
    const p = new HiRes.Painter();
    // dusk sky. Hi-res can't mix palette groups inside one 7-pixel byte, so the whole picture stays in the
    // blue/orange group and gradients are made row by row (each scan line picks black, blue or orange).
    function hash(a) { a = (a ^ 61) ^ (a >>> 16); a = a + (a << 3); a = a ^ (a >>> 4); a = Math.imul(a, 0x27d4eb2d); return ((a ^ (a >>> 15)) >>> 0) / 4294967296; }
    for (let y = 0; y < 132; y++) {
      let c;
      if (y < 30) c = 0;
      else if (y < 62) c = hash(y) < (y - 30) / 32 ? 4 : 0;
      else if (y < 100) c = hash(y + 999) < (y - 62) / 38 ? 5 : 4;
      else c = 5;
      p.rect(0, y, 280, y + 1, c);
    }
    // stars in the dark top
    const stars = [[20, 8], [61, 15], [100, 5], [150, 22], [203, 11], [244, 26], [268, 6], [130, 31], [36, 27], [182, 3]];
    stars.forEach(function (s) { p.rect(s[0], s[1], s[0] + 2, s[1] + 1, 3); });
    // sun sinking into the horizon, cut by thin cloud lines
    p.disc(206, 134, 24, 3);
    for (let y = 114; y < 132; y += 4) p.rect(176, y, 236, y + 1, 5);
    // sea with dark swell lines and the sun's glitter path
    p.rect(0, 132, 280, 192, 4);
    for (let y = 135; y < 192; y += 3) {
      for (let x = (y * 7) % 23; x < 280; x += 23 + (y % 7)) p.rect(x, y, x + 5 + (y % 5), y + 1, 0);
    }
    for (let y = 134; y < 190; y += 2) {
      const half = 10 + (y - 134) / 3;
      for (let x = Math.round(206 - half); x < 206 + half; x += 3 + (y % 4)) p.rect(x, y, x + 2, y + 1, hash(x * 31 + y) < 0.5 ? 3 : 5);
    }
    // F/A-18 Hornet, side view, black silhouette (nose to the left), climbing slightly
    const ox = 34, oy = 64, s = 1.15;
    function tr(pts) {
      return pts.map(function (q) {
        const x = q[0] * s, y = q[1] * s;
        return [ox + x - y * 0.14, oy + y + x * 0.14];
      });
    }
    p.poly(tr([[0, 13], [10, 10], [24, 8], [40, 6], [96, 6], [150, 7], [164, 8], [164, 14], [150, 15], [96, 16], [40, 16], [12, 15]]), 0);
    p.poly(tr([[34, 7], [44, 1], [58, 0], [70, 6]]), 0);                 // canopy
    p.poly(tr([[40, 6], [46, 2], [56, 2], [62, 6]]), 3);                 // canopy glint
    p.poly(tr([[46, 15], [72, 15], [70, 21], [50, 21]]), 0);             // intake
    p.poly(tr([[72, 13], [112, 11], [128, 13], [104, 18]]), 0);          // wing (edge-on, swept)
    p.poly(tr([[116, 7], [128, -19], [137, -19], [132, 7]]), 0);         // twin canted tails
    p.poly(tr([[128, 7], [141, -12], [148, -12], [144, 7]]), 0);
    p.poly(tr([[136, 13], [160, 12], [168, 18], [140, 17]]), 0);         // stabilator
    p.poly(tr([[164, 9], [170, 9], [170, 13], [164, 13]]), 5);           // burner glow
    p.poly(tr([[170, 9.5], [190, 11], [170, 12.5]]), 3);
    // title
    p.text('HORNET 86', 10, 172, 3, 2);
    p.text('BY TALLY', 214, 182, 3, 1);
    return HiRes.encode(p);
  }

  // deterministic pseudo-6502 boot bytes (looks like code; we only show it as hex)
  function bootBytes(seed) {
    const r = (root.Disk || require('./disk.js')).rng(seed);
    const ops = [0xA9, 0x8D, 0xAD, 0xBD, 0x9D, 0x20, 0x4C, 0xD0, 0xF0, 0xC9, 0xE8, 0xC8, 0x88, 0xCA, 0x60, 0xA2, 0xA0, 0x10, 0x30, 0x85, 0xA5];
    const out = new Uint8Array(1024);
    out.set([0x01, 0xA6, 0x2B, 0xBD, 0x88, 0xC0, 0xA9, 0x00, 0x85, 0x26]);  // classic-looking boot start
    for (let i = 10; i < out.length;) {
      const op = ops[r.int(ops.length)];
      out[i++] = op;
      if (i < out.length) out[i++] = r.int(256);
      if ([0x8D, 0xAD, 0xBD, 0x9D, 0x20, 0x4C].indexOf(op) >= 0 && i < out.length) out[i++] = 0xC0 + r.int(0x3F) - (r() < 0.5 ? 0xB8 : 0);
    }
    return out;
  }

  const Content = {
    appleText: appleText, appleChar: appleChar, toSectors: toSectors, tokenize: tokenize, detokenize: detokenize,
    TOKENS: TOKENS, WELCOME: WELCOME, COPYART: COPYART, NIGHTDIAL: NIGHTDIAL, CRACKSCREEN: CRACKSCREEN,
    hornetPicture: hornetPicture, bootBytes: bootBytes
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Content;
  else root.Content = Content;
})(typeof window !== 'undefined' ? window : this);
