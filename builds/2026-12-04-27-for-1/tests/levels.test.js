const fs = require('fs'), assert = require('assert');
const C = require('../coder.js'), P = require('../model.js');
function load(f) { return new Function(fs.readFileSync(__dirname + '/../' + f, 'utf8') + '; return typeof CORPUS_TEXT!=="undefined"?{CORPUS_TEXT}:{LEVELS,WW_SENTENCES};')(); }
const { CORPUS_TEXT } = load('corpus.js'); const { LEVELS, WW_SENTENCES } = load('texts.js');
const m = new P.Model(5); m.train(P.encodeText(CORPUS_TEXT));
function run(text) { m.reset(); let bits = 0; for (const s of P.encodeText(text)) { const p = m.predict(); const q = Array.from(p, x => x * 0.99 + 0.01 / 27); const f = C.quantize(q); bits += -Math.log2(f[s] / 65536); m.update(s); } return bits / text.length; }
for (const L of LEVELS) if (L.text) { assert(/^[a-z ]+$/.test(L.text)); console.log(L.id, L.name, L.text.length, 'chars  Markov bpc', run(L.text).toFixed(2), 'stars', L.stars); }
for (const s of WW_SENTENCES) assert(/^[a-z ]+$/.test(s));
const r = WW_SENTENCES.slice(0, 40).map(run); console.log('endless Markov mean bpc', (r.reduce((a, b) => a + b) / r.length).toFixed(2));
console.log('levels ok');
