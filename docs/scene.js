// Canvas fallback for browsers without a WebGL context.
function simpleRenderer(canvas){
  const ctx=canvas.getContext('2d');
  return function(draw,tex,scale,bounds,mesh){
    const w=canvas.width,h=canvas.height;
    ctx.setTransform(scale,0,0,-scale,w/2,h/2);
    ctx.clearRect(-w/scale,-h/scale,2*w/scale,2*h/scale);
    if(mesh){
      const v=mesh.vertices,ids=mesh.indices;
      const triangles=[];
      for(let f=0;f<ids.length;f+=3){
        const i=ids[f]*9,j=ids[f+1]*9,k=ids[f+2]*9;
        triangles.push([i,j,k,v[i+2]+v[j+2]+v[k+2]]);
      }
      triangles.sort((a,b)=>a[3]-b[3]);
      ctx.lineWidth=.65/scale;
      for(const [i,j,k] of triangles){
        const shade=.78+.22*v[i+4]+.14*v[i+5];
        ctx.fillStyle=ctx.strokeStyle='rgb('+[6,7,8].map(k=>Math.round(v[i+k]*shade*255)).join(',')+')';
        ctx.beginPath();ctx.moveTo(v[i],v[i+1]);ctx.lineTo(v[j],v[j+1]);ctx.lineTo(v[k],v[k+1]);
        ctx.closePath();ctx.fill();ctx.stroke();
      }
      return;
    }
    draw.sort((a,b)=>a[2]+a[5]-b[2]-b[5]);
    for(const [x,y,z,X,Y,Z,R,G,B,r] of draw){
      const rgb=(f,w=0)=>'rgb('+[R,G,B].map(c=>Math.round(255*(c*f+w))).join(',')+')';
      ctx.beginPath();
      if(x!==X||y!==Y){
        const length=Math.hypot(X-x,Y-y)||1,dx=(Y-y)*r/length,dy=(x-X)*r/length;
        const fill=ctx.createLinearGradient(x-dx,y-dy,x+dx,y+dy);
        fill.addColorStop(0,rgb(.56));fill.addColorStop(.5,rgb(1,.15));fill.addColorStop(1,rgb(.65));
        ctx.lineWidth=r*2;ctx.strokeStyle=fill;ctx.moveTo(x,y);ctx.lineTo(X,Y);ctx.stroke();continue;
      }
      const g=ctx.createRadialGradient(x-r*.32,y+r*.42,0,x,y,r);
      g.addColorStop(0,rgb(.95,.45));g.addColorStop(.24,rgb(1.1));g.addColorStop(.8,rgb(.61));g.addColorStop(1,rgb(.5,.16));
      ctx.fillStyle=g;ctx.arc(x,y,r,0,2*Math.PI);ctx.fill();
    }
  };
}

function makeScene(canvas){
  let atoms,frames,bonds,ca,chain,nearest,fit,illustrator,all,mesh;
  let yaw=0,pitch=0,hits=[],size=1,lastView;
  const palette={C:[.61,.65,.69],O:[.98,.36,.29],H:[1,.99,.95],N:[.27,.54,.98],S:[1,.8,.24]};
  const pine=[.14,.47,.39],clay=[.91,.45,.28],sage=[.57,.72,.47],amber=[.98,.73,.36],cream=[1,.93,.74];
  const beads=[pine,sage,clay,amber,cream,pine,sage,amber,sage,clay];
  const gradient=[pine,[.19,.61,.54],sage,amber,clay];
  const radii={C:.515,H:.305,N:.515,O:.54,S:.63};
  const space={C:1.47,H:.95,N:1.32,O:1.31,S:1.58};
  const renderer=gpuRenderer(canvas)||simpleRenderer(canvas);
  function changeProtein(){
    ({atoms,frames,bonds,ca}=ensemble);
    chain=ca.slice(1).map((v,i)=>[ca[i],v]);
    all=atoms.map((_,i)=>i);
    illustrator=geometry.illustrator(ensemble);
    nearest=mesh=null;fit=0;
  }
  changeProtein();
  function rotate(dx,dy){yaw+=dx;pitch+=dy}
  function neighbors(i,poses,indices,cutoff){
    const [x,y,z]=poses[i],distances=[];
    for(const j of indices){
      if(i===j)continue;
      const q=poses[j],d=(q[0]-x)**2+(q[1]-y)**2+(q[2]-z)**2;
      if(d<cutoff)distances.push([j,d]);
    }
    distances.sort((a,b)=>a[1]-b[1]);
    return Array.from({length:8},(_,k)=>distances[k]?.[0]??-1);
  }
  function draw(points,view,active,intensity,live,dt){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    const ratio=Math.min(devicePixelRatio||1,2.5,Math.sqrt(4200000/(w*h)),(renderer.limit||8192)/Math.max(w,h));
    if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){
      canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
    }
    const c1=Math.cos(yaw),s1=Math.sin(yaw),c2=Math.cos(pitch),s2=Math.sin(pitch);
    function camera([x,y,z]){
      const nx=c1*x+s1*z,nz=c1*z-s1*x;
      return [nx,c2*y-s2*nz,s2*y+c2*nz];
    }
    const sticks=view==='sticks',trace=!sticks&&view!=='space';
    const ribbon=view==='ribbon',beaded=view==='beads';
    const indices=trace?ca:all;
    // Follow the links even while the overlay is hidden, so changing view
    // never changes the pose, the worker state or the currently playing note.
    illustrator.follow(points);
    const source=live&&!trace?illustrator.overlay(points):points;
    if(!trace&&!nearest)nearest=all.map(i=>neighbors(i,frames[0],all,16));
    const poses=[],r=[];
    for(const i of indices){
      poses[i]=camera(source[i]);
      const e=atoms[i][0];
      r[i]=trace?(beaded?1.22:ribbon?1.55:.72):sticks?(radii[e]??.52):(space[e]??1.4);
    }
    const [width,height]=[0,1].map(k=>{
      const min=Math.min(...indices.map(i=>poses[i][k]-r[i])),max=Math.max(...indices.map(i=>poses[i][k]+r[i]));
      indices.forEach(i=>poses[i][k]-=(min+max)/2);
      return max-min;
    });
    const mobile=w<630;
    const desired=Math.min(w*(mobile?.91:live?.76:.71)/width,(mobile?h-145:h*.83)/height,trace?h*.09:h*.083);
    if(view!==lastView){fit=0;lastView=view}
    fit=fit?Math.min(desired*1.06,fit+(desired-fit)*(1-Math.exp(-dt*3.8))):desired;
    size=.8*(live?fit:desired);
    const offset=live&&mobile&&trace?19:0;
    if(offset)indices.forEach(i=>poses[i][1]-=offset/size);
    const data=[],tex=new Float32Array(atoms.length*4);
    const bounds=[width+.5,height+.5+2*offset/size];
    hits=[];
    function hit(p,radius,res){
      hits.push([w/2+p[0]*size,h/2-p[1]*size,p[2],radius*size,res]);
    }
    if(ribbon){
      mesh??=geometry.ribbonMesh(ca.length,!!renderer.limit);
      geometry.ribbon(mesh,ca.map(i=>poses[i]),camera(illustrator.side()),gradient,active,intensity);
      mesh.samples.forEach((p,i)=>hit(p,1.12,Math.round(i/mesh.segments)));
      renderer(data,tex,size*ratio,bounds,mesh);
      return;
    }
    for(const i of indices){
      const p=poses[i], [e,res]=atoms[i];
      const power=active===res?intensity:0;
      const base=beaded?(res===ca.length-1?clay:beads[res%beads.length]):trace?sage:(palette[e]||amber);
      const highlight=[1.38,.96,.19];
      const col=base.map((c,k)=>c+(highlight[k]-c)*power*.94);
      const radius=r[i]*(1+.085*power);
      tex.set([...p,radius],i*4);
      data.push([...p,...p,...col,radius,...(trace?neighbors(i,poses,indices,81):nearest[i])]);
      hit(p,radius,res);
    }
    if(trace||sticks)for(const [i,j] of trace?chain:bonds){
      const thin=atoms[i][0]==='H'||atoms[j][0]==='H';
      const tint=trace?[.58,.65,.48]:[.58,.63,.64];
      data.push([...poses[i],...poses[j],...tint,beaded?.28:trace?.18:thin?.104:.15,i,j,-1,-1,-1,-1,-1,-1]);
    }
    renderer(data,tex,size*ratio,bounds);
  }
  function pick(x,y){
    // Prefer a visible surface to the touch margin of an overlapping bead.
    let chosen=-1,front=-Infinity;
    for(const [a,b,z,r,res] of hits){
      const d=(x-a)**2+(y-b)**2;
      if(d>(r+3)**2)continue;
      const depth=d<=r*r?z*size+Math.sqrt(r*r-d):-10000-Math.sqrt(d)+r;
      if(depth>front){front=depth;chosen=res}
    }
    return chosen;
  }
  return {rotate,draw,pick,changeProtein,resetGeometry(){illustrator.reset();fit=0},home(){yaw=pitch=fit=0}};
}
