const $=id=>document.getElementById(id);
let spec={id:0,points:[]},wave,current=0,playing=false,busy=false,cancelled=false;
const sizes={wide:[1280,720],tall:[720,1280],square:[960,960],classic:[1024,768],portrait:[768,1024]};
const palettes={
  field:[[150,153,244],[75,95,154],[16,45,48],[27,113,102],[91,212,161],[218,247,168]],
  thermal:[[31,61,145],[82,151,201],[235,230,210],[244,163,89],[202,71,44],[105,26,48]],
  ink:[[17,22,27],[82,87,87],[195,193,183],[223,219,204],[238,234,219],[255,254,244]],
  water:[[5,40,53],[18,77,91],[47,119,130],[80,153,157],[145,202,197],[234,253,232]]
};
const levels=[-.45,-.12,0,.08,.21,.45];
const tables={};
for(const [key,colors] of Object.entries(palettes)){
  tables[key]=Array.from({length:1025},(_,i)=>{
    const z=i*.9/1024-.45;let k=1;while(k<5 && levels[k]<z)k++;
    const f=(z-levels[k-1])/(levels[k]-levels[k-1]);
    return colors[k].map((v,c)=>Math.round(colors[k-1][c]+(v-colors[k-1][c])*f));
  });
}
function canvas(w,h=w){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
const view=$('view'), buffer=canvas(N),thumbnail=canvas(84);
// Purely visible soft edge for cut-out presets: never added to wave.start or wave.u.
const sourceTint={field:[48,143,109],water:[51,136,111],ink:[122,127,123],thermal:[210,146,104]};
const auraWeights=Array.from({length:15},(_,i)=>Math.exp(-.5*((i-7)/2.65)**2));
const auraWeightSum=auraWeights.reduce((a,b)=>a+b,0);
let startAura=null;
function makeStartAura(id,u){
  if(id!==HEART&&id!==HUMAN&&id!==URCHIN&&id!==TRIANGLE&&id!==SQUARE)return null;
  const halo=new Float32Array(N*N), tmp=new Float32Array(N*N);
  let minX=N,minY=N,maxX=-1,maxY=-1;
  for(let y=0;y<N;y++)for(let x=0;x<N;x++)if(u[y*N+x]>.001){
    minX=Math.min(minX,x);maxX=Math.max(maxX,x);
    minY=Math.min(minY,y);maxY=Math.max(maxY,y);
  }
  const left=Math.max(7,minX-7),right=Math.min(N-8,maxX+7);
  for(let y=minY;y<=maxY;y++)for(let x=left;x<=right;x++){
    const k=y*N+x;let v=0;
    for(let d=-7;d<=7;d++)v+=auraWeights[d+7]*u[k+d];
    tmp[k]=v/auraWeightSum;
  }
  const top=Math.max(7,minY-7),bottom=Math.min(N-8,maxY+7);
  for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
    const k=y*N+x;
    const outside=1-Math.min(1,1.8*u[k]);
    if(outside<.01)continue;
    let v=0;
    for(let d=-7;d<=7;d++)v+=auraWeights[d+7]*tmp[k+d*N];
    halo[k]=Math.min(.36, .94*outside*v/auraWeightSum);
  }
  return halo;
}
function fieldImage(u,c,halo=null){
  const style=$('style').value,table=tables[style], tint=sourceTint[style],ctx=c.getContext('2d'),im=ctx.createImageData(N,N);
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){
    const k=(N-1-j)*N+i,p=4*(j*N+i);
    let value=u[k];
    if(style==='water'&&i>0&&j>0&&i<N-1&&j<N-1){
      value=.14*u[k]+2.5*(u[k+1]-u[k-1]) + 1.8*(u[k+N]-u[k-N]);
    }
    const color=table[Math.max(0,Math.min(1024,Math.round((value+.45)*1024/.9)))];
    const a=halo?halo[k]:0;
    im.data[p]=color[0]+a*(tint[0]-color[0]);
    im.data[p+1]=color[1]+a*(tint[1]-color[1]);
    im.data[p+2]=color[2]+a*(tint[2]-color[2]);
    im.data[p+3]=255;
  }
  ctx.putImageData(im,0,0);
}
function refreshLook(){
  const [width,height]=sizes[$('aspect').value];view.width=width;view.height=height;
  fieldImage(wave.start,buffer,startAura);thumbnail.getContext('2d').drawImage(buffer,168,168,84,84,0,0,84,84);
  const style=$('style').value,bar=document.createElement('span');bar.className='bar';
  view.parentElement.style.backgroundColor='rgb('+palettes[style][2].join(',')+')';
  bar.style.background='linear-gradient(to right,'+palettes[style].map(c=>'rgb('+c.join(',')+')').join(',')+')';
  $('legend').replaceChildren(...(style==='water'?['水面侧光 · 亮暗表示模拟光照']:['位移 η　波谷',bar,'波峰　±0.45']));
}
function syncShapeControl(){
  const custom=spec.id===DRAWN;
  $('shape').value=custom?'':String(spec.id);
  $('shape-custom').hidden=!custom;
}
function syncBedControls(){
  $('compareBed').hidden=!channels.length||!['flat','custom'].includes(wave.floor);
  $('compareBed').textContent=wave.floor==='custom'?'对比平底':'回到沟壑';
  $('bedControls').hidden=wave.floor==='flat';
  $('bedTransparency').disabled=busy||!$('showBed').checked;
  $('bedPercent').textContent=$('bedTransparency').value+'%';
}
function setWave(nextWave){
  wave=nextWave;syncBedControls();$('floor').value=wave.floor;
  startAura=makeStartAura(spec.id,wave.start);
  syncShapeControl();
}
function buildWave(){setWave(new Wave(spec.id,spec.points));refreshLook();}
function render(n){
  cameraDirty=false;
  current=n;$('time').value=n;$('clock').textContent='t* '+(n*DT).toFixed(2);
  wave.seek(n);
  const g=view.getContext('2d'),{width:w,height:h}=view,size=Math.min(w,h)*camera.zoom;
  g.fillStyle='rgb('+palettes[$('style').value][2].join(',')+')';g.fillRect(0,0,w,h);
  if(camera.tilt===0){
    fieldImage(visualWater(wave.u),buffer,n===0?startAura:null);
    g.save();g.translate(w/2,h/2);g.rotate(camera.yaw*Math.PI/180);
    g.drawImage(buffer,-size/2,-size/2,size,size);g.restore();
  }else drawSurface(g,w,h,size,wave.u,$('style').value,n===0?startAura:null);
  if($('showBed').checked)drawBed(g,w,h,size,wave,$('style').value,1-Number($('bedTransparency').value)/100);
  $('angle').textContent='俯角 '+Math.round(90-camera.tilt)+'° · 方位 '+(Math.round(camera.yaw)%360)+'° · '+camera.zoom.toFixed(1)+'×';
  $('metric').textContent=names[spec.id]+'　·　'+floors[wave.floor]+'　·　'+(camera.tilt?'斜视投影，波高已放大。':'俯视图　·　'+w+' × '+h);
  g.fillStyle='#10292be8';g.fillRect(16,16,106,127);g.drawImage(thumbnail,21,21,96,96);g.fillStyle='#e5eee8';g.font='15px sans-serif';g.fillText('初始形状 ×5',25,136);
  g.font='18px sans-serif';const label=names[spec.id]+' × '+floors[wave.floor]+'　t* '+(n*DT).toFixed(2);
  const tw=g.measureText(label).width;g.fillStyle='#10292be8';g.fillRect(w-tw-40,h-42,tw+24,31);g.fillStyle='#fff';g.fillText(label,w-tw-28,h-20);
}
function stop(){playing=false;$('play').textContent='播放';}
let lastWall=0,fraction=0,loop=0;
function play(){
  if(busy)return;if(playing){stop();return;}if(current===LAST)render(0);
  playing=true;$('play').textContent='暂停';lastWall=performance.now();fraction=0;const token=++loop;
  function tick(now){
    if(!playing||token!==loop)return;
    fraction+=Math.min(.15,(now-lastWall)/1000)*Number($('speed').value)/DT;lastWall=now;
    const steps=Math.floor(fraction);fraction-=steps;
    if(steps||cameraDirty)render(Math.min(LAST,current+steps));
    if(current===LAST)stop();else requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}
function notice(msg){$('status').textContent=msg;}
function saveBlob(blob,name){const a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
async function exportVideo(){
  if(busy)return;stop();busy=true;cancelled=false;const before=current;
  const controls=[...document.querySelectorAll('main button:not(#cancel),main select,main input')];controls.forEach(el=>el.disabled=true);document.body.classList.add('exporting');$('cancel').hidden=false;
  const out=view,fps=24,total=Math.round(10*fps/Number($('speed').value))+1;
  try{
    notice('正在生成 MP4…');const movie=await encodeMovie(out,total,fps,async i=>{
      if(cancelled)throw new DOMException('取消','AbortError');
      render(Math.round(i/(total-1)*LAST));
      if(i%4===0)await new Promise(r=>setTimeout(r,0));
    },(i,n)=>notice('正在导出 MP4　'+Math.round((i+1)*100/n)+'%'));
    saveBlob(movie,'ripple-experiment.mp4');notice('MP4 已生成。');
  }catch(e){notice(e.name==='AbortError'?'已取消导出。':'导出失败：'+e.message);}
  finally{controls.forEach(el=>el.disabled=false);busy=false;syncBedControls();document.body.classList.remove('exporting');$('cancel').hidden=true;render(before);}
}
function guard(fn){return (...args)=>{if(!busy)return fn(...args);};}
for(const id of [0,TRIANGLE,SQUARE,HEART,2,3,4,URCHIN,HUMAN]){const name=names[id];
  if(id===DRAWN)continue;
  const option=document.createElement('option');
  option.value=String(id);option.textContent=name;
  $('shape').append(option);
}
$('showBed').onchange=$('bedTransparency').oninput=guard(()=>{syncBedControls();render(current);});
$('floor').onchange=guard(()=>{stop();buildWave();render(0);});
$('shape').onchange=guard(e=>{
  const value=e.target.value,id=Number(value);
  if(!value||id===DRAWN||!Number.isInteger(id)||!Object.hasOwn(names,id)){syncShapeControl();return;}
  stop();spec={id,points:[]};buildWave();render(0);
});
$('draw').onclick=guard(openEditor);
for(const id of ['style','aspect'])$(id).onchange=guard(()=>{refreshLook();render(current);});
// Grid coordinates in the editor run downward. The solver's y axis runs up.
let channels=[],draft=[],pen=null,stroke=null;
const templateChannels=()=>[
 [[.125,.18],[.18,.23],[.27,.29],[.32,.32]],
 [[.72,.33],[.79,.28],[.86,.24],[.94,.18]],
 [[.10,.84],[.18,.75],[.23,.71],[.30,.66]],
 [[.73,.68],[.77,.75],[.84,.83],[.90,.88]]
].map(points=>({width:1.8,depth:2.4,points:points.map(p=>p.map(v=>Math.round(v*(N-1))))}));
function checkChannels(lines){
 if(!Array.isArray(lines)||lines.length>160)throw Error();
 let count=0,length=0;
 for(const s of lines){
  if(!s||!Number.isFinite(s.width)||s.width<.4||s.width>3||!Number.isFinite(s.depth)||s.depth<1.1||s.depth>2.5||!Array.isArray(s.points)||!s.points.length)throw Error();
  let last;
  for(const p of s.points){
   if(++count>16000||!Array.isArray(p)||p.length!==2||!p.every(v=>Number.isInteger(v)&&v>=0&&v<N))throw Error();
   if(last)length+=Math.hypot(p[0]-last[0],p[1]-last[1]);
   if(length>36000)throw Error();
   last=p;
  }
 }
}
// Width is the full width at half depth. Overlaps use the deeper channel.
function carve(lines){
 const h=new Float32Array(N*N).fill(1);
 for(const {width,depth,points} of lines){
  const radius=width/DX;
  for(let b=0;b<points.length;b++){
   const [x,y]=points[b],[u,v]=points[b?b-1:0],dx=u-x,dy=v-y;
   const steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)/radius));
   for(let n=0;n<steps;n++){
    const ax=x+dx*n/steps,ay=y+dy*n/steps,sx=dx/steps,sy=dy/steps;
    const left=Math.max(0,Math.floor(Math.min(ax,ax+sx)-radius)),right=Math.min(N-1,Math.ceil(Math.max(ax,ax+sx)+radius));
    const top=Math.max(0,Math.floor(Math.min(ay,ay+sy)-radius)),bottom=Math.min(N-1,Math.ceil(Math.max(ay,ay+sy)+radius));
    for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
     const t=Math.max(0,Math.min(1,((i-ax)*sx+(j-ay)*sy)/(sx*sx+sy*sy||1)));
     const a=i-ax-t*sx,c=j-ay-t*sy,d2=a*a+c*c;
     if(d2>=radius*radius)continue;
     const k=(N-1-j)*N+i;
     h[k]=Math.max(h[k],1+(depth-1)*smooth(1-Math.sqrt(d2)/radius));
    }
   }
  }
 }
 return h;
}
function installChannels(lines){
 channels=lines;bedCache.delete('custom');bedProjectionKey='';
 $('customOption').disabled=!lines.length;
}
const board=$('groovePad'),dialog=$('grooveDialog');
function brush(){
 return {width:+$('grooveWidth').value,depth:+$('grooveDepth').value,points:[]};
}
function brushInfo(){
 const s=brush();
 $('widthOut').textContent=(100*s.width/24).toFixed(1)+'%';
 $('depthOut').textContent=s.depth.toFixed(1)+'×';
}
function drawDraft(){
 const ctx=board.getContext('2d'),L=board.width;
 ctx.fillStyle='#102d30';ctx.fillRect(0,0,L,L);
 ctx.save();ctx.scale(L/N,L/N);
 ctx.strokeStyle='#9ddaca33';ctx.lineWidth=.7;ctx.setLineDash([3,5]);
 ctx.beginPath();ctx.arc(N/2,N/2,10/DX,0,Math.PI*2);ctx.stroke();
 ctx.setLineDash([]);ctx.lineCap='round';ctx.lineJoin='round';
 for(const s of draft){
  if(!s.points.length)continue;
  ctx.beginPath();const [x,y]=s.points[0];ctx.moveTo(x+.5,y+.5);
  for(const [a,b] of s.points)ctx.lineTo(a+.5,b+.5);
  if(s.points.length===1)ctx.lineTo(x+.51,y+.51);
  for(const f of [1.75,1.35,1,.6]){
   ctx.strokeStyle='rgba(93,180,188,'+(.06+.26*(s.depth-1)/1.5)+')';
   ctx.lineWidth=f*s.width/DX;ctx.stroke();
  }
  ctx.lineWidth=1.8;ctx.strokeStyle='#ff796f';ctx.stroke();
 }
 ctx.beginPath();ctx.arc(N/2,N/2,6,0,Math.PI*2);ctx.fillStyle='#8af4bf';ctx.fill();
 ctx.restore();
 $('grooveUndo').disabled=$('grooveClear').disabled=$('grooveApply').disabled=!draft.length;
 $('strokeCount').textContent=draft.length+' 笔';
}
function openGrooves(){
 stop();draft=channels.slice();pen=null;stroke=null;brushInfo();drawDraft();dialog.showModal();
}
function addPoint(e){
 const r=board.getBoundingClientRect(),toGrid=t=>Math.max(0,Math.min(N-1,Math.floor(t*N)));
 const p=[toGrid((e.clientX-r.left)/r.width),toGrid((e.clientY-r.top)/r.height)];
 const q=stroke.points.at(-1);
 if(!q||q[0]!==p[0]||q[1]!==p[1])stroke.points.push(p);
 try{checkChannels(draft)}catch{stroke.points.pop();if(!stroke.points.length)draft.pop();pen=null;stroke=null;drawDraft();$('strokeCount').textContent='笔迹已达上限';return;}
 drawDraft();
}
board.onpointerdown=e=>{
 if(pen!==null||e.button!==0||draft.length>=160)return;
 e.preventDefault();pen=e.pointerId;board.setPointerCapture(pen);
 stroke=brush();draft.push(stroke);addPoint(e);
};
board.onpointermove=e=>{if(e.pointerId===pen)addPoint(e)};
board.onpointerup=e=>{if(e.pointerId===pen){addPoint(e);pen=null;stroke=null}};
board.onpointercancel=board.onlostpointercapture=e=>{if(e.pointerId===pen){pen=null;stroke=null}};
$('grooveWidth').oninput=$('grooveDepth').oninput=brushInfo;
$('grooveUndo').onclick=()=>{if(pen===null){draft.pop();drawDraft()}};
$('grooveClear').onclick=()=>{if(pen===null){draft=[];drawDraft()}};
$('grooveSample').onclick=()=>{if(pen===null){draft=templateChannels();drawDraft()}};
$('grooveCancel').onclick=()=>dialog.close();
$('grooveApply').onclick=()=>{
 if(!draft.length||pen!==null)return;
 installChannels(draft.slice());dialog.close();
 $('floor').value='custom';$('showBed').checked=true;
 if(+$('bedTransparency').value===100)$('bedTransparency').value=45;
 Object.assign(camera,{yaw:0,tilt:0,zoom:1});
 buildWave();render(0);play();
};
$('grooveOpen').onclick=guard(openGrooves);
$('compareBed').onclick=guard(()=>{
 stop();const step=current;
 $('floor').value=wave.floor==='custom'?'flat':'custom';
 buildWave();render(step);
});

buildWave();
const pad=$('pad');
let points=[],activePointer=null,ready=false,tooManyPoints=false;
function padPaint(){
  const g=pad.getContext('2d'),scale=pad.width/(2*DRAW_RADIUS);
  g.fillStyle='#102d30';g.fillRect(0,0,360,360);g.strokeStyle='#395554';g.lineWidth=1;
  g.beginPath();g.moveTo(180,0);g.lineTo(180,360);g.moveTo(0,180);g.lineTo(360,180);g.stroke();
  if(!points.length)return;
  g.beginPath();points.forEach(([x,y],i)=>g[i?'lineTo':'moveTo']((x+DRAW_RADIUS)*scale,(DRAW_RADIUS-y)*scale));
  if(activePointer===null){g.closePath();g.fillStyle='#519b82';g.fill('evenodd');}
  g.strokeStyle='#9ee6bc';g.lineWidth=2;g.stroke();
}
function clearPad(){points=[];ready=false;activePointer=null;tooManyPoints=false;$('apply').disabled=true;$('hint').textContent='在中央画一个轮廓，松手后自动闭合。';padPaint();}
function openEditor(){stop();clearPad();$('editor').showModal();}
function addPoints(e){
  const rect=pad.getBoundingClientRect(),span=2*DRAW_RADIUS;
  const clamp=z=>Math.max(-DRAW_RADIUS,Math.min(DRAW_RADIUS,z));
  for(const sample of [...(e.getCoalescedEvents?.()??[]),e]){
    const x=clamp((sample.clientX-rect.left)/rect.width*span-DRAW_RADIUS);
    const y=clamp(DRAW_RADIUS-(sample.clientY-rect.top)/rect.height*span);
    const last=points.at(-1);
    if(last && last[0]===x && last[1]===y)continue;
    if(points.length===MAX_DRAW_POINTS){tooManyPoints=true;return;}
    points.push([x,y]);
  }
}
pad.onpointerdown=e=>{
  if(activePointer!==null||e.button!==0)return;
  clearPad();activePointer=e.pointerId;pad.setPointerCapture(e.pointerId);addPoints(e);padPaint();
};
pad.onpointermove=e=>{if(e.pointerId===activePointer){addPoints(e);padPaint();}};
pad.onpointercancel=pad.onlostpointercapture=e=>{if(e.pointerId===activePointer)clearPad();};
pad.onpointerup=e=>{
  if(e.pointerId!==activePointer)return;
  addPoints(e);activePointer=null;padPaint();
  try{
    if(tooManyPoints)throw Error('笔迹太长，请重画一个较短的轮廓。');
    const temp=canvas(N),span=2*DRAW_RADIUS/DX,start=(N-span)/2;
    fieldImage(initial(DRAWN,points),temp);
    pad.getContext('2d').drawImage(temp,start,start,span,span,0,0,pad.width,pad.height);
    ready=true;$('hint').textContent='模拟在 t* = 0 的轮廓预览，可应用或重画。';
  }catch(err){$('hint').textContent=err.message;}
  $('apply').disabled=!ready;
};
$('apply').onclick=()=>{if(!ready)return;spec={id:DRAWN,points};buildWave();render(0);$('editor').close();};
$('clear').onclick=clearPad;$('close').onclick=()=>$('editor').close();
$('play').onclick=play;$('replay').onclick=guard(()=>{stop();render(0);play();});
$('near').onclick=guard(()=>{stop();render(Math.round(1.25/DT));});
$('far').onclick=guard(()=>{stop();render(Math.round(7.49/DT));});
$('time').max=LAST;$('time').oninput=guard(e=>{stop();render(+e.target.value);});
$('mp4').onclick=exportVideo;$('cancel').onclick=()=>cancelled=true;
$('png').onclick=guard(()=>{const out=view;out.toBlob(b=>b&&saveBlob(b,'ripple-frame.png'));});
$('save').onclick=guard(()=>saveBlob(new Blob([JSON.stringify({version:5,channels,showBed:$('showBed').checked,bedTransparency:Number($('bedTransparency').value),floor:wave.floor,camera,spec,style:$('style').value,aspect:$('aspect').value,step:current,speed:$('speed').value})],{type:'application/json'}),'ripple-config.json'));
$('load').onclick=guard(()=>$('file').click());
$('file').onchange=async e=>{
  try{
    const file=e.target.files[0];if(!file)return;if(file.size>1500000)throw Error();
    const v=JSON.parse(await file.text()),twoPanels=v.version===1 && v.specs?.length===2;
    if((!twoPanels && (![2,3,4,5].includes(v.version) || !Object.hasOwn(sizes,v.aspect) || !Object.hasOwn(palettes,v.style)))||!Number.isInteger(v.step)||v.step<0||v.step>LAST||!['0.25','.25','.5','1','2'].includes(v.speed))throw Error();
    const selected=twoPanels?v.specs[1]:v.spec;
    if(!selected||!Number.isInteger(selected.id)||!Object.hasOwn(names,selected.id)
      ||!Array.isArray(selected.points)||selected.points.length>MAX_DRAW_POINTS
      ||!selected.points.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&Math.abs(n)<=DRAW_RADIUS)))throw Error();
    const retired=v.version<3 && selected.id===URCHIN;
    const next=retired?{id:0,points:[]}:selected;
    const floor=v.version>=4?v.floor:'flat';
    if(typeof floor!=='string'||!Object.hasOwn(floors,floor))throw Error();
    const lines=v.version===5?v.channels:[];
    checkChannels(lines);
    if(floor==='custom'&&!lines.length)throw Error();
    const c=v.camera;
    if(c && (![c.yaw,c.tilt,c.zoom].every(Number.isFinite)||c.zoom<.7||c.zoom>4||c.tilt<0||c.tilt>86||c.yaw<0||c.yaw>=360))throw Error();
    const oldChannels=channels;
    let loadedWave;
    try{installChannels(lines);loadedWave=new Wave(next.id,next.points,floor);}
    catch(err){installChannels(oldChannels);throw err;}
    Object.assign(camera,c?{yaw:c.yaw,tilt:c.tilt,zoom:c.zoom}:{yaw:0,tilt:0,zoom:1});
    $('showBed').checked=typeof v.showBed==='boolean'?v.showBed:true;
    $('bedTransparency').value=Number.isInteger(v.bedTransparency)&&v.bedTransparency>=0&&v.bedTransparency<=100?v.bedTransparency:45;
    stop();spec=next;setWave(loadedWave);
    $('aspect').value=twoPanels?'wide':v.aspect;$('style').value=twoPanels?'field':v.style;
    refreshLook();$('speed').value=v.speed==='0.25'?'.25':v.speed;render(v.step);
    const message=twoPanels?'旧版配置已载入，显示原右侧实验。':'实验配置已载入。';
    notice(message+(retired?' 已移除的预设已换成圆形。':''));
  }catch{notice('无法载入：请选择本模拟器保存的有效配置。');}finally{e.target.value='';}
};
$('present').onclick=guard(async()=>{document.body.classList.add('present');try{await document.documentElement.requestFullscreen();}catch{}});
$('leave').onclick=()=>{document.body.classList.remove('present');if(document.fullscreenElement)document.exitFullscreen();};
document.onfullscreenchange=()=>{if(!document.fullscreenElement)document.body.classList.remove('present');};
document.onkeydown=e=>{if(busy||$('editor').open||dialog.open)return;if(e.code==='Space' && !['BUTTON','INPUT','SELECT','SUMMARY'].includes(e.target.tagName)){e.preventDefault();play();}if(e.key==='Escape')document.body.classList.remove('present');};
bindCamera();
render(0);
