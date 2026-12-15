// Single-track, constant-frame-rate ISO BMFF writer. Each sample is one chunk.
// Prefer H.264/AVCC via WebCodecs. A JPEG track also works offline without WebCodecs.
const bytes=(...a)=>Uint8Array.from(a);
const word=n=>bytes(n>>>8,n),long=n=>bytes(n>>>24,n>>>16,n>>>8,n),ascii=s=>bytes(...Array.from(s,c=>c.charCodeAt(0)));
function join(...parts){const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let k=0;for(const p of parts){out.set(p,k);k+=p.length;}return out;}
const zeros=n=>new Uint8Array(n);
const box=(type,...p)=>join(long(8+p.reduce((n,b)=>n+b.length,0)),ascii(type),...p);
const full=(type,flags,...p)=>box(type,long(flags),...p);
function mp4(frames,width,height,fps,config){
  const count=frames.length,scale=fps*1000,dur=count*1000;
  const matrix=join(long(65536),long(0),long(0),long(0),long(65536),long(0),long(0),long(0),long(0x40000000));
  const ftyp=box('ftyp',ascii('isom'),long(512),ascii(config?'isomiso2avc1mp41':'isomiso2mp41'));
  const entry=box(config?'avc1':'jpeg',zeros(6),word(1),zeros(16),word(width),word(height),long(72*65536),long(72*65536),long(0),word(1),zeros(32),word(24),word(65535),...(config?[box('avcC',config)]:[]));
  let offset=ftyp.length+8;
  const offsets=frames.map(f=>{const n=offset;offset+=f.data.length;return long(n);});
  const keys=frames.flatMap((f,i)=>f.key?[long(i+1)]:[]);
  const table=box('stbl',full('stsd',0,long(1),entry),full('stts',0,long(1),long(count),long(1000)),
    full('stsc',0,long(1),long(1),long(1),long(1)),full('stsz',0,long(0),long(count),...frames.map(f=>long(f.data.length))),
    full('stco',0,long(count),...offsets),full('stss',0,long(keys.length),...keys));
  const media=box('mdia',full('mdhd',0,zeros(8),long(scale),long(dur),word(0x55c4),word(0)),
    full('hdlr',0,long(0),ascii('vide'),zeros(12),ascii('Ripple video\0')),
    box('minf',full('vmhd',1,zeros(8)),box('dinf',full('dref',0,long(1),full('url ',1))),table));
  const track=box('trak',full('tkhd',7,zeros(8),long(1),long(0),long(dur),zeros(16),matrix,long(width*65536),long(height*65536)),media);
  const moov=box('moov',full('mvhd',0,zeros(8),long(scale),long(dur),long(65536),word(256),zeros(10),matrix,zeros(24),long(2)),track);
  return new Blob([ftyp,long(offset-ftyp.length),ascii('mdat'),...frames.map(f=>f.data),moov],{type:'video/mp4'});
}
async function encodeMovie(canvas,total,fps,paint,progress){
  const frames=[];let description,encoder,encoderError;
  const options={codec:'avc1.42E01F',width:canvas.width,height:canvas.height,bitrate:4500000,framerate:fps,latencyMode:'realtime',avc:{format:'avc'}};
  try{
    if(window.VideoEncoder && (await VideoEncoder.isConfigSupported(options)).supported){
      encoder=new VideoEncoder({error:e=>{encoderError=e;},output:(chunk,meta)=>{
        if(meta?.decoderConfig?.description) description=new Uint8Array(meta.decoderConfig.description).slice();
        const data=new Uint8Array(chunk.byteLength);chunk.copyTo(data);
        frames.push({data,key:chunk.type==='key',ts:chunk.timestamp});
      }});
      encoder.configure(options);
      for(let i=0;i<total;i++){
        await paint(i);const f=new VideoFrame(canvas,{timestamp:Math.round(i*1e6/fps)});
        try{encoder.encode(f,{keyFrame:i%fps===0});}finally{f.close();}
        if(encoder.encodeQueueSize>6)await encoder.flush();
        if(encoderError)throw encoderError;progress(i,total);
      }
      await encoder.flush();
      if(description && frames.length===total && frames.every((f,i)=>!i||f.ts>frames[i-1].ts))
        return mp4(frames,canvas.width,canvas.height,fps,description);
    }
  }catch(e){if(e.name==='AbortError')throw e;console.info('Using JPEG MP4 fallback',e);}
  finally{if(encoder && encoder.state!=='closed')encoder.close();}
  frames.length=0;
  for(let i=0;i<total;i++){
    await paint(i);
    const jpg=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('视频帧生成失败')), 'image/jpeg',.86));
    frames.push({key:true,data:new Uint8Array(await jpg.arrayBuffer())});progress(i,total);
  }
  return mp4(frames,canvas.width,canvas.height,fps);
}

