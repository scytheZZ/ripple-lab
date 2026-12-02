// Senados (2026), Phys. Educ. 61 055049. Coordinates increase upward.
const N=420, DX=24/(N-1), DT=.3*DX, LAST=Math.round(10/DT);
const names=['圆形','不规则形','三瓣形','细长椭圆','五角星形','三个相邻波峰','手绘轮廓'];
const coord=i=>-12+i*DX;
const damping=new Float64Array(N*N);
for(let j=0;j<N;j++) for(let i=0;i<N;i++){
  const s=Math.max(0,(Math.max(Math.abs(coord(i)),Math.abs(coord(j)))-10)/2);
  damping[j*N+i]=1.5*DT*s*s;
}
function inside(x,y,points){
  let hit=false;
  for(let i=0,j=points.length-1;i<points.length;j=i++){
    const [a,b]=points[i],[c,d]=points[j];
    if((b>y)!==(d>y) && x<(c-a)*(y-b)/(d-b)+a) hit=!hit;
  }
  return hit;
}
function initial(id,points=[]){
  const field=new Float64Array(N*N), angle=25*Math.PI/180;
  const peak=(x,y)=>Math.exp(-(x**4+y**4));
  let max=0;
  for(let j=0;j<N;j++) for(let i=0;i<N;i++){
    const x=coord(i),y=coord(j),r=Math.hypot(x,y),a=Math.atan2(y,x);
    let z;
    switch(id){
      case 0: z=Math.exp(-((r/1.2)**4));break;
      case 1: z=Math.exp(-((r/(1.2*(1+.3*Math.cos(2*a)+.2*Math.sin(3*a))))**4))-.4*Math.exp(-(((x-.6)/.5)**2+((y+.4)/.4)**2));break;
      case 2: z=Math.exp(-((r/(1.2*(1+.3*Math.cos(3*a))))**6));break;
      case 3:{
        const u=(x*Math.cos(angle)+y*Math.sin(angle))/(1.7*1.2);
        const v=(-x*Math.sin(angle)+y*Math.cos(angle))/(.6*1.2);
        z=Math.exp(-((u*u+v*v)**2));break;
      }
      case 4: z=Math.exp(-((r/(1.2*(1+.32*Math.cos(5*a))))**6));break;
      case 5: z=peak((x+.7)/.6,(y+.05)/.6)+.85*peak((x-.55)/.55,(y-.35)/.55)+.70*peak((x-.05)/.5,(y+.65)/.5);break;
      case 6: z= Math.abs(x)<=2.5 && Math.abs(y)<=2.5 && inside(x,y,points)?1:0;break;
      default: throw Error('未知初始形状');
    }
    field[j*N+i]=z; max=Math.max(max,Math.abs(z));
  }
  if(!max) throw Error('轮廓太小，请画大一些。');
  if(id===6){
    // A repeated binomial filter gives the mask a smooth, finite-width edge.
    const tmp=new Float64Array(N*N);
    for(let pass=0;pass<12;pass++){
      for(let k=N;k<field.length-N;k++) tmp[k]=(field[k-1]+2*field[k]+field[k+1])/4;
      for(let k=N;k<field.length-N;k++) field[k]=(tmp[k-N]+2*tmp[k]+tmp[k+N])/4;
    }
    max=field.reduce((a,b)=>Math.max(a,b),0);
  }
  for(let k=0;k<field.length;k++) field[k]/=max;
  return field;
}
class Wave{
  constructor(id,points){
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
      const {u,prev,next}=this,first=this.n===0;
      for(let j=1;j<N-1;j++) for(let k=j*N+1,end=(j+1)*N-1;k<end;k++){
        const lap=u[k+N]+u[k-N]+u[k+1]+u[k-1]-4*u[k];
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
