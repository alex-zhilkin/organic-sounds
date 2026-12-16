// Drawing geometry only. These transforms never feed back into LAMMPS or audio.
const geometry=(()=>{
  const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
  const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
  const mul=(a,v)=>[a[0]*v,a[1]*v,a[2]*v];
  const mix=(a,b,v)=>add(mul(a,1-v),mul(b,v));
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const unit=a=>mul(a,1/(Math.sqrt(dot(a,a))||1));
  const perpendicular=a=>unit(cross(a,Math.abs(a[2])<.88?[0,0,1]:[0,1,0]));

  // Carry a local axis along a changing tangent without adding extra twist.
  function transport(side,from,to){
    const denom=1+dot(from,to);
    if(denom<1e-6)return unit(sub(side,mul(to,dot(side,to))));
    return unit(sub(side,mul(add(from,to),dot(side,to)/denom)));
  }
  function localFrame(axis,side=perpendicular(axis)){
    return [axis,side,cross(axis,side)];
  }
  function transform(axes,vector){
    return add(add(mul(axes[0],vector[0]),mul(axes[1],vector[1])),mul(axes[2],vector[2]));
  }
  function illustrator({ca,frames,atoms}){
    const source=frames[0];
    const links=ca.slice(1).map((index,i)=>localFrame(unit(sub(source[index],source[ca[i]]))));
    const offsets=atoms.map(([,res,name],i)=>{
      const link=Math.max(0,Math.min(links.length-1,res-Number(/^N$|^H$/.test(name))));
      const offset=sub(source[i],source[ca[res]]);
      return {link,res,local:links[link].map(axis=>dot(offset,axis))};
    });
    let moving=links.slice();
    return {
      reset(){moving=links.slice()},
      follow(frame){
        for(let i=0;i<moving.length;i++){
          const dir=unit(sub(frame[ca[i+1]],frame[ca[i]]));
          const [old,side]=moving[i];
          moving[i]=localFrame(dir,transport(side,old,dir));
        }
      },
      overlay(frame){
        return offsets.map(({link,res,local})=>add(frame[ca[res]],transform(moving[link],local)));
      },
      side(){return moving[0][1]}
    };
  }

  // All frames of a protein share the same triangle indices. Keep one
  // position, normal and color per vertex, shared by the adjacent faces.
  function ribbonMesh(count,quality){
    const segments=quality?12:6, sides=quality?20:8;
    const steps=(count-1)*segments;
    const vertices=new Float32Array((steps+1)*sides*9);
    const indices=new Uint16Array(steps*sides*6);
    const circle=Array.from({length:sides},(_,i)=>{
      const a=i*2*Math.PI/sides;
      return [Math.cos(a),Math.sin(a)];
    });
    for(let j=0;j<steps;j++)for(let k=0;k<sides;k++){
      const a=j*sides+k,b=j*sides+(k+1)%sides;
      indices.set([a,b,a+sides,a+sides,b,b+sides],a*6);
    }
    return {vertices,indices,segments,circle,samples:[]};
  }

  // An elliptical swept band along a cubic B-spline through the bead path.
  // The transported cross-section is independent of the camera.
  function ribbon(mesh,path,initial,colors,active,power){
    const {vertices,segments,circle,samples}=mesh;
    const steps=(path.length-1)*segments;
    const at=i=>path[Math.min(path.length-1,Math.max(0,i))];
    for(let j=0;j<=steps;j++){
      const u=j/segments,i=Math.floor(u),t=u-i,v=1-t;
      const p=add(add(mul(at(i-1),v**3/6),mul(at(i),(4-6*t*t+3*t**3)/6)),
        add(mul(at(i+1),(4-6*v*v+3*v**3)/6),mul(at(i+2),t**3/6)));
      samples[j]=p;
    }
    let cursor=0,side=initial,prev=unit(sub(path[1],path[0]));
    for(let j=0;j<=steps;j++){
      const p=samples[j],u=j/segments;
      const tangent=unit(sub(samples[Math.min(steps,j+1)],samples[Math.max(0,j-1)]));
      side=transport(side,prev,tangent);
      prev=tangent;
      const normal=cross(tangent,side);
      const angle=.52+.55*Math.sin(u*.48);
      const wide=add(mul(side,Math.cos(angle)),mul(normal,Math.sin(angle)));
      const thin=cross(tangent,wide);
      const phase=u/(path.length-1)*(colors.length-1);
      const idx=Math.min(colors.length-2,Math.floor(phase));
      const base=mix(colors[idx],colors[idx+1],phase-idx);
      const glow=active<0?0:power*Math.exp(-3*(u-active)**2);
      const tint=mix(base,[1.25,.88,.19],glow);
      const end=Math.min(1,Math.min(j,steps-j)/(segments*.42));
      const cap=Math.sqrt(end*(2-end));
      const width=1.26+glow*.24,depth=.38;
      const slope=(j<steps/2?-1:1)*(1-end);
      for(const [co,si] of circle){
        for(let k=0;k<3;k++){
          vertices[cursor+k]=p[k]+cap*(wide[k]*co*width+thin[k]*si*depth);
          vertices[cursor+3+k]=cap*(wide[k]*co/width+thin[k]*si/depth)+slope*tangent[k];
          vertices[cursor+6+k]=tint[k];
        }
        const norm=Math.hypot(cap*co/width,cap*si/depth,slope);
        for(let k=3;k<6;k++)vertices[cursor+k]/=norm;
        cursor+=9;
      }
    }
  }
  return {illustrator,ribbon,ribbonMesh};
})();
