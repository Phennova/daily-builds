const D = require('../disk.js'); global.Disk = D;
global.HiRes = require('../hires.js'); global.Content = require('../content.js');
const { Session } = require('../core.js');
const L = require('../levels.js').build()[+process.argv[4]||2];
const S = new Session(L, +process.argv[3]||1);
for (let i=0;i<8;i++) S.read(0);
const n=+process.argv[2]; const t=D.encodeData(L.truth[n]);
const h=x=>(x<0?'--':x.toString(16));
S.sec[n].rows.forEach((r,i)=>{ const row=r.orig; let first=-1; for(let k=0;k<343;k++) if(row[k]!==t[k]){first=k;break;}
 console.log(i,'first diff',first, first>=0?Array.from(row.slice(first-2,first+8)).map(h).join(' ')+' | '+Array.from(t.slice(first-2,first+8)).map(h).join(' '):''); });
