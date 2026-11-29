// node tests/jinja.test.js - compare jinja.js against reference renders from real Python jinja2 (tests/refs.json)
const path = require('path');
const J = require(path.join(__dirname, '..', 'jinja.js'));
const refs = require(path.join(__dirname, 'refs.json'));
const NOW = new Date(Date.UTC(2026, 10, 29, 9, 30));
let pass = 0, fail = 0;
function show(s) { return JSON.stringify(s).slice(0, 400); }
function check(label, src, ctx, ref) {
  let got, err = null;
  try { got = J.render(src, ctx, { now: NOW }); } catch (e) { err = e; }
  if (ref.error !== undefined) {
    if (err) { pass++; return; }
    fail++; console.log('FAIL (expected error)', label, '\n  ref:', ref.error, '\n  got:', show(got)); return;
  }
  if (err) { fail++; console.log('FAIL (threw)', label, '\n  ', err.message, '\n  ref:', show(ref.ok)); return; }
  if (got === ref.ok) { pass++; return; }
  fail++;
  let i = 0; while (i < got.length && got[i] === ref.ok[i]) i++;
  console.log('FAIL', label, 'first diff at', i, '\n  ref:', show(ref.ok.slice(Math.max(0, i - 60), i + 80)), '\n  got:', show(got.slice(Math.max(0, i - 60), i + 80)));
}
for (const s of refs.snippets) check('snippet ' + show(s.src), s.src, s.ctx, s);
const fs = require('fs');
for (const t of refs.templates) {
  const src = fs.readFileSync(path.join(__dirname, 'templates', t.template + '.jinja'), 'utf8');
  check('template ' + t.template + '/' + t.conv + (t.tools ? '+tools' : ''), src, t.ctx, t);
}
console.log('jinja: ' + pass + ' passed, ' + fail + ' failed');
if (require.main === module) process.exitCode = fail ? 1 : 0;
module.exports = { pass, fail };
