'use strict';
const fs=require('fs'),assert=require('node:assert/strict');
const test=require('node:test');
const vm=require('node:vm');
const proteins=eval(fs.readFileSync('docs/ensemble.js','utf8')+'proteins');
let ensemble;
const {nextResidue,arrangeBar,score,harmonies,scales}=eval(fs.readFileSync('docs/synth.js','utf8')+';({nextResidue,arrangeBar,score,harmonies,scales})');
test('Request media playback before creating the audio context, where supported',()=>{
  const calls=[];
  class Context {constructor(){calls.push('open')}}
  const navigator={audioSession:{set type(value){calls.push(value)}}};
  const open=vm.runInNewContext(fs.readFileSync('docs/synth.js','utf8')+';openAudioContext',
    {navigator,window:{AudioContext:Context}});
  assert(open() instanceof Context);
  assert.deepEqual(calls,['playback','open']);
  navigator.audioSession=Object.freeze({type:'auto'});
  assert(open() instanceof Context);
  delete navigator.audioSession;
  assert(open() instanceof Context);
});
test('Only report successful playback if the audio context is running',async()=>{
  const resume=vm.runInNewContext(fs.readFileSync('docs/synth.js','utf8')+';resumeAudio',
    {setTimeout:fn=>setTimeout(fn,5),clearTimeout});
  assert(await resume({state:'running'}));
  assert(await resume({state:'interrupted',resume(){this.state='running'}}));
  assert.equal(await resume({state:'suspended',resume(){return Promise.reject(new Error('blocked'))}}),false);
  assert.equal(await resume({state:'interrupted',resume(){}}),false);
  assert.equal(await resume({state:'suspended',resume(){return new Promise(()=>{})}}),false);
});
for(const [i,bank] of harmonies.entries()){
 const [root,...steps]=scales[i];
 for(const [name,...midi] of bank)for(const note of midi)assert(steps.includes((note-root+36)%12),name);
}
for(ensemble of proteins){
 const rhythms=new Set(),paths=new Set();
 for(const f of ensemble.frames){
   const pts=ensemble.ca.map(i=>f[i]),used=new Set(),s=score(f,0);
   let last=-1;
   for(let j=0;j<pts.length;j++){
     assert.equal(nextResidue(pts,used,last,false),j);
     last=nextResidue(pts,used,last,true);
     assert.ok(last>=0&&last<pts.length&&!used.has(last));
     used.add(last);
     for(const n of [0,2,3,4,8]){
       const {pattern}=arrangeBar(0,s.notes[last],s.span,pts.length,null,n);
       if(n)assert.deepEqual(pattern,Array(n).fill(n));else rhythms.add(pattern[0]);
     }
   }
   paths.add([...used].join(','));
 }
 if(ensemble.frames.length>1)assert(paths.size>1);
 console.log(ensemble.name,'rhythms',...rhythms,'paths',paths.size,'frames',ensemble.frames.length);
}
// Even a motionless or fully stretched chain should produce rhythmic contrast.
for(const span of [0,7,15,24,150]){
  const bars=[];
  let bar=null;
  for(let i=0;i<8;i++){
    const previous=bar;
    bar=arrangeBar(0,{midi:62,radius:4},span,10,previous,0);
    const p=bar.pattern;
    assert.equal(p.reduce((ticks,n)=>ticks+24/n,0),24);
    assert.notEqual(bar.chord,previous?.chord);
    if(i%4===1)assert.notEqual(p[0],previous.pattern[0]);
    if(i%4===2)assert.deepEqual(p,bars[i-2]);
    if(i%4===3){
      const change=p.findIndex(n=>n!==p[0]);
      assert.equal(change/p[0],.5);
    }else assert.equal(new Set(p).size,1);
    bars.push(p);
  }
  assert.deepEqual(new Set(bars.flat()),new Set([2,3,4,8]));
  console.log('Span',span,bars.map(p=>[...new Set(p)].join('+')).join(' | '));
}
