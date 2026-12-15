// node tests/hdcp.test.js
'use strict';
const H = require('../hdcp.js');
let fails = 0, checks = 0;
function ok(cond, msg) { checks++; if (!cond) { fails++; console.log('FAIL', msg); } }

const SEEDS = 12;
for (let s = 1; s <= SEEDS; s++) {
  const w = H.world(1000 + s);
  const r = H.rng(77 + s);

  // Km symmetric
  for (let i = 0; i < 20; i++) {
    const a = H.randomKsv(r), b = H.randomKsv(r);
    const A = H.sourceKeys(w.S, a), B = H.sinkKeys(w.S, b);
    ok(H.km(A, b) === H.km(B, a), `km symmetric seed ${s}`);
  }

  // job1
  const j1 = H.job1(w);
  ok(H.km(j1.tv.sink, j1.player.ksv) === j1.trueKm, 'job1 Km');
  ok(H.isValidKsv(j1.tv.ksv) && H.isValidKsv(j1.player.ksv), 'job1 ksvs valid');

  // job2: solution combination reproduces target KSV and keys
  const j2 = H.job2(w);
  const v2 = H.combine(j2.solution, j2.dumps.map((d) => d.ksv));
  ok(H.sameKsv(v2, j2.target.ksv), 'job2 combo = target');
  const k2 = H.combineKeys(j2.solution, j2.dumps.map((d) => d.sink));
  ok(k2.every((k, i) => k === j2.target.sink[i]), 'job2 combo keys = target keys');
  ok(H.km(k2, j2.source.ksv) === j2.trueKm, 'job2 Km');
  ok(j2.dumps.every((d) => H.isValidKsv(d.ksv)) && H.isValidKsv(j2.target.ksv), 'job2 valid');
  ok(!j2.dumps.some((d) => H.sameKsv(d.ksv, j2.target.ksv)), 'job2 target not a dump');
  // any valid combination that hits the target gives the right keys
  H.validCombos(j2.dumps.map((d) => d.ksv)).filter((c) => H.sameKsv(c.ksv, j2.target.ksv)).forEach((c) => {
    const k = H.combineKeys(c.coeffs, j2.dumps.map((d) => d.sink));
    ok(H.km(k, j2.source.ksv) === j2.trueKm, 'job2 alt combo Km');
  });

  // job3: exactly one unrevoked forgeable KSV (by {-1,0,1} combos); its keys are real
  const j3 = H.job3(w);
  const ks3 = j3.dumps.map((d) => d.ksv);
  const free = H.validCombos(ks3).filter((c) => !j3.revoked.some((v) => H.sameKsv(v, c.ksv)));
  const freeU = new Set(free.map((c) => H.ksvKey(c.ksv)));
  ok(freeU.size === 1, `job3 exactly one way out (got ${freeU.size})`);
  ok(ks3.every((d) => j3.revoked.some((v) => H.sameKsv(v, d))), 'job3 dumps revoked');
  const k3 = H.combineKeys(j3.solution, j3.dumps.map((d) => d.sink));
  const real3 = H.sinkKeys(w.S, j3.answer);
  ok(k3.every((k, i) => k === real3[i]), 'job3 forged keys = real keys');
  ok(H.km(k3, j3.source.ksv) === H.km(j3.source.source, j3.answer), 'job3 handshake');

  // job4: shelf rank 40, budget >= optimum, recovery works
  const j4 = H.job4(w);
  ok(j4.items.length === 56, 'job4 56 items');
  ok(H.rankOf(j4.items.map((i) => i.ksv)) === 40, 'job4 shelf rank 40');
  ok(j4.budget >= j4.optCost && j4.budget <= j4.optCost * 1.25 + 5, 'job4 budget sane');
  const opt = H.minCostBasis(j4.items);
  const cart = j4.items.filter((i) => opt.ids.includes(i.id));
  ok(H.rankOf(cart.map((i) => i.ksv)) === 40, 'job4 opt cart rank 40');
  const rec = H.recover(cart.map((i) => ({ ksv: i.ksv, keys: i.sink })));
  ok(!!rec, 'job4 recover');
  if (rec) {
    for (let i = 0; i < (s === 1 ? 1000 : 60); i++) {
      const t = H.randomKsv(r);
      const m = H.mint(rec.W, t), real = H.sinkKeys(w.S, t);
      ok(m.every((k, j) => k === real[j]), 'minted keys = real keys');
    }
    // the recovered matrix is not the authority's matrix (only agrees on legal KSVs)
    const ST = w.S[0].map((_, i) => w.S.map((row) => row[i]));
    const differs = rec.W.some((row, i) => row.some((x, j) => x !== ST[i][j]));
    ok(differs, 'recovered W is a different matrix');
  }
  // duplicate items exist and are +0
  const dupes = j4.items.filter((a) => j4.items.some((b) => b !== a && H.sameKsv(a.ksv, b.ksv)));
  ok(dupes.length >= 8, 'job4 has shared identities');

  // job5 sources valid
  const j5 = H.job5(w);
  ok(j5.sources.length === 6 && j5.sources.every((x) => H.isValidKsv(x.ksv)), 'job5 sources');
}

// GF(2) span test agrees with ring invertibility of Y
{
  const r = H.rng(9);
  for (let t = 0; t < 30; t++) {
    const ks = []; for (let i = 0; i < 40; i++) ks.push(H.randomKsv(r));
    if (t % 3 === 0) { // force a GF(2)-dependent but valid KSV
      for (let g = 0; g < 2000; g++) {
        const a = r.int(39), b = r.int(39), c = r.int(39);
        const x = ks[a].map((v, i) => v ^ ks[b][i] ^ ks[c][i]);
        if (a !== b && b !== c && a !== c && H.isValidKsv(x)) { ks[39] = x; break; }
      }
    }
    const rk = H.rankOf(ks);
    const Y = []; const ys = ks.map(H.yCoord);
    for (let i = 0; i < 40; i++) Y.push(ys.map((y) => y[i]));
    ok((H.matInv(Y) !== null) === (rk === 40), 'gf2 rank 40 <=> Y invertible mod 2^56');
  }
}
// matInv correctness
{
  const r = H.rng(5); const n = 6;
  let A; do { A = Array.from({ length: n }, () => Array.from({ length: n }, () => r.big56())); } while (!H.matInv(A));
  const I = H.matInv(A);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    let s = 0n; for (let k = 0; k < n; k++) s += A[i][k] * I[k][j];
    ok(H.md(s) === (i === j ? 1n : 0n), 'A*A^-1 = I');
  }
}
ok(H.ksvHex([1, 0, 0, 0, 0, 0, 0, 0, 1, ...new Array(31).fill(0)]) === '0000000101', 'ksvHex');

console.log(`${checks - fails}/${checks} checks passed`);
process.exit(fails ? 1 : 0);
