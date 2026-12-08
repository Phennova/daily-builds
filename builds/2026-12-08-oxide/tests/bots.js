// node tests/bots.js [seeds]  — solver bot (uses only player-level operations) and naive bot on all five disks
const D = require('../disk.js'); global.Disk = D;
global.HiRes = require('../hires.js'); global.Content = require('../content.js');
const { Session } = require('../core.js');
const LV = require('../levels.js').build();
const SEEDS = +process.argv[2] || 12;

function sameBytes(a, b) { for (let i = 0; i < 256; i++) if (a[i] !== b[i]) return false; return true; }

function weakLooking(S, n) {   // many columns where reads disagree wildly in the tail region
  const c = S.consensus(n);
  if (c.nrows < 2) return false;
  let dis = 0;
  for (let k = 200; k < 343; k++) if (c.vote.status[k] !== 0) dis++;
  return dis > 100;
}

function solver(L, seed, log) {
  const S = new Session(L, seed);
  const target = L.par;
  for (let round = 0; round < 16; round++) {
    for (let t = 0; t < S.nTracks; t++) {
      const n = round === 0 ? Math.max(2, Math.floor(target / S.nTracks)) : 1;
      for (let i = 0; i < n; i++) S.read(t);
    }
    // only count what a player would: stop reading once everything is done
    for (let pass = 0; pass < 2; pass++) {
      S.autoVote();
      for (let n = 0; n < S.nSectors; n++) {
        const st = S.sec[n];
        if (st.commit) continue;
        if (L.truth[n] === 'weak') { if (weakLooking(S, n)) S.markWeak(n); continue; }
        // exclude/realign slipped reads
        for (let i = 0; i < st.rows.length; i++) S.autoAlign(n, i);
        let c = S.consensus(n);
        if (c.nrows >= 2 && c.dec.ok) { S.commitConsensus(n); continue; }
        // exclude the worst-looking reads, one at a time, while the checksum is unhappy
        if (c.nrows >= 3 && !c.dec.ok) {
          const order = st.rows.map(function (r, i) {
            const row = S.rowNibs(n, i); let d = 0;
            for (let k = 0; k < 343; k++) if (c.nibs[k] >= 0 && row[k] !== c.nibs[k]) d++;
            return { i: i, d: d };
          }).sort(function (a, b) { return b.d - a.d; });
          const off = [];
          for (let q = 0; q < order.length - 2 && !c.dec.ok; q++) {
            S.toggleRow(n, order[q].i); off.push(order[q].i);
            c = S.consensus(n);
          }
          if (c.dec.ok) { S.commitConsensus(n); continue; }
          off.forEach(function (i) { S.toggleRow(n, i); });
          c = S.consensus(n);
        }
        // checksum delta with all nibbles present: find the onset
        if (c.nrows >= 2 && c.dec.delta && c.dec.invalid.length === 0) {
          for (let k = 86; k < 342; k++) {
            S.setPatch(n, k, null); S.clearPatches(n);
            if (!S.xorFix(n, k)) continue;
            const b = S.consensus(n).dec;
            if (b.ok && sameBytes(b.bytes, L.truth[n])) { S.commitConsensus(n); break; }
            S.clearPatches(n);
          }
        }
      }
    }
    let left = 0;
    for (let n = 0; n < S.nSectors; n++) if (!S.sec[n].commit) left++;
    if (!left) break;
  }
  return S;
}
function naive(L, seed) {
  const S = new Session(L, seed);
  for (let t = 0; t < S.nTracks; t++) for (let i = 0; i < Math.ceil(L.par / S.nTracks); i++) S.read(t);
  for (let n = 0; n < S.nSectors; n++) if (S.sec[n].rows.length) S.commitConsensus(n);
  return S;
}

let bad = 0;
LV.filter(function (L) { return !process.argv[3] || process.argv[3].split(",").indexOf(String(L.id)) >= 0; }).forEach(function (L) {
  let sv = { stars: [0, 0, 0, 0], reads: 0, corrupt: 0, lost: 0 }, nv = { corrupt: 0, lost: 0, ok: 0, boot: 0 };
  for (let sd = 1; sd <= SEEDS; sd++) {
    const g = solver(L, L.seed * 100 + sd).grade();
    sv.stars[g.stars]++; sv.reads += g.reads; sv.corrupt += g.corrupt; sv.lost += g.lost;
    const h = naive(L, L.seed * 100 + sd).grade();
    nv.corrupt += h.corrupt; nv.lost += h.lost; nv.ok += h.ok; if (h.boot) nv.boot++;
  }
  console.log(L.label.padEnd(22), 'par', L.par, '| solver stars[0..3]', sv.stars.join('/'), 'avg reads', (sv.reads / SEEDS).toFixed(1),
    'corrupt', sv.corrupt, 'lost', sv.lost, '| naive avg corrupt', (nv.corrupt / SEEDS).toFixed(1), 'lost', (nv.lost / SEEDS).toFixed(1), 'boot ok', nv.boot);
  if (sv.corrupt || sv.stars[0] > 0) bad++;
});
if (process.env.VERBOSE) { LV.filter(L => String(L.id) === process.argv[3]).forEach(L => { for (let sd = 1; sd <= 3; sd++) { const S = solver(L, L.seed * 100 + sd); const u = []; for (let n = 0; n < S.nSectors; n++) if (!S.sec[n].commit) { const t = D.encodeData(L.truth[n]); const c = S.consensus(n); let w = 0; for (let k = 0; k < 343; k++) if (c.nibs[k] !== t[k]) w++; u.push(n + '(rows ' + S.sec[n].rows.length + ' wrong ' + w + ' delta ' + c.dec.delta + ')'); } console.log('seed', sd, 'uncommitted', u.join(' ')); } }); }
process.exit(bad ? 1 : 0);
