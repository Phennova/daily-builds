const CF=require('../solver.js');const a=CF.buildAnatomy(4);
const plan={beams:[0,72,144,216,288].map(x=>({angle:x,energy:6,segs:[{a:-3,b:3,w:1}]}))};
CF.evaluate(a,plan);
let t=process.hrtime.bigint();for(let i=0;i<20;i++)CF.rawDose(a,plan);console.log('raw',Number(process.hrtime.bigint()-t)/20e6,'ms');
t=process.hrtime.bigint();for(let i=0;i<20;i++)CF.evaluate(a,plan);console.log('eval',Number(process.hrtime.bigint()-t)/20e6,'ms');
