// One bar has 24 ticks so halves, triplets, quarters and eighths all land
// on integer ticks. Audio and motion share the same musical clock.
const ticksPerBar=24;
function referenceFrame(frames,index){
  if(frames.length===1)return frames[0];
  const i=Math.floor(index)%frames.length,t=index%1,f=t*t*(3-2*t);
  return frames[i].map((p,j)=>p.map((v,k)=>v+(frames[(i+1)%frames.length][j][k]-v)*f));
}

function createLooper(){
  const length=4*ticksPerBar;
  const notes=new Array(length);
  const poses=[];
  let boundary=Infinity;

  function clear(){
    boundary=Infinity;
    notes.fill(undefined);
    poses.length=0;
  }
  function arm(nextTick){
    // Finish the current bar, including any note already sent to Web Audio.
    boundary=Math.max(length,Math.ceil(nextTick/ticksPerBar)*ticksPerBar);
  }
  function status(tick){
    if(boundary===Infinity)return {mode:'off',progress:0};
    if(tick<boundary)return {mode:'capture',progress:Math.max(0,1+(tick-boundary)/length)};
    return {mode:'repeat',progress:((tick-boundary)%length)/length};
  }
  function remember(tick,note){
    if(tick<boundary)notes[tick%length]=note;
  }
  function replay(tick){
    if(tick>=boundary)return notes[tick%length];
  }

  // The live simulation changes only alpha carbons. For a reference ensemble
  // its fractional model index alone reproduces all the atom coordinates.
  function sample(tick,frame,ca,position){
    if(tick>=boundary)return;
    const last=poses[poses.length-1];
    if(last&&tick-last.tick<.2)return;
    let xyz;
    if(position===undefined){
      xyz=new Float32Array(ca.length*3);
      ca.forEach((atom,i)=>xyz.set(frame[atom],3*i));
    }
    poses.push({tick,xyz,position});
    while(poses.length>1&&poses[1].tick<tick-length)poses.shift();
  }
  function motion(tick,frame,ca,frames){
    if(tick<boundary||!poses.length)return null;
    const phase=(tick-boundary)%length;
    const time=boundary-length+phase;
    // At each downbeat that starts the loop, ease out of the final pose
    // over one eighth note. This also covers the first transition from live.
    const t=Math.min(1,phase/(ticksPerBar/8));
    const weight=t*t*(3-2*t);
    const last=poses[poses.length-1];
    let low=0,high=poses.length-1;
    while(low<high){
      const mid=(low+high)>>1;
      if(poses[mid].tick<time)low=mid+1;
      else high=mid;
    }
    const a=poses[Math.max(0,low-1)],b=poses[low];
    const f=a===b?0:Math.min(1,(time-a.tick)/(b.tick-a.tick));
    if(a.xyz){
      const result=frame.slice();
      ca.forEach((atom,i)=>{
        result[atom]=[0,0,0];
        for(let k=0;k<3;k++){
          const j=3*i+k;
          const v=a.xyz[j]+(b.xyz[j]-a.xyz[j])*f;
          result[atom][k]=last.xyz[j]+(v-last.xyz[j])*weight;
        }
      });
      return result;
    }
    const delta=(b.position-a.position+frames.length)%frames.length;
    const points=referenceFrame(frames,a.position+delta*f);
    if(weight===1||frames.length===1)return points;
    const origin=referenceFrame(frames,last.position);
    return points.map((p,i)=>p.map((v,k)=>origin[i][k]+(v-origin[i][k])*weight));
  }
  return {arm,clear,remember,replay,sample,motion,status,
    get armed(){return boundary!==Infinity},
    cancel(){boundary=Infinity}
  };
}
