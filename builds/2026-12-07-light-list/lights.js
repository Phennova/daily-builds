// Light List - light characteristics as printed on charts and in the Admiralty List of Lights.
// parse("Fl(3)WRG.15s") -> { kind, groups, cols, period, phases:[[dur,on],...] }, isOn(), sector colours,
// geographic (dipping) range, and a plain-English decoding for the chart tooltip.
(function (root) {
  'use strict';

  const EYE = 5; // height of eye on the bridge, metres
  const COLNAME = { W: 'white', R: 'red', G: 'green', Y: 'yellow' };

  // timing constants (seconds), in line with typical IALA practice
  const FL_IN_GROUP = 0.5, FL_GAP = 1.0, FL_GROUP_GAP = 2.0; // flashes in a group and the gap between groups
  const LFL = 2.0;                                         // long flash: at least 2 s
  const Q_CYCLE = 1.0, Q_ON = 0.3;                         // quick: 60 per minute
  const VQ_CYCLE = 0.5, VQ_ON = 0.15;                      // very quick: 120 per minute
  const OC_ECL = 1.0, OC_LIGHT = 1.0;                      // group occulting eclipse/light between eclipses
  const MO_DOT = 0.5, MO_DASH = 1.5, MO_GAP = 0.5;

  const MORSE = { A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..',
    J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...',
    T: '-', U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..' };

  function round3(x) { return Math.round(x * 1000) / 1000; }

  // push [dur,on], merging with the previous phase when equal state
  function push(ph, dur, on) {
    if (dur <= 1e-9) return;
    const last = ph[ph.length - 1];
    if (last && last[1] === on) last[0] = round3(last[0] + dur);
    else ph.push([round3(dur), on]);
  }

  function flashes(ph, n, on, gap) {
    for (let i = 0; i < n; i++) { push(ph, on, true); if (i < n - 1) push(ph, gap, false); }
  }

  function parse(ch) {
    const s = String(ch).replace(/\s+/g, '');
    const m = /^(LFl|Fl|Oc|Iso|VQ|Q|Mo|F)(?:\(([^)]*)\))?(\+LFl)?\.?([WRGY]*)\.?(?:(\d+(?:\.\d+)?)s)?$/.exec(s);
    if (!m) throw new Error('bad characteristic: ' + ch);
    const kind = m[1], grp = m[2] || '', plusLFl = !!m[3], cols = (m[4] || 'W').split(''), P = m[5] ? +m[5] : 0;
    const ph = [];
    let period = P, groups = [];
    if (kind === 'F') { period = 1; push(ph, 1, true); }
    else if (kind === 'Fl' || kind === 'LFl') {
      if (!P) throw new Error('flashing light needs a period: ' + ch);
      groups = grp ? grp.split('+').map(Number) : [1];
      const single = groups.length === 1 && groups[0] === 1;
      const on = kind === 'LFl' ? LFL : (single ? Math.min(1.0, Math.max(0.3, P * 0.1)) : FL_IN_GROUP);
      const gap = kind === 'LFl' ? 2.0 : FL_GAP;
      groups.forEach((n, gi) => { flashes(ph, n, on, gap); if (gi < groups.length - 1) push(ph, FL_GROUP_GAP, false); });
    } else if (kind === 'Oc') {
      if (!P) throw new Error('occulting light needs a period: ' + ch);
      groups = grp ? grp.split('+').map(Number) : [1];
      const single = groups.length === 1 && groups[0] === 1;
      const ecl = single ? Math.max(1.0, P * 0.25) : OC_ECL;
      groups.forEach((n, gi) => {
        for (let i = 0; i < n; i++) { push(ph, ecl, false); if (i < n - 1) push(ph, OC_LIGHT, true); }
        if (gi < groups.length - 1) push(ph, FL_GROUP_GAP, true);
      });
    } else if (kind === 'Iso') {
      if (!P) throw new Error('isophase light needs a period: ' + ch);
      push(ph, P / 2, true); push(ph, P / 2, false);
    } else if (kind === 'Q' || kind === 'VQ') {
      const cyc = kind === 'Q' ? Q_CYCLE : VQ_CYCLE, on = kind === 'Q' ? Q_ON : VQ_ON;
      if (!grp && !P) { period = cyc; push(ph, on, true); push(ph, cyc - on, false); }
      else {
        if (!P) throw new Error('grouped quick light needs a period: ' + ch);
        const n = +grp || 1; groups = [n];
        for (let i = 0; i < n; i++) { push(ph, on, true); push(ph, cyc - on, false); }
        if (plusLFl) { push(ph, LFL, true); }
      }
    } else if (kind === 'Mo') {
      if (!P) throw new Error('morse light needs a period: ' + ch);
      const code = [...grp.toUpperCase()].map(c => MORSE[c] || '').join(' ');
      const sym = code.split('');
      sym.forEach((c, i) => {
        if (c === ' ') push(ph, MO_GAP * 2, false);
        else { push(ph, c === '.' ? MO_DOT : MO_DASH, true); if (i < sym.length - 1) push(ph, MO_GAP, false); }
      });
    }
    // pad with darkness (or light, for occulting) up to the period
    const used = ph.reduce((a, p) => a + p[0], 0);
    if (period) {
      if (used > period + 1e-6) throw new Error('rhythm longer than period: ' + ch);
      push(ph, period - used, kind === 'Oc');
    }
    return { ch: String(ch), kind, grp, plusLFl, groups, cols, period: period || used, phases: ph };
  }

  // is the light lit at time t (seconds) given a per-light phase offset
  function isOn(p, t, offset) {
    let u = (t + (offset || 0)) % p.period; if (u < 0) u += p.period;
    for (let i = 0; i < p.phases.length; i++) {
      const d = p.phases[i][0];
      if (u < d) return p.phases[i][1];
      u -= d;
    }
    return p.phases[p.phases.length - 1][1];
  }

  // number of distinct flashes (on-phases) per period
  function onCount(p) { return p.phases.filter(x => x[1]).length; }

  // geographic range in NM for a light of height h metres (Admiralty: 2.08 (sqrt h + sqrt eye))
  function geoRange(h, eye) { return 2.08 * (Math.sqrt(Math.max(0, h)) + Math.sqrt(eye == null ? EYE : eye)); }

  function norm360(a) { a %= 360; return a < 0 ? a + 360 : a; }
  // is bearing b inside the clockwise arc from a1 to a2
  function inArc(b, a1, a2) {
    b = norm360(b); a1 = norm360(a1); a2 = norm360(a2);
    return a1 <= a2 ? (b >= a1 && b <= a2) : (b >= a1 || b <= a2);
  }
  // colour seen by an observer looking at the light on true bearing b (from seaward, as charts list sectors)
  // light.sectors: [{from,to,col}] ; returns 'W' | 'R' | ... or null when obscured
  function sectorColour(light, b) {
    if (!light.sectors || !light.sectors.length) return light.parsed ? light.parsed.cols[0] : 'W';
    for (const s of light.sectors) if (inArc(b, s.from, s.to)) return s.col;
    return null;
  }

  function colourWords(cols) { return cols.map(c => COLNAME[c] || c).join('/'); }

  // plain-English decoding for the chart tooltip
  function describe(p, extra) {
    const c = colourWords(p.cols);
    const per = p.period ? ' every ' + fmt(p.period) + ' s' : '';
    let s;
    switch (p.kind) {
      case 'F': s = 'Fixed ' + c + ' light (always on)'; break;
      case 'Fl': s = p.groups.length > 1 ? 'Composite group flashing: ' + p.groups.join(' then ') + ' ' + c + ' flashes' + per
        : p.groups[0] > 1 ? 'Group flashing: ' + p.groups[0] + ' ' + c + ' flashes' + per : 'Flashing ' + c + ': 1 flash' + per; break;
      case 'LFl': s = 'Long-flashing ' + c + ': one 2 s flash' + per; break;
      case 'Oc': s = p.groups[0] > 1 ? 'Group occulting ' + c + ': on, with ' + p.groups[0] + ' short eclipses' + per : 'Occulting ' + c + ': on longer than off, eclipsed once' + per; break;
      case 'Iso': s = 'Isophase ' + c + ': equal light and dark, ' + fmt(p.period / 2) + ' s each'; break;
      case 'Q': s = !p.groups.length ? 'Quick ' + c + ': 60 flashes a minute, continuous'
        : p.plusLFl ? 'Quick ' + c + ': ' + p.groups[0] + ' quick flashes + a long flash' + per : 'Quick ' + c + ': ' + p.groups[0] + ' quick flashes' + per; break;
      case 'VQ': s = !p.groups.length ? 'Very quick ' + c + ': 120 flashes a minute, continuous' : 'Very quick ' + c + ': ' + p.groups[0] + ' very quick flashes' + per; break;
      case 'Mo': s = 'Morse ' + c + ': letter ' + p.grp.toUpperCase() + ' (' + [...p.grp.toUpperCase()].map(x => MORSE[x]).join(' ') + ')' + per; break;
      default: s = p.ch;
    }
    if (p.cols.length > 1) s += ' (colour depends on your sector)';
    return s + (extra || '');
  }
  function fmt(x) { return Math.round(x * 10) / 10 + ''; }

  const api = { parse, isOn, onCount, geoRange, sectorColour, inArc, norm360, describe, colourWords, EYE, MORSE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Lights = api;
})(typeof self !== 'undefined' ? self : this);
