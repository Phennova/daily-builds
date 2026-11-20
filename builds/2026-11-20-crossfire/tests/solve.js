const CF=require('../solver.js');
const id=+process.argv[2]||1, seeds=+process.argv[3]||3, iters=+process.argv[4]||2500;
const gate=process.argv[5]==='gate';
const a=CF.buildAnatomy(id);
for(let s=1;s<=seeds;s++){const t=Date.now();const o=CF.solveStaged(a,{seed:s,iters,gate:gate||undefined,maxBeams:7,refine:2});
 console.log('L'+id,'seed',s,o.ev.allPass?'PASS':'fail','cost',o.cost.toFixed(2),'beams',o.plan.beams.length,'segs',o.ev.nseg,'mu',o.ev.mu.toFixed(2),((Date.now()-t)/1000).toFixed(0)+'s');
 if(o.ev.allPass||s==seeds){for(const r of o.ev.results)console.log('   ',r.pass?'ok':'XX',r.text);console.log(JSON.stringify(o.plan));}}
