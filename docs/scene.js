// Orthographic sphere and cylinder impostors with analytic depth and contact shading.
function gpuRenderer(canvas) {
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,premultipliedAlpha:false});
  if(!gl) return null;
  const pr=gl.createProgram();
  function shader(kind,src){
    const sh=gl.createShader(kind);
    gl.shaderSource(sh,'#version 300 es\nprecision highp float;\n'+src);
    gl.compileShader(sh);
    if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
    gl.attachShader(pr,sh);
  }
  shader(gl.VERTEX_SHADER,`
    layout(location=0) in vec3 a;
    layout(location=1) in vec3 b;
    layout(location=2) in vec3 col;
    layout(location=3) in float radius;
    layout(location=4) in vec4 ids;
    layout(location=5) in vec4 ids2;
    uniform vec2 scale;
    out vec2 xy;
    flat out vec3 A,B,C;
    flat out float r;
    flat out vec4 nearA,nearB;
    void main(){
      vec2 corner=vec2(gl_VertexID%2,gl_VertexID/2);
      xy=mix(min(a.xy,b.xy)-radius,max(a.xy,b.xy)+radius,corner);
      gl_Position=vec4(xy*scale,0.,1.);
      A=a;B=b;C=col;r=radius;nearA=ids;nearB=ids2;
    }`);
  shader(gl.FRAGMENT_SHADER,`
    in vec2 xy;
    flat in vec3 A,B,C;
    flat in float r;
    flat in vec4 nearA,nearB;
    uniform highp sampler2D atoms;
    out vec4 frag;
    float coverage(vec3 pt,vec3 normal,int ix){
      if(ix<0)return 0.;
      vec4 other=texelFetch(atoms,ivec2(ix,0),0);
      vec3 delta=other.xyz-pt;
      float d=max(length(delta),.01);
      return min(1.,other.w*other.w/(d*d))*max(0.,dot(normal,delta/d)+.12);
    }
    void main(){
      vec3 axis=B-A;
      vec3 n,p;
      bool sphere=dot(axis,axis)<.00001;
      if(sphere){
        vec2 d=xy-A.xy;
        float h=r*r-dot(d,d); if(h<0.)discard;
        n=vec3(d,sqrt(h))/r;
        p=A+r*n;
      }else{
        float lensq=dot(axis.xy,axis.xy);
        if(lensq<.000001)discard;
        float t=dot(xy-A.xy,axis.xy)/lensq;
        vec2 off=xy-A.xy-t*axis.xy;
        float h=r*r-dot(off,off); if(h<0.)discard;
        float dz=sqrt(h*dot(axis,axis)/lensq);
        p=vec3(xy,A.z+t*axis.z+dz);
        float u=dot(p-A,axis)/dot(axis,axis);
        if(u<0.||u>1.)discard;
        n=normalize(p-A-u*axis);
      }
      gl_FragDepth=.5-.0035*p.z;
      float occ=0.;
      for(int i=0;i<4;i++){
        occ+=coverage(p,n,int(nearA[i]))+coverage(p,n,int(nearB[i]));
      }
      vec3 key=normalize(vec3(-.47,.76,.52));
      float soft=clamp(dot(n,key)*.56+.52,0.,1.);
      float amb=.59+.07*n.y+.04*n.z;
      vec3 shade=C*(amb+.39*soft)+vec3(.015,.01,.04);
      shade+=vec3(.18,.19,.21)*pow(max(0.,dot(n,normalize(vec3(.6,-.75,.15)))),5.);
      shade+=vec3(.25,.25,.23)*pow(max(dot(n,normalize(vec3(-.34,.51,.82))),0.),17.);
      shade+=vec3(.26,.29,.34)*pow(max(dot(n,normalize(vec3(.76,.6,.22))),0.),9.);
      shade+=vec3(.18,.2,.22)*pow(1.-max(0.,n.z),4.);
      shade*=exp(-.68*occ)*clamp(.98+.014*p.z,.78,1.04);
      frag=vec4(shade,1.);
    }`);
  gl.linkProgram(pr);
  if(!gl.getProgramParameter(pr,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(pr));
  gl.useProgram(pr);
  const size=gl.getUniformLocation(pr,'scale');
  gl.enable(gl.DEPTH_TEST);
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  let offset=0;
  [3,3,3,1,4,4].forEach((n,k)=>{
    gl.enableVertexAttribArray(k);gl.vertexAttribPointer(k,n,gl.FLOAT,false,72,offset);
    gl.vertexAttribDivisor(k,1);offset+=n*4;
  });
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  return function(draw,tex,scale){
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniform2f(size,2*scale/canvas.width,2*scale/canvas.height);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,tex.length/4,1,0,gl.RGBA,gl.FLOAT,tex);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(draw.flat()),gl.DYNAMIC_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,draw.length);
  };
}
// Canvas fallback for browsers without a WebGL context.
function simpleRenderer(canvas){
  const ctx=canvas.getContext('2d');
  return function(draw,tex,scale){
    const w=canvas.width,h=canvas.height;
    ctx.setTransform(scale,0,0,-scale,w/2,h/2);
    ctx.clearRect(-w/scale,-h/scale,2*w/scale,2*h/scale);
    draw.sort((a,b)=>a[2]+a[5]-b[2]-b[5]);
    for(const [x,y,z,X,Y,Z,R,G,B,r] of draw){
      const rgb=(f,w=0)=>'rgb('+[R,G,B].map(c=>Math.round(255*(c*f+w))).join(',')+')';
      ctx.beginPath();
      if(x!==X||y!==Y){
        ctx.lineWidth=r*2;ctx.strokeStyle=rgb(.84);ctx.moveTo(x,y);ctx.lineTo(X,Y);ctx.stroke();continue;
      }
      const g=ctx.createRadialGradient(x-r*.32,y+r*.42,0,x,y,r);
      g.addColorStop(0,rgb(.95,.45));g.addColorStop(.24,rgb(1.1));g.addColorStop(.8,rgb(.55));g.addColorStop(1,rgb(.35,.09));
      ctx.fillStyle=g;ctx.arc(x,y,r,0,2*Math.PI);ctx.fill();
    }
  }
}
function makeScene(canvas){
  let atoms,frames,bonds,ca,chain,nearest,fit;
  function changeProtein(){
    ({atoms,frames,bonds,ca}=ensemble);
    chain=ca.slice(1).map((v,i)=>[ca[i],v]);
    nearest=null;fit=0;
  }
  changeProtein();
  const blank=Array(8).fill(-1);
  const carbon=[.7,.69,.81];
  const palette={C:carbon,O:[1,.42,.6],H:[1,.99,.965],N:[.32,.56,1],S:[1,.8,.24]};
  const pine=[.16,.46,.37],clay=[.9,.46,.29],sage=[.57,.72,.47],amber=[.98,.73,.36],cream=[1,.93,.74];
  const beads=[pine,sage,clay,amber,cream,pine,sage,amber,sage,clay];
  const radii={C:.515,H:.305,N:.515,O:.54,S:.63};
  const space={C:1.47,H:.95,N:1.32,O:1.31,S:1.58};
  const renderer=gpuRenderer(canvas)||simpleRenderer(canvas);
  let yaw=0,pitch=0,hits=[],size=1,ratio=1;
  function rotate(dx,dy){yaw+=dx;pitch+=dy}
  function draw(points,view,active,intensity,live,dt){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    ratio=Math.min(devicePixelRatio||1,1.75,Math.max(1,Math.sqrt(2200000/(w*h))));
    if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){
      canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
    }
    const c1=Math.cos(yaw),s1=Math.sin(yaw),c2=Math.cos(pitch),s2=Math.sin(pitch);
    const sticks=view===0,trace=view===2;
    if(!trace&&!nearest)nearest=frames[0].map(([x,y,z])=>frames[0].map(([X,Y,Z],j)=>[j,(x-X)**2+(y-Y)**2+(z-Z)**2]).filter(p=>p[1]<16).sort((a,b)=>a[1]-b[1]).slice(1,9).map(p=>p[0]).concat(blank).slice(0,8));
    const indices=trace?ca:points.map((_,i)=>i);
    const poses=[],r=[];
    for(const i of indices){
      const [x,y,z]=points[i];
      const e=atoms[i][0];
      r[i]=live?1.22:trace?.72:sticks?(radii[e]??.52):(space[e]??1.4);
      if(live){
        const nx=c1*x+s1*z,nz=c1*z-s1*x;
        poses[i]=[nx,c2*y-s2*nz,s2*y+c2*nz];continue;
      }
      const u=-.85689*x-.5155*z,v=.95534*y-.29552*(-.85689*z+.5155*x);
      const depth=.29552*y+.95534*(-.85689*z+.5155*x);
      const tx=.69671*u-.71736*v,ty=.71736*u+.69671*v;
      const nx=c1*tx+s1*depth,nz=c1*depth-s1*tx;
      poses[i]=[nx,c2*ty-s2*nz,s2*ty+c2*nz];
    }
    const [width,height]=[0,1].map(k=>{
      const min=Math.min(...indices.map(i=>poses[i][k]-r[i])),max=Math.max(...indices.map(i=>poses[i][k]+r[i]));
      indices.forEach(i=>poses[i][k]-=(min+max)/2);
      return max-min;
    });
    const mobile=w<630;
    const desired=Math.min(w*(mobile?.91:live?.76:.71)/width,(mobile?h-145:h*.83)/height,trace?h*.09:h*.083);
    fit=fit?Math.min(desired*1.06,fit+(desired-fit)*(1-Math.exp(-dt*3.8))):desired;
    // Keep some breathing room around the fitted molecule, including during rotation.
    size=0.8*(live?fit:desired);
    if(live&&mobile)indices.forEach(i=>poses[i][1]-=19/size);
    const data=[],tex=new Float32Array(atoms.length*4);
    hits=[];
    for(const i of indices){
      const p=poses[i], [e,res]=atoms[i];
      const power=active===res?intensity:0;
      const base=live?(res===ca.length-1?clay:beads[res%beads.length]):trace?carbon:(palette[e]||amber);
      const highlight=[1.38,.96,.19];
      const col=base.map((c,k)=>c+(highlight[k]-c)*power*.94);
      const radius=r[i]*(1+.085*power);
      tex.set([...p,radius],i*4);
      data.push([...p,...p,...col,radius,...(trace?blank:nearest[i])]);
      hits.push([w/2+p[0]*size,h/2-p[1]*size,p[2],radius*size,res]);
    }
    if(trace||sticks)for(const [i,j] of trace?chain:bonds){
      const thin=atoms[i][0]==='H'||atoms[j][0]==='H';
      data.push([...poses[i],...poses[j],.49,.57,.41,live?.26:trace?.19:thin?.095:.132,i,j,-1,-1,-1,-1,-1,-1]);
    }
    renderer(data,tex,size*ratio);
  }
  function pick(x,y){
    return hits.filter(([a,b,z,r])=>(x-a)**2+(y-b)**2<(r+3)**2).sort((a,b)=>b[2]-a[2])[0]?.[4]??-1;
  }
  return {rotate,draw,pick,changeProtein,home(){yaw=pitch=fit=0}};
}
