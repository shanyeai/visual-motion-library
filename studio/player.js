import {clamp,paint,seconds} from "./scenes.js";

const nextFrame = () => new Promise(resolve=>{
  setTimeout(()=>resolve(performance.now()),1000/30);
});
function mediaEvent(video,event,signal) {
  return new Promise((resolve,reject)=>{
    if(signal.aborted){ reject(signal.reason); return; }
    if(video.error){ reject(new Error("素材无法加载")); return; }
    const timeout=setTimeout(()=>finish(new Error("素材加载超时")),8000);
    function finish(error){
      clearTimeout(timeout);
      video.removeEventListener(event,onReady);
      video.removeEventListener("error",onError);
      signal.removeEventListener("abort",onAbort);
      error ? reject(error) : resolve();
    }
    const onReady=()=>finish(),onError=()=>finish(new Error("素材无法加载")),onAbort=()=>finish(signal.reason);
    video.addEventListener(event,onReady,{once:true});
    video.addEventListener("error",onError,{once:true});
    signal.addEventListener("abort",onAbort,{once:true});
  });
}

export class Player {
  constructor(canvas,onLoading,onPaint){
    this.canvas=canvas;
    this.onPaint=onPaint;
    this.sounds=[];
    this.onLoading=onLoading;
    this.slots=[document.createElement("video"),document.createElement("video")];
    for(const video of this.slots){
      video.playsInline=true;
      video.preload="auto";
    }
  }
  async enableAudio(){
    if(!this.audio){
      this.audio=new AudioContext();
      this.mix=this.audio.createMediaStreamDestination();
      this.speakers=this.audio.createGain();
      this.speakers.connect(this.audio.destination);
      for(const video of this.slots){
        const source=this.audio.createMediaElementSource(video);
        const gain=this.audio.createGain();
        source.connect(gain);
        gain.connect(this.mix);
        gain.connect(this.speakers);
        video.level=gain;
      }
    }
    await this.audio.resume();
  }
  slot(url,avoid){
    const video=this.slots.find(item=>item.getAttribute("src")===url) || this.slots.find(item=>item!==avoid);
    if(video.getAttribute("src")!==url) video.src=url;
    return video;
  }
  cancel(){
    this.operation?.abort();
    this.stopSounds();
    for(const video of this.slots) video.pause();
    this.onLoading(false);
  }
  async prepare(clip,time,signal){
    const video=this.slot(clip.media);
    if(video.readyState<1) await mediaEvent(video,"loadedmetadata",signal);
    const target=clamp(clip.in+time,0,Math.max(0,video.duration-.035));
    if(Math.abs(video.currentTime-target)>.015){
      video.currentTime=target;
    }
    if(video.seeking) await mediaEvent(video,"seeked",signal);
    if(video.readyState<2) await mediaEvent(video,"loadeddata",signal);
    signal.throwIfAborted();
    return video;
  }
  async show(clip,time,captions,hasTimeline){
    this.cancel();
    const signal=(this.operation=new AbortController()).signal;
    if(clip?.type!=="video"){this.showFrame(clip,time,undefined,captions,hasTimeline);return;}
    this.onLoading(true);
    try{
      const video=await this.prepare(clip,time,signal);
      this.showFrame(clip,time,video,captions,hasTimeline);
    }finally{
      if(!signal.aborted) this.onLoading(false);
    }
  }
  showFrame(clip,time,video,captions,hasTimeline){
    this.lastFrame={clip,time,video,hasTimeline};
    this.onPaint?.(paint(this.canvas,clip,time,video,captions,hasTimeline),clip,time);
  }
  repaint(captions){
    if(!this.lastFrame) return;
    const {clip,time,video,hasTimeline}=this.lastFrame;
    this.showFrame(clip,time,video,captions,hasTimeline);
  }
  stopSounds(){
    for(const sound of this.sounds) sound.stop();
    this.sounds=[];
  }
  scheduleAudio(layers,from,to){
    const now=this.audio.currentTime;
    for(const {item,buffer} of layers){
      const start=Math.max(from,item.start);
      const end=Math.min(to,item.start+item.duration);
      if(end<=start || item.volume<=0) continue;
      const source=this.audio.createBufferSource(),gain=this.audio.createGain();
      source.buffer=buffer;
      gain.gain.value=item.volume/100;
      source.connect(gain);
      gain.connect(this.mix);
      gain.connect(this.speakers);
      source.addEventListener("ended",()=>{source.disconnect();gain.disconnect();},{once:true});
      source.start(now+(start-from),item.offset+(start-item.start),end-start);
      this.sounds.push(source);
    }
  }
  async run(clips,from,onFrame,recorder,{audio,captions,length}){
    this.cancel();
    const signal=(this.operation=new AbortController()).signal;
    const pictureLength=clips.reduce((sum,clip)=>sum+seconds(clip),0);
    const segments=length>pictureLength?[...clips,{type:"tail",duration:length-pictureLength}]:clips;
    let offset=0;
    for(let index=0;index<segments.length;index++){
      const segment=segments[index],clip=segment.type==="tail"?undefined:segment,duration=seconds(segment),end=offset+duration;
      if(end<=from){offset=end;continue;}
      signal.throwIfAborted();
      const start=Math.max(0,from-offset);
      let video;
      if(clip?.type==="video"){
        if(recorder?.state==="recording") recorder.pause();
        this.onLoading(true);
        video=await this.prepare(clip,start,signal);
        this.onLoading(false);
        video.level.gain.value=clip.muted?0:1;
        const next=clips.slice(index+1).find(item=>item.type==="video");
        if(next && next.media!==clip.media) this.slot(next.media,video);
      }else{
        const next=clips.slice(index+1).find(item=>item.type==="video");
        if(next) this.slot(next.media);
      }
      paint(this.canvas,clip,start,video,captions(offset+start),true);
      if(recorder?.state==="inactive") recorder.start();
      else if(recorder?.state==="paused") recorder.resume();
      if(video) await video.play();
      signal.throwIfAborted();
      this.scheduleAudio(audio,offset+start,end);
      const origin=performance.now();
      let local=start;
      while(local<duration){
        signal.throwIfAborted();
        paint(this.canvas,clip,local,video,captions(offset+local),true);
        onFrame(offset+local,clip);
        const now=await nextFrame();
        local=video?(video.ended?duration:video.currentTime-clip.in):start+(now-origin)/1000;
        if(video?.error) throw new Error("播放时读不到素材");
      }
      video?.pause();
      this.stopSounds();
      offset=end;
    }
    onFrame(offset,pictureLength<length?undefined:clips.at(-1));
  }
}
