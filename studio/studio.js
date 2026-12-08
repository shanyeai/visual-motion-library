import {clamp,paint,makeScene,sceneLayers,seconds,templates} from "./scenes.js";
import {Player} from "./player.js";
import {Timeline,packRows} from "./timeline.js";
import {PreviewEditor} from "./preview-editor.js";
import {EditHistory} from "./edit-history.js";
import {readAudio,writeAudio,waveform} from "./audio-store.js";
import {bgmCredit} from "../bgm-library.js?v=track-1";

const $=id=>document.getElementById(id);
const storageKey="visual-motion-studio-v1";
const playheadKey="visual-motion-studio-playhead";
const board=$("board"),sequence=$("sequence"),dialog=$("render-dialog");
const player=new Player($("preview"),loading=>{$("loading").hidden=!loading;},drawPreview);
const previewEditor=new PreviewEditor($("preview-editor"),{pick:pickPreview,move:movePreview,finish:finishPreview});
const timecode=value=>{
  const ticks=Math.round(value*10);
  return String(Math.floor(ticks/600)).padStart(2,"0")+":"+String(Math.floor(ticks/10)%60).padStart(2,"0")+"."+ticks%10;
};
const fallback={project:"第一条动效短片",clips:templates.map(makeScene)};
function readProject(){
  try{
    const saved=JSON.parse(localStorage.getItem(storageKey));
    if(saved && typeof saved.project==="string" && Array.isArray(saved.clips)) return saved;
  }catch{}
  return fallback;
}
const project=readProject();
let clips=project.clips,captions=project.captions??[],audio=project.audio??[];
let selected=clips[0]?.id,position=0,active,layerId=null,pendingAudio=null;
const decoded=new Map();
const maxStart=36000;
const overlay=entry=>entry?.type==="caption" || entry?.type==="audio";
const layers=()=>[...captions,...audio];
const target=()=>[...clips,...layers()].find(item=>item.id===selected);
let migrated=false,offset=0;
for(const clip of clips){
  if(clip.type==="video" && clip.text?.trim()){
    captions.push(makeScene({type:"caption",text:clip.text,start:offset,duration:seconds(clip),size:36,color:"#ffffff",anchor:"bottom",accent:clip.accent}));
    delete clip.text;
    migrated=true;
  }
  offset+=seconds(clip);
}

let tab="templates",references=null,referenceError=false,refRequest;
let bgmTracks=null,bgmRequest,bgmError=false,importingAudio=false;
const assetQueries={references:"",bgm:""};
let playing=false,exporting=false,operation=0,downloadUrl,cancelRequested=false;

function snapshot(){
  return JSON.stringify({project:$("project").value,clips,captions,audio});
}
function persist(state){
  try{
    localStorage.setItem(storageKey,state);
    $("saved").textContent="已保存到本机";
  }catch{
    $("saved").textContent="保存失败";
  }
}
const historyPanel=$("history-panel"),historyList=$("history-list"),historyToggle=$("history-toggle");
function positionHistory(){
  if(historyPanel.hidden) return;
  const anchor=historyToggle.getBoundingClientRect(),gap=6,margin=12;
  if(anchor.bottom<=0 || anchor.top>=innerHeight){setHistoryOpen(false);return;}
  const below=innerHeight-anchor.bottom-gap-margin,above=anchor.top-gap-margin;
  const up=below<230 && above>below;
  historyPanel.toggleAttribute("data-up",up);
  historyPanel.style.setProperty("--history-inset",(up?innerHeight-anchor.top+gap:anchor.bottom+gap)+"px");
  historyPanel.style.setProperty("--history-left",anchor.right-historyPanel.offsetWidth+"px");
}
function revealHistoryStep(){
  const current=historyList.querySelector('[aria-current="step"]');
  if(!current) return;
  const row=current.getBoundingClientRect(),list=historyList.getBoundingClientRect();
  if(row.top<list.top) historyList.scrollTop+=row.top-list.top;
  else if(row.bottom>list.bottom) historyList.scrollTop+=row.bottom-list.bottom;
}
function setHistoryOpen(open,focus=false){
  historyPanel.hidden=!open;
  historyToggle.setAttribute("aria-expanded",open);
  if(open){
    drawHistory();
    historyList.querySelector('[aria-current="step"]')?.focus({preventScroll:true});
  }else if(focus) historyToggle.focus({preventScroll:true});
}
function drawHistory(){
  $("undo").disabled=!history.canUndo;
  $("redo").disabled=!history.canRedo;
  if(historyPanel.hidden) return;
  const {steps,cursor}=history.view();
  const focused=historyList.contains(document.activeElement);
  const scroll=historyList.scrollTop;
  $("history-position").textContent="第 "+steps[cursor].number+" / "+steps.at(-1).number+" 步";
  historyList.replaceChildren(...steps.map(({label,number},index)=>{
    const current=index===cursor;
    const row=button("",()=>jumpHistory(index),{class:"history-row",title:label,
      ...(current?{"aria-current":"step"}:{}),...(index>cursor?{"data-future":""}:{})});
    row.replaceChildren(element("span",{class:"history-number"},String(number)),
      element("span",{class:"history-label"},label),
      current?element("span",{class:"history-mark"},"当前"):"");
    return element("li",{},row);
  }));
  historyList.scrollTop=scroll;
  positionHistory();
  revealHistoryStep();
  if(focused) historyList.querySelector('[aria-current="step"]')?.focus({preventScroll:true});
}
function save(label,group){
  const state=snapshot();
  history.record(state,group,label);
  persist(state);
  drawHistory();
}
function editInProgress(){
  return exporting || !!timeline.drag?.moved || !!previewEditor.drag?.moved;
}
function stepHistory(direction){
  if(editInProgress() || dialog.open) return;
  restoreHistory(history.step(direction));
}
function jumpHistory(index){
  if(editInProgress() || dialog.open) return;
  restoreHistory(history.jump(index));
}
function restoreHistory(state){
  drawHistory();
  if(state===null) return;
  const draft=JSON.parse(state);
  $("project").value=draft.project;
  ({clips,captions,audio}=draft);
  if(!target()){
    selected=(clips[0]??layers()[0])?.id;
    layerId=null;
  }
  active=undefined;
  drawCards();
  drawProperties();
  seek(clamp(position,0,total()));
  persist(state);
}
const pictureLength=()=>clips.reduce((sum,clip)=>sum+seconds(clip),0);
const total=()=>layers().reduce((end,item)=>Math.max(end,item.start+item.duration),pictureLength());
const activeCaptions=time=>captions.filter(caption=>time>=caption.start && time<caption.start+caption.duration);
function startOf(index){return clips.slice(0,Math.max(0,index)).reduce((sum,clip)=>sum+seconds(clip),0);}
function startOfItem(item){return overlay(item)?item.start:startOf(clips.indexOf(item));}
function lookup(time){
  let start=0;
  for(const clip of clips){
    const end=start+seconds(clip);
    if(time<end || clip===clips.at(-1) && time===end && total()===end) return [clip,clamp(time-start,0,seconds(clip))];
    start=end;
  }
  return [undefined,0];
}

const thumbs=new Map(templates.map(template=>{
  const canvas=document.createElement("canvas");
  canvas.width=320; canvas.height=180;
  paint(canvas,template,1.4);
  return [template.type,canvas.toDataURL()];
}));
function element(tag,attrs={},...children){
  const node=document.createElement(tag);
  for(const [key,value] of Object.entries(attrs)) node.setAttribute(key,value);
  node.append(...children);
  return node;
}
function thumbnail(asset){
  const src=asset.type==="video"?asset.cover:thumbs.get(asset.type);
  return src?element("img",{class:"thumb",src,alt:"",loading:"lazy",draggable:"false"}):element("span",{class:"thumb"});
}
function button(text,fn,attrs={}){
  const node=element("button",{type:"button",...attrs},text);
  node.addEventListener("click",fn);
  return node;
}
function drawAssets(){
  $("templates").setAttribute("aria-pressed",tab==="templates");
  $("references").setAttribute("aria-pressed",tab==="references");
  $("bgm").setAttribute("aria-pressed",tab==="bgm");
  $("search-wrap").hidden=tab==="templates";
  const search=$("search");
  search.placeholder=tab==="bgm"?"搜索配乐":"搜索片段";
  search.setAttribute("aria-label",search.placeholder);
  const list=$("assets");
  if(tab==="bgm"){
    if(!bgmTracks){
      list.replaceChildren(bgmError?button("重新加载 BGM 库",loadBgm):element("p",{},"正在读取 BGM 库…"));
      return;
    }
    const query=search.value.trim().toLowerCase();
    const tracks=bgmTracks.filter(track=>[track.title,track.artist,track.category,...(track.scenes??[])].join(" ").toLowerCase().includes(query));
    list.replaceChildren(...tracks.map(track=>{
      const control=button("",()=>addBgm(track.id,position),{
        class:"asset bgm-asset","aria-label":"加入音轨 "+track.title,title:track.title
      });
      control.disabled=importingAudio;
      control.append(element("span",{class:"asset-label"},
        element("span",{},track.title),element("small",{},"＋")));
      return control;
    }));
    if(!tracks.length) list.append(element("p",{},"没有找到相关配乐。"));
    return;
  }
  if(tab==="references" && !references){
    list.replaceChildren(referenceError?button("重新加载素材",loadReferences):element("p",{},"正在读取素材库…"));
    return;
  }
  const query=$("search").value.trim().toLowerCase();
  const items=tab==="templates"?templates:references.filter(item=>item.name.toLowerCase().includes(query));
  list.replaceChildren(...items.map(item=>{
    const label=element("span",{class:"asset-label"},element("span",{},item.name));
    const card=button("",()=>add(item),{class:"asset","aria-label":"添加"+item.name,title:item.name});
    card.append(label);
    return card;
  }));

  if(!items.length) list.append(element("p",{},"没有找到相关片段。"));
}
function loadBgm(){
  if(bgmRequest) return bgmRequest;
  bgmError=false;
  bgmRequest=(async()=>{
    try{
      const response=await fetch("/visual-motion-library/bgm/catalog.json");
      if(!response.ok) throw new Error();
      bgmTracks=await response.json();
      return bgmTracks;
    }catch{
      bgmError=true;
      return [];
    }finally{
      bgmRequest=null;
      if(tab==="bgm") drawAssets();
    }
  })();
  return bgmRequest;
}
async function loadReferences(){
  if(refRequest) return;
  referenceError=false;
  drawAssets();
  refRequest=(async()=>{
    try{
      const response=await fetch("/visual-motion-library/library.json");
      if(!response.ok) throw new Error();
      const {saved}=await response.json();
      references=saved.filter(card=>card.media?.startsWith("/media/") && card.mime==="video/mp4" && Number.isFinite(card.durationSeconds) && card.durationSeconds>=.1).map(card=>({
        type:"video",name:card.title,media:"/visual-motion-library"+card.media,cover:card.cover ? "/visual-motion-library"+card.cover : undefined,source:card.url,limit:card.durationSeconds,in:0,out:card.durationSeconds,
        bg:"#15151b",muted:false
      }));
    }catch{ referenceError=true; }
    finally{refRequest=null; drawAssets();}
  })();
}

function timeItem(card,item,lane,start,duration,row=0){
  card.dataset.lane=lane;
  card.dataset.start=start;
  card.style.setProperty("--start",start);
  card.style.setProperty("--span",duration);
  card.style.setProperty("--row",row);
}
function drawLayers(id,items,lane,empty){
  const {entries,count}=packRows(items);
  $("track-grid").style.setProperty(lane==="caption"?"--sub-rows":"--audio-rows",count);
  const cards=entries.map(({item,row})=>{
    const name=lane==="caption"?(item.text||"空白字幕"):item.name;
    const icon=element("span",{class:"lane-icon","aria-hidden":"true"},lane==="caption"?"T":"♪");
    const aria=(lane==="caption"?"字幕 ":"音频 ")+name;
    const card=element("div",{class:"timeline-item layer "+lane,"data-id":item.id,"aria-pressed":item.id===selected});
    const body=button("",()=>{if(!timeline.suppressClick) select(item.id);},
      {class:"layer-body","aria-label":aria,title:name,"aria-pressed":item.id===selected});
    timeItem(card,item,lane,item.start,item.duration,row);
    if(lane==="audio" && item.peaks?.length){
      body.append(element("span",{class:"layer-wave","aria-hidden":"true"},
        ...item.peaks.map(peak=>element("i",{style:"--peak:"+Math.max(7,peak)}))));
    }
    body.append(icon,element("span",{class:"layer-name"},name));
    card.append(body,trimHandle(item,"start"),trimHandle(item,"end"));
    return card;
  });
  $(id).replaceChildren(...(cards.length?cards:[element("span",{class:"track-empty"},empty)]));
}
function trimHandle(item,edge){
  const label=(item.type==="caption"?"字幕":"音频")+(edge==="start"?"起点":"终点")+"裁剪手柄";
  const handle=button("",()=>{},{"class":"trim-handle "+edge,"data-edge":edge,"aria-label":label,title:label});
  handle.addEventListener("keydown",event=>{
    if(event.key!=="ArrowLeft" && event.key!=="ArrowRight") return;
    event.preventDefault();
    const state=beginTrim(item.id,edge);
    const delta=(event.key==="ArrowLeft"?-1:1)*(event.shiftKey?1:.1);
    applyTrim(state,delta,handle.parentElement);
    endTrim(state,true);
    $(item.type==="caption"?"caption-lane":"audio-lane").querySelector('[data-id="'+item.id+'"] [data-edge="'+edge+'"]')?.focus({preventScroll:true});
  });
  return handle;
}
function drawCards(){
  let time=0;
  const cards=clips.map((clip,index)=>{
    const card=button("",()=>{if(!timeline.suppressClick) select(clip.id);},{class:"clip timeline-item","data-id":clip.id,"aria-label":"镜头 "+(index+1)+" "+clip.name,"aria-pressed":clip.id===selected});
    const duration=seconds(clip);
    timeItem(card,clip,"shot",time,duration);
    time+=duration;
    const name=element("span",{class:"clip-label"},element("strong",{},clip.name),element("time",{},duration.toFixed(1)+"s"));
    card.replaceChildren(thumbnail(clip),name);
    return card;
  });
  sequence.replaceChildren(...(cards.length?cards:[element("span",{id:"empty"},"从素材区添加镜头")]));
  drawLayers("caption-lane",captions,"caption","＋ 添加独立字幕");
  drawLayers("audio-lane",audio,"audio","＋ 导入口播或配乐");
  const length=total();
  $("count").textContent=clips.length+" 个镜头";
  $("seek").max=length;
  for(const id of ["play","restart","seek","export"]) $(id).disabled=length<=0;
  timeline.setLength(length);
  drawShotActions();
}
function drawTime(time,clip){
  position=time;
  timeline.position(time);
  $("seek").value=time;
  $("clock").textContent=timecode(time);
  $("length").textContent="/ "+timecode(total());
  $("current-name").textContent=clip?.name || "";
  if(active!==clip?.id){
    if(active) sequence.querySelector('[data-id="'+active+'"]')?.classList.remove("playing");
    active=clip?.id;
    if(active) sequence.querySelector('[data-id="'+active+'"]')?.classList.add("playing");
  }
}
function status(message){$("current-name").textContent=message;}
function halt(){
  operation++;
  playing=false;
  player.cancel();
  $("play").textContent="▶";
  $("play").setAttribute("aria-label","播放整片");
}
function seek(time){
  halt();
  previewEditor.draw([],null);
  const token=operation;
  const [clip,local]=lookup(time);
  drawTime(time,clip);
  player.show(clip,local,activeCaptions(time),total()>0).catch(error=>{if(token===operation && error.name!=="AbortError") status(error.message);});
}
function select(id,recenter=false){
  if(selected!==id) layerId=null;
  selected=id;
  active=undefined;
  drawCards();
  drawProperties();
  const item=target(),start=startOfItem(item);
  seek(start);
  if(recenter && item) timeline.reveal(start,seconds(item));
}
function excerpt(value){
  const clean=String(value??"").trim().replace(/\s+/g," ");
  const chars=Array.from(clean);
  return chars.length>24?chars.slice(0,24).join("")+"…":clean;
}
const quote=value=>"「"+(excerpt(value)||"空白")+"」";
const itemKind=item=>item.type==="caption"?"字幕":item.type==="audio"?"音频":"镜头";
const itemLabel=item=>itemKind(item)+quote(item.type==="caption"?item.text:item.name);
const historyNumber=value=>String(Number(value.toFixed(3)));
const historySeconds=value=>historyNumber(value)+" 秒";
function propertyLabel(label,value){
  let formatted=value;
  if(typeof value==="string" && !/^#[0-9a-f]{6}$/i.test(value)) formatted=quote(value);
  else if(typeof value==="boolean") formatted=value?"是":"否";
  else if(typeof value==="number"){
    formatted=historyNumber(value)+(label.includes("（秒）")?" 秒":label.includes("（%）")?"%":"");
  }
  return label.replace(/（(?:秒|%)）$/,"")+" → "+formatted;
}
function add(item,action="添加"){
  const clip=makeScene(item);
  const index=clips.findIndex(entry=>entry.id===selected);
  clips.splice(index<0?clips.length:index+1,0,clip);
  save(action+itemLabel(clip));
  select(clip.id,true);
}
function reorder(id,index){
  const old=clips.findIndex(clip=>clip.id===id);
  if(old<0 || old===index) return;
  const [clip]=clips.splice(old,1);
  clips.splice(index,0,clip);
  save("调整镜头顺序 · "+quote(clip.name)+" · 第 "+(old+1)+" → "+(index+1));
  select(id,true);
}
function remove(clip){
  const group=clip.type==="caption"?captions:clip.type==="audio"?audio:clips;
  const index=group.indexOf(clip);
  group.splice(index,1);
  save("删除"+itemLabel(clip));
  select((group[Math.min(index,group.length-1)]??clips[0])?.id);
}
const rounded=time=>Math.round(time*10)/10;
const accurate=value=>Number(value.toFixed(4));
function drawShotActions(){
  const item=target(),index=clips.indexOf(item);
  $("shot-actions").hidden=index<0;
  $("prev-shot").disabled=index<=0;
  $("next-shot").disabled=index<0 || index===clips.length-1;
}
function markSelection(id){
  selected=id;
  for(const node of board.querySelectorAll("[data-id]")){
    const selectedItem=node.dataset.id===id;
    node.setAttribute("aria-pressed",selectedItem);
    node.querySelector(".layer-body")?.setAttribute("aria-pressed",selectedItem);
  }
  drawShotActions();
}
function beginTrim(id,edge){
  const item=layers().find(entry=>entry.id===id);
  halt();
  layerId=null;
  markSelection(id);
  drawProperties();
  return {item,edge,start:item.start,duration:item.duration,offset:item.offset,position};
}
function applyTrim(state,delta,node){
  const {item,edge,start,duration,offset}=state;
  const isAudio=item.type==="audio",end=start+duration,shift=rounded(delta);
  if(!shift){
    item.start=start;
    item.duration=duration;
    if(isAudio) item.offset=offset;
  }else if(edge==="start"){
    const min=isAudio?Math.max(0,start-offset):0;
    item.start=accurate(clamp(start+shift,min,end-.1));
    item.duration=accurate(end-item.start);
    if(isAudio) item.offset=accurate(Math.max(0,offset+item.start-start));
  }else{
    const max=isAudio?item.limit-offset:maxStart;
    item.duration=accurate(clamp(duration+shift,.1,max));
  }
  timeItem(node,item,item.type,item.start,item.duration,Number(node.style.getPropertyValue("--row")));
  syncFields(item,["start","duration","offset"]);
  $("seek").max=total();
  const next=clamp(position,0,total());
  drawTime(next,lookup(next)[0]);
  if(player.lastFrame?.clip===lookup(next)[0]) player.repaint(activeCaptions(next));
}
function endTrim(state,commit){
  const {item,start,duration,offset}=state;
  if(commit) save("裁剪"+itemLabel(item)+" · "+(state.edge==="start"?"左端":"右端")+" · "+historySeconds(duration)+" → "+historySeconds(item.duration));
  else{
    item.start=start;
    item.duration=duration;
    if(item.type==="audio") item.offset=offset;
  }
  drawCards();
  drawProperties();
  seek(clamp(state.position,0,total()));
}
function syncFields(item,keys){
  for(const key of keys){
    const input=$("properties").querySelector('input[name="'+key+'"]');
    if(input) input.value=item[key];
  }
}
function addCaption(){
  const caption=makeScene({type:"caption",text:"新字幕",start:rounded(position),duration:3,size:40,color:"#ffffff",anchor:"bottom"});
  captions.push(caption);
  save("添加字幕 · "+historySeconds(caption.start));
  select(caption.id,true);
  const input=$("properties").querySelector('input[name="text"]');
  input.focus({preventScroll:true});
  input.select();
}
async function decode(blob){
  const context=new OfflineAudioContext(1,1,44100);
  return context.decodeAudioData(await blob.arrayBuffer());
}
async function addBgm(id,start){
  const track=(bgmTracks??await loadBgm()).find(item=>item.id===id);
  if(!track){
    $("track-status").textContent=bgmError?"BGM 库加载失败，请重试。":"找不到这条配乐。";
    return;
  }
  await importAudio(null,start,track);
}
function setAudioImporting(busy){
  importingAudio=busy;
  $("add-audio").disabled=busy;
  document.querySelectorAll(".bgm-asset").forEach(button=>{button.disabled=busy;});
}
async function importAudio(file,start,track){
  if(importingAudio || (!file&&!track)) return;
  const message=$("track-status");
  setAudioImporting(true);
  try{
    if(track){
      message.textContent="正在加入配乐…";
      const response=await fetch("/visual-motion-library/bgm/audio/"+encodeURIComponent(track.file));
      if(!response.ok) throw new Error("配乐加载失败，请重新加入。");
      file=await response.blob();
    }
    if(file.size>25*1024*1024) throw new Error("单个音频请控制在 25 MB 以内。");
    message.textContent="正在读取音频…";
    let buffer;
    try{buffer=await decode(file);}catch{throw new Error("无法读取音频。请试试 MP3、WAV 或 M4A。");}
    if(buffer.duration<.1 || buffer.duration>900) throw new Error("单段音频需在 0.1 秒至 15 分钟之间。");
    const remaining=pictureLength()-start;
    const duration=track&&remaining>=.1?Math.min(remaining,buffer.duration):buffer.duration;
    const item=makeScene({type:"audio",name:track?.title??file.name,start,duration,limit:buffer.duration,offset:0,volume:100,peaks:waveform(buffer),
      ...(track?{credit:bgmCredit(track)}:{})});
    item.asset=item.id;
    await writeAudio(item.asset,file);
    decoded.set(item.asset,Promise.resolve(buffer));
    pendingAudio=item;
    flushAudio();
  }catch(error){message.textContent=error.message||"音频导入失败。";}
  finally{if(!pendingAudio) setAudioImporting(false);}
}
function flushAudio(){
  if(!pendingAudio || editInProgress()) return;
  const item=pendingAudio;
  pendingAudio=null;
  audio.push(item);
  save((item.credit?"加入配乐 · ":"导入")+itemLabel(item));
  select(item.id,true);
  $("track-status").textContent=item.credit?"已加入配乐："+item.name:"";
  setAudioImporting(false);
}
async function playbackLayers(){
  const loaded=await Promise.all(audio.map(async item=>{
    if(!decoded.has(item.asset)){
      decoded.set(item.asset,(async()=>{
        const blob=await readAudio(item.asset);
        if(!blob) throw new Error("找不到音频文件");
        return decode(blob);
      })().catch(error=>{decoded.delete(item.asset);throw error;}));
    }
    try{return {item,buffer:await decoded.get(item.asset)};}
    catch{throw new Error("请重新导入音频："+item.name);}
  }));
  return {captions:activeCaptions,audio:loaded,length:total()};
}

function field(label,key,type,attrs={}){
  const clip=target();
  const input=element("input",{type,...attrs,name:key});
  if(type==="checkbox") input.checked=clip[key]; else input.value=clip[key]??0;
  const live=type==="text" || type==="range" || type==="color" || type==="number";
  function update(event){
    const timing=["in","out","offset","duration","start"].includes(key);
    const local=clamp(position-startOfItem(clip),0,Math.max(0,seconds(clip)-.001));
    let value=type==="checkbox"?input.checked:input.value;
    if(type==="number" || type==="range"){
      if(!Number.isFinite(input.valueAsNumber)){
        if(event.type==="change") input.value=clip[key]??0;
        return;
      }
      const min=key==="out"?clip.in+.1:Number(attrs.min);
      const audioMax=clip.type==="audio"?{offset:clip.limit-clip.duration,duration:clip.limit-clip.offset}:{};
      const max=key==="in"?clip.out-.1:Math.max(min,audioMax[key]??Number(attrs.max));
      value=clamp(input.valueAsNumber,min,max);
      if(type==="number" && event.type==="input" && value!==input.valueAsNumber) return;
      if(type!=="number" || event.type==="change") input.value=value;
      if(type==="range") input.parentElement.querySelector("output").value=value;
    }
    if(clip[key]===value) return;
    const context=key==="name" || clip.type==="caption" && key==="text"?itemKind(clip):itemLabel(clip);
    clip[key]=value;
    save(context+" · "+propertyLabel(label,value),input);
    if(key==="amount") $("drawing-fields")?.replaceChildren(...drawingFields(clip));
    if(timing || key==="name" || clip.type==="caption" && key==="text"){
      active=undefined;
      drawCards();
    }
    seek(startOfItem(clip)+Math.min(local,Math.max(0,seconds(clip)-.001)));
  }
  input.addEventListener(live?"input":"change",update);
  if(type==="number") input.addEventListener("change",update);
  const container=element("label",{class:"field"+(type==="color"?" color":type==="checkbox"?" inline":"")});
  if(type==="range"){
    const output=element("output",{},String(clip[key]));
    container.append(element("span",{},label+" ",output),input);
  }else if(type==="checkbox"){container.append(input,label);}
  else{container.append(label,input);}
  return container;
}
function copyLayer(layer){
  const copy=makeScene({...layer,start:clamp(rounded(layer.start+layer.duration),0,maxStart)});
  (copy.type==="caption"?captions:audio).push(copy);
  save("复制"+itemLabel(layer));
  select(copy.id,true);
}
function drawLayerProperties(item){
  const number=(label,key,min,max)=>field(label,key,"number",{min,max,step:"any"});
  const group=element("div",{class:"fields"});
  const isCaption=item.type==="caption";
  group.append(field(isCaption?"字幕文字":"音频名称",isCaption?"text":"name","text",{maxlength:isCaption?150:120}),
    element("div",{class:"split"},number("开始（秒）","start",0,maxStart),
      number("时长（秒）","duration",.1,isCaption?maxStart:item.limit)));
  if(isCaption){
    const anchor=element("select",{name:"anchor"},...Object.entries({bottom:"底部",center:"居中",top:"顶部"})
      .map(([value,label])=>element("option",{value},label)));
    anchor.value=item.anchor;
    anchor.addEventListener("change",()=>{
      item.anchor=anchor.value;
      save(itemLabel(item)+" · 画面位置 → "+anchor.selectedOptions[0].textContent,anchor);
      seek(position);
    });
    group.append(element("label",{class:"field"},"画面位置",anchor),
      element("div",{class:"split"},field("文字颜色","color","color"),number("字号","size",20,90)),
      element("div",{class:"split"},number("水平偏移","x",-1280,1280),number("垂直偏移","y",-720,720)));
  }else{
    group.append(number("从音频第几秒开始","offset",0,item.limit),
      field("音量（%）","volume","range",{min:0,max:100,step:1}));
  }
  const actions=element("div",{class:"edit-buttons"},
    button("复制",()=>copyLayer(item)),button("移除",()=>remove(item),{class:"danger"}));
  if(item.credit) actions.append(button("复制配乐署名",async()=>{
    try{
      await navigator.clipboard.writeText(item.credit);
      $("track-status").textContent="已复制配乐署名。";
    }catch{window.prompt("复制配乐署名",item.credit);}
  }));
  group.append(actions);
  return group;
}
function drawPreview(hits,clip){
  const activeLayer=target()?.type==="caption"?"caption:"+selected:clip?.id===selected?layerId:null;
  previewEditor.draw(playing || exporting?[]:hits,activeLayer);
}
function layerList(clip){
  const [picture,time]=lookup(position);
  return sceneLayers($("preview").getContext("2d"),clip,picture===clip?time:0);
}
function modifyLayer(clip,id,patch){
  clip.layers={...clip.layers,[id]:{...clip.layers?.[id],...patch}};
}
function previewSelection(id){
  const frame=player.lastFrame;
  if(!frame) return;
  const captionId=id.startsWith("caption:")?id.slice(8):null;
  const item=captionId?captions.find(entry=>entry.id===captionId):frame.clip;
  if(!item) return;
  layerId=captionId?null:id;
  markSelection(item.id);
  drawProperties();
  player.repaint(activeCaptions(position));
  return {item,id,caption:!!captionId,x:captionId?item.x??0:item.layers?.[id]?.x??0,
    y:captionId?item.y??0:item.layers?.[id]?.y??0,originalLayers:item.layers,originalX:item.x,originalY:item.y};
}
function pickPreview(id){return previewSelection(id);}
function movePreview(state,dx,dy){
  const x=Math.round(clamp(state.x+dx,-1280,1280)),y=Math.round(clamp(state.y+dy,-720,720));
  if(state.caption){
    state.item.x=x; state.item.y=y;
    syncFields(state.item,["x","y"]);
  }else{
    modifyLayer(state.item,state.id,{x,y});
    const panel=$("properties");
    for(const [axis,value] of Object.entries({x,y})){
      const input=panel.querySelector('input[name="layer-'+axis+'"]');
      if(input) input.value=value;
    }
  }
  player.repaint(activeCaptions(position));
}
function finishPreview(state,commit){
  const {item,id,caption,x,y}=state;
  const current=caption?item:item.layers?.[id];
  if(commit && (current?.x!==x || current?.y!==y)){
    const layer=caption?itemLabel(item):"图层"+quote(layerList(item).find(entry=>entry.id===id)?.name??id);
    save("移动"+layer+" · X "+current.x+"，Y "+current.y);
    return;
  }
  if(caption){
    for(const [axis,value] of Object.entries({x:state.originalX,y:state.originalY})){
      if(value===undefined) delete item[axis];
      else item[axis]=value;
    }
  }else if(state.originalLayers) item.layers=state.originalLayers;
  else delete item.layers;
  drawProperties();
  player.repaint(activeCaptions(position));
}
function applyLayer(clip,id,patch,label,group,redraw=false){
  modifyLayer(clip,id,patch);
  save(label,group);
  if(redraw) drawProperties();
  player.repaint(activeCaptions(position));
}
function layerField(label,key,type,value,update,attrs={}){
  const input=element("input",{name:"layer-"+key,type,...attrs});
  input.value=value;
  function apply(event){
    let next=input.value;
    if(type==="number"){
      const number=input.valueAsNumber;
      next=Number.isFinite(number)?clamp(number,Number(attrs.min),Number(attrs.max)):value;
      if(event.type==="input" && next!==number) return;
      if(event.type==="change") input.value=next;
    }
    if(next===value) return;
    value=next;
    update(next,input);
  }
  input.addEventListener("input",apply);
  if(type==="number") input.addEventListener("change",apply);
  return element("label",{class:"field"},label,input);
}
function drawingFields(clip){
  const all=layerList(clip),layer=all.find(item=>item.id===layerId);
  if(!all.length) return [];
  const entries=element("div",{class:"layer-tree","aria-label":"画面图层列表"},...[...all].reverse().map(item=>
    button(item.name,()=>{layerId=item.id;drawProperties();player.repaint(activeCaptions(position));},
      {"aria-pressed":item.id===layerId,"data-inspector-layer":item.id,...(item.hidden?{title:"已隐藏"}:{})})));
  const parts=[element("h3",{},"画面图层"),entries];
  if(!layer) return parts;
  const style=clip.layers?.[layer.id]||{},layerTitle="图层"+quote(layer.name);
  const change=(key,value,label,source)=>applyLayer(clip,layer.id,{[key]:value},layerTitle+" · "+propertyLabel(label,value),source);
  const numeric=(key,label,value,min,max,step)=>layerField(label,key,"number",value,(next,source)=>change(key,next,label,source),{min,max,step});
  parts.push(element("div",{class:"split"},
    numeric("x","水平偏移",style.x??0,-1280,1280,1),
    numeric("y","垂直偏移",style.y??0,-720,720,1)
  ));
  parts.push(element("div",{class:"split"},
    numeric("scale","缩放",style.scale??1,.25,3,.05),
    layerField("颜色","color","color",layer.color,(color,source)=>change("color",color,"颜色",source))
  ));
  if(layer.text!==undefined){
    const key=layer.id==="heading"?"text":layer.id==="subtitle"?"subtitle":null;
    parts.push(layerField(layer.card?"卡片文字":"图层文字","text","text",layer.text,(text,source)=>{
      if(key){
        clip[key]=text;
        syncFields(clip,[key]);
        save(layerTitle+" · "+propertyLabel("文字",text),source);
        player.repaint(activeCaptions(position));
      }else change("text",text,"文字",source);
    },{maxlength:75}));
  }
  const index=all.indexOf(layer);
  const move=delta=>{
    const reordered=[...all];
    [reordered[index],reordered[index+delta]]=[reordered[index+delta],reordered[index]];
    reordered.forEach((entry,order)=>modifyLayer(clip,entry.id,{order}));
    save((delta>0?"上移":"下移")+layerTitle);
    drawProperties();
    player.repaint(activeCaptions(position));
  };
  parts.push(element("div",{class:"edit-buttons"},
    button("上移一层",()=>move(1),index===all.length-1?{disabled:""}:{}),
    button("下移一层",()=>move(-1),index===0?{disabled:""}:{}),
    button(layer.hidden?"显示":"隐藏",()=>applyLayer(clip,layer.id,{hidden:!layer.hidden},(layer.hidden?"显示":"隐藏")+layerTitle,undefined,true))
  ));
  return parts;
}
function revealInspector(){
  const heading=$("inspector-heading");
  heading.tabIndex=-1;
  heading.focus({preventScroll:true});
  if(window.matchMedia("(max-width:760px)").matches) heading.scrollIntoView({block:"start",behavior:"smooth"});
}
function drawProperties(){
  const clip=target(),panel=$("properties");
  $("inspector-heading").textContent=clip?.type==="caption"?"字幕设置":clip?.type==="audio"?"音频设置":clip?"镜头设置":"属性";
  $("clip-number").textContent=clip&&!overlay(clip)?"镜头 "+(clips.indexOf(clip)+1):"";
  if(!clip){panel.replaceChildren(element("p",{class:"placeholder"},"选中镜头、字幕或音频后编辑。"));return;}
  if(overlay(clip)){panel.replaceChildren(drawLayerProperties(clip));return;}
  const index=clips.indexOf(clip);
  const video=clip.type==="video";
  const shade=element("div",{class:"split"},field(video?"底色":"背景颜色","bg","color"));
  const group=element("div",{class:"fields"},field("镜头名称","name","text",{maxlength:120}));
  if(video){
    group.append(element("div",{class:"split"},
      field("入点（秒）","in","number",{min:0,max:clip.limit,step:"any"}),
      field("出点（秒）","out","number",{min:0,max:clip.limit,step:"any"})
    ),field("关闭片段原声","muted","checkbox"),shade);
    if(/^https:\/\//.test(clip.source)) group.append(element("a",{class:"origin",href:clip.source,target:"_blank",rel:"noreferrer"},"打开原片来源 ↗"));
  }else{
    shade.append(field("主色","accent","color"));
    group.append(field("画面标题","text","text",{maxlength:75}),field("副标题","subtitle","text",{maxlength:110}),
      field("时长（秒）","duration","number",{min:1,max:120,step:.1}),shade,
      element("h3",{},"动效参数"),
      field("运动速度","speed","range",{min:.25,max:3,step:.05}),
      field(({title:"环线数",flow:"流程卡数",orbit:"轨道粒子数"})[clip.type],"amount","range",{min:1,max:clip.type==="flow"?6:14,step:1}),
      element("div",{class:"fields",id:"drawing-fields"},...drawingFields(clip))
    );
  }
  const when=off=>off?{disabled:""}:{};
  group.append(element("h3",{},"编排"),
    element("div",{class:"edit-buttons"},
      button("前移",()=>reorder(clip.id,index-1),when(index===0)),
      button("后移",()=>reorder(clip.id,index+1),when(index===clips.length-1)),
      button("复制",()=>add(clip,"复制")),
      button("移除",()=>remove(clip),{class:"danger"})
    ));
  panel.replaceChildren(group);
}
function insertion(time){
  const anchors=clips.map((clip,index)=>startOf(index)+seconds(clip)/2);
  const index=anchors.findIndex(anchor=>time<anchor);
  return index<0?clips.length:index;
}
const insertLine=element("div",{id:"insert-line",hidden:"","aria-hidden":"true"});
board.append(insertLine);
const timeline=new Timeline(board,{
  scale:value=>{$("scale").value=value;},
  seek,
  beginTrim,applyTrim,endTrim,
  mark(id,time){
    insertLine.hidden=!id;
    if(id){
      const index=insertion(time);
      insertLine.style.left=(timeline.x+startOf(index)*timeline.pixels)+"px";
    }
  },
  drop(lane,id,time){
    if(lane==="shot"){
      const index=insertion(time),old=clips.findIndex(item=>item.id===id);
      reorder(id,index-(index>old?1:0));
      return;
    }
    const item=(lane==="caption"?captions:audio).find(entry=>entry.id===id);
    if(!item) return;
    const previous=item.start;
    item.start=clamp(rounded(time),0,maxStart);
    save("移动"+itemLabel(item)+" · "+historySeconds(previous)+" → "+historySeconds(item.start));
    select(id,true);
  }
});

async function play(){
  if(playing){seek(position);return;}
  if(total()<=0) return;
  const token=++operation;
  playing=true;
  previewEditor.draw([],null);
  $("play").textContent="Ⅱ";
  $("play").setAttribute("aria-label","暂停");
  let finished=false;
  try{
    await player.enableAudio();
    if(token!==operation) return;
    player.speakers.gain.value=1;
    const layers=await playbackLayers();
    if(token!==operation) return;
    await player.run(clips,position>=total()-.02?0:position,drawTime,undefined,layers);
    finished=true;
  }catch(error){if(token===operation && error.name!=="AbortError") status(error.message);}
  finally{if(token===operation){if(finished) seek(position);else halt();}}
}
function stopExport(){
  cancelRequested=true;
  player.cancel();
}
async function exportVideo(){
  if(exporting || total()<=0) return;
  halt();
  if(downloadUrl){URL.revokeObjectURL(downloadUrl);downloadUrl=null;}
  exporting=true;
  cancelRequested=false;
  $("export-heading").textContent="正在导出视频";
  $("export-status").textContent="导出用时约 "+timecode(total())+"。请让此标签页保持可见。";
  $("export-progress").value=0;
  $("export-progress").hidden=false;
  const actions=$("export-actions");
  actions.replaceChildren(button("取消",stopExport));
  dialog.showModal();
  const previous=position;
  let stream,recorder,finished;
  try{
    if(!window.MediaRecorder || !$("preview").captureStream) throw new Error("当前浏览器不支持视频导出");
    await player.enableAudio();
    const layers=await playbackLayers();
    if(cancelRequested) return;
    player.speakers.gain.value=0;
    stream=$("preview").captureStream(30);
    const tracks=[...stream.getVideoTracks(),...player.mix.stream.getAudioTracks()];
    const mime=["video/mp4;codecs=avc1.42001f,mp4a.40.2","video/mp4"].find(type=>MediaRecorder.isTypeSupported(type));
    if(!mime) throw new Error("当前浏览器无法导出 MP4，请使用支持 MP4 录制的 Chromium 浏览器");
    recorder=new MediaRecorder(new MediaStream(tracks),{mimeType:mime,videoBitsPerSecond:5_000_000});
    const chunks=[];
    recorder.addEventListener("dataavailable",event=>{if(event.data.size) chunks.push(event.data);});
    let recordingError;
    recorder.addEventListener("error",event=>{recordingError=event.error;player.cancel();});
    finished=new Promise(resolve=>recorder.addEventListener("stop",resolve,{once:true}));
    await player.run(clips,0,(time,clip)=>{
      drawTime(time,clip);
      $("export-progress").value=time/total();
    },recorder,layers);
    if(recordingError) throw recordingError;
    if(recorder.state!=="inactive") recorder.stop();
    await finished;
    const blob=new Blob(chunks,{type:"video/mp4"});
    if(!blob.size) throw new Error("没有生成视频文件");
    downloadUrl=URL.createObjectURL(blob);
    const safeName=($("project").value.trim()||"动效视频").replace(/[<>:"/\\|?*]/g,"_");
    const link=element("a",{href:downloadUrl,download:safeName+".mp4",class:"primary download"},"下载 MP4 ↓");
    $("export-heading").textContent="视频已导出";
    $("export-status").textContent="1280 × 720 · "+timecode(total())+" · "+(blob.size/1048576).toFixed(1)+" MB";
    actions.replaceChildren(button("关闭",()=>dialog.close()),link);
  }catch(error){
    if(!cancelRequested){
      $("export-heading").textContent="导出失败";
      $("export-status").textContent=error.name==="AbortError"?"录制中断，请重试。":error.message;
      actions.replaceChildren(button("关闭",()=>dialog.close()));
    }
  }finally{
    if(recorder && recorder.state!=="inactive"){recorder.stop();await finished;}
    stream?.getTracks().forEach(track=>track.stop());
    if(player.speakers) player.speakers.gain.value=1;
    exporting=false;
    if(cancelRequested) dialog.close();
    seek(previous);
    flushAudio();
  }
}

$("project").value=project.project;
const history=new EditHistory(snapshot());
$("project").addEventListener("input",event=>save(propertyLabel("项目名称",event.currentTarget.value),event.currentTarget));
$("undo").onclick=()=>stepHistory("undo");
$("redo").onclick=()=>stepHistory("redo");
historyToggle.onclick=()=>setHistoryOpen(historyPanel.hidden);
$("history-close").onclick=()=>setHistoryOpen(false,true);
document.addEventListener("pointerdown",event=>{
  if(!historyPanel.hidden && !historyPanel.contains(event.target) && !historyToggle.contains(event.target)) setHistoryOpen(false);
});
window.addEventListener("resize",positionHistory);
window.visualViewport?.addEventListener("resize",positionHistory);
new ResizeObserver(positionHistory).observe(historyToggle.closest(".board-heading"));
window.addEventListener("scroll",event=>{if(event.target!==historyList) positionHistory();},true);
function endFieldEdit(event){
  if(event.target!==history.pending?.group) return;
  history.endGroup(event.target);
  drawHistory();
}
document.addEventListener("focusout",endFieldEdit);
document.addEventListener("change",endFieldEdit);
for(const event of ["pointerup","pointercancel"]){
  document.addEventListener(event,()=>{if(pendingAudio) setTimeout(flushAudio,0);});
}
function openAssets(next){
  tab=next;
  $("search").value=assetQueries[next]??"";
  drawAssets();
  if(next==="references"&&!references) loadReferences();
  if(next==="bgm"&&!bgmTracks) loadBgm();
}
$("templates").onclick=()=>openAssets("templates");
$("references").onclick=()=>openAssets("references");
$("bgm").onclick=()=>openAssets("bgm");
$("search").oninput=event=>{assetQueries[tab]=event.currentTarget.value;drawAssets();};
$("minus").onclick=()=>timeline.zoomTo(timeline.zoom/1.25);
$("plus").onclick=()=>timeline.zoomTo(timeline.zoom*1.25);
$("fit").onclick=()=>timeline.fit();
$("edit-shot").onclick=revealInspector;
$("prev-shot").onclick=()=>{const item=target();if(item) reorder(item.id,clips.indexOf(item)-1);};
$("next-shot").onclick=()=>{const item=target();if(item) reorder(item.id,clips.indexOf(item)+1);};
$("remove-shot").onclick=()=>{const item=target();if(item && clips.includes(item)) remove(item);};

board.addEventListener("keydown",event=>{
  if(event.key!=="Delete") return;
  const item=target();
  if(item && clips.includes(item)){event.preventDefault();remove(item);}
});
$("add-caption").onclick=addCaption;
$("add-audio").onclick=()=>$("audio-file").click();
$("audio-file").onchange=event=>{
  const file=event.target.files[0];
  importAudio(file,rounded(position));
  event.target.value="";
};
$("play").onclick=play;
$("restart").onclick=()=>seek(0);
$("seek").oninput=event=>seek(Number(event.target.value));
$("export").onclick=exportVideo;
dialog.addEventListener("cancel",event=>{if(exporting){event.preventDefault();stopExport();}});
document.addEventListener("keydown",event=>{
  if(dialog.open || event.defaultPrevented || event.isComposing) return;
  if(event.key==="Escape" && !historyPanel.hidden){
    event.preventDefault();
    setHistoryOpen(false,true);
    return;
  }
  const key=event.key.toLowerCase();
  const modifier=event.ctrlKey || event.metaKey;
  if(modifier && !event.altKey && (key==="z" || key==="y")){
    const target=event.target;
    if(target.isContentEditable || target.matches?.('textarea,input:is([type=text],[type=search],[type=url],[type=email],[type=tel],[type=password],:not([type]))')) return;
    event.preventDefault();
    stepHistory(key==="z" && !event.shiftKey?"undo":"redo");
    return;
  }
  if(event.code==="Space" && !modifier && !event.target.closest?.("button,input,a,textarea,select")){
    event.preventDefault();
    play();
  }
});
drawAssets();
select(selected);
timeline.fit();
if(migrated) persist(history.current);
drawHistory();
let savedAtPageHide;
window.addEventListener("pagehide",()=>{
  try{
    sessionStorage.setItem(playheadKey,String(position));
    savedAtPageHide=localStorage.getItem(storageKey);
  }catch{}
});
window.addEventListener("pageshow",event=>{
  if(!event.persisted || savedAtPageHide===undefined) return;
  try{if(localStorage.getItem(storageKey)!==savedAtPageHide) location.reload();}catch{}
});
const entryUrl=new URL(location.href);
const incomingBgm=entryUrl.searchParams.get("bgm");
if(incomingBgm){
  entryUrl.searchParams.delete("bgm");
  window.history.replaceState(window.history.state,"",entryUrl);
  let lastPosition=0;
  try{lastPosition=Number(sessionStorage.getItem(playheadKey))||0;}catch{}
  const start=clamp(lastPosition,0,total());
  seek(start);
  addBgm(incomingBgm,start);
}
