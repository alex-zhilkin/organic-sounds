'use strict';
const fs=require('node:fs'),test=require('node:test'),assert=require('node:assert/strict');
const {createLooper,ticksPerBar}=eval(fs.readFileSync('docs/looper.js','utf8')+';({createLooper,ticksPerBar})');

test('Arming early captures the first four bars and can be cancelled',()=>{
  const loop=createLooper();
  loop.arm(0);
  assert.deepEqual(loop.status(36),{mode:'capture',progress:.375});
  loop.cancel();
  assert.equal(loop.status(96).mode,'off');
  loop.arm(48);
  assert.equal(loop.status(95.9).mode,'capture');
  assert.deepEqual(loop.status(96),{mode:'repeat',progress:0});
  assert.equal(loop.status(168).progress,.75);
});

test('A late tap loops the last four full bars with mixed divisions and no drift',()=>{
  const loop=createLooper(),take=[];
  const bars=[[2,2],[4,4,4,4],[8,8,8,8,8,8,8,8],[3,3,3],[2,4,4],[8,8,8,8,2]];
  let tick=0;
  for(const [bar,pattern] of bars.entries()){
    for(const division of pattern){
      const event={bar,division,melody:tick,chord:bar%3};
      loop.remember(tick,event);
      if(bar>=2)take.push(event);
      if(bar===5&&tick===126)loop.arm(tick);
      tick+=ticksPerBar/division;
    }
  }
  assert.equal(tick,144);
  assert.equal(loop.replay(143),undefined);
  for(let pass=0;pass<100;pass++){
    for(const event of take){
      const playback=loop.replay(tick);
      assert.equal(playback,event);
      tick+=ticksPerBar/playback.division;
    }
    assert.equal(loop.status(tick).progress,0);
  }
  loop.clear();
  assert.equal(loop.armed,false);
  loop.arm(0);
  assert.equal(loop.replay(96),undefined);
});

test('Live poses wrap smoothly and do not mutate the simulation',()=>{
  const loop=createLooper(),frame=[[0,1,2],[3,4,5],[6,7,8]],ca=[0,2];
  for(let tick=0;tick<120;tick++){
    if(tick===111)loop.arm(114);
    frame[0][0]=tick;
    loop.sample(tick,frame,ca);
  }
  const at=tick=>loop.motion(tick,frame,ca);
  assert.equal(at(119),null);
  assert.equal(at(120)[0][0],119);
  assert.equal(at(124.5)[0][0],28.5);
  assert.deepEqual(at(125),at(221));
  assert.deepEqual(at(215.999),at(216));
  assert.deepEqual(frame,[[119,1,2],[3,4,5],[6,7,8]]);
  loop.clear();
  assert.equal(at(217),null);
});

test('Reference playback interpolates across the final model and handles a single structure',()=>{
  const loop=createLooper(),frames=[[[1,0,0]],[[2,0,0]],[[3,0,0]]];
  loop.arm(0);
  loop.sample(4,null,null,2.75);
  loop.sample(6,null,null,.25);
  assert.deepEqual(loop.motion(101,null,null,frames),frames[0]);
  assert.deepEqual(loop.motion(102,null,null,frames),loop.motion(198,null,null,frames));
  assert.deepEqual(loop.motion(103,null,null,frames.slice(0,1)),frames[0]);
});
