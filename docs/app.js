'use strict';
const $=id=>document.getElementById(id);
const limit=(v,lo=0,hi=100)=>Math.min(hi,Math.max(lo,v));
const icon=(id,name)=>$(id).querySelector('use').setAttribute('href','#'+name);
let ensemble=proteins[0];
let {frames,ca,residues}=ensemble;
const defaultMotion=20;
const params={Heat:35,Motion:defaultMotion,Tone:58,Decay:48,Delay:26,Reverb:38};
const heat=()=>.08+params.Heat*.0392;
const speed=()=>Math.round(.72*params.Motion**2);
let pulling=false,dirty=true;
const invalidate=()=>dirty=true;
new ResizeObserver(invalidate).observe($('model'));
const scene=makeScene($('model'));
let frame=frames[0],bpm=88,synth,running=false,start=0,elapsed=0,next=0;
const newPhrase=()=>({visited:new Set(),previous:-1,beat:0,bar:null});
let phrase=newPhrase(),padRestart=true,lastPad=48;
let upcoming=null,flash=-1,flashTime=-10000,lastVolume=64;
const looper=createLooper();
let nextTick=0,pausedTick=0,replayFrame=null;
const barSeconds=()=>240/bpm;
function playhead(now){
  if(!running)return pausedTick;
  return Math.max(0,nextTick-Math.max(0,next-now)*ticksPerBar/barSeconds());
}
let position=0,worker,busy=false,ready=false,pendingReset=false,simStep=0,carry=0,target=null;
let rotation=!matchMedia('(prefers-reduced-motion: reduce)').matches,drag=null;
const live=()=>$('mode').selectedIndex===0;
const music=()=>score(replayFrame||frame,$('scale').selectedIndex);
const settings=()=>synth?.settings(params,bpm,+$('volume').value/100);
function warn(msg){
  $('error').textContent=msg;$('error').hidden=false;
  setTimeout(()=>$('error').hidden=true,6500);
}
function fallback(){
  worker?.terminate();worker=null;ready=busy=false;
  if(live()){
    $('mode').selectedIndex=1;resetShape();restartPhrase();
    warn('LAMMPS could not start. Showing the deposited structure instead.');
  }
}
function loadEngine(){
  try{
    const proc=worker=new Worker('simulation.mjs',{type:'module'});
    busy=true;
    proc.onmessage=({data})=>{
      if(proc!==worker)return;
      if(data.error){console.warn(data.error);fallback();return}
      busy=false;ready=true;invalidate();
      if(pendingReset){send(-1);return}
      if(!live())return;
      document.querySelector('.engine').classList.add('ready');
      simStep=data.step;
      target=data.coords;
    };
    proc.onerror=fallback;
    proc.postMessage({points:ca.map(i=>frames[0][i]),temp:heat(),pull:pulling});
  }catch(e){fallback()}
}
function send(n){
  if(!worker||busy)return;
  pendingReset=false;busy=true;
  worker.postMessage({n,temp:heat(),pull:pulling});
}
function pull(state){
  pulling=state;
  $('unfold').setAttribute('aria-pressed',String(state));
  $('unfold').querySelector('span').textContent=state?'Release':'Unfold';
  if(state){spin(false);scene.home()}
  invalidate();
}
function resetShape(){
  pull(false);
  target=null;position=carry=simStep=0;frame=frames[0];
  $('stage').classList.toggle('live',live());
  $('sulfur').hidden=!ensemble.atoms.some(a=>a[0]==='S');
  document.querySelector('.controls').classList.toggle('nmr',!live());
  document.querySelector('.controls').classList.toggle('fixed',!live()&&frames.length===1);
  scene.resetGeometry();
  updateView();
  document.querySelector('.engine').classList.toggle('ready',live()&&ready);
  if(!live())return;
  if(!worker)loadEngine();
  else if(busy)pendingReset=true;
  else send(-1);
}
function updateMotion(dt,tick){
  if(!running||synth.ctx.state!=='running')return;
  // Park the worker at the end of the take. Keep using the normal camera,
  // picking and synth paths so the listener can still play the replay.
  replayFrame=looper.motion(tick,frame,ca,frames);
  if(replayFrame)return;
  if(params.Motion)advanceMotion(dt);
  if(tick>0)looper.sample(tick,frame,ca,live()?undefined:position);
}
function advanceMotion(dt){
  if(live()){
    if(!ready)return;
    carry=Math.min(180,carry+dt*speed());
    if(carry>=1&&!busy){
      send(Math.floor(carry));carry%=1;
    }
    if(target){
      const f=1-Math.exp(-dt*16);
      if(frame===frames[0])frame=frames[0].slice();
      ca.forEach((atom,i)=>frame[atom]=frame[atom].map((v,k)=>v+f*(target[3*i+k]-v)));
    }
  }else if(frames.length>1){
    position=(position+dt*params.Motion*.011)%frames.length;
    frame=referenceFrame(frames,position);
  }
}
$('mode').onchange=()=>{resetShape();restartPhrase()};
function updateView(){
  const atoms=['sticks','space'].includes($('view').value);
  $('stage').classList.toggle('atom-view',atoms);
  $('overlayNote').hidden=!atoms||!live();
  $('tip').hidden=true;
  invalidate();
  $('stage').ariaLabel=ensemble.name+' viewer';
  $('model').ariaLabel=ensemble.name+'. Drag or use arrow keys to rotate. Click '+(atoms?'an atom':'the chain')+' to play its residue.';
}
function volume(){
  const val=+$('volume').value;
  $('volume').style.setProperty('--vol',val+'%');
  if(val)lastVolume=val;
  $('mute').ariaLabel=$('mute').title=val?'Mute':'Unmute';
  icon('mute',val?'speaker':'silent');settings();
}
$('mute').onclick=()=>{$('volume').value=+$('volume').value?0:lastVolume;volume()};
$('volume').oninput=volume;
function tempo(n){
  if(running&&!upcoming)next=synth.ctx.currentTime+Math.max(.01,(next-synth.ctx.currentTime)*bpm/limit(Math.round(n)||bpm,40,200));
  bpm=limit(Math.round(n)||bpm,40,200);
  $('bpm').value=bpm;settings();
}
$('minus').onclick=()=>tempo(bpm-1);$('plus').onclick=()=>tempo(bpm+1);
$('bpm').onchange=e=>tempo(+e.target.value);
$('bpm').onkeydown=e=>{if(e.key==='Enter')e.target.blur()};
function mixPad(){
  const amount=+$('padLevel').value;
  if(amount)lastPad=amount;
  $('padToggle').setAttribute('aria-pressed',String(amount>0));
  icon('padToggle',amount?'speaker':'silent');
  $('padLevel').style.setProperty('--value',amount+'%');
  $('padLevel').title='Pad volume '+amount+'%';
  synth?.padVolume(amount);
}
$('padLevel').oninput=mixPad;
$('padToggle').onclick=()=>{$('padLevel').value=+$('padLevel').value?0:lastPad;mixPad()};
mixPad();
function describeBar(bar,division){
  const label=division&&!+$('rhythm').value?'Flow · 1/'+division:'Flow';
  if($('rhythm').options[0].textContent!==label)$('rhythm').options[0].textContent=label;
  $('chord').textContent=(bar?.chord||harmonies[$('scale').selectedIndex][0])[0];
}
function restartPhrase(){
  looper.clear();replayFrame=null;nextTick=pausedTick=0;
  loopUI(0);invalidate();
  phrase=newPhrase();padRestart=true;upcoming=null;describeBar(null);
  synth?.silence();
  if(running){next=synth.ctx.currentTime+.025;schedule()}
}
$('order').onchange=$('scale').onchange=$('rhythm').onchange=restartPhrase;

const setters={};
for(const [name,initial] of Object.entries(params)){
  const param=document.createElement('label');param.className='param';
  param.innerHTML='<span>'+name+'</span><output></output><input type="range" min="0" max="100" aria-label="'+name+'">';
  document.querySelector('.controls').append(param);
  const slider=param.querySelector('input');
  function set(n){
    if(replayFrame&&(name==='Motion'||name==='Heat'))returnToLive();
    const value=params[name]=limit(Math.round(n));
    slider.value=value;slider.style.setProperty('--value',value+'%');
    const label=name==='Heat'?heat().toFixed(2)+' T*':value+'%';
    slider.setAttribute('aria-valuetext',name==='Heat'?heat().toFixed(2)+' reduced temperature':label);
    param.querySelector('output').textContent=label;
    if(name==='Motion')slider.title='Target '+speed().toLocaleString()+' steps per second in Live LAMMPS';
    slider.oninput=()=>set(+slider.value);
    settings();invalidate();
  }
  setters[name]=set;
  slider.ondblclick=()=>set(initial);
  set(initial);
}
resetShape();
$('unfold').onclick=async()=>{
  if(replayFrame)returnToLive();
  if(!pulling&&!params.Motion)setters.Motion(defaultMotion);
  pull(!pulling);
  if(!running)await toggle();
};
const audioHint='Audio paused. Tap Play to retry. If still silent, check media volume and Silent Mode.';
async function unlock(){
  try{
    if(!synth||synth.ctx.state==='closed'){
      synth=createSynth();settings();mixPad();
      synth.ctx.onstatechange=restorePlayback;
    }
    if(await resumeAudio(synth.ctx)){
      if($('error').textContent===audioHint)$('error').hidden=true;
      return true;
    }
  }catch(e){console.warn('Audio startup failed',e)}
  warn(audioHint);
  return false;
}
// iPadOS can interrupt the output on app switches or screen lock. Only
// resume a previously playing instrument, never one the listener paused.
let restoring=false;
async function restorePlayback(){
  if(!running||document.hidden||restoring||synth.ctx.state==='running')return;
  restoring=true;
  const ctx=synth.ctx;
  const resumed=await resumeAudio(ctx);
  restoring=false;
  if(!resumed&&running&&!document.hidden&&ctx===synth.ctx&&ctx.state!=='running'){
    pausePlayback();warn(audioHint);
  }
}
document.addEventListener('visibilitychange',restorePlayback);
window.addEventListener('pageshow',restorePlayback);
function light(i){flash=i;flashTime=performance.now();invalidate()}
async function pluck(i){
  if(i<0||!await unlock())return;
  const {notes,span}=music();
  synth.trigger(notes[i],span,$('voice').selectedIndex,params);light(i);
}
function createPads(){
  $('pads').replaceChildren();
  return residues.map((name,i)=>{
    const pad=document.createElement('button');
    pad.innerHTML=name+'<small></small>';pad.title='Play '+name+' '+(i+1);
    pad.onclick=()=>pluck(i);$('pads').append(pad);return pad;
  });
}
let pads=createPads();
$('protein').onchange=()=>{
  worker?.terminate();worker=null;busy=ready=pendingReset=false;
  ensemble=proteins[$('protein').selectedIndex];
  ({frames,ca,residues}=ensemble);
  scene.changeProtein();
  $('mode').options[1].textContent=frames.length===1?'PDB structure':'NMR ensemble';
  pads=createPads();
  $('reset').click();
};
function compose(){
  const {notes,span}=music();
  const {visited,previous,beat}=phrase;
  const i=nextResidue(ca.map(j=>frame[j]),visited,previous,$('order').value==='Spatial');
  const bar=beat===0?arrangeBar($('scale').selectedIndex,notes[i],span,ca.length,phrase.bar,+$('rhythm').value):phrase.bar;
  const division=bar.pattern[beat];
  const strength=beat===0 ? 1.06 : division!==bar.pattern[beat-1] ? .98 : beat%2 ? .79 : .94;
  return {i,note:notes[i],span,bar,beat,division,strength};
}
// Advance the score only when the scheduled note actually sounds. A pause
// during the lookahead window can then discard it without skipping a beat.
function commitNote(now){
  if(!upcoming||now<next)return;
  const {event,repeating}=upcoming;
  const {i,bar,beat,division}=event;
  if(!repeating){
    looper.remember(nextTick,event);
    // The audio clock may advance even when animation frames are throttled.
    if(beat===0)looper.sample(nextTick,frame,ca,live()?undefined:position);
    const {visited}=phrase;
    const complete=visited.size+1===ca.length;
    phrase={visited:complete?new Set():visited.add(i),previous:complete?-1:i,beat:(beat+1)%bar.pattern.length,bar};
  }
  light(i);describeBar(bar,division);
  nextTick+=ticksPerBar/division;
  next+=barSeconds()/division;
  upcoming=null;
}
function schedule(){
  if(!running||synth.ctx.state!=='running')return;
  const now=synth.ctx.currentTime;
  commitNote(now);
  // At 200 BPM even an eighth note lasts 150 ms, longer than our lookahead.
  if(upcoming||next>=now+.09)return;
  if(next<now-.06)next=now+.01;
  const recorded=looper.replay(nextTick);
  const event=recorded||compose();
  if(event.beat===0||padRestart){
    synth.playChord(event.bar.chord,next,barSeconds());padRestart=false;
  }
  synth.trigger(event.note,event.span,$('voice').selectedIndex,params,next,event.strength);
  upcoming={event,repeating:!!recorded};
}
setInterval(schedule,24);
function loopUI(tick){
  const button=$('loop');
  const {mode,progress}=looper.status(tick);
  if(button.dataset.mode!==mode){
    button.dataset.mode=mode;
    button.setAttribute('aria-pressed',String(looper.armed));
    $('loopLabel').textContent={off:'Loop 4 bars',capture:'Capturing',repeat:'Looping'}[mode];
    button.title={off:'Repeat the latest four bars (L)',capture:'Cancel capture (L)',repeat:'Return to live music (L)'}[mode];
  }
  if(looper.armed)button.style.setProperty('--progress',(progress*100).toFixed(2)+'%');
}
function returnToLive(){
  if(upcoming?.repeating||looper.status(playhead(synth?.ctx.currentTime||0)).mode==='repeat'){
    // Let the sounding phrase ring out and resume composition at its next
    // note. Preserve the simulation, the residue order and the beat spacing.
    if(upcoming){
      next+=barSeconds()/upcoming.event.division;
      upcoming=null;
    }
    looper.clear();replayFrame=null;nextTick=pausedTick=0;
    invalidate();
  }else looper.cancel();
  loopUI(0);
}
async function toggleLoop(){
  if(looper.armed)return returnToLive();
  looper.arm(nextTick+(upcoming?1:0));
  loopUI(playhead(synth?.ctx.currentTime||0));
  if(!running){
    await toggle();
    if(!running)returnToLive();
  }
}
$('loop').onclick=toggleLoop;
loopUI(0);
function playUI(){
  for(const id of ['play','stagePlay']){
    icon(id,running?'pauseIcon':'playIcon');
    $(id).ariaLabel=running?'Pause':'Play';
  }
  $('play').querySelector('span').textContent=running?'Pause':'Play';
}
function pausePlayback(){
  const now=synth.ctx.currentTime;
  commitNote(now);pausedTick=playhead(now);
  running=false;elapsed+=now-start;
  upcoming=null;padRestart=true;synth.silence();
  playUI();
}
async function toggle(){
  if(running)return pausePlayback();
  if(!await unlock()||running)return;
  start=synth.ctx.currentTime;
  next=start+.02+(nextTick-pausedTick)*barSeconds()/ticksPerBar;
  running=true;schedule();
  playUI();
}
$('play').onclick=$('stagePlay').onclick=toggle;
$('reset').onclick=()=>{
  elapsed=0;flash=-1;scene.home();resetShape();
  if(running)start=synth.ctx.currentTime;
  restartPhrase();
};
$('how').onclick=()=>$('guide').showModal();
$('closeGuide').onclick=()=>$('guide').close();
$('guide').onclick=e=>{if(e.target===$('guide')&&e.clientX<$('guide').getBoundingClientRect().left)$('guide').close()};
function spin(state){rotation=state;$('spin').setAttribute('aria-checked',String(state))}
spin(rotation);$('spin').onclick=()=>spin(!rotation);
$('view').onchange=updateView;
$('full').onclick=()=>{
  const big=$('stage').classList.toggle('expanded');
  if(big)$('stageControls').append($('loop'));
  else $('timer').before($('loop'));
  icon('full',big?'close':'expand');
  $('full').ariaLabel=$('full').title=big?'Close expanded viewer':'Expand viewer';
};
const model=$('model');
model.onpointerdown=e=>{
  model.setPointerCapture(e.pointerId);
  drag={x:e.clientX,y:e.clientY,travel:0};$('tip').hidden=true;
};
model.onpointermove=e=>{
  if(drag){
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    drag.travel+=Math.hypot(dx,dy);
    if(drag.travel>4){spin(false);scene.rotate(dx*.009,dy*.009);invalidate()}
    drag.x=e.clientX;drag.y=e.clientY;return;
  }
  const i=scene.pick(e.offsetX,e.offsetY);
  $('tip').hidden=i===-1;
  model.style.cursor=i>=0?'pointer':'grab';
  if(i>=0){
    $('tip').textContent=residues[i]+' '+(i+1)+' · '+music().notes[i].name;
    $('tip').style.left=Math.min(e.offsetX+12,model.clientWidth-110)+'px';
    $('tip').style.top=(e.offsetY-37)+'px';
  }
};
model.onpointerup=e=>{if(drag&&drag.travel<=4)pluck(scene.pick(e.offsetX,e.offsetY));drag=null};
model.onlostpointercapture=()=>drag=null;
model.onpointerleave=()=>$('tip').hidden=true;
model.onkeydown=e=>{
  if(e.key.startsWith('Arrow')){
    e.preventDefault();spin(false);invalidate();
    scene.rotate(({ArrowLeft:-1,ArrowRight:1}[e.key]||0)*.14,({ArrowUp:-1,ArrowDown:1}[e.key]||0)*.14);
  }
};
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&$('stage').classList.contains('expanded'))$('full').click();
  if($('guide').open||e.repeat||e.ctrlKey||e.metaKey||e.altKey||e.target.matches('select,input'))return;
  if(e.code==='Space'&&!e.target.matches('button')){e.preventDefault();toggle()}
  if(e.key.toLowerCase()==='l')toggleLoop();
  if(/^\d$/.test(e.key))pluck((Number(e.key)+9)%10);
});
let last=performance.now(),lastRead=-100;
function render(t){
  requestAnimationFrame(render);
  const dt=Math.min(.08,(t-last)/1000);
  if(dt<.014||(!running&&!dirty&&t-flashTime>1800&&t-last<500))return;
  dirty=false;
  last=t;
  const now=synth?.ctx.currentTime||0;
  commitNote(now);
  const tick=playhead(now);
  const seconds=Math.floor(elapsed+(running?now-start:0));
  const ts=[Math.floor(seconds/60),seconds%60].map(x=>String(x).padStart(2,'0')).join(':');
  if($('timer').textContent!==ts)$('timer').textContent=ts;
  if(rotation&&running)scene.rotate(dt*.072,0);
  updateMotion(dt,tick);
  const power=Math.exp(-Math.max(0,t-flashTime)/210);
  scene.draw(replayFrame||frame,$('view').value,flash,power,live(),dt);
  if(t-lastRead>75){
    lastRead=t;
    if(looper.armed)loopUI(tick);
    const {notes,span}=music();
    pads.forEach((p,i)=>{
      if(p.lastChild.textContent!==notes[i].name)p.lastChild.textContent=notes[i].name;
      p.classList.toggle('active',i===flash&&power>.25);
    });
    $('distance').textContent=span.toFixed(1);
    $('spanMeter').style.setProperty('--length',Math.min(100,span/(3.8*(ca.length-1))*100)+'%');
    $('measure').textContent=replayFrame?'Loop · Bar '+(1+Math.floor(4*looper.status(tick).progress))+' of 4':
      live()?(ready?ca.length+' beads · Step '+simStep.toLocaleString():'Loading LAMMPS…'):ensemble.id+' · '+(Math.floor(position)+1)+'/'+frames.length+' · '+span.toFixed(2)+' Å';
  }
}
requestAnimationFrame(render);
