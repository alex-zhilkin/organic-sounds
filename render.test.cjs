'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const source=name=>fs.readFileSync('docs/'+name+'.js','utf8');
const proteins=eval(source('ensemble')+';proteins');
const geometry=eval(source('geometry')+';geometry');
const devicePixelRatio=1;
let ensemble,output;
// Capture the inputs to the GPU, without requiring a browser for this test.
function gpuRenderer(){
  function capture(data,tex,scale,bounds,mesh){output={data,tex,scale,bounds,mesh}}
  capture.limit=4096;
  return capture;
}
const makeScene=eval(source('scene')+';makeScene');
const canvas={clientWidth:1024,clientHeight:480};
let scene;
for(ensemble of proteins){
  const {name,atoms,ca,bonds,frames}=ensemble;
  const original=JSON.stringify(frames);
  const start=frames[0];
  const art=geometry.illustrator(ensemble);
  art.follow(start);
  art.overlay(start).forEach((p,i)=>p.forEach((v,k)=>assert(Math.abs(v-start[i][k])<1e-8)));
  assert.equal(new Set(bonds.flat()).size,atoms.length,'All atoms have drawing edges');
  if(!scene)scene=makeScene(canvas);
  else scene.changeProtein();
  const moved=start.slice();
  ca.forEach((i,j)=>moved[i]=[j*3.8,Math.sin(j),Math.cos(j)]);
  for(const live of [false,true]){
    const points=live?moved:frames.at(-1);
    const before=JSON.stringify(points);
    scene.resetGeometry();
    scene.rotate(.25,.12);
    for(const view of ['beads','ribbon','sticks','space','backbone']){
      scene.draw(points,view,1,.9,live,1/60);
      const {data,tex,scale,bounds,mesh}=output;
      assert(scale>0&&Number.isFinite(scale));
      assert(bounds.every(Number.isFinite)&&tex.every(Number.isFinite));
      if(view==='ribbon'){
        assert(mesh.vertices.every(Number.isFinite));
        assert(mesh.indices.every(i=>i<mesh.vertices.length/9));
        assert.equal(mesh.samples.length,mesh.segments*(ca.length-1)+1);
      }else{
        const expected={beads:2*ca.length-1,backbone:2*ca.length-1,sticks:atoms.length+bonds.length,space:atoms.length};
        assert.equal(data.length,expected[view]);
        assert(data.every(row=>row.length===18&&row.every(Number.isFinite)));
      }
      const [x,y]=mesh?mesh.samples[mesh.segments]:data[0];
      const picked=scene.pick(canvas.width/2+x*scale,canvas.height/2-y*scale);
      assert(picked>=0&&picked<ca.length);
      assert.equal(scene.pick(0,0),-1);
      assert.equal(JSON.stringify(points),before,'Rendering must not modify musical inputs');
    }
  }
  assert.equal(JSON.stringify(frames),original);
  console.log(name,'passed all five views for live and reference motion');
}
