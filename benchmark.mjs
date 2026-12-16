import {readFileSync} from 'node:fs';
import {createInstrument} from './docs/motion.mjs';
import assert from 'node:assert/strict';
const proteins=eval(readFileSync('docs/ensemble.js','utf8')+'proteins');
const distance=(p,i,j)=>Math.hypot(...[0,1,2].map(k=>p[3*i+k]-p[3*j+k]));
for(const {name,frames,ca} of proteins){
 const points=ca.map(i=>frames[0][i]),n=ca.length;
 const t0=performance.now(), inst=await createInstrument(points);
 console.log(name,'Startup ms',performance.now()-t0);
 const ref=Float32Array.from(points.flat());
 for(const temp of [.08,1.45,4]){
  assert.deepEqual(inst.sample(-1,temp,false).coords,ref);
  let step=0;
  for(const [pull,batches] of [[false,150],[true,200],[false,150]]){
    const spans=[],timings=[];
    let longest=0;
    for(let i=0;i<batches;i++){
      const t=performance.now();
      const frame=inst.sample(120,temp,pull);
      timings.push(performance.now()-t);
      assert.equal(frame.step,step+=120);
      for(let b=1;b<n;b++)longest=Math.max(longest,distance(frame.coords,b-1,b));
      spans.push(distance(frame.coords,0,n-1));
    }
    const avg=arr=>+(arr.reduce((s,v)=>s+v,0)/arr.length).toFixed(2);
    console.log(temp,pull?'pull':'free',step,'span',avg(spans.slice(-80)),'max bond',longest.toFixed(2),'ms/120',avg(timings));
    assert.ok(longest<5.2);
    if(pull)assert.ok(avg(spans.slice(-80))>2.3*(n-1));
  }
 }
 for(const chunk of [5,30,120]){
   const start=performance.now();
   for(let i=0;i<250;i++)inst.sample(chunk,1.45,false);
   console.log(name,chunk,'steps + read:',((performance.now()-start)/250).toFixed(3),'ms');
 }
 inst.close();
}
