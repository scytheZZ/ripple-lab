const $=id=>document.getElementById(id);
let specs=[{id:0,points:[]},{id:4,points:[]}],waves=[],current=0,playing=false,busy=false,cancelled=false;
const canvases=[],buffers=[],thumbs=[],metrics=[];
const stops=[[-.45,150,153,244],[-.12,75,95,154],[0,16,45,48],[.08,27,113,102],[.21,91,212,161],[.45,218,247,168]];
const lut=Array.from({length:1025},(_,i)=>{
  const z=i/1024*.9-.45;let k=1;while(k<stops.length-1 && stops[k][0]<z)k++;
  const a=stops[k-1],b=stops[k],f=(z-a[0])/(b[0]-a[0]);
  return [1,2,3].map(c=>Math.round(a[c]+(b[c]-a[c])*f));
});
function canvas(w,h=w){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
function fieldImage(u,c){
  const ctx=c.getContext('2d'),im=ctx.createImageData(N,N);
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){
    const p=4*(j*N+i),color=lut[Math.max(0,Math.min(1024,Math.round((u[(N-1-j)*N+i]+.45)*1024/.9)))];
    im.data[p]=color[0];im.data[p+1]=color[1];im.data[p+2]=color[2];im.data[p+3]=255;
  }
  ctx.putImageData(im,0,0);
}
function buildWave(i){
  const spec=specs[i];waves[i]=new Wave(spec.id,spec.points);
  fieldImage(waves[i].start,buffers[i]);thumbs[i].getContext('2d').drawImage(buffers[i],168,168,84,84,0,0,84,84);
  $('sel'+i).value=spec.id;$('title'+i).textContent=['左侧','右侧'][i]+' · '+names[spec.id];
}
function render(n){
  current=n;$('time').value=n;$('clock').textContent='t* '+(n*DT).toFixed(2);
  waves.forEach((w,i)=>{
    w.seek(n);fieldImage(w.u,buffers[i]);
    const g=canvases[i].getContext('2d'),size=600,unit=size/24;
    g.drawImage(buffers[i],0,0,size,size);
    let msg='测量关闭';
    if($('overlay').checked && n>=Math.round(1/DT) && n<=Math.round(7.5/DT)){
      const m=measure(w);g.fillStyle='#ffbe5a';
      for(const [x,y] of m.points)g.fillRect(size/2+x*unit-1,size/2-y*unit-1,2,2);
      if(m.mean){
        g.beginPath();g.setLineDash([5,6]);g.strokeStyle='#eff9e5';g.lineWidth=1.5;g.arc(300,300,m.mean*unit,0,2*Math.PI);g.stroke();g.setLineDash([]);
        msg='平均半径 '+m.mean.toFixed(3)+'　σ '+m.sd.toFixed(3)+'　A '+(100*m.ratio).toFixed(2)+'%';
      }else msg='检出 '+m.points.length+'/360 个方向，指标暂缺';
    }else if($('overlay').checked)msg='测量区间为 t* = 1 至 7.5';
    metrics[i].textContent=msg;
    g.fillStyle='#0c292a';g.fillRect(12,12,88,105);g.strokeStyle='#48695c';g.strokeRect(12.5,12.5,87,104);
    g.drawImage(thumbs[i],15,14,82,80);g.fillStyle='#c7e2d4';g.font='14px sans-serif';g.fillText('初始形状 ×5',18,111);
    g.fillStyle='#c4ded0';g.font='16px monospace';g.fillText('t* '+(n*DT).toFixed(2),size-110,size-18);
  });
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
    if(steps)render(Math.min(LAST,current+steps));
    if(current===LAST)stop();else requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}
function notice(msg){$('status').textContent=msg;}
function saveBlob(blob,name){const a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
function composite(out){
  const g=out.getContext('2d');g.fillStyle='#0c2526';g.fillRect(0,0,1280,720);
  g.fillStyle='#e2f2de';g.font='bold 27px sans-serif';g.fillText('波纹实验室',36,40);
  g.font='17px sans-serif';g.fillText('水面位移 η   ·   固定色域 ±0.45',900,39);
  canvases.forEach((c,i)=>{
    const x=36+i*634;g.fillStyle='#cce8db';g.font='21px sans-serif';g.fillText(names[specs[i].id],x,75);
    g.drawImage(c,x,88,578,578);g.font='17px sans-serif';g.fillText(metrics[i].textContent,x,698);
  });
}
async function exportVideo(){
  if(busy)return;stop();busy=true;cancelled=false;const before=current;
  document.body.classList.add('exporting');$('cancel').hidden=false;
  const out=canvas(1280,720),fps=24,total=Math.round(10*fps/Number($('speed').value))+1;
  try{
    notice('正在生成 MP4…');const movie=await encodeMovie(out,total,fps,async i=>{
      if(cancelled)throw new DOMException('取消','AbortError');
      render(Math.round(i/(total-1)*LAST));composite(out);
      if(i%4===0)await new Promise(r=>setTimeout(r,0));
    },(i,n)=>notice('正在导出 MP4　'+Math.round((i+1)*100/n)+'%'));
    saveBlob(movie,'ripple-experiment.mp4');notice('MP4 已生成。');
  }catch(e){notice(e.name==='AbortError'?'已取消导出。':'导出失败：'+e.message);}
  finally{busy=false;document.body.classList.remove('exporting');$('cancel').hidden=true;render(before);}
}
function guard(fn){return (...args)=>{if(!busy)return fn(...args);};}
for(let i=0;i<2;i++){
  const section=document.createElement('article');section.className='panel';
  section.innerHTML='<div class="panelhead"><strong id="title'+i+'"></strong><div><select aria-label="'+['左','右'][i]+'侧形状" id="sel'+i+'">'+names.map((s,k)=>'<option value="'+k+'">'+s+'</option>').join('')+'</select> <button id="draw'+i+'">手绘</button></div></div><canvas class="view" width="600" height="600" aria-label="波场"></canvas><output class="metrics"></output>';
  $('panels').append(section);canvases.push(section.querySelector('canvas'));buffers.push(canvas(N));thumbs.push(canvas(84));metrics.push(section.querySelector('output'));
  $('sel'+i).onchange=guard(e=>{
    const id=Number(e.target.value);if(id===6){e.target.value=specs[i].id;openEditor(i);return;}
    stop();specs[i]={id,points:[]};buildWave(i);render(0);
  });
  $('draw'+i).onclick=guard(()=>openEditor(i));buildWave(i);
}
let editing=0,points=[],drawing=false,ready=false;
function padPaint(){
  const g=$('pad').getContext('2d');g.fillStyle='#102d30';g.fillRect(0,0,360,360);g.strokeStyle='#395554';
  g.beginPath();g.moveTo(180,0);g.lineTo(180,360);g.moveTo(0,180);g.lineTo(360,180);g.stroke();
  if(!points.length)return;g.beginPath();points.forEach(([x,y],i)=>g[i?'lineTo':'moveTo']((x+2.4)*75,(2.4-y)*75));
  if(!drawing){g.closePath();g.fillStyle='#519b82';g.fill();}g.strokeStyle='#9ee6bc';g.lineWidth=2;g.stroke();
}
function clearPad(){points=[];ready=false;drawing=false;$('apply').disabled=true;$('hint').textContent='在中央画一个轮廓，松手后自动闭合。';padPaint();}
function openEditor(i){stop();editing=i;clearPad();$('editor').showModal();}
function addPoint(e){
  const rect=$('pad').getBoundingClientRect();
  const clamp=z=>Math.max(-2.4,Math.min(2.4,z));
  const p=[clamp((e.clientX-rect.left)/rect.width*4.8-2.4),clamp(2.4-(e.clientY-rect.top)/rect.height*4.8)];
  const last=points.at(-1);if(points.length<1000 && (!last||Math.hypot(last[0]-p[0],last[1]-p[1])>.025))points.push(p);
}
$('pad').onpointerdown=e=>{clearPad();drawing=true;$('pad').setPointerCapture(e.pointerId);addPoint(e);padPaint();};
$('pad').onpointermove=e=>{if(drawing){addPoint(e);padPaint();}};
$('pad').onpointercancel=clearPad;
$('pad').onpointerup=e=>{
  if(!drawing)return;addPoint(e);drawing=false;padPaint();
  try{const temp=canvas(N);fieldImage(initial(6,points),temp);$('pad').getContext('2d').drawImage(temp,168,168,84,84,0,0,360,360);
    ready=true;$('hint').textContent='平滑后的初始位移预览，可应用或重画。';
  }catch(err){$('hint').textContent=err.message;}
  $('apply').disabled=!ready;
};
$('apply').onclick=()=>{if(!ready)return;specs[editing]={id:6,points};buildWave(editing);render(0);$('editor').close();};
$('clear').onclick=clearPad;$('close').onclick=()=>$('editor').close();
$('play').onclick=play;$('replay').onclick=guard(()=>{stop();render(0);play();});
$('time').max=LAST;$('time').oninput=guard(e=>{stop();render(+e.target.value);});
$('overlay').onchange=guard(()=>render(current));$('mp4').onclick=exportVideo;$('cancel').onclick=()=>cancelled=true;
$('png').onclick=guard(()=>{const out=canvas(1280,720);composite(out);out.toBlob(b=>b&&saveBlob(b,'ripple-frame.png'));});
$('save').onclick=guard(()=>saveBlob(new Blob([JSON.stringify({version:1,specs,step:current,overlay:$('overlay').checked,speed:$('speed').value})],{type:'application/json'}),'ripple-config.json'));
$('load').onclick=guard(()=>$('file').click());
$('file').onchange=async e=>{
  try{
    const file=e.target.files[0];if(!file)return;if(file.size>200000)throw Error();
    const v=JSON.parse(await file.text());if(v.version!==1||v.specs?.length!==2||!Number.isInteger(v.step)||v.step<0||v.step>LAST||!['0.25','.25','.5','1','2'].includes(v.speed)||typeof v.overlay!=='boolean')throw Error();
    for(const s of v.specs){
      if(!Number.isInteger(s.id)||s.id<0||s.id>6||!Array.isArray(s.points)||s.points.length>1000 || !s.points.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&Math.abs(n)<=2.4)))throw Error();
      if(s.id===6)initial(6,s.points);
    }
    stop();specs=v.specs;buildWave(0);buildWave(1);$('overlay').checked=v.overlay;$('speed').value=v.speed==='0.25'?'.25':v.speed;render(v.step);notice('实验配置已载入。');
  }catch{notice('无法载入：请选择本模拟器保存的有效配置。');}finally{e.target.value='';}
};
$('present').onclick=guard(async()=>{document.body.classList.add('present');try{await document.documentElement.requestFullscreen();}catch{}});
$('leave').onclick=()=>{document.body.classList.remove('present');if(document.fullscreenElement)document.exitFullscreen();};
document.onfullscreenchange=()=>{if(!document.fullscreenElement)document.body.classList.remove('present');};
document.onkeydown=e=>{if(busy||$('editor').open)return;if(e.code==='Space' && !['BUTTON','INPUT','SELECT','SUMMARY'].includes(e.target.tagName)){e.preventDefault();play();}if(e.key==='Escape')document.body.classList.remove('present');};
render(Math.round(4/DT));
