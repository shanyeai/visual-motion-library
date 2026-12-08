export const templates = [
  {type:"title",name:"章节标题",text:"让想法动起来",subtitle:"从一个点，到一条完整的故事",bg:"#161829",accent:"#ff986f",duration:4,speed:1,amount:5},
  {type:"flow",name:"流程卡片",text:"从素材到成片",subtitle:"选动效 · 改内容 · 连成片",bg:"#171d24",accent:"#8ee6c1",duration:5,speed:1,amount:3},
  {type:"orbit",name:"空间轨道",text:"把重点带到眼前",subtitle:"用运动引导视线",bg:"#161a32",accent:"#a6abff",duration:5,speed:1,amount:8},
];
export const clamp = (value,min,max) => Math.min(max,Math.max(min,value));
export const seconds = clip => clip.type === "video" ? clip.out - clip.in : clip.duration;
export const makeScene = template => ({...template,id:crypto.randomUUID()});
const W=1280,H=720;
const ease = t => 1-(1-clamp(t,0,1))**3;

function box(c,x,y,w,h,r,fill,stroke) {
  c.beginPath();
  c.roundRect(x,y,w,h,r);
  if(fill){ c.fillStyle=fill; c.fill(); }
  if(stroke){ c.strokeStyle=stroke; c.stroke(); }
}
function label(c,value,x,y,size,color="#fff",weight=600,align="left",width=W-120) {
  c.fillStyle=color;
  c.font=weight+" "+size+"px 'Microsoft YaHei', 'PingFang SC', sans-serif";
  c.textAlign=align;
  c.fillText(value,x,y,width);
}
function line(c,x,y,x2,y2) {
  c.beginPath(); c.moveTo(x,y); c.lineTo(x2,y2); c.stroke();
}
function backdrop(c,clip) {
  const gradient=c.createRadialGradient(915,330,5,915,330,640);
  gradient.addColorStop(0,clip.accent+"33");
  gradient.addColorStop(1,clip.accent+"00");
  c.fillStyle=gradient; c.fillRect(0,0,W,H);
  c.strokeStyle="#ffffff10"; c.lineWidth=1;
  for(let x=32;x<W;x+=48) line(c,x,35,x,H-35);
  for(let y=40;y<H;y+=48) line(c,32,y,W-32,y);
}
function textLayer(c,id,name,text,x,baseline,size,color,weight,maxWidth=W-120,alpha=1,style={}){
  const value=style.text??text, fill=style.color??color;
  c.font=weight+" "+size+"px 'Microsoft YaHei', 'PingFang SC', sans-serif";
  const width=Math.max(24,Math.min(maxWidth,c.measureText(value).width));
  const top=baseline-size*.88;
  return {id,name,x,y:top,w:width,h:size*1.14,text:value,color:fill,draw(ctx){
    ctx.globalAlpha=alpha;
    label(ctx,value,0,baseline-top,size,fill,weight,"left",maxWidth);
  }};
}

function rings(c,clip,t,x,y,orbit){
  c.translate(x,y);
  c.rotate(orbit?-.22:-.4);
  if(orbit){
    for(let i=0;i<3;i++){
      c.strokeStyle=clip.accent+"69"; c.lineWidth=2;
      c.beginPath(); c.ellipse(0,0,120+i*32,52+i*22,0,0,Math.PI*2); c.stroke();
    }
    for(let i=0;i<clip.amount;i++){
      const angle=i/clip.amount*Math.PI*2+t*(.58+(i%3)*.15);
      const r=i%3,radius=5+(Math.sin(angle)+1)*3;
      const px=Math.cos(angle)*(120+r*32),py=Math.sin(angle)*(52+r*22);
      box(c,px-radius,py-radius,radius*2,radius*2,radius,clip.accent);
    }
  }else{
    for(let i=0;i<clip.amount;i++){
      const phase=t*.68+i*.16,r=62+i*18;
      c.strokeStyle=i===0?clip.accent:clip.accent+"75";
      c.lineWidth=i===0?4:2;
      c.beginPath(); c.ellipse(0,0,r*1.42,r*.74,phase,0,Math.PI*2); c.stroke();
    }
  }
  const radius=orbit?18:12;
  c.shadowBlur=orbit?34:24; c.shadowColor=clip.accent;
  box(c,-radius,-radius,radius*2,radius*2,radius,clip.accent);
}

function describeLayers(c,clip,time){
  const t=time*clip.speed, style=id=>clip.layers?.[id]||{};
  const text=(id,name,x,y,size,color,weight,width,alpha)=>textLayer(c,id,name,clip[id==="heading"?"text":"subtitle"],x,y,size,color,weight,width,alpha,style(id));
  const group=(name,x,y,radius,orbit)=>{
    const accent=style("graphic").color??clip.accent;
    return {id:"graphic",name,x:x-radius,y:y-radius,w:radius*2,h:radius*2,color:accent,
      draw:ctx=>rings(ctx,{...clip,accent},t,radius,radius,orbit)};
  };
  if(clip.type==="title"){
    const a=ease(t*2.3),dy=(1-a)*24,alpha=.2+.8*a,accent=style("rule").color??clip.accent;
    const radius=Math.min(340,(62+(clip.amount-1)*18)*1.42+12);
    return [group("环线",929,350,radius,false),
      {id:"rule",name:"标题短线",x:90,y:235+dy,w:52,h:8,color:accent,draw(ctx){
        ctx.globalAlpha=alpha;
        box(ctx,0,0,52,5,2,accent);
      }},
      text("heading","标题",90,337+dy,76,"#ffffff",750,700,alpha),
      text("subtitle","副标题",92,402+dy,31,"#d6d6eb",450,640,alpha)];
  }
  if(clip.type==="orbit"){
    return [text("heading","标题",84,311,63,"#ffffff",740,600),text("subtitle","副标题",86,374,29,"#d5dbf8",450,550),
      group("轨道与粒子",943,353,195,true)];
  }
  const count=clip.amount,gap=28,width=(1100-gap*(count-1))/count;
  const cards=Array.from({length:count},(_,i)=>{
    const id="card-"+(i+1),a=ease((t-i*.26)*1.9);
    const accent=style(id).color??clip.accent;
    const caption=style(id).text??"";
    return {id,name:"卡片 "+(i+1),x:90+i*(width+gap),y:324+(1-a)*24,w:width,h:174,text:caption,color:accent,card:true,draw(ctx){
      ctx.globalAlpha=.22+.78*a;
      ctx.lineWidth=2;
      box(ctx,0,0,width,174,15,"#212d35",accent+"88");
      box(ctx,19,22,33,33,16,accent);
      label(ctx,String(i+1),35.5,46,19,"#122329",700,"center");
      if(caption) label(ctx,caption,62,46,23,"#ffffff",620,"left",Math.max(25,width-80));
      box(ctx,19,92,width-38,8,4,accent+"38");
      box(ctx,19,92,(width-38)*a,8,4,accent);
      box(ctx,19,117,(width-38)*.63,6,3,"#ffffff36");
    }};
  });
  return [text("heading","标题",85,157,68,"#ffffff",750),text("subtitle","副标题",87,214,28,"#bccbd2",450),...cards];
}

export function sceneLayers(c,clip,time){
  if(!clip || !["title","flow","orbit"].includes(clip.type)) return [];
  const layers=describeLayers(c,clip,time).map(layer=>{
    const style=clip.layers?.[layer.id]||{};
    return {...layer,x:layer.x+(style.x??0),y:layer.y+(style.y??0),scale:style.scale??1,
      order:style.order,hidden:!!style.hidden};
  });
  return layers.map((layer,i)=>({...layer,order:layer.order??i})).sort((a,b)=>a.order-b.order);
}

function drawLayers(c,clip,time){
  const layers=sceneLayers(c,clip,time).filter(layer=>!layer.hidden);
  if(clip.type==="flow"){
    const cards=layers.filter(layer=>layer.card).sort((a,b)=>a.id.localeCompare(b.id));
    c.strokeStyle=clip.accent;
    c.lineWidth=1;
    for(let i=1;i<cards.length;i++){
      const a=cards[i-1],b=cards[i];
      line(c,a.x+a.w*a.scale,a.y+87*a.scale,b.x,b.y+87*b.scale);
    }
  }
  for(const layer of layers){
    c.save(); c.translate(layer.x,layer.y); c.scale(layer.scale,layer.scale);
    layer.draw(c);
    c.restore();
  }
  return layers;
}

export function paint(canvas,clip,time,video,captions=[],hasTimeline=false) {
  const c=canvas.getContext("2d");
  c.save(); c.scale(canvas.width/W,canvas.height/H);
  c.fillStyle=clip?.bg || "#181920"; c.fillRect(0,0,W,H);
  let hits=[];
  if(!clip && !hasTimeline){
    label(c,"添加镜头后开始预览",W/2,H/2,34,"#c6c5cf",500,"center");
  }else if(clip?.type==="video"){
    if(video?.readyState>=2){
      const ratio=Math.min(W/video.videoWidth,H/video.videoHeight);
      const w=video.videoWidth*ratio,h=video.videoHeight*ratio;
      c.drawImage(video,(W-w)/2,(H-h)/2,w,h);
    }
  }else if(clip){
    backdrop(c,clip);
    hits=drawLayers(c,clip,time);
  }
  const stacks={top:0,center:0,bottom:0};
  for(const caption of captions){
    if(!caption.text.trim()) continue;
    const height=caption.size+24,level=stacks[caption.anchor];
    stacks[caption.anchor]+=height+8;
    const baseY=caption.anchor==="top"?48+level:caption.anchor==="center"?H/2-height/2+level:H-44-height-level;
    c.font="620 "+caption.size+"px 'Microsoft YaHei', 'PingFang SC', sans-serif";
    const width=Math.min(1152,c.measureText(caption.text).width+44);
    const x=(W-width)/2+(caption.x??0),y=baseY+(caption.y??0);
    hits.push({id:"caption:"+caption.id,name:"字幕",x,y,w:width,h:height,scale:1,caption:caption.id});
    box(c,x,y,width,height,8,"#101117df");
    if(caption.accent) box(c,x+9,y+8,4,height-16,2,caption.accent);
    label(c,caption.text,x+width/2,y+(height+caption.size*.68)/2,caption.size,caption.color,620,"center",width-36);
  }
  c.restore();
  return hits;
}

