// View-only orthographic orbit. Coordinates of the surface and impact are
// never mutated: yaw and tilt change only these camera basis vectors.
const camera={yaw:0,tilt:0,zoom:1};
const RELIEF_GAIN=1.35;
const fixedLamp=[-.55,-.50,.669];
const haloColors={field:[39,146,111],water:[53,157,130],ink:[136,143,136],thermal:[213,131,77]};
function cameraBasis(){
  const a=camera.yaw*Math.PI/180,b=camera.tilt*Math.PI/180;
  return [Math.cos(a),Math.sin(a),Math.cos(b),Math.sin(b)];
}
// A radial, visual-only taper hides the numerical edge without putting a tank
// graphic in the water. Radius <= 10.25 remains untouched; the field used for
// time stepping and crest measurement is never modified.
const displayWeight=new Float32Array(N*N), displayWater=new Float32Array(N*N);
for(let j=0;j<N;j++)for(let i=0;i<N;i++){
  const r=Math.hypot(coord(i),coord(j));
  const t=Math.max(0,Math.min(1,(11.95-r)/1.7));
  displayWeight[j*N+i]=t*t*t*(10+t*(-15+6*t));
}
function visualWater(u){
  for(let k=0;k<displayWater.length;k++)displayWater[k]=u[k]*displayWeight[k];
  return displayWater;
}
function calmColor(style){return tables[style][512];}
const colorString=rgb=>'rgb('+rgb.join(',')+')';
let gpuSurface=null,gpuTried=false;
function makeGPUSurface(){
  const canvas=document.createElement('canvas');
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:true,depth:true,powerPreference:'high-performance'});
  if(!gl)return null;
  const definitions=`
precision highp float;
precision highp int;
uniform vec4 angle; // cos(yaw), sin(yaw), cos(tilt), sin(tilt)
uniform vec2 scale;
vec4 orbit(vec3 p) {
    float r=dot(p.xy, angle.xy), d=dot(p.xy, vec2(-angle.y,angle.x));
    return vec4(r*scale.x, (angle.z*d+angle.w*p.z)*scale.y,
                (angle.w*d-angle.z*p.z)/36.0, 1.0);
}
`;
  const vs=`#version 300 es
`+definitions+`
const int N=${N};
const float dx=${DX.toPrecision(12)};
const float gain=${RELIEF_GAIN.toPrecision(4)};
uniform highp sampler2D field;
uniform bool haloOn;
uniform highp sampler2D glow;
out float height;
out vec2 grad;
out float halo;
float h(ivec2 p){return texelFetch(field,clamp(p,ivec2(0),ivec2(N-1)),0).r;}
void main() {
    ivec2 p=ivec2(gl_VertexID%N,gl_VertexID/N);
    height=h(p);
    grad=vec2(h(p+ivec2(1,0))-h(p-ivec2(1,0)),h(p+ivec2(0,1))-h(p-ivec2(0,1)))*.5/dx;
    halo=haloOn?texelFetch(glow,p,0).r:0.0;
    gl_Position=orbit(vec3(vec2(p)*dx-12.0, height*gain));
}
`;
  const fs=`#version 300 es
precision highp float;
const vec3 lamp=vec3(${fixedLamp.join(',')});
uniform sampler2D palette;
uniform bool water;
uniform vec3 haloColor;
uniform vec3 waterAtRest;
in float height;
in vec2 grad;
in float halo;
out vec4 pixel;
void main(){
    if(height==0.0 && all(equal(grad,vec2(0.0))) && halo==0.0){
        pixel=vec4(waterAtRest,1.0);
        return;
    }
    vec3 normal=normalize(vec3(-${RELIEF_GAIN.toPrecision(4)}*grad,1.0));
    float shade=dot(normal,lamp)-lamp.z;
    float value=water ? .14*height+.54*shade : height;
    float x=clamp((value+.45)/.9,0.0,1.0);
    vec3 c=texture(palette,vec2((x*1024.0+.5)/1025.0,.5)).rgb;
    if(!water)c+=.20*shade;
    pixel=vec4(mix(c,haloColor,clamp(halo,0.0,1.0)),1.0);
}
`;
  function shader(kind,source){
    const sh=gl.createShader(kind);gl.shaderSource(sh,source);gl.compileShader(sh);
    if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
    return sh;
  }
  function program(v,f,names){
    const vert=shader(gl.VERTEX_SHADER,v),frag=shader(gl.FRAGMENT_SHADER,f),p=gl.createProgram();
    gl.attachShader(p,vert);gl.attachShader(p,frag);gl.linkProgram(p);
    gl.deleteShader(vert);gl.deleteShader(frag);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
    return {p,uniform:Object.fromEntries(names.map(name=>[name,gl.getUniformLocation(p,name)]))};
  }
  const surface=program(vs,fs,['angle','scale','field','glow','haloOn','palette','water','haloColor','waterAtRest']);
  function texture(unit,internal,w,h,format,type,linear){
    const t=gl.createTexture();gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,t);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,linear?gl.LINEAR:gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,linear?gl.LINEAR:gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D,0,internal,w,h,0,format,type,null);
    return t;
  }
  const field=texture(0,gl.R32F,N,N,gl.RED,gl.FLOAT,false);
  const glow=texture(1,gl.R32F,N,N,gl.RED,gl.FLOAT,false);
  const palette=texture(2,gl.RGBA8,1025,1,gl.RGBA,gl.UNSIGNED_BYTE,true);
  const mesh=gl.createVertexArray();
  gl.bindVertexArray(mesh);
  const index=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);
  // Alternating diagonals avoid a single preferred diagonal at grazing angles.
  const elems=new Uint32Array(6*(N-1)**2);
  for(let j=0,k=0;j<N-1;j++){
    for(let i=0;i<N-1;i++){
      const p=j*N+i;
      if((i+j)&1){elems[k++]=p;elems[k++]=p+1;elems[k++]=p+N+1;elems[k++]=p;elems[k++]=p+N+1;elems[k++]=p+N;}
      else {elems[k++]=p;elems[k++]=p+1;elems[k++]=p+N;elems[k++]=p+1;elems[k++]=p+N+1;elems[k++]=p+N;}
    }
  }
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,elems,gl.STATIC_DRAW);
  const elementCount=elems.length;
  const colors=new Uint8Array(1025*4);
  let lastStyle=null,lastGlow=null;
  function setup(s,basis,w,h,size){
    gl.useProgram(s.p);gl.uniform4fv(s.uniform.angle,basis);gl.uniform2f(s.uniform.scale,2*size/(24*w),2*size/(24*h));
  }
  function bind(unit,t){gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,t);}
  return (ctx,w,h,size,u,style,halo)=>{
    if(gl.isContextLost())return false;
    if(canvas.width!==w)canvas.width=w;
    if(canvas.height!==h)canvas.height=h;
    const basis=cameraBasis(),c=calmColor(style);
    gl.viewport(0,0,w,h);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LESS);
    gl.clearColor(c[0]/255,c[1]/255,c[2]/255,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    bind(0,field);
    gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,N,N,gl.RED,gl.FLOAT,u);
    bind(1,glow);
    if(halo&&lastGlow!==halo){gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,N,N,gl.RED,gl.FLOAT,halo);lastGlow=halo;}
    bind(2,palette);
    if(lastStyle!==style){
      tables[style].forEach(([r,g,b],i)=>{const k=i*4;colors[k]=r;colors[k+1]=g;colors[k+2]=b;colors[k+3]=255;});
      gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,1025,1,gl.RGBA,gl.UNSIGNED_BYTE,colors);lastStyle=style;
    }
    setup(surface,basis,w,h,size);
    gl.bindVertexArray(mesh);
    gl.uniform1i(surface.uniform.field,0);gl.uniform1i(surface.uniform.glow,1);gl.uniform1i(surface.uniform.palette,2);
    gl.uniform1i(surface.uniform.haloOn,Boolean(halo));gl.uniform1i(surface.uniform.water,style==='water');
    gl.uniform3f(surface.uniform.waterAtRest,...c.map(x=>x/255));
    gl.uniform3f(surface.uniform.haloColor,...haloColors[style].map(x=>x/255));
    gl.drawElements(gl.TRIANGLES,elementCount,gl.UNSIGNED_INT,0);
    ctx.drawImage(canvas,0,0);
    return true;
  };
}

// Portable fallback, also used when an accelerated context is disabled or lost.
// Draw at up to 960 samples across the original water domain.
// Painting projected columns preserves near/far occlusion at low elevation.
const relief=document.createElement('canvas'),reliefCtx=relief.getContext('2d');
let reliefPixels,packedPixels;
function drawCPUSurface(ctx,w,h,size,u,style,halo){
  const [co,si,ct,st]=cameraBasis(),tint=haloColors[style],c=calmColor(style);
  const L=Math.min(1440,Math.max(900,Math.ceil(1.5*Math.min(w,h))));
  if(!reliefPixels||relief.width!==L){
    relief.width=relief.height=L;reliefPixels=reliefCtx.createImageData(L,L);
    packedPixels=new Uint32Array(reliefPixels.data.buffer);
  }
  const half=L/2,scale=L/36,inv=1/DX;
  const minCol=Math.max(0,Math.floor(half-w*L/(3*size)-2));
  const maxCol=Math.min(L,Math.ceil(half+w*L/(3*size)+2));
  const step=Math.min(DX*.80,1/scale),water=style==='water',table=tables[style];
  const [lx,ly,lz]=fixedLamp;
  const littleEndian=new Uint8Array(Uint32Array.of(1).buffer)[0]===1;
  const clamp=x=>Math.min(255,Math.max(0,Math.round(x)));
  const pack=(r,g,b)=>littleEndian?0xff000000 | b<<16 | g<<8 | r:r<<24 | g<<16 | b<<8 | 255;
  packedPixels.fill(pack(...c));
  for(let col=minCol;col<maxCol;col++){
    const right=(col-half+.5)/scale;
    let high=17,low=-17;
    if(Math.abs(si)>1e-8){
      const a=(co*right-12)/si,b=(co*right+12)/si;
      high=Math.min(high,Math.max(a,b));low=Math.max(low,Math.min(a,b));
    }else if(Math.abs(co*right)>12)continue;
    if(Math.abs(co)>1e-8){
      const a=(-12-si*right)/co,b=(12-si*right)/co;
      high=Math.min(high,Math.max(a,b));low=Math.max(low,Math.min(a,b));
    }else if(Math.abs(si*right)>12)continue;
    let prevY=-1;
    for(let depth=high;depth>=low;depth-=step){
      const x=Math.min(N-1.00001,Math.max(0,inv*(co*right-si*depth+12)));
      const y=Math.min(N-1.00001,Math.max(0,inv*(si*right+co*depth+12)));
      const i=x|0,j=y|0,k=j*N+i,p=x-i,q=y-j;
      const z00=u[k],dx=u[k+1]-z00,dy=u[k+N]-z00,cross=u[k+N+1]-u[k+N]-dx;
      const z=z00+p*dx+q*(dy+p*cross);
      const gx=-RELIEF_GAIN*(dx+q*cross)*inv,gy=-RELIEF_GAIN*(dy+p*cross)*inv;
      const shade=(gx*lx+gy*ly+lz)/Math.sqrt(gx*gx+gy*gy+1)-lz;
      const value=water ? .14*z+.54*shade : z, light=water?0:51*shade;
      const color=table[Math.min(1024,Math.max(0,Math.round((value+.45)*1024/.9)))];
      let glow=0;
      if(halo){const a=halo[k]*(1-p)+halo[k+1]*p,b=halo[k+N]*(1-p)+halo[k+N+1]*p;glow=a+q*(b-a);}
      const r=clamp((color[0]+light)*(1-glow)+tint[0]*glow);
      const g=clamp((color[1]+light)*(1-glow)+tint[1]*glow);
      const b=clamp((color[2]+light)*(1-glow)+tint[2]*glow);
      const pixel=pack(r,g,b);
      const py=Math.round(half-(ct*depth+RELIEF_GAIN*st*z)*scale);
      if(py<0||py>=L){prevY=-1;continue;}
      let start=prevY<0?py:prevY;
      let end=py;
      if(start>end){start=py;end=prevY;}
      for(let i=start*L+col,last=end*L+col;i<=last;i+=L)packedPixels[i]=pixel;
      prevY=py;
    }
  }
  reliefCtx.putImageData(reliefPixels,0,0);
  ctx.fillStyle=colorString(c);ctx.fillRect(0,0,w,h);
  const extent=size*1.5;
  ctx.drawImage(relief,(w-extent)/2,(h-extent)/2,extent,extent);
}
function drawSurface(ctx,w,h,size,u,style,halo=null){
  const field=visualWater(u);
  if(!gpuTried){
    gpuTried=true;
    try{gpuSurface=makeGPUSurface();}catch(e){console.warn('Wave surface rendering uses Canvas fallback:',e);}
  }
  let rendered=false;
  if(gpuSurface){
    try{rendered=gpuSurface(ctx,w,h,size,field,style,halo);}catch(e){console.warn('Wave surface rendering switched to Canvas fallback:',e);}
    if(!rendered)gpuSurface=null;
  }
  if(!rendered)drawCPUSurface(ctx,w,h,size,field,style,halo);
  const renderer=rendered?'webgl2':'canvas2d';
  if(ctx.canvas?.dataset && ctx.canvas.dataset.renderer!==renderer)ctx.canvas.dataset.renderer=renderer;
}
let cameraDirty=false;
function bindCamera(){
  const fingers=new Map();
  let pending=0,dragDirection=1,firstMove=false;
  function change(yaw,tilt,zoom){
    if(busy)return;
    camera.yaw=((yaw%360)+360)%360;
    camera.tilt=Math.max(0,Math.min(86,tilt));
    camera.zoom=Math.max(.7,Math.min(4,zoom));
    cameraDirty=true;
    if(!pending)pending=requestAnimationFrame(()=>{pending=0;if(!busy&&!playing&&cameraDirty)render(current);});
  }
  function reset(){change(0,0,1);}
  $('overhead').onclick=reset;
  $('oblique').onclick=()=>change(camera.yaw,78,camera.zoom);
  view.ondblclick=reset;
  view.onpointerdown=e=>{
    if(busy||e.button!==0||fingers.size>=2)return;
    firstMove=true;dragDirection=1;
    view.focus({preventScroll:true});view.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId,[e.clientX,e.clientY]);view.classList.add('dragging');
  };
  function distance(){const [a,b]=fingers.values();return Math.hypot(a[0]-b[0],a[1]-b[1]);}
  view.onpointermove=e=>{
    const old=fingers.get(e.pointerId);
    if(!old||busy)return;
    const pinch=fingers.size===2?distance():0;
    fingers.set(e.pointerId,[e.clientX,e.clientY]);
    if(pinch>0){change(camera.yaw,camera.tilt,camera.zoom*distance()/pinch);return;}
    const width=Math.max(320,view.clientWidth),height=Math.max(200,view.clientHeight);
    if(firstMove&&e.clientY!==old[1]){
      if(camera.tilt===0&&e.clientY<old[1])dragDirection=-1;
      firstMove=false;
    }
    const tilt=camera.tilt+dragDirection*(e.clientY-old[1])*155/height;
    change(camera.yaw+(e.clientX-old[0])*330/width,tilt,camera.zoom);
  };
  view.onpointerup=view.onpointercancel=view.onlostpointercapture=e=>{
    fingers.delete(e.pointerId);if(!fingers.size)view.classList.remove('dragging');
  };
  view.addEventListener('wheel',e=>{
    if(busy||e.ctrlKey||e.metaKey)return;
    e.preventDefault();
    const dy=e.deltaY*(e.deltaMode===1?18:e.deltaMode===2?240:1);
    change(camera.yaw,camera.tilt,camera.zoom*Math.exp(-Math.max(-300,Math.min(300,dy))*.0014));
  },{passive:false});
  view.onkeydown=e=>{
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    const {yaw,tilt,zoom}=camera;
    switch(e.key){
      case 'ArrowLeft':change(yaw-10,tilt,zoom);break;
      case 'ArrowRight':change(yaw+10,tilt,zoom);break;
      case 'ArrowUp':change(yaw,tilt-5,zoom);break;
      case 'ArrowDown':change(yaw,tilt+5,zoom);break;
      case '+':case '=':change(yaw,tilt,zoom*1.1);break;
      case '-':change(yaw,tilt,zoom/1.1);break;
      case '0':case 'Home':reset();break;
      default:return;
    }
    e.preventDefault();
  };
}

// Static bed relief is independent of the wave solver. Cache both the lighting
// and the camera projection, so playback needs only one additional blit.
const bedLighting=new WeakMap();
function shadeBed(bed){
  if(bedLighting.has(bed))return bedLighting.get(bed);
  const {h}=bed, tone=new Float32Array(h.length);
  let lo=Infinity,hi=-Infinity;
  for(const d of h){lo=Math.min(lo,d);hi=Math.max(hi,d);}
  const span=Math.max(hi-lo,1e-6);
  for(let j=1;j<N-1;j++)for(let i=1;i<N-1;i++){
    const k=j*N+i;
    const gx=h[k+1]-h[k-1],gy=h[k+N]-h[k-N];
    const light=Math.tanh((-.8*gx+.6*gy)/(DX*span));
    tone[k]=Math.max(-1,Math.min(1,.79-1.74*(h[k]-lo)/span+.68*light));
  }
  bedLighting.set(bed,tone);
  return tone;
}
const bedLayer=document.createElement('canvas');
bedLayer.width=bedLayer.height=640;
const bedCtx=bedLayer.getContext('2d'),bedPixels=bedCtx.createImageData(640,640);
let bedProjectionKey='';
function projectBed(wave,style){
  const key=[wave.floor,camera.yaw,camera.tilt,style].join('/');
  if(key===bedProjectionKey)return;
  const [co,si,ct,st]=cameraBasis(),tone=shadeBed(wave.bed),h=wave.bed.h;
  const L=bedLayer.width,scale=L/24,data=bedPixels.data;
  const gain=style==='field' ? 1 : style==='water' ? .53 : .64;
  data.fill(0);
  // Sweep each column from far to near. The same camera basis projects
  // the water, with negative height here for the submerged terrain.
  for(let col=0;col<L;col++){
    const right=(col+.5)/scale-12;
    const bound=Math.sqrt(144-right*right);
    let prev=-1;
    for(let d=bound;d>=-bound;d-=1/scale){
      const x=(co*right-si*d+12)/DX,y=(si*right+co*d+12)/DX;
      const i=x|0,j=y|0,k=i+j*N,p=x-i,q=y-j;
      const a=(1-p)*(1-q),b=p*(1-q),c=(1-p)*q,e=p*q;
      const depth=a*h[k]+b*h[k+1]+c*h[k+N]+e*h[k+N+1];
      const py=Math.floor(L/2-scale*(ct*d-st*(.22+.54*depth)));
      if(py<0||py>=L){prev=-1;continue;}
      const t=a*tone[k]+b*tone[k+1]+c*tone[k+N]+e*tone[k+N+1];
      const alpha=255*smooth((141-right*right-d*d)/63);
      const gray=128+126*t*gain;
      const start=prev<0?py:Math.min(prev,py),end=Math.max(prev,py);
      for(let row=start;row<=end;row++){
        const n=4*(row*L+col);
        data[n]=gray;data[n+1]=gray;data[n+2]=gray;data[n+3]=alpha;
      }
      prev=py;
    }
  }
  bedCtx.putImageData(bedPixels,0,0);
  bedProjectionKey=key;
}
function drawBed(ctx,w,h,size,wave,style,opacity){
  if(wave.floor==='flat'||opacity<=0)return;
  projectBed(wave,style);
  ctx.save();
  // Neutral gray is transparent in overlay mode. Preserve the hue of
  // crests and troughs and avoid painting an opaque rectangle at the edges.
  ctx.globalCompositeOperation='overlay';
  ctx.globalAlpha=opacity;
  ctx.drawImage(bedLayer,(w-size)/2,(h-size)/2,size,size);
  ctx.restore();
}
