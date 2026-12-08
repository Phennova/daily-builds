const D = require('../disk.js'); global.Disk = D;
global.HiRes = require('../hires.js'); global.Content = require('../content.js');
const { Session } = require('../core.js');
const L = require('../levels.js').build()[0];
const S = new Session(L, 777);
for (let i=0;i<6;i++) S.read(0);
const n=12, t=D.encodeData(L.truth[n]);
const r=S.rowNibs(n,0);
const diff=[]; for(let k=0;k<343;k++) if(r[k]!==t[k]) diff.push(k);
console.log(diff.join(','));
for (const op of ['ins','del']) for (let p=300;p<335;p++){ const q=D.realign(r,p,op); let w=0; for(let k=0;k<343;k++) if(q[k]!==t[k]) w++; if (w<20) console.log(op,p,w); }
const h=x=>(x<0?'--':x.toString(16));
console.log(Array.from(r.slice(312,326)).map(h).join(' '));
console.log(Array.from(t.slice(312,326)).map(h).join(' '));
