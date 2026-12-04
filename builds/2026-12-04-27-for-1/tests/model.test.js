const assert = require('assert');
const fs = require('fs');
const C = require('../coder.js');
const P = require('../model.js');
// corpus.js defines `var CORPUS_TEXT`
const CORPUS_TEXT = new Function(fs.readFileSync(__dirname + '/../corpus.js', 'utf8') + '; return CORPUS_TEXT;')();
const sents = JSON.parse(fs.readFileSync('C:/Users/soren/AppData/Local/hermes/cache/scratch/pg/ww.json', 'utf8'));
let t0 = Date.now();
const m = new P.Model(5); m.train(P.encodeText(CORPUS_TEXT));
console.log('train ms', Date.now() - t0, 'contexts@5', m.tabs[5].size);
function bpc(text, adapt) {
  m.reset(); let bits = 0, n = 0;
  const syms = P.encodeText(text);
  for (const s of syms) {
    const f = C.quantize(m.predict());
    assert.strictEqual(f.reduce((a, b) => a + b), 65536);
    bits += -Math.log2(f[s] / 65536); n++;
    if (adapt) m.update(s); else m.hist.push(s);
  }
  return bits / n;
}
const held = sents.slice(0, 60).join(' ');
const b = bpc(held, false);
console.log('held-out War of the Worlds bits/char (static):', b.toFixed(3));
assert(b > 1.6 && b < 3.2, 'plausible');
console.log('proverb:', bpc('there is no reverse on a motorcycle', false).toFixed(3));
console.log('random:', bpc('qxzjvkwpfbqzxjkvwqpzfxjkqvz', false).toFixed(3));
// round-trip with the model as bettor
const text = 'the room was not very light a large number of candles were burning';
m.reset(); const syms = P.encodeText(text), enc = new C.Encoder(), ds = [];
for (const s of syms) { const f = C.quantize(m.predict()); ds.push(f); enc.encode(f, s); m.update(s); }
const bits = enc.finish();
m.tabs.forEach(() => 0);
console.log('coded', bits.length, 'bits for', text.length, 'chars =', (bits.length / text.length).toFixed(2));
const dec = new C.Decoder(bits); assert.deepStrictEqual(syms.map((_, i) => dec.decode(ds[i])), syms);
console.log('model ok');
