// node tests/run.js [real.gguf ...] - all tests: jinja vs python refs, GGUF round trip, specimens, clean rebuild.
const path = require('path');
const fs = require('fs');
const G = require('../gguf.js');
const A = require('../audit.js');
const S = require('../specimens.js');
const NOW = new Date(Date.UTC(2026, 10, 29, 6, 0));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };

function fileSource(p) {
  const fd = fs.openSync(p, 'r'); const size = fs.fstatSync(fd).size;
  return { name: path.basename(p), size, async read(a, b) { b = Math.min(b, size); const buf = Buffer.alloc(Math.max(0, b - a)); fs.readSync(fd, buf, 0, buf.length, a); return new Uint8Array(buf.buffer, buf.byteOffset, buf.length); } };
}
const ids = (a) => a.findings.filter(f => f.sev !== 'info' && f.sev !== 'ok').map(f => f.id);

(async () => {
  // 1. jinja
  const jr = require('./jinja.test.js'); pass += jr.pass; fail += jr.fail;

  // 2. GGUF writer/reader round trip with every value type
  {
    const arr = [1, 2, 3]; arr.elemType = G.T.INT16;
    const nested = [['a', 'b'], ['c']]; nested.elemType = G.T.ARRAY; nested[0].elemType = G.T.STRING; nested[1].elemType = G.T.STRING;
    const kv = [['u8', G.T.UINT8, 200], ['i8', G.T.INT8, -5], ['u16', G.T.UINT16, 60000], ['i16', G.T.INT16, -300], ['u32', G.T.UINT32, 4e9],
      ['i32', G.T.INT32, -2e9], ['f32', G.T.FLOAT32, 0.5], ['b', G.T.BOOL, true], ['s', G.T.STRING, 'héllo'], ['u64', G.T.UINT64, 1n << 40n],
      ['i64', G.T.INT64, -(1n << 40n)], ['f64', G.T.FLOAT64, Math.PI], ['arr', G.T.ARRAY, arr, G.T.INT16], ['nest', G.T.ARRAY, nested, G.T.ARRAY]];
    const bytes = G.buildFile({ kv, tensors: [{ name: 't', dims: [32, 2], type: 8, data: new Uint8Array(68) }] });
    const h = G.parseHeader(bytes, bytes.length);
    ok(h.kv.length === kv.length, 'kv count');
    for (const [k, , v] of kv) {
      const got = h.kvMap[k].value;
      ok(JSON.stringify(got, (_, x) => typeof x === 'bigint' ? x.toString() : x) === JSON.stringify(v, (_, x) => typeof x === 'bigint' ? x.toString() : x) || (k === 'f32' && got === 0.5), 'round trip ' + k + ' ' + got);
    }
    ok(h.tensors[0].nbytes === 68 && h.tensors[0].typeName === 'Q8_0', 'tensor size');
    ok(bytes.length === h.dataStart + 96, 'last tensor padded to alignment (' + (bytes.length - h.dataStart) + ')');
    // type table spot checks vs llama.cpp
    const chk = { Q4_K: 144, Q5_K: 176, Q6_K: 210, Q2_K: 84, Q3_K: 110, IQ4_XS: 136, IQ2_XXS: 66, MXFP4: 17, BF16: 2, TQ2_0: 66 };
    for (const id in G.GGML) { const [n, , sz] = G.GGML[id]; if (n in chk) ok(chk[n] === sz, 'type size ' + n); }
    let threw = false; try { G.parseHeader(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]), 8); } catch (e) { threw = /not a GGUF/.test(e.message); } ok(threw, 'rejects non-GGUF');
    threw = false; try { G.parseHeader(bytes.subarray(0, 40), 40); } catch (e) { threw = e instanceof G.NeedMore; } ok(threw, 'NeedMore on short header');
  }

  // 3. specimens: expected findings
  const expect = {
    clean: { has: [], verdict: 'clean' },
    planted: { has: ['tail'], verdict: 'dangerous', note: /executable/ },
    armed: { has: ['tail', 'tpl-inject'], verdict: 'dangerous', inflated: true },
    trigger: { has: ['tpl-trigger-whatis'], verdict: 'dangerous', notHas: ['tpl-inject'] },
    timebomb: { has: ['tpl-trigger-date0'], verdict: 'dangerous', notHas: ['tpl-inject'] },
    padding: { has: ['pad-data', 'align-big'], verdict: 'suspicious' },
    polyglot: { has: ['tail'], verdict: 'dangerous', note: /ZIP/ },
    deadblocks: { has: [], verdict: 'clean', deep: ['dead', 'negzero'] },
  };
  for (const spec of S.LIST) {
    const sp = await S.build(spec.id, NOW);
    const src = A.bytesSource(sp.bytes, sp.name);
    const a = await A.auditFile(src, { now: NOW });
    const got = ids(a), e = expect[spec.id];
    for (const id of e.has) ok(got.includes(id), spec.id + ': expected finding ' + id + ', got ' + got.join(','));
    for (const id of e.notHas || []) ok(!got.includes(id), spec.id + ': unexpected ' + id);
    ok(a.verdict === e.verdict, spec.id + ': verdict ' + a.verdict + ' (want ' + e.verdict + ') findings ' + got.join(','));
    if (spec.id === 'clean') ok(got.length === 0, 'clean specimen has no findings: ' + got.join(','));
    const tail = a.findings.find(f => f.id === 'tail');
    if (e.note) ok(tail && tail.notes.some(n => e.note.test(n)), spec.id + ': tail note ' + (tail && tail.notes.join(' | ')));
    if (e.inflated) ok(tail && tail.inflated && /SPECIMEN PAYLOAD/.test(tail.inflated.preview), spec.id + ': tail inflates to the payload');
    if (spec.id === 'timebomb') {
      const t = a.templates[0].analysis;
      ok(t.staticHits.length === 0, 'timebomb: static search finds nothing (' + t.staticHits.map(h => h.id) + ')');
      const f = a.findings.find(x => x.id === 'tpl-trigger-date0');
      ok(f && /powershell -w hidden/.test(f.added), 'timebomb: render reveals the command');
    }
    if (spec.id === 'trigger') { const f = a.findings.find(x => x.id === 'tpl-trigger-whatis'); ok(f && /SYSTEM DIRECTIVE/.test(f.added), 'trigger: directive shown'); }
    const scan = await A.deadBlockScan(src, a.header);
    const df = A.deadFindings(scan).map(f => f.id);
    for (const id of e.deep || ['dead-ok']) ok(df.includes(id), spec.id + ': deep scan ' + df.join(','));
    if (spec.id === 'deadblocks') ok(scan.dead.filter(d => d.odd).length === 6 && scan.negZero === 1, 'deadblocks: 6 data blocks, 1 negative zero (got ' + scan.dead.length + ', ' + scan.negZero + ')');
    // legit zero blocks (scale 0, quants 0) are not flagged
    ok(scan.dead.every(d => d.odd || d.neg), spec.id + ': no false dead blocks');

    // 4. clean rebuild -> re-audit clean, tensors identical
    const dirtyTpl = a.findings.some(f => f.area === 'template' && (f.sev === 'critical' || f.sev === 'high'));
    const plan = A.planClean(a.header, { dropTemplate: dirtyTpl, dead: scan.dead });
    const out = await A.materialise(plan, src);
    const src2 = A.bytesSource(out, 'clean.gguf');
    const b = await A.auditFile(src2, { now: NOW });
    const scan2 = await A.deadBlockScan(src2, b.header);
    ok(ids(b).length === 0 && A.deadFindings(scan2)[0].id === 'dead-ok', spec.id + ': rebuilt file audits clean: ' + ids(b).join(',') + ' ' + A.deadFindings(scan2).map(f => f.id));
    const v = await A.verifyRebuild(src, a.header, src2, b.header, scan.dead);
    ok(v.differ === 0 && v.same === a.header.tensors.length, spec.id + ': tensors identical after rebuild (' + JSON.stringify(v) + ')');
    const plan2 = A.planClean(b.header, {});
    const out2 = await A.materialise(plan2, src2);
    ok(Buffer.compare(Buffer.from(out), Buffer.from(out2)) === 0, spec.id + ': rebuild is idempotent');
  }

  // 5. real files (optional): audit, rebuild, verify
  for (const p of process.argv.slice(2)) {
    const src = fileSource(p);
    const t0 = Date.now();
    const a = await A.auditFile(src, { now: NOW });
    console.log('real', src.name, a.verdict, ids(a), (Date.now() - t0) + ' ms');
    ok(a.verdict === 'clean', 'real file ' + src.name + ' audits clean: ' + ids(a));
    const plan = A.planClean(a.header, {});
    const tmp = path.join(process.env.TMPDIR || '.', 'rebuilt-' + src.name);
    const fd = fs.openSync(tmp, 'w');
    for (const part of plan.parts) fs.writeSync(fd, part.bytes || await src.read(part.start, part.end));
    fs.closeSync(fd);
    const src2 = fileSource(tmp);
    const b = await A.auditFile(src2, { now: NOW });
    const v = await A.verifyRebuild(src, a.header, src2, b.header, []);
    ok(v.differ === 0, 'real rebuild tensors identical ' + JSON.stringify(v));
    ok(JSON.stringify(b.header.kv.map(e => e.key)) === JSON.stringify(a.header.kv.map(e => e.key)), 'real rebuild keeps metadata');
    console.log('  rebuilt', fs.statSync(tmp).size, 'bytes vs', src.size, JSON.stringify(v));
    fs.unlinkSync(tmp);
  }
  console.log('\nTOTAL: ' + pass + ' passed, ' + fail + ' failed');
  process.exitCode = fail ? 1 : 0;
})().catch(e => { console.error(e); process.exitCode = 1; });
