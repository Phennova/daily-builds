const D = require('../disk.js'); global.Disk = D;
global.HiRes = require('../hires.js'); global.Content = require('../content.js');
const { Session } = require('../core.js');
const L = require('../levels.js').build()[+process.argv[2]-1];
const S = new Session(L, +process.argv[3]||1);
const R=+process.argv[4]||6;
for (let t=0;t<S.nTracks;t++) for (let i=0;i<R;i++) S.read(t);
for (let n=0;n<S.nSectors;n++){ const t=D.encodeData(L.truth[n]==='weak'?L.sectors[n]:L.truth[n]);
  const st=S.sec[n]; for(let rr=0;rr<3;rr++) for(let i=0;i<st.rows.length;i++) S.autoAlign(n,i);
  const c=S.consensus(n); let wrong=0; for(let k=0;k<343;k++) if(c.nibs[k]!==t[k]) wrong++;
  const rw=st.rows.map((_,i)=>{const r=S.rowNibs(n,i);let w=0;for(let k=0;k<343;k++) if(r[k]!==t[k]) w++;return w;});
  if(!c.dec.ok) console.log(n,'rows',st.rows.length,'fills',st.fills,'wrong',wrong,'delta',c.dec.delta,'inv',c.dec.invalid.length,'rowwrong',rw.join(',')); }
