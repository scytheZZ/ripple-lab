// Senados (2026), Phys. Educ. 61 055049. Coordinates increase upward.
const N=420, DX=24/(N-1), DT=.3*DX, LAST=Math.round(10/DT);
const HEART=1, URCHIN=5, DRAWN=6, HUMAN=7, TRIANGLE=8, SQUARE=9;
const names=['圆形','心形','三瓣形','细长椭圆','五角星形','海胆形','手绘轮廓','人形','三角形','正方形'];
const DRAW_RADIUS=2.4, MAX_DRAW_POINTS=16000;
const coord=i=>-12+i*DX;
const damping=new Float64Array(N*N);
for(let j=0;j<N;j++) for(let i=0;i<N;i++){
  const s=Math.max(0,(Math.max(Math.abs(coord(i)),Math.abs(coord(j)))-10)/2);
  damping[j*N+i]=1.5*DT*s*s;
}
const heart=Array.from({length:192},(_,i)=>{
  const a=i*2*Math.PI/192;
  return [.09375*16*Math.sin(a)**3,
    .09375*(13*Math.cos(a)-5*Math.cos(2*a)-2*Math.cos(3*a)-Math.cos(4*a)+2.5)];
});
const spineCount=20;
const urchin=Array.from({length:spineCount},(_,i)=>{
  const a=i*2*Math.PI/spineCount;
  const tip=1.58+.17*Math.cos(7*a)+.10*Math.sin(3*a);
  return [[a-.11,.92],[a,tip],[a+.11,.92]].map(([angle,r])=>
    [r*Math.cos(angle),r*Math.sin(angle)]);
}).flat();

// An in-plane silhouette (arms out, legs apart), not an impact model.
const silhouetteSide=[
 [0,2.08],[.23,2.02],[.36,1.88],[.40,1.65],[.33,1.46],[.18,1.34],
 [.17,1.18],[.39,1.14],[.79,1.05],[1.18,1.10],[1.53,1.16],[1.66,1.13],
 [1.70,1.02],[1.64,.93],[1.36,.85],[1.10,.80],[.79,.78],[.47,.83],
 [.39,.47],[.42,.19],[.60,-.30],[.76,-.85],[.91,-1.38],[1.02,-1.70],
 [.98,-1.83],[.76,-1.87],[.63,-1.77],[.50,-1.41],[.34,-.98],[.20,-.58],[0,-.32]
];
const humanSource=(()=>{
 const points=silhouetteSide.concat(silhouetteSide.slice(1,-1).reverse().map(([x,y])=>[-x,y]));
 let area2=0,cy=0;
 for(let i=0;i<points.length;i++){
  const [x,y]=points[i],[a,b]=points[(i+1)%points.length],c=x*b-a*y;
  area2+=c;cy+=(y+b)*c;
 }
 cy/=3*area2;
 const scale=Math.sqrt((Math.PI*1.2**2*Math.sqrt(Math.log(2)))/(Math.abs(area2)/2));
 return points.map(([x,y])=>[scale*x,scale*(y-cy)]);
})();
function humanField(){
 let a=outlineField(humanSource),b=new Float64Array(a.length);
 // A grid-scale edge transition suppresses raster ringing without blurring the artwork itself.
 for(let p=0;p<2;p++){
  for(let j=1;j<N-1;j++)for(let i=1;i<N-1;i++){
   const k=j*N+i;
   b[k]=(4*a[k]+a[k-1]+a[k+1]+a[k-N]+a[k+N])/8;
  }
  [a,b]=[b,a];
 }
 return a;
}

function outlineField(points){
  if(points.length<3)throw Error('请画出有面积的轮廓。');
  const field=new Float64Array(N*N);
  const samples=8, sub=DX/samples, origin=coord(0)-DX/2;
  const edges=[];
  let bottom=Infinity,top=-Infinity;
  for(let i=0,j=points.length-1;i<points.length;j=i++){
    const [x0,y0]=points[j],[x1,y1]=points[i];
    if(y0===y1)continue;
    edges.push({x0,y0,slope:(x1-x0)/(y1-y0),min:Math.min(y0,y1),max:Math.max(y0,y1)});
    bottom=Math.min(bottom,y0,y1);
    top=Math.max(top,y0,y1);
  }
  const subIndex=x=>Math.ceil((x-origin)/sub-.5);
  // Sample each row of subpixels with the even-odd fill rule used by the editor.
  for(let row=Math.max(0,subIndex(bottom));row<Math.min(N*samples,subIndex(top));row++){
    const y=origin+(row+.5)*sub, crossings=[];
    for(const edge of edges){
      if(y>=edge.min && y<edge.max)crossings.push(edge.x0+(y-edge.y0)*edge.slope);
    }
    crossings.sort((a,b)=>a-b);
    const offset=Math.floor(row/samples)*N;
    for(let i=0;i+1<crossings.length;i+=2){
      const end=Math.min(N*samples,subIndex(crossings[i+1]));
      for(let col=Math.max(0,subIndex(crossings[i]));col<end;col++){
        field[offset+Math.floor(col/samples)]+=1/(samples*samples);
      }
    }
  }
  if(!field.some(value=>value>0))throw Error('轮廓太小，请画大一些。');
  return field;
}
function initial(id,points=[]){
  if(id===TRIANGLE)return outlineField([[0,1.71],[-1.481,-.855],[1.481,-.855]]);
  if(id===SQUARE)return outlineField([[-.98,-.98],[.98,-.98],[.98,.98],[-.98,.98]]);
  if(id===HUMAN)return humanField();
  if(id===HEART)return outlineField(heart);
  if(id===URCHIN)return outlineField(urchin);
  if(id===DRAWN)return outlineField(points);
  const field=new Float64Array(N*N), angle=25*Math.PI/180;
  let max=0;
  for(let j=0;j<N;j++) for(let i=0;i<N;i++){
    const x=coord(i),y=coord(j),r=Math.hypot(x,y),a=Math.atan2(y,x);
    let z;
    switch(id){
      case 0: z=Math.exp(-((r/1.2)**4));break;
      case 2: z=Math.exp(-((r/(1.2*(1+.3*Math.cos(3*a))))**6));break;
      case 3:{
        const u=(x*Math.cos(angle)+y*Math.sin(angle))/(1.7*1.2);
        const v=(-x*Math.sin(angle)+y*Math.cos(angle))/(.6*1.2);
        z=Math.exp(-((u*u+v*v)**2));break;
      }
      case 4: z=Math.exp(-((r/(1.2*(1+.32*Math.cos(5*a))))**6));break;
      default: throw Error('未知初始形状');
    }
    field[j*N+i]=z; max=Math.max(max,Math.abs(z));
  }
  for(let k=0;k<field.length;k++) field[k]/=max;
  return field;
}
// Dimensionless linear shallow-water model. Bed is static during each run.
const floors={flat:'平底',square:'方形波纹底',triangle:'三角形波纹底',heart:'心形波纹底',custom:'手绘沟壑'};
const smooth=x=>{x=Math.min(1,Math.max(0,x));return x*x*(3-2*x)};
const bedCache=new Map();
function travelGradient(){
  // Construct a smooth target travel-time field; invert |grad T|² to depth.
  // Never used as a mask on wave height or in the renderer.
  const radius=[.56,.85,1.04,1.11,1.12,1.07,.99,.92,.87,.85,.87,.94,1.14];
  const a=new Float64Array(N*N),tmp=new Float64Array(N*N),sig=.39/DX;
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){
    const x=coord(i),y=coord(j),r=Math.hypot(x,y),p=Math.atan2(Math.abs(x),y)*12/Math.PI;
    const b=Math.min(11,Math.floor(p)),q=radius[b]+(p-b)*(radius[b+1]-radius[b]);
    a[j*N+i]=r*(1+smooth((r-1)/4)*(1/q-1));
  }
  const weights=Array.from({length:Math.ceil(3*sig)+1},(_,i)=>Math.exp(-i*i/(2*sig*sig)));
  const norm=2*weights.reduce((s,v)=>s+v,0)-1;
  function blur(src,dst,step){
    for(let j=0;j<N;j++)for(let i=0;i<N;i++){
      const k=j*N+i,lo=step===1?i:j,hi=N-1-lo;
      let t=src[k];
      for(let d=1;d<weights.length;d++) t+=weights[d]*(src[k-step*Math.min(d,lo)]+src[k+step*Math.min(d,hi)]);
      dst[k]=t/norm;
    }
  }
  blur(a,tmp,1);blur(tmp,a,N);
  return a;
}
function terrain(key){
 if(bedCache.has(key))return bedCache.get(key);
 const h=key==='custom'?carve(channels):new Float32Array(N*N).fill(1),tx=new Float32Array(N*N),ty=new Float32Array(N*N);
 const travel=key==='heart'?travelGradient():null;
 if(key!=='flat'&&key!=='custom')for(let j=1;j<N-1;j++)for(let i=1;i<N-1;i++){
   const x=coord(i),y=coord(j),r=Math.hypot(x,y),k=j*N+i;
   let v;
   if(travel){
     const gx=(travel[k+1]-travel[k-1])/(2*DX),gy=(travel[k+N]-travel[k-N])/(2*DX);
     v=Math.max(.085,Math.min(2.5,1/(gx*gx+gy*gy)));
   }else{
     const sq=key==='square',sector=2*Math.PI/(sq?4:3);
     const theta=Math.atan2(x,y)-(sq?Math.PI/4:0);
     const d=r*Math.sin(theta-sector*Math.round(theta/sector));
     v=(sq?1:.85)*(.64+(sq ? .95 : 2.15)*Math.exp(-((d/(sq?1.14:1.22))**2)));
   }
   h[k]=1+smooth((r-.75)/2)*(v-1);
 }
 for(let k=0;k<h.length-N;k++){tx[k]=.5*(h[k]+h[k+1]);ty[k]=.5*(h[k]+h[k+N]);}
 const bed={h,tx,ty};bedCache.set(key,bed);return bed;
}
class Wave{
  constructor(id,points,floor=$('floor').value){this.floor=floor;this.bed=terrain(floor);
    this.start=initial(id,points); this.checkpoints=new Map();this.reset();
  }
  reset(){this.u=this.start.slice();this.prev=new Float64Array(N*N);this.next=new Float64Array(N*N);this.n=0;}
  seek(target){
    if(target<this.n){
      const saved=Math.floor(target/100)*100;
      if(this.checkpoints.has(saved)){
        const [p,u]=this.checkpoints.get(saved);this.prev.set(p);this.u.set(u);this.n=saved;
      }else this.reset();
    }
    while(this.n<target){
      const {u,prev,next}=this,first=this.n===0,{tx,ty}=this.bed,flat=this.floor==="flat";
      for(let j=1;j<N-1;j++) for(let k=j*N+1,end=(j+1)*N-1;k<end;k++){
        const lap=flat?u[k+N]+u[k-N]+u[k+1]+u[k-1]-4*u[k]:
          tx[k]*(u[k+1]-u[k])+tx[k-1]*(u[k-1]-u[k])+ty[k]*(u[k+N]-u[k])+ty[k-N]*(u[k-N]-u[k]);
        next[k]=first?u[k]+.045*lap:(2*u[k]-(1-damping[k])*prev[k]+.09*lap)/(1+damping[k]);
      }
      this.prev=u;this.u=next;this.next=prev;this.n++;
      if(this.n%100===0 && !this.checkpoints.has(this.n))this.checkpoints.set(this.n,[this.prev.slice(),this.u.slice()]);
    }
  }
}
const rays=Array.from({length:360},(_,a)=>[Math.cos(a*Math.PI/180),Math.sin(a*Math.PI/180)]);
function measure(w){
  const dr=DX/2,radii=[],points=[],samples=new Float64Array(Math.floor(11.9/dr)+1);
  for(const [cos,sin] of rays){
    let max=0;
    for(let j=0;j<samples.length;j++){
      const x=(12+j*dr*cos)/DX,y=(12+j*dr*sin)/DX,i=Math.floor(x),k=Math.floor(y)*N+i;
      const a=x-i,b=y-Math.floor(y),u=w.u;
      samples[j]=(1-b)*((1-a)*u[k]+a*u[k+1])+b*((1-a)*u[k+N]+a*u[k+N+1]);
      max=Math.max(max,samples[j]);
    }
    if(max<=0)continue;
    for(let j=samples.length-2;j>0;j--)if(samples[j]>=max*.25 && samples[j]>samples[j-1] && samples[j]>=samples[j+1]){
      const r=dr*j;radii.push(r);points.push([r*cos,r*sin]);break;
    }
  }
  if(radii.length!==360)return {points};
  const mean=radii.reduce((s,r)=>s+r,0)/360;
  const sd=Math.sqrt(radii.reduce((s,r)=>s+(r-mean)**2,0)/360);
  return {points,mean,sd,ratio:sd/mean};
}

