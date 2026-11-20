const CF=require('../anatomy.js');
const a=CF.buildAnatomy(1);const res=[];
for(let ang=0;ang<360;ang+=15)for(const e of [6,15]){const b=CF.bevBand(a,'ptv',ang);
 const ev=CF.evaluate(a,{beams:[{angle:ang,energy:e,segs:[{a:b[0]-0.5,b:b[1]+0.5,w:1}]}]});
 res.push([ang,e,ev.results.map(r=>r.value.toFixed(2)).join('/')+(ev.allPass?' PASS':'')]);}
for(const r of res)console.log(r.join(' '));
