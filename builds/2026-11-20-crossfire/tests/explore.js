const CF=require('../anatomy.js');
for(const e of [6,15]){const p=CF.ENERGY[e];console.log(e,'dmax',p.dmax.toFixed(2),'pdd10',CF.pdd(e,10).toFixed(3),'pdd0',CF.pdd(e,0).toFixed(2),'pdd20',CF.pdd(e,20).toFixed(3));}
function show(id,plan,label){const a=CF.buildAnatomy(id);const t=Date.now();const ev=CF.evaluate(a,plan);console.log(id,label,Date.now()-t+'ms',ev.allPass?'PASS':'fail');for(const r of ev.results)console.log('   ',r.pass?'ok ':'XX ',r.text);}
const seg=(a,b,w=1)=>({a,b,w});
show(1,{beams:[{angle:340,energy:6,segs:[seg(-2.4,2.4)]}]},'single');
show(2,{beams:[{angle:0,energy:6,segs:[seg(-4,4)]}]},'single');
show(2,{beams:[{angle:0,energy:15,segs:[seg(-4,4)]},{angle:180,energy:15,segs:[seg(-4,4)]}]},'opposed15');
show(2,{beams:[{angle:0,energy:6,segs:[seg(-4,4)]},{angle:180,energy:6,segs:[seg(-4,4)]}]},'opposed6');
show(3,{beams:[0,90,180,270].map(a=>({angle:a,energy:15,segs:[seg(-3.5,3.5)]}))},'box');
