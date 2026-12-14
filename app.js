const $=id=>document.getElementById(id);
let spec={id:4,points:[]},wave,current=0,playing=false,busy=false,cancelled=false;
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
function fieldImage(u,c){
  const style=$('style').value,table=tables[style],ctx=c.getContext('2d'),im=ctx.createImageData(N,N);
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){
    const k=(N-1-j)*N+i,p=4*(j*N+i);
    let value=u[k];
    if(style==='water'&&i>0&&j>0&&i<N-1&&j<N-1){
      value=.14*u[k]+2.5*(u[k+1]-u[k-1]) + 1.8*(u[k+N]-u[k-N]);
    }
    const color=table[Math.max(0,Math.min(1024,Math.round((value+.45)*1024/.9)))];
    im.data[p]=color[0];im.data[p+1]=color[1];im.data[p+2]=color[2];im.data[p+3]=255;
  }
  ctx.putImageData(im,0,0);
}
function refreshLook(){
  const [width,height]=sizes[$('aspect').value];view.width=width;view.height=height;
  fieldImage(wave.start,buffer);thumbnail.getContext('2d').drawImage(buffer,168,168,84,84,0,0,84,84);
  const style=$('style').value,bar=document.createElement('span');bar.className='bar';
  bar.style.background='linear-gradient(to right,'+palettes[style].map(c=>'rgb('+c.join(',')+')').join(',')+')';
  $('legend').replaceChildren(...(style==='water'?['水面侧光 · 亮暗表示模拟光照']:['位移 η　波谷',bar,'波峰　±0.45']));
}
function buildWave(){wave=new Wave(spec.id,spec.points);$('shape').value=spec.id;refreshLook();}
function render(n){
  current=n;$('time').value=n;$('clock').textContent='t* '+(n*DT).toFixed(2);
  wave.seek(n);fieldImage(wave.u,buffer);
  const g=view.getContext('2d'),{width:w,height:h}=view,size=Math.min(w,h),unit=size/24;
  g.fillStyle='rgb('+palettes[$('style').value][2].join(',')+')';g.fillRect(0,0,w,h);
  g.drawImage(buffer,(w-size)/2,(h-size)/2,size,size);
  let msg='';
  if($('overlay').checked && n>=Math.round(1/DT) && n<=Math.round(7.5/DT)){
    const m=measure(wave);g.fillStyle='#f59f23';
    for(const [x,y] of m.points)g.fillRect(w/2+x*unit-1,h/2-y*unit-1,2,2);
    if(m.mean){
      g.beginPath();g.setLineDash([6,5]);g.strokeStyle='#ffffff';g.lineWidth=2;g.arc(w/2,h/2,m.mean*unit,0,2*Math.PI);g.stroke();g.setLineDash([]);
      msg='平均半径 '+m.mean.toFixed(3)+'　σ '+m.sd.toFixed(3)+'　A '+(100*m.ratio).toFixed(2)+'%';
    }else msg='检出 '+m.points.length+'/360 个方向';
  }else if($('overlay').checked)msg='测量区间为 t* = 1 至 7.5';
  $('metric').textContent=msg||names[spec.id]+'　·　'+w+' × '+h;
  g.fillStyle='#10292be8';g.fillRect(16,16,106,127);g.drawImage(thumbnail,21,21,96,96);g.fillStyle='#e5eee8';g.font='15px sans-serif';g.fillText('初始形状 ×5',25,136);
  g.font='18px sans-serif';const label=names[spec.id]+'　t* '+(n*DT).toFixed(2);
  const tw=g.measureText(label).width;g.fillStyle='#10292be8';g.fillRect(w-tw-40,h-42,tw+24,31);g.fillStyle='#fff';g.fillText(label,w-tw-28,h-20);
  if(msg){g.font='16px sans-serif';g.fillStyle='#10292be8';g.fillRect(12,h-42,g.measureText(msg).width+20,31);g.fillStyle='#fff';g.fillText(msg,22,h-20);}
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
  finally{controls.forEach(el=>el.disabled=false);busy=false;document.body.classList.remove('exporting');$('cancel').hidden=true;render(before);}
}
function guard(fn){return (...args)=>{if(!busy)return fn(...args);};}
$('shape').innerHTML=names.map((s,k)=>'<option value="'+k+'">'+s+'</option>').join('');
$('shape').onchange=guard(e=>{const id=Number(e.target.value);if(id===DRAWN){e.target.value=spec.id;openEditor();return;}stop();spec={id,points:[]};buildWave();render(0);});
$('draw').onclick=guard(openEditor);
for(const id of ['style','aspect'])$(id).onchange=guard(()=>{refreshLook();render(current);});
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
$('time').max=LAST;$('time').oninput=guard(e=>{stop();render(+e.target.value);});
$('overlay').onchange=guard(()=>render(current));$('mp4').onclick=exportVideo;$('cancel').onclick=()=>cancelled=true;
$('png').onclick=guard(()=>{const out=view;out.toBlob(b=>b&&saveBlob(b,'ripple-frame.png'));});
$('save').onclick=guard(()=>saveBlob(new Blob([JSON.stringify({version:3,spec,style:$('style').value,aspect:$('aspect').value,step:current,overlay:$('overlay').checked,speed:$('speed').value})],{type:'application/json'}),'ripple-config.json'));
$('load').onclick=guard(()=>$('file').click());
$('file').onchange=async e=>{
  try{
    const file=e.target.files[0];if(!file)return;if(file.size>1500000)throw Error();
    const v=JSON.parse(await file.text()),twoPanels=v.version===1 && v.specs?.length===2;
    if((!twoPanels && (![2,3].includes(v.version) || !Object.hasOwn(sizes,v.aspect) || !Object.hasOwn(palettes,v.style)))||!Number.isInteger(v.step)||v.step<0||v.step>LAST||!['0.25','.25','.5','1','2'].includes(v.speed)||typeof v.overlay!=='boolean')throw Error();
    const selected=twoPanels?v.specs[1]:v.spec;
    if(!selected||!Number.isInteger(selected.id)||!Object.hasOwn(names,selected.id)
      ||!Array.isArray(selected.points)||selected.points.length>MAX_DRAW_POINTS
      ||!selected.points.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&Math.abs(n)<=DRAW_RADIUS)))throw Error();
    const retired=v.version<3 && selected.id===URCHIN;
    const next=retired?{id:0,points:[]}:selected;
    const loadedWave=new Wave(next.id,next.points);
    stop();spec=next;wave=loadedWave;$('shape').value=spec.id;
    $('aspect').value=twoPanels?'wide':v.aspect;$('style').value=twoPanels?'field':v.style;
    refreshLook();$('overlay').checked=v.overlay;$('speed').value=v.speed==='0.25'?'.25':v.speed;render(v.step);
    const message=twoPanels?'旧版配置已载入，显示原右侧实验。':'实验配置已载入。';
    notice(message+(retired?' 已移除的预设已换成圆形。':''));
  }catch{notice('无法载入：请选择本模拟器保存的有效配置。');}finally{e.target.value='';}
};
$('present').onclick=guard(async()=>{document.body.classList.add('present');try{await document.documentElement.requestFullscreen();}catch{}});
$('leave').onclick=()=>{document.body.classList.remove('present');if(document.fullscreenElement)document.exitFullscreen();};
document.onfullscreenchange=()=>{if(!document.fullscreenElement)document.body.classList.remove('present');};
document.onkeydown=e=>{if(busy||$('editor').open)return;if(e.code==='Space' && !['BUTTON','INPUT','SELECT','SUMMARY'].includes(e.target.tagName)){e.preventDefault();play();}if(e.key==='Escape')document.body.classList.remove('present');};
render(Math.round(4/DT));
