const CF=require('../solver.js');const a=CF.buildAnatomy(4);
for(let s=1;s<=3;s++){const o=CF.solveStaged(a,{seed:s,iters:3000,maxBeams:7,maxSegs:1,refine:2,stopEarly:true});
console.log('nosplit seed',s,o.ev.allPass?'PASS':'fail',o.cost.toFixed(2),o.ev.results.filter(r=>!r.pass).map(r=>r.text).join(' | '));}
