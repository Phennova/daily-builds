// offline: solve each level and store reference plans in pars.js
const CF=require('../solver.js'), fs=require('fs');
const id=+process.argv[2], gate=process.argv[3]==='gate', iters=+process.argv[4]||6000, seedMax=+process.argv[5]||3;
const a=CF.buildAnatomy(id);
let best=null;
for(let s=1;s<=seedMax;s++){const o=CF.solveStaged(a,{seed:s,iters,gate:gate||undefined,maxBeams:6,refine:2,stopEarly:true});
 console.error('L'+id,gate?'gate':'',s,o.ev.allPass?'PASS':'fail',o.cost.toFixed(2));
 if(!best||o.cost<best.cost)best=o; if(o.ev.allPass&&o.cost<0.6)break;}
best.plan.gate=gate;{const ev=CF.evaluate(a,best.plan);for(const b of best.plan.beams)for(const g of b.segs)g.w=+(g.w*ev.norm).toFixed(3);}
fs.writeFileSync(__dirname+'/par_'+id+(gate?'g':'')+'.json',JSON.stringify({pass:best.ev.allPass,plan:best.plan,mu:best.ev.mu,nseg:best.ev.nseg,results:best.ev.results.map(r=>r.text)}));
