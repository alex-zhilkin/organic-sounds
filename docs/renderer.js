// Sphere and cylinder silhouettes are calculated inside the fragment shader.
// Hardware MSAA only sees their bounding quads, so supersample the model bounds
// and resolve premultiplied color and coverage together in a separate pass.
function gpuRenderer(canvas){
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:false,premultipliedAlpha:true});
  if(!gl)return null;
  function program(vertex,fragment){
    const p=gl.createProgram();
    for(const [kind,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
      const shader=gl.createShader(kind);
      gl.shaderSource(shader,'#version 300 es\nprecision highp float;\n'+src);
      gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(p,shader);gl.deleteShader(shader);
    }
    gl.linkProgram(p);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
    return p;
  }
  const surface=program(`
    layout(location=0) in vec3 a;
    layout(location=1) in vec3 b;
    layout(location=2) in vec3 col;
    layout(location=3) in float radius;
    layout(location=4) in vec4 ids;
    layout(location=5) in vec4 ids2;
    uniform vec2 scale;
    uniform bool ribbon;
    out vec2 xy;
    out vec3 A,B,C;
    flat out float r;
    flat out vec4 nearA,nearB;
    void main(){
      vec2 corner=vec2(gl_VertexID%2,gl_VertexID/2);
      xy=ribbon?a.xy:mix(min(a.xy,b.xy)-radius,max(a.xy,b.xy)+radius,corner);
      gl_Position=vec4(xy*scale,0.,1.);
      A=a;B=b;C=col;r=radius;nearA=ids;nearB=ids2;
    }`,`
    in vec2 xy;
    in vec3 A,B,C;
    flat in float r;
    flat in vec4 nearA,nearB;
    uniform highp sampler2D atoms;
    uniform bool ribbon;
    out vec4 frag;
    const vec3 key=vec3(-.48,.72,.5);
    // Nearby beads occlude the ambient light and a broad overhead source.
    vec2 coverage(vec3 pt,vec3 normal,int ix){
      if(ix<0)return vec2(0.);
      vec4 other=texelFetch(atoms,ivec2(ix,0),0);
      vec3 delta=other.xyz-pt;
      float inv=inversesqrt(max(dot(delta,delta),.0001));
      vec3 dir=delta*inv;
      float cone=min(1.,other.w*inv);
      float occlusion=cone*cone*max(0.,dot(normal,dir)+.16);
      float shadow=smoothstep(.93-cone*.6,1.,dot(dir,key))*cone;
      return vec2(occlusion,shadow);
    }
    void main(){
      vec3 n,p;
      vec2 blocked=vec2(0.);
      bool sphere=false;
      if(ribbon){
        p=A;
        n=normalize(B);
      }else{
        vec3 axis=B-A;
        sphere=dot(axis,axis)<.00001;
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
        for(int i=0;i<4;i++){
          blocked+=coverage(p,n,int(nearA[i]))+coverage(p,n,int(nearB[i]));
        }
      }
      gl_FragDepth=.5-.0035*p.z;
      // Satin glaze with a warm softbox, a cool edge and bounced ground light.
      float diffuse=clamp(.5+.5*dot(n,key),0.,1.);
      float visibility=exp(-1.25*blocked.y);
      float rim=pow(1.-clamp(n.z,0.,1.),3.);
      float sky=.5+.5*n.y;
      vec3 fill=mix(vec3(.31,.36,.33),vec3(.50,.55,.58),sky);
      vec3 color=C*(fill+vec3(.65,.58,.50)*diffuse*visibility);
      float spec=max(dot(n,normalize(vec3(-.36,.53,.82))),0.);
      float strip=max(dot(n,normalize(vec3(.69,.67,.27))),0.);
      float bounce=max(dot(n,normalize(vec3(.27,-.93,.18))),0.);
      color+=(.22*pow(spec,12.)+.17*pow(spec,62.))*visibility*vec3(1.,.98,.88);
      color+=.30*pow(strip,9.)*vec3(.83,.94,1.);
      color+=.19*pow(bounce,5.)*vec3(1.,.89,.68);
      color+=rim*vec3(.14,.18,.16);
      color*=exp(-.9*blocked.x);
      color*=clamp(.99+.014*p.z,.76,1.04);
      frag=vec4(color,1.);
    }`);
  const resolve=program(`
    out vec2 uv;
    uniform vec2 extent;
    void main(){
      vec2 corner=vec2(gl_VertexID%2,gl_VertexID/2);
      uv=corner*extent;
      gl_Position=vec4(2.*corner-1.,0.,1.);
    }`,`
    uniform highp sampler2D image;
    uniform vec2 delta;
    in vec2 uv;
    out vec4 frag;
    void main(){
      vec2 flip=vec2(delta.x,-delta.y);
      frag=.25*(texture(image,uv+delta)+texture(image,uv-delta)+
                texture(image,uv+flip)+texture(image,uv-flip));
    }`);
  function layout(lengths,divisor){
    const vao=gl.createVertexArray(),buffer=gl.createBuffer();
    gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    const stride=lengths.reduce((sum,v)=>sum+4*v,0);
    let offset=0;
    lengths.forEach((length,i)=>{
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,length,gl.FLOAT,false,stride,offset);
      gl.vertexAttribDivisor(i,divisor);offset+=length*4;
    });
    return {vao,buffer};
  }
  const solid=layout([3,3,3,1,4,4],1),band=layout([3,3,3],0);
  const triangles=gl.createBuffer();
  let currentIndices;
  function texture(filter){
    const t=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,t);
    for(const key of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,key,filter);
    for(const key of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,key,gl.CLAMP_TO_EDGE);
    return t;
  }
  const positions=texture(gl.NEAREST),image=texture(gl.LINEAR);
  const fb=gl.createFramebuffer(),depth=gl.createRenderbuffer();
  const scaleLoc=gl.getUniformLocation(surface,'scale'),ribbonLoc=gl.getUniformLocation(surface,'ribbon');
  const extentLoc=gl.getUniformLocation(resolve,'extent'),deltaLoc=gl.getUniformLocation(resolve,'delta');
  const limit=Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE),gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
  let width=0,height=0;
  function allocate(w,h){
    // Reuse buffers while the molecule rotates or changes size.
    if(width>=w&&height>=h)return;
    width=Math.min(limit,Math.ceil(Math.max(width,w)/128)*128);
    height=Math.min(limit,Math.ceil(Math.max(height,h)/128)*128);
    gl.bindTexture(gl.TEXTURE_2D,image);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    gl.bindRenderbuffer(gl.RENDERBUFFER,depth);
    gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,width,height);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,image,0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Incomplete render target');
  }
  function render(draw,tex,scale,bounds,mesh){
    const w=canvas.width,h=canvas.height;
    // Keep the crop centered on exact pixel boundaries to avoid subpixel jumps.
    const x=Math.max(0,Math.floor((w-bounds[0]*scale)/2)-4);
    const y=Math.max(0,Math.floor((h-bounds[1]*scale)/2)-4);
    const cw=w-2*x,ch=h-2*y;
    const factor=Math.min(3,Math.max(1,Math.floor(Math.sqrt(2200000/(cw*ch)))),
                          Math.floor(limit/Math.max(cw,ch)));
    const sw=cw*factor,sh=ch*factor;
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
    allocate(sw,sh);
    gl.viewport(0,0,sw,sh);
    gl.enable(gl.DEPTH_TEST);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.useProgram(surface);
    gl.uniform2f(scaleLoc,2*scale/cw,2*scale/ch);
    gl.uniform1i(ribbonLoc,mesh?1:0);
    gl.bindTexture(gl.TEXTURE_2D,positions);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,tex.length/4,1,0,gl.RGBA,gl.FLOAT,tex);
    const {vao,buffer}=mesh?band:solid;
    gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.bufferData(gl.ARRAY_BUFFER,mesh?mesh.vertices:new Float32Array(draw.flat()),gl.DYNAMIC_DRAW);
    if(mesh){
      if(currentIndices!==mesh.indices){
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,triangles);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh.indices,gl.STATIC_DRAW);
        currentIndices=mesh.indices;
      }
      gl.drawElements(gl.TRIANGLES,mesh.indices.length,gl.UNSIGNED_SHORT,0);
    }else gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,draw.length);

    gl.bindVertexArray(null);gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.disable(gl.DEPTH_TEST);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.viewport(x,y,cw,ch);
    gl.useProgram(resolve);
    gl.bindTexture(gl.TEXTURE_2D,image);
    gl.uniform2f(extentLoc,sw/width,sh/height);
    // Four bilinear taps at ±2/3 give an exact 3x3 box. 2x needs one tap.
    const offset=factor===3?2/3:0;
    gl.uniform2f(deltaLoc,offset/width,offset/height);
    gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
  }
  render.limit=limit;
  return render;
}
