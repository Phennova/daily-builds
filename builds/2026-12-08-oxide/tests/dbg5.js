const D = require('../disk.js'); global.Disk = D;
global.HiRes = require('../hires.js'); global.Content = require('../content.js');
const { Session } = require('../core.js');
const L = require('../levels.js').build()[2];
const S = new Session(L, 1);
for (let i=0;i<6;i++) S.read(0);
const n=0; const t=D.encodeData(L.truth[n]);
function w(r){let c=0;for(let k=0;k<343;k++) if(r[k]!==t[k]) c++;return c;}
console.log('before', S.sec[n].rows.map((_,i)=>w(S.rowNibs(n,i))).join(','));
const others=[0,1,2,4,5].map(i=>S.rowNibs(n,i));
const v=D.vote(others); let bad=0; for(let k=0;k<343;k++) if(v.value[k]!==t[k]) bad++; console.log('vote of others wrong', bad);
console.log('edits row3', S.autoAlign(n,3), JSON.stringify(S.sec[n].rows[3].edits));
console.log('after row3', w(S.rowNibs(n,3)));
