const D = require('../disk.js'); global.Disk = D;
global.HiRes = require('../hires.js'); global.Content = require('../content.js');
const { Session } = require('../core.js');
const L = require('../levels.js').build()[+process.argv[2]-1];
const S = new Session(L, 777);
for (let i=0;i<6;i++) S.read(0);
for (let n=0;n<16;n++){ const c=S.consensus(n); const t=D.encodeData(L.truth[n]);
  let wrong=0, st=[0,0,0,0,0,0]; for(let k=0;k<343;k++){ if(c.nibs[k]!==t[k]) wrong++; st[c.vote.status[k]]++; }
  console.log(n,'rows',S.sec[n].rows.length,'fills',S.sec[n].fills,'ok',c.dec.ok,'delta',c.dec.delta,'inv',c.dec.invalid.length,'wrongnibs',wrong,'status',st.join(','), S.sectorState(n)); }
const n = +process.argv[3];
const t=D.encodeData(L.truth[n]);
for (let i=0;i<S.sec[n].rows.length;i++){ const r=S.rowNibs(n,i); let w=0; for(let k=0;k<343;k++) if(r[k]!==t[k]) w++; console.log('row',i,'wrong',w,'slip',D.slipPoint(r,t)); }
for (let i=0;i<S.sec[n].rows.length;i++){ const m=S.autoAlign(n,i); console.log('align',i,m);}
for (let i=0;i<S.sec[n].rows.length;i++){ const r=S.rowNibs(n,i); let w=0; for(let k=0;k<343;k++) if(r[k]!==t[k]) w++; console.log('row',i,'wrong',w);}
const c=S.consensus(n); console.log(c.dec.ok, c.dec.delta);
