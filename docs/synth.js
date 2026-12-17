const scales=[
  [50,0,2,3,5,7,8,10],[48,0,2,4,5,7,9,11],[45,0,2,3,5,7,8,10],
  [43,0,2,4,7,9],[52,0,2,3,5,7,9,10]
];
const noteNames='C C♯ D D♯ E F F♯ G G♯ A A♯ B'.split(' ');
function score(frame,scale){
  const [root,...intervals]=scales[scale],keys=ensemble.ca.map(i=>frame[i]);
  const center=[0,1,2].map(k=>keys.reduce((s,p)=>s+p[k]/keys.length,0));
  const size=Math.sqrt(keys.length/10);
  const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
  const notes=keys.map(p=>{
    const d=dist(p,center)/size;
    const degree=Math.max(0,Math.min(18,Math.round((Math.min(d,7)-1.95+Math.log1p(Math.max(0,d-7))*1.15)*intervals.length/3.35)));
    const midi=root+intervals[degree%intervals.length]+12*Math.floor(degree/intervals.length);
    return {midi,radius:d,freq:440*2**((midi-69)/12),name:noteNames[midi%12]+(Math.floor(midi/12)-1),pan:Math.max(-.6,Math.min(.6,p[0]/12))};
  });
  return {notes,span:dist(keys[0],keys.at(-1))};
}

// Each loop visits every bead once. Favor short jumps across folds over
// immediate neighbors, which are always close because of their shared link.
function nextResidue(points,used,previous,spatial){
  if(!spatial)return used.size;
  if(previous<0)return 0;
  const [x,y,z]=points[previous];
  let best=Infinity,index=-1;
  points.forEach(([a,b,c],i)=>{
    if(used.has(i)||i===previous)return;
    const gap=Math.abs(i-previous);
    const cost=Math.hypot(a-x,b-y,c-z)+(gap===1?3.8:gap===2?1:0);
    if(cost<best){best=cost;index=i}
  });
  return index;
}

// Open voicings with the bass below the lead. Only scale notes are used.
const harmonies=[
  [['Dm9',38,53,57,60,64],['B♭maj7',34,53,57,62],['Fmaj7',41,52,57,60],['Cadd9',36,52,55,62]],
  [['Cmaj9',36,52,55,59,62],['Am7',33,52,55,60],['Fmaj7',41,52,57,60],['Gadd9',43,50,57,59]],
  [['Am9',33,48,52,55,59],['Fmaj7',41,52,57,60],['Cmaj7',36,52,55,59],['Gadd9',43,50,57,59]],
  [['Gadd9',43,50,57,59],['Em7',40,50,55,59],['G6',43,52,59,62],['Dsus4',38,50,55,57]],
  [['Em9',40,55,59,62,66],['Gmaj7',43,54,59,62],['Aadd9',33,52,59,61],['Dmaj7',38,54,57,61]]
];
// One entry per note, expressed as a fraction of a four-beat bar.
// Keep triplets intact and reserve half-bar changes for the turnaround.
function flowRhythm(space,previous){
  const number=(previous?.number??-1)+1;
  const part=number%4;
  const home=part===0?(space<7.8?8:space<14.2?4:2):previous.home;
  const triplet=Math.floor(number/4)%2===1;
  let division=home;
  if(part===1){
    // Answer the opening bar, then return to its pulse in bar three.
    division=triplet?3:home===4?(space<11?8:2):4;
  }
  let pattern=Array(division).fill(division);
  if(part===3){
    // Leave breathing room after a busy phrase, or pick up a sparse one.
    const halves=home===8?[4,2]:home===2?[4,8]:
      previous.answer===8?[2,4]:previous.answer===2?[8,4]:space<11?[2,8]:[8,2];
    pattern=halves.flatMap(rate=>Array(rate/2).fill(rate));
  }
  return {number,home,answer:part===1?division:previous?.answer,pattern};
}
function arrangeBar(scale,lead,span,count,previousBar,locked){
  const reach=span/Math.sqrt(count/10);
  const space=.55*reach+.92*lead.radius;
  const rhythm=locked?{pattern:Array(locked).fill(locked)}:flowRhythm(space,previousBar);
  const previous=previousBar?.chord;
  const bank=harmonies[scale];
  let chord=bank[0],best=-Infinity;
  if(previous){
    const preferred=Math.min(3,Math.floor(reach/4));
    for(const candidate of bank){
      const [name,...tones]=candidate;
      const match=tones.some(n=>(lead.midi-n)%12===0);
      const weight=Number(match)*3+Number(candidate===bank[preferred])*2+
        Number(candidate===bank[(bank.indexOf(previous)+1)%4])-Number(name===previous[0])*7;
      if(weight>best){best=weight;chord=candidate}
    }
  }
  return {...rhythm,chord};
}
function openAudioContext(){
  // Safari's default ambient session can mute Web Audio in Silent Mode.
  // Request the media route inside the tap, before opening the output device.
  try{
    if(navigator.audioSession)navigator.audioSession.type='playback';
  }catch{
    // Some embedded browsers expose a read-only session.
  }
  const Context=window.AudioContext||window.webkitAudioContext;
  return new Context({latencyHint:'interactive'});
}
async function resumeAudio(ctx){
  if(ctx.state==='running')return true;
  // A browser waiting for another gesture can leave resume() pending.
  let timer;
  try{
    await Promise.race([ctx.resume(),new Promise(resolve=>{timer=setTimeout(resolve,2500)})]);
    return ctx.state==='running';
  }catch{
    return false;
  }finally{
    clearTimeout(timer);
  }
}
function createSynth(){
  const ctx=openAudioContext();
  const gain=(v)=>{const g=ctx.createGain();g.gain.value=v;return g};
  function pan(value){
    if(!ctx.createStereoPanner)return gain(1);
    const node=ctx.createStereoPanner();
    node.pan.value=value;
    return node;
  }
  const bus=gain(1),master=gain(0),room=gain(0),echo=gain(0),repeats=gain(.31);
  const delay=ctx.createDelay(2),convolver=ctx.createConvolver(),compress=ctx.createDynamicsCompressor();
  const impulse=ctx.createBuffer(2,ctx.sampleRate*3,ctx.sampleRate);
  for(let ch=0;ch<2;ch++){
    const channel=impulse.getChannelData(ch);
    for(let i=0;i<channel.length;i++)channel[i]=(Math.random()*2-1)*(1-i/channel.length)**3;
  }
  convolver.buffer=impulse;
  bus.connect(compress);
  bus.connect(delay).connect(echo).connect(compress);
  delay.connect(repeats).connect(delay);
  bus.connect(convolver).connect(room).connect(compress);
  const padBus=gain(0);
  padBus.connect(compress);
  padBus.connect(convolver);
  let sustained=null;
  function padVolume(percent){
    padBus.gain.setTargetAtTime(percent/100,ctx.currentTime,.025);
  }
  function release(t,fade){
    if(!sustained)return;
    const {env,oscillators}=sustained;
    if(env.gain.cancelAndHoldAtTime)env.gain.cancelAndHoldAtTime(t);
    else env.gain.cancelScheduledValues(t);
    env.gain.setTargetAtTime(0,t,fade/6);
    oscillators.forEach(o=>o.stop(t+fade+.02));
    sustained=null;
  }
  function playChord([name,...tones],t,duration){
    const swell=Math.min(.85,duration*.28);
    release(t,swell*1.8);
    const env=gain(0),filter=ctx.createBiquadFilter(),oscillators=[];
    filter.frequency.setValueAtTime(420,t);
    filter.frequency.exponentialRampToValueAtTime(1150,t+swell);
    filter.frequency.exponentialRampToValueAtTime(630,t+duration);
    filter.Q.value=.32;
    filter.connect(env).connect(padBus);
    env.gain.setValueAtTime(0,t);
    env.gain.setTargetAtTime(1,t,swell*.44);
    tones.forEach((midi,i)=>{
      for(const side of [-1,1]){
        const osc=ctx.createOscillator(),panner=pan(side*(i?.53:.12));
        osc.type=i?'triangle':'sine';
        osc.detune.value=side*(i?4.5:1.2);
        osc.frequency.value=440*2**((midi-69)/12);
        osc.connect(gain(i?.047:.079)).connect(panner).connect(filter);
        osc.start(t);oscillators.push(osc);
      }
    });
    sustained={env,oscillators};
  }
  compress.threshold.value=-14;compress.ratio.value=5;
  compress.connect(master).connect(ctx.destination);
  function settings(params,bpm,volume){
    const t=ctx.currentTime;
    master.gain.setTargetAtTime(volume*.88,t,.018);
    room.gain.setTargetAtTime(params.Reverb*.016,t,.035);
    echo.gain.setTargetAtTime(params.Delay*.0075,t,.04);
    delay.delayTime.setTargetAtTime(45/bpm,t,.045);
  }
  const voices=[
    [[1,1,'triangle'],[2,.33],[3,.17],[4.015,.12],[6.01,.06]],
    [[1,.85],[2.006,.42],[3.01,.15],[4.22,.23],[6.57,.15],[8.9,.065]],
    [[1,.6,'triangle'],[1.006,.4,'triangle'],[.5,.48],[2.002,.18],[3,.09]],
    [[1,.92],[.997,.29],[2,.16],[3.002,.26],[5,.125],[7.03,.095]]
  ];
  const active=new Set();
  function trigger(note,span,voice,params,t=ctx.currentTime,strength=1){
    const pad=voice===2,pluck=voice===0;
    const length=(.32+params.Decay*.037)*(pad?1.75:pluck?.85:1.14);
    const attack=pad?.18:pluck?.006:.012;
    const filter=ctx.createBiquadFilter(),stereo=pan(note.pan),env=gain(0);
    const tone=2**((params.Tone-50)/22);
    const cutoff=Math.min(14500,Math.max(330,note.freq*4*tone*2**((span/Math.sqrt(ensemble.ca.length/10)-6.65)*.118)));
    filter.frequency.setValueAtTime(cutoff,t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(210,cutoff*(pluck?.16:.55)),t+length*.6);
    filter.Q.value=.55;
    filter.connect(env).connect(stereo).connect(bus);
    env.gain.setValueAtTime(0,t);
    env.gain.linearRampToValueAtTime((pad?.117:.205)*strength,t+attack);
    env.gain.exponentialRampToValueAtTime(.0001,t+length);
    active.add(env);
    voices[voice].forEach(([mult,level,shape],index)=>{
      const osc=ctx.createOscillator(),partial=gain(level);
      osc.type=shape||'sine';
      osc.frequency.setValueAtTime(note.freq*mult*(pluck?1.008:1),t);
      osc.frequency.exponentialRampToValueAtTime(note.freq*mult,t+.032);
      if(index>0&&!pad)partial.gain.exponentialRampToValueAtTime(.001,t+length*(.88-.085*index));
      osc.connect(partial).connect(filter);
      if(index===0)osc.onended=()=>active.delete(env);
      osc.start(t);osc.stop(t+length+.02);
    });
  }
  function silence(){
    release(ctx.currentTime,.12);
    for(const env of active){
      if(env.gain.cancelAndHoldAtTime)env.gain.cancelAndHoldAtTime(ctx.currentTime);
      else env.gain.cancelScheduledValues(ctx.currentTime);
      env.gain.setTargetAtTime(0,ctx.currentTime,.016);
    }
  }
  return {ctx,settings,trigger,silence,playChord,padVolume};
}
