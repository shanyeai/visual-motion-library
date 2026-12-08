import { renderFontLibrary, fontCode } from "./font-library.js?v=2";
import { renderBgmLibrary, bgmCredit } from "./bgm-library.js?v=single-line-2";
import { fredtalkCards, pathToReuse, purposeFor, purposeGroups } from "./fredtalk-library.js?v=5";
import { bindPreviewEvents, observePreviews, resetPreviews, stopCard, togglePreview, toggleCardVideo, toggleCardSound, playbackLabel, videoMetadata } from "./previews.js?v=sound-source-1";
import { describeCard } from "./card-content.js?v=card-system-3";
import { motionTemplate } from "./motion-templates.js?v=1";



const assetBase = "/visual-motion-library";
const favoritesKey = "visual-motion-public-favorites";
const copyMotionDemo = () => "", motionCodePreset = () => null;
const copyCatCode = () => "", catCodePreset = () => null;
function savedFavorites() {
  try { return JSON.parse(localStorage.getItem(favoritesKey)) || []; } catch { return []; }
}
const $ = selector => document.querySelector(selector);
const escape = value => String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[ch]);
const tabs = {1:"完整索引",2:"我的收藏",4:"猫学长专题",5:"视频素材",6:"字体库",7:"BGM 库",8:"FredTalk"};
const collection = new URLSearchParams(location.search).get("collection");
const requestedTab = collection==="cat-top3" ? tabs[4] : collection==="videos" ? tabs[5] : collection==="fonts" ? tabs[6] : collection==="bgm" ? tabs[7] : collection==="fredtalk" ? tabs[8] : undefined;
const defaults = {tab:tabs[5], type:"全部", query:"", source:"", orientation:"", limit:48, videoFirst:true, videoDuration:"all", videoTags:[]};
const remembered = history.state?.view?.videoFirst ? history.state.view : undefined;
const view = {...defaults,...remembered,...(requestedTab && requestedTab!==remembered?.tab?{tab:requestedTab,type:"全部",query:"",source:""}:{})};
let atlasPreviews = {}, sourceCovers = {}, motionDetails = new Map();
let catalog = [], saved = [], editing, dropped, toastTimer;
let fonts = [], fontSamples = {}, fontTypography = null, fontError = false;
const fontTab = () => view.tab === tabs[6];
const findFont = id => fonts.find(font => font.id === id);
let bgmTracks = [], bgmError = false;
const bgmTab = () => view.tab === tabs[7];
let fredtalkCatalog = {items:[],scenarios:[]}, fredtalk = [], fredtalkError=false;
const fredtalkTab = () => view.tab === tabs[8];
const favorites=new Set(), pendingFavorites=new Set();
const editor = $("#editor-form"), viewerDialog=$("#video-viewer");
const deleteDialog = $("#delete-card-dialog"), deleteForm = $("#delete-card-form");
const cards = () => [...catalog,...saved,...fredtalk];
const lookup = id => cards().find(card => card.id === id);

async function api(path, options) {
  const response = await fetch(path, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "本机服务暂时不可用。");
  return data;
}
function post(path, data) {
  return api(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
}
function notify(message) {
  $("#toast").textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("#toast").textContent = "",2400);
}
async function copy(text, message="已复制") {
  try { await navigator.clipboard.writeText(text); notify(message); }
  catch { window.prompt("复制以下内容",text); }
}
function button(text, action, id="", className="pill") {
  return '<button type="button" class="'+className+'" data-action="'+action+'" data-id="'+escape(id)+'">'+escape(text)+'</button>';
}
function favoriteContent(active) {
  return '<span aria-hidden="true">'+(active?'♥':'♡')+'</span> '+(active?'已收藏':'收藏');
}
function favoriteButton(card, overlay=false) {
  const active=favorites.has(card.id);
  return '<button type="button" class="pill favorite-button'+(overlay?' card-favorite':'')+'" data-action="favorite" data-id="'+escape(card.id)+
    '" aria-pressed="'+active+'"'+(pendingFavorites.has(card.id)?' disabled':'')+'>'+favoriteContent(active)+'</button>';
}
function updateFavoriteUI(id) {
  const active=favorites.has(id);
  for(const control of document.querySelectorAll('[data-action="favorite"]')) {
    if(control.dataset.id!==id)continue;
    control.setAttribute('aria-pressed',String(active));
    control.innerHTML=favoriteContent(active);
    control.disabled=pendingFavorites.has(id);
  }
  const counter=document.querySelector('#tabs [data-id="2"] .n');
  if(counter)counter.textContent=favorites.size;
}
async function setFavorite(id, favorite) {
  if(pendingFavorites.has(id))return;
  pendingFavorites.add(id);
  updateFavoriteUI(id);
  try {
    const ids = new Set(savedFavorites());
    if(favorite) ids.add(id); else ids.delete(id);
    localStorage.setItem(favoritesKey,JSON.stringify([...ids]));
    const updated={favorite};
    if(updated.favorite && lookup(id))favorites.add(id);
    else favorites.delete(id);
  } finally {
    pendingFavorites.delete(id);
    updateFavoriteUI(id);
  }
}
async function toggleFavorite(card) {
  if(!card||pendingFavorites.has(card.id))return;
  const favorite=!favorites.has(card.id);
  try {
    await setFavorite(card.id,favorite);
    if(!favorite && view.tab===tabs[2] && !$('#library').hidden)renderList();
    notify(favorite?'已加入我的收藏':'已取消收藏');
  } catch(error){notify(error.message);}
}
function sourceURL(value) {
  try {
    const url = new URL(value);
    return ["http:","https:"].includes(url.protocol) ? url.href : "";
  } catch { return ""; }
}
function sourceKey(value) {
  const url = new URL(value);
  url.hash = "";
  for (const key of [...url.searchParams.keys()]) {
    if (/^(utm_|fbclid$|gclid$)/i.test(key)) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  url.pathname = url.pathname.replace(/\/+$/,"") || "/";
  return url.href;
}
function media(path, mime, active=false, label="") {
  if (!/^\/(?:media\/[\w.-]+|api\/media\/[a-f0-9]+)$/.test(path || "")) return "";
  path = assetBase + path;
  if (mime === "video/mp4") return '<video src="'+escape(path)+'" preload="'+(active?"metadata":"none")+'" playsinline '+(active?'controls loop':'muted')+' aria-label="'+escape(label)+'"></video>';
  return '<img src="'+escape(path)+'" loading="lazy" alt="'+escape(label)+'">';
}
const referenceVideo = {
  "local-00ab781d082648a2a6b97e3d563c25f1": "https://storage.googleapis.com/material-io-design/m1/assets/0B14F_FSUCc01dEdMYnh5RVZ6QTg/radial-01-radialexpand-v4-remapped.mp4",
  "local-03c71216427c487a82dbeea0f252fac6": "https://svs.gsfc.nasa.gov/vis/a000000/a004900/a004975/GISTEMP_Spiral_2022-03-06_1851_1080sq.mp4",
  "local-5ee74eac8c544bd9a5819244f0823842": "https://docs.manim.community/en/stable/SineCurveUnitCircle-1.mp4",
  "local-24407f588a9d4ec0b5291a2ea8132b98": "https://docs.manim.community/en/stable/BooleanOperations-1.mp4",
  "local-02f8c08980e14a64bff8f8fef1a23a6c": "https://svs.gsfc.nasa.gov/vis/a000000/a005600/a005660/geoid_GOCO06s.mp4",
  "local-f7049beb292f4aba863c479819207563": "https://svs.gsfc.nasa.gov/vis/a000000/a005600/a005656/eclipse_202608_global_360p30.mp4"
};
function reference(card) {
  if (card.fredtalk) return {clip:sourceURL(card.previewVideo),poster:sourceURL(card.previewPoster)};
  const url=sourceURL(card.url);
  if (!url) return {};
  const source=new URL(url);
  const range=card.referenceRange || card.curation;
  const start=Math.floor(range?.start ?? Number(source.searchParams.get("t") || 0));
  const publicVideo=sourceURL(card.previewVideo || referenceVideo[card.id]);
  const clipURL=publicVideo || url;
  if (clipURL.startsWith("https://") && /\.mp4$/i.test(new URL(clipURL).pathname)) {
    const clip=new URL(clipURL);
    if (Number.isFinite(range?.start) && Number.isFinite(range?.end) && range.end>range.start) {
      clip.hash="t="+Math.max(0,range.start)+","+range.end;
    }
    return {url,clip:clip.href,poster:sourceURL(card.previewPoster),original:sourceURL(card.originalPost),publicPreview:!!publicVideo};
  }
  const bili=/(^|\.)bilibili\.com$/.test(source.hostname) && /^\/video\/(BV\w+)\/?$/.exec(source.pathname);
  if (bili) {
    const params=new URLSearchParams({bvid:bili[1],page:source.searchParams.get("p") || "1",autoplay:"0"});
    if (start>0) {params.set("t",start);source.searchParams.set("t",start);}
    return {url:source.href,poster:sourceCovers[bili[1]],embed:"https://player.bilibili.com/player.html?"+params};
  }
  const youtube=source.hostname==="youtu.be" ? source.pathname.slice(1) :
    ["youtube.com","www.youtube.com","m.youtube.com"].includes(source.hostname) &&
      (source.searchParams.get("v") || /^\/(?:shorts|embed)\/([^/]+)/.exec(source.pathname)?.[1]);
  if (youtube && /^[\w-]{11}$/.test(youtube)) {
    if(start>0)source.searchParams.set("t",start);
    const end=range?.end>start ? "&end="+Math.max(start+1,Math.ceil(range.end)) : "";
    return {url:source.href,poster:"https://i.ytimg.com/vi/"+youtube+"/hqdefault.jpg",
      embed:"https://www.youtube-nocookie.com/embed/"+youtube+"?start="+Math.max(0,start)+end};
  }
  if (source.hostname==="framerate.tv" && /^\/embed\/[\w-]+\/?$/.test(source.pathname)) {
    source.searchParams.set("autoplay","0");
    return {url,embed:source.href};
  }
  if (source.hostname==="www.douyin.com" && /^\/video\/\d+\/?$/.test(source.pathname)) {
    return {url,embed:"https://open.douyin.com/player/video?vid="+source.pathname.split("/")[2]};
  }
  const motion=motionDetails.get(card.id);
  const atlasId=source.hostname==="atlas.letz.ai" && "letz-"+source.pathname.split("/").filter(Boolean).at(-1);
  return {url:motion?"https://showheyohtaki.github.io/motion-prompt/#"+motion.id:url,poster:atlasPreviews[card.id] || atlasPreviews[atlasId]};
}
function frameLabel(card) {
  const range=card.referenceRange || card.curation;
  if(!Number.isFinite(range?.start)||!Number.isFinite(range?.end))return "";
  const format=n=>{
    const seconds=String(Number((n%60).toFixed(3)));
    return String(Math.floor(n/60)).padStart(2,"0")+":"+(n%60<10?"0":"")+seconds;
  };
  return format(range.start)+"–"+format(range.end);
}
function motionCanvas(info) {
  if(!info)return "";
  return '<canvas data-pack="'+escape(info.pack)+'" data-cell="'+escape(info.no)+'" width="'+info.width+
    '" height="'+info.height+'" aria-label="Motion Prompt 动效示例"></canvas>';
}
function artwork(link,label) {
  const url=sourceURL(link);
  return url?'<img data-source-image src="'+escape(url)+'" loading="lazy" referrerpolicy="no-referrer" alt="'+escape(label)+'">':"";
}
function inlineVideo(card, ref) {
  if (localVideo(card)) return assetBase + card.media;
  if (!card.media) return ref.clip;
}
function listPreview(card,ref) {
  const src=inlineVideo(card,ref);
  const local=card.cover || (!src && card.media);
  const still=local?media(local,card.cover?"image/png":card.mime,false,card.title):artwork(ref.poster,card.title);
  const clip=src?'<video src="'+escape(src)+'" data-tile-video '+(localVideo(card)?'data-hover loop ':'')+
    'preload="none" playsinline aria-label="'+escape(card.title)+'"></video>':"";
  const sample=!still && !clip && !ref.embed ? motionCanvas(motionDetails.get(card.id)):"";
  if(card.fredtalk&&!still&&!clip)return '<span class="preview-surface fredtalk-local-cover"><span aria-hidden="true"></span></span>';
  const kind=sample?(matchMedia("(hover: hover)").matches?"移入播放":"动效"):still?"示例图":"来源示例";
  return (src||ref.embed?'':'<span class="preview-empty">查看示例</span>')+
    '<span class="preview-surface">'+(still||"")+clip+sample+'</span>'+
    (src||ref.embed?'':'<span class="preview-kind">'+kind+'</span>');
}
function detailText(card,motion) {
  const fields=[], paragraphs=[], extra=[];
  for(const line of (card.note||"").split("\n").map(line=>line.trim()).filter(Boolean)) {
    if(/^(猫学长热门三片｜|原片｜|复核时段｜|参考时段｜|【双审通过】)/.test(line))continue;
    const field=/^(分类|适用口播|适合|动作前|动作后|对象与变化|镜头动作|触发与节奏|可调参数)[｜ ](.+)$/.exec(line);
    if(field)fields.push([field[1],field[2]]);
    else if(/^(初评|盲复审|素材说明|可单独复用|库内对应动效)/.test(line))extra.push(line);
    else paragraphs.push(line);
  }
  const summary=(card.featured && card.summary) || motion?.meaning?.["zh-Hans"] || card.summary || card.purpose;
  const content=[summary,card.use,card.description,...paragraphs].filter(Boolean).map(text=>'<p>'+escape(text)+'</p>').join("");
  const terms=fields.length?'<dl class="asset-fields">'+fields.map(([label,text])=>
    '<div><dt>'+escape(label)+'</dt><dd>'+escape(text)+'</dd></div>').join("")+'</dl>':"";
  const more=[...extra,...(motion?.spec?.en || [])];
  return content+terms+(more.length?'<details class="asset-fold"><summary>更多说明</summary>'+
    more.map(line=>'<p>'+escape(line)+'</p>').join("")+'</details>':"");
}
function localVideo(card) {
  return card.mime==="video/mp4" && !!card.media;
}
function videoOrientation(card) {
  const ref=reference(card);
  if(!inlineVideo(card,ref) && !ref.embed && !card.referenceCollection)return "";
  const {mediaWidth:width,mediaHeight:height}=card;
  if(!(width>0 && height>0))return "unknown";
  if(width===height)return "square";
  return width>height?"landscape":"portrait";
}
function mayDelete(card) {
  return false;
}
function cardLayout(card) {
  return describeCard(card,motionDetails.get(card.id));
}
function videoCards() {
  const clips=saved.filter(card=>card.referenceCollection==="cat-top3");
  const motion=clips.filter(card=>card.referenceRange);
  const originals=clips.filter(card=>!card.referenceRange);
  const other=saved.filter(card=>card.referenceCollection!=="cat-top3" && localVideo(card));
  const references=cards().filter(card=>{
    if (card.media || card.fredtalk || card.referenceCollection==="cat-top3") return false;
    const ref=reference(card);
    return ref.clip || ref.embed || (card.curation && ref.url);
  });
  return [...other,...references.filter(card=>card.id.startsWith("case-3d-")),
    ...motion,...originals,...catalog.filter(localVideo),
    ...references.filter(card=>!card.id.startsWith("case-3d-"))];
}
function cardPrompt(card) {
  return card && (card.prompt || motionTemplate(card) || motionDetails.get(card.id)?.ask?.["zh-Hans"]);
}
function hasCardCode(card) {
  return !!(pathToReuse(card?.reuseFiles?.[0]) || card?.template?.code || motionCodePreset(card?.id) || catCodePreset(card?.id));
}
async function copyCardCode(card) {
  const path=pathToReuse(card?.reuseFiles?.[0]);
  if(path){
    try {
      const response=await fetch(path);
      if(!response.ok)throw new Error("源码读取失败");
      await copy(await response.text(),"代码已复制");
    }catch{notify("代码暂时无法读取");}
    return;
  }
  const source=copyCatCode(card?.id) || card?.template?.code || copyMotionDemo(card?.id);
  if(source)copy(source,"代码已复制");
}
function templateActions(card) {
  const code=hasCardCode(card)?button("复制代码","copy-source",card.id,"pill primary"):"";
  const remove=mayDelete(card)?button("删除","request-delete",card.id,"pill delete-card"):"";
  const download=card.reusePackage || card.template?.download;
  const bundle=/^\/(?:templates\/[a-z0-9/-]+|fredtalk\/reuse-archives\/[\w.-]+)\.zip$/.test(download)
    ? '<a class="pill" download href="'+escape(download)+'">下载源码包</a>' : "";
  const demoFolder=catCodePreset(card.id)?"cat-cases":motionCodePreset(card.id)?"three-cases":"";
  const demo=demoFolder?'<a class="pill" target="_blank" rel="noopener" href="/templates/'+demoFolder+'/?case='+encodeURIComponent(card.id)+'">运行代码示例 ↗</a>':"";
  const files=(card.reuseFiles||[]).flatMap(file=>{
    const path=pathToReuse(file);
    return path?['<li><a href="'+path+'" target="_blank" rel="noopener">'+escape(file.label)+'</a></li>']:[];
  });
  const sourceList=files.length?'<details class="asset-fold"><summary>查看代码文件</summary><ul>'+files.join("")+'</ul></details>':"";
  const python=demoFolder==="cat-cases"&&card.template?.code
    ?button("复制 Python 源码","copy-python",card.id):"";
  return code||remove?'<div class="template-actions">'+remove+code+demo+python+bundle+'</div>'+sourceList:"";
}
function motionCardCopy(card, layout, url, id) {
  const scenes=layout.scenes.map(scene=>'<li title="'+escape(scene)+'">'+escape(scene)+'</li>').join("");
  const date=escape(layout.collectedOn);
  const remove=mayDelete(card)?button("删除","request-delete",card.id,"pill delete-card"):"";
  const canCopyCode=hasCardCode(card);
  const prompt=cardPrompt(card);
  const copyLabel=canCopyCode?"复制代码":prompt?"复制提示词":"复制";
  const dateView=date?'<time datetime="'+date+'" aria-label="收录日期 '+date+'">'+
    '<span class="date-prefix" aria-hidden="true">收录 </span>'+date.replaceAll("-",".")+'</time>'
    :'<span class="unknown-date" title="收录日期未记录">日期未记</span>';
  return '<div class="card-copy"><a class="card-title motion-title" href="'+url+'" data-action="detail" data-id="'+id+'">'+
    '<strong title="'+escape(layout.effect)+'">'+escape(layout.effect)+'</strong>'+
    '<span title="'+escape(layout.subject)+'">'+escape(layout.subject)+'</span></a>'+
    '<ul class="motion-scenes" aria-label="适用场景">'+scenes+'</ul>'+
    '<div class="motion-card-footer">'+dateView+
    '<div class="motion-card-actions">'+remove+(canCopyCode||prompt?button(copyLabel,"copy-card",card.id,"pill copy-ready"):"")+'</div></div></div>';
}
function cardPlayback(card, title) {
  const duration=Number(card.durationSeconds)||0;
  const label=playbackLabel(0,duration||NaN);
  return '<button type="button" class="tile-play-icon" data-action="tile-play" data-title="'+title+'" aria-pressed="false" aria-label="播放预览 '+title+'"></button>'+
    '<div class="card-playback" data-compact-time><input type="range" data-seek min="0" max="'+duration+
    '" step="0.01" value="0" aria-label="播放进度 '+title+'" aria-valuetext="'+label+
    '"'+(duration?'':' disabled')+'><span class="card-time" aria-hidden="true">'+playbackLabel(0,duration||NaN,true)+
    '</span><button type="button" class="card-sound" data-action="tile-sound" aria-pressed="true" aria-label="原声 '+title+
    '" title="关闭原声"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path class="sound-on" d="M15 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/>'+
    '<path class="sound-off" d="m16 10 5 5m0-5-5 5"/></svg></button></div>';
}
function eligible() {
  if(fredtalkTab())return fredtalk;
  if(view.tab===tabs[5]) return videoCards();
  if(view.tab===tabs[1]) return catalog;
  if(view.tab===tabs[2]) return cards().filter(card=>favorites.has(card.id));
  return saved.filter(card=>card.referenceCollection==="cat-top3");
}
function renderPurposeFilters(entries) {
  const classified=entries.map(card=>[card,purposeFor(card,cardLayout(card))]);
  const group=view.purposeGroup||"all";
  const buttonFor=(label,action,id,active,count)=>'<button type="button" aria-pressed="'+active+'" data-action="'+action+'" data-id="'+escape(id)+'">'+escape(label)+' <span class="n">'+count+'</span></button>';
  const groups=[["all","全部"],...purposeGroups].map(([id,label])=>{
    const count=id==="all"?entries.length:classified.filter(([,value])=>value===id).length;
    return count||id==="all"?buttonFor(label,"purpose-group",id,id===group,count):"";
  }).join("");
  const scenarios=fredtalkTab()?fredtalkCatalog.scenarios.filter(s=>group==="all"||s.groupId===group).map(s=>{
    const count=entries.filter(card=>card.purposeScenario===s.id).length;
    return count?buttonFor(s.title,"purpose-scenario",s.id,view.purposeScenario===s.id,count):"";
  }).join(""):"";
  return '<div class="purpose-row">'+groups+'</div>'+(scenarios?'<div class="purpose-row purpose-scenarios">'+scenarios+'</div>':"");
}
function state(scroll = window.scrollY, focus = history.state?.focus) {
  history.replaceState({...history.state,view:{...view},scroll,focus},"");
}
function matchesVideoFilters(card) {
  const seconds=card.durationSeconds;
  if(view.videoDuration!=="all") {
    if(!Number.isFinite(seconds) || seconds<=0) return false;
    if(view.videoDuration==="long" ? seconds<4 : seconds>=4) return false;
  }
  return !view.videoTags.length || view.videoTags.some(tag=>card.tags?.includes(tag));
}
function renderList() {
  $("#cards").querySelectorAll("audio").forEach(player=>player.pause());
  resetPreviews($("#cards"));resetPreviews($("#detail"));
  $("#library").hidden=false;
  $("#detail").hidden=true;
  $("#detail").replaceChildren();
  const showingFonts=fontTab(), showingBgm=bgmTab(), showingFredtalk=fredtalkTab();
  const reuseArchive=fredtalkCatalog.reuseArchive;
  const reuseDownload=$("#fredtalk-reuse-download");
  reuseDownload.hidden=!showingFredtalk||!/^\/fredtalk\/reuse-archives\/[\w.-]+\.tar\.gz$/.test(reuseArchive||"");
  if(!reuseDownload.hidden)reuseDownload.href=reuseArchive;
  $("#search").value=showingFonts?(view.fontQuery||""):showingBgm?(view.bgmQuery||""):showingFredtalk?(view.fredtalkQuery||""):view.query;
  $("#search").placeholder=showingFonts?"搜字体、设计师或风格":showingBgm?"搜使用场景，如追车、回忆、英雄登场":showingFredtalk?"搜 FredTalk 组件、编号或用途":"搜术语、画面效果或笔记";
  $("#types").hidden=showingFonts;
  const showingVideoFilters=view.tab===tabs[4] || view.tab===tabs[5];
  $("#video-filters").hidden=!showingVideoFilters;
  if(showingVideoFilters) {
    $("#video-duration").value=view.videoDuration;
    $("#video-filters").querySelectorAll('[data-action="video-tag"]').forEach(button=>{
      const tag=button.dataset.id;
      button.setAttribute("aria-pressed",tag?view.videoTags.includes(tag):!view.videoTags.length);
    });
  }
  $("#font-tools").hidden=!showingFonts;
  $("#font-typography").hidden=!showingFonts||!fontTypography;
  $("#cards").classList.toggle("font-grid",showingFonts);
  $("#cards").classList.toggle("bgm-grid",showingBgm);
  $("#cards").classList.toggle("video-grid",!showingFonts&&!showingBgm);
  $("#source").value=view.source;
  $("#source-filter").hidden=view.tab!==tabs[1];
  const orientationAvailable=[tabs[2],tabs[4],tabs[5],tabs[8]].includes(view.tab);
  const orientation=orientationAvailable?view.orientation:"";
  $("#orientation-filter").hidden=!orientationAvailable;
  $("#orientation").value=orientation;
  $("#cards").dataset.orientation=orientation;
  const totals={1:catalog.length,2:favorites.size,4:saved.filter(c=>c.referenceCollection==="cat-top3").length,5:videoCards().length,6:fonts.length,7:bgmTracks.length,8:fredtalk.length};
  $("#tabs").innerHTML=[5,6,7,4,8,2,1].map(i=>'<button type="button" aria-pressed="'+(tabs[i]===view.tab)+
    '" data-action="tab" data-id="'+i+'">'+tabs[i]+'<span class="n">'+totals[i]+'</span></button>').join("");
  if (showingFonts) {
    const result=renderFontLibrary(fonts,fontSamples,view);
    $("#font-languages").innerHTML=result.languageButtons;
    $("#font-style").innerHTML=result.styleOptions;
    if(fontTypography){
      const links=fontTypography.files.flatMap(file=>{
        const path=pathToReuse(file);
        return path?['<li><a href="'+path+'" target="_blank" rel="noopener">'+escape(file.label.split("/").at(-1))+'</a></li>']:[];
      });
      $("#font-typography-content").innerHTML='<p>'+escape(fontTypography.description)+'</p><ul>'+links.join("")+'</ul>';
    }
    $("#cards").innerHTML=result.cards;
    $("#count").textContent=result.count+" 款字体";
    $("#empty").textContent=fontError?"字体库加载失败，请刷新重试。":"没有符合条件的字体。";
    $("#empty").hidden=result.count>0;
    $("#more").hidden=true;
    return;
  }
  if (showingBgm) {
    const result=renderBgmLibrary(bgmTracks,view);
    $("#types").innerHTML=result.filters;
    $("#cards").innerHTML=result.list;
    $("#count").textContent=result.count+" 条配乐";
    $("#empty").textContent=bgmError?"BGM 库加载失败，请刷新重试。":"没有符合条件的配乐。";
    $("#empty").hidden=result.count>0;
    $("#more").hidden=true;
    return;
  }
  const usesPurpose=[tabs[2],tabs[4],tabs[5],tabs[8]].includes(view.tab);
  const entries=eligible();
  $("#types").innerHTML=usesPurpose?renderPurposeFilters(entries):["全部","风格","动效","运镜","光影"].map(type=>'<button type="button" aria-pressed="'+(type===view.type)+'" data-action="type" data-id="'+type+'">'+type+'</button>').join("");
  const words=(showingFredtalk?view.fredtalkQuery||"":view.query).trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matching=entries.filter(card=>{
    if(!usesPurpose && view.type!=="全部" && view.type!==card.kind) return false;
    if(view.tab===tabs[1] && view.source && view.source!==card.source) return false;
    if(orientation && videoOrientation(card)!==orientation) return false;
    if(showingVideoFilters && !matchesVideoFilters(card)) return false;
    const layout=cardLayout(card);
    if(usesPurpose&&view.purposeGroup&&view.purposeGroup!=="all"&&purposeFor(card,layout)!==view.purposeGroup)return false;
    if(showingFredtalk&&view.purposeScenario&&card.purposeScenario!==view.purposeScenario)return false;
    const all=[card.id,card.title,card.kind,card.source,card.category,card.summary,card.description,card.aliases,card.note,card.purpose,card.url,card.tags?.join(" "),card.purposeLabel,card.purposeDetail,card.inputObjects?.join(" "),
      layout?.effect,layout?.subject,layout?.scenes?.join(" ")].join(" ").toLowerCase();
    return words.every(word=>all.includes(word));
  });
  $("#count").textContent=matching.length+" 个素材";
  $("#empty").textContent=showingFredtalk&&fredtalkError?"素材加载失败，请刷新重试。":view.tab===tabs[2]&&!favorites.size?'还没有收藏。悬停卡片或打开素材后点「收藏」。':'没有找到素材。';
  $("#empty").hidden=matching.length>0;
  $("#more").hidden=matching.length<=view.limit;
  $("#cards").innerHTML=matching.slice(0,view.limit).map(card=>{
    const label=escape(card.title), id=escape(card.id), ref=reference(card);
    const url='#item='+encodeURIComponent(card.id);
    const video=inlineVideo(card,ref);
    const embed=!card.media && ref.embed;
    const portrait=video && card.mediaHeight>card.mediaWidth;
    const layout=cardLayout(card);
    const preview=listPreview(card,ref);
    const favorite=favoriteButton(card,true);
    const sourceURL=ref.original || ref.url;
    const source=sourceURL?'<a class="tile-source" target="_blank" rel="noopener noreferrer" href="'+escape(sourceURL)+'">打开原片 ↗</a>':"";
    const viewer=video ? '<button class="thumb tile-video" type="button" data-action="zoom-video" data-id="'+id+
      '" aria-label="放大查看 '+label+'">'+preview+'</button>' : embed ? '<button class="thumb tile-embed" type="button" data-action="tile-embed" data-id="'+id+
      '" aria-label="在卡片内播放 '+label+'">'+preview+'<span class="tile-play-icon" aria-hidden="true"></span></button>' :
      '<a class="thumb" href="'+url+'" data-action="detail" data-id="'+id+'" aria-label="查看示例 '+label+'">'+preview+'</a>';
    const player=video?'<div class="tile-player">'+viewer+cardPlayback(card,label)+favorite+
      '<div class="tile-error" role="status" hidden>视频加载失败 '+source+'</div></div>' :
      embed?'<div class="tile-platform">'+viewer+'<div class="tile-platform-controls" hidden>'+
      button("收起播放器","close-embed",card.id)+source+'</div>'+favorite+'</div>' :
      viewer+favorite+source;
    return '<article class="card motion-template-card'+(portrait?" is-portrait":"")+'" data-card-id="'+id+'">'+
      player+motionCardCopy(card,layout,url,id)+'</article>';
  }).join("");
  observePreviews($("#cards"));
}
function embeddedPlayer(src,title) {
  return '<iframe src="'+escape(src)+'" title="'+escape(title)+'" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>';
}
let viewerTrigger;
function zoomVideo(card, control) {
  if(!card)return;
  const ref=reference(card);
  const src=inlineVideo(card,ref);
  if(!src)return;
  const tileVideo=control.querySelector('video');
  const time=tileVideo?.currentTime||0;
  const muted=tileVideo?.muted??false;
  closeTileEmbed($("#cards .tile-platform:has(iframe)"));
  stopCard();
  $('#video-viewer-title').textContent=cardLayout(card).effect;
  $('#viewer-actions').innerHTML=favoriteButton(card);
  $('#viewer-media').innerHTML='<video src="'+escape(src)+'" controls playsinline preload="metadata" aria-label="'+escape(card.title)+'"></video>';
  const video=$('#viewer-media video');
  if(!video)return;
  viewerTrigger=control;
  video.loop=false;
  video.muted=muted;
  video.addEventListener('loadedmetadata',()=>{
    if(time>0 && time<video.duration)video.currentTime=time;
  },{once:true});
  viewerDialog.showModal();
  video.play().catch(()=>{});
}
viewerDialog.addEventListener('close',()=>{
  $('#viewer-media video')?.pause();
  $('#viewer-media').replaceChildren();
  if(viewerTrigger && !viewerTrigger.isConnected)$('#tabs [aria-pressed="true"]')?.focus({preventScroll:true});
  viewerTrigger=undefined;
});
function closeTileEmbed(player) {
  if(!player)return;
  player.querySelector(".tile-platform-frame")?.remove();
  player.querySelector(".tile-embed").hidden=false;
  player.querySelector(".tile-platform-controls").hidden=true;
  player.querySelector(".card-favorite")?.removeAttribute("hidden");
}
function openTileEmbed(card,control) {
  const {embed}=reference(card);
  if(!embed)return;
  const player=control.closest(".tile-platform");
  closeTileEmbed($("#cards .tile-platform:has(iframe)"));
  stopCard();
  const frame=document.createElement("div");
  frame.className="thumb tile-platform-frame";
  frame.innerHTML=embeddedPlayer(embed,card.title);
  control.after(frame);
  control.hidden=true;
  player.querySelector(".tile-platform-controls").hidden=false;
  player.querySelector(".card-favorite")?.setAttribute("hidden","");
}
function renderDetail(card) {
  closeTileEmbed($("#cards .tile-platform:has(iframe)"));
  resetPreviews($("#cards"));resetPreviews($("#detail"));
  $("#library").hidden=true;$("#detail").hidden=false;
  const ref=reference(card),video=card.mime==="video/mp4",range=frameLabel(card);
  const portrait=video && card.mediaHeight>card.mediaWidth;
  const motion=motionDetails.get(card.id);
  const external=ref.clip?'<video src="'+escape(ref.clip)+'" controls playsinline preload="metadata" aria-label="原片示例"></video>':"";
  const preview=media(card.media,card.mime,true,card.title) || motionCanvas(motion) || external || artwork(ref.poster,card.title);
  const show=ref.embed?.startsWith("https://player.bilibili.com/") && !card.media ? embeddedPlayer(ref.embed,card.title) : preview || '<p>'+escape("打开下方来源查看原始示例。")+'</p>';
  const compare=card.before?button(video?"白模":"原图","preview",card.before):"";
  const zoom=card.compare?button("画面放大对照","preview",card.compare):"";
  const variants=card.featured && video? '<h3>同一流程换皮</h3><div class="actions">'+[["白模","white"],["版画 × 线框","riso-wire"],["版画 × 双色","riso-duo"],["线框 × 双色","wire-duo"]].map(([n,p])=>button(n,"variant","/media/"+p+".mp4")).join("")+'</div><div id="variant"></div>' : "";
  const url=!video&&ref.url?'<a class="pill source-link" target="_blank" rel="noopener noreferrer" href="'+escape(ref.url)+'">'+
    (ref.publicPreview?"打开观看页":"打开原始来源")+' ↗</a>':"";
  const original=ref.original&&ref.original!==ref.url?'<a class="pill creator-link" target="_blank" rel="noopener noreferrer" href="'+
    escape(ref.original)+'">作者原帖 ↗</a>':"";
  const controls=(!video&&ref.embed&&!show.startsWith("<iframe")?button("播放原片","embed",card.id,"primary"):"")+
    (motion&&!card.media?button("播放示例","animate",card.id,"primary"):"")+
    (card.media&&(compare||zoom)?button(video?"成片":"效果图","preview",card.media):"")+compare+zoom+url+original;
  const catDemo=catCodePreset(card.id);
  const prompt=catDemo?"":cardPrompt(card);
  const text=detailText(card,motion);
  const demo=motionCodePreset(card.id);
  const template=hasCardCode(card)||mayDelete(card)?'<div class="asset-content template-content"><h2>'+(catDemo?"可运行的动效代码":demo?"Three.js 实现示例":hasCardCode(card)?"源码模板":"素材管理")+'</h2>'+
    (catDemo?'<p>这段动效的独立实现。复制后保存为 HTML，浏览器可直接打开。</p>':
    demo?'<p>复用这段原片的动效做法。代码为独立实现，保存为 HTML 即可打开，需联网加载 Three.js。</p>':"")+
    templateActions(card)+(card.template?.example?'<p class="template-example">把源码贴给 AI，再说 <q>'+escape(card.template.example)+'</q></p>':"")+'</div>':"";
  $("#detail").innerHTML='<div class="detail-grid"><div class="detail-heading"><a class="back" href="#" data-action="back">← 返回素材</a><h1 tabindex="-1">'+escape(card.title)+
    '</h1><p class="meta-line">'+escape(video?"本地视频":card.kind||"素材")+(range?' · '+range:"")+
    '</p></div><section class="asset-stage"><h2>示例</h2><div class="asset-preview'+(portrait?' is-portrait':'')+'" id="preview">'+show+'</div><div class="actions">'+controls+
    '</div>'+variants+'</section><section class="asset-info">'+template+
    (text?'<div class="asset-content"><h2>'+(card.referenceReviewed?"分镜目录":"内容")+'</h2>'+text+'</div>':"")+
    (prompt?'<details class="asset-fold"><summary>提示词</summary><div class="prompt">'+escape(prompt)+'</div></details>':"")+
    '<div class="actions">'+(prompt?button("复制提示词","copy",card.id,"primary"):"")+
    favoriteButton(card)+""+'</div></section></div>';
  observePreviews($("#detail"));
  $("#detail h1").focus({preventScroll:true});
}
function navigate(id) {
  state(window.scrollY,id);
  history.pushState({view:{...view},fromLibrary:true},"","#item="+encodeURIComponent(id));
  route();
}
function back() {
  if(history.state?.fromLibrary) history.back();
  else {history.replaceState({view:{...view}},"",location.pathname+location.search); route();}
}
function route() {
  const id=new URLSearchParams(location.hash.slice(1)).get("item");
  const card=lookup(id);
  if(card){renderDetail(card); window.scrollTo(0,0); return;}
  Object.assign(view,history.state?.view || view);
  if(!Object.values(tabs).includes(view.tab))Object.assign(view,defaults);
  renderList();
  requestAnimationFrame(()=>{
    if(history.state?.focus) [...$("#cards").querySelectorAll(".thumb")].find(a=>a.dataset.id===history.state.focus)?.focus({preventScroll:true});
    window.scrollTo(0,history.state?.scroll||0);
  });
}
function changed() {
  view.limit=48;
  state(0,null);
  if(location.hash) history.replaceState({view:{...view}},"",location.pathname);
  renderList();
}
function capture(card) {
  editing=card;
  dropped=null;
  editor.reset();
  $("#filename").textContent="";
  editor.querySelector(".dialog-status").textContent="";
  $("#editor-title").textContent=card?"编辑素材":"添加素材";
  editor.querySelector('[type="submit"]').textContent=card?"保存素材":"保存并收藏";
  if(card) for(const key of ["title","url","kind","note","prompt"]) {
    const value=key==="prompt"?cardPrompt(card):card[key];
    if(value) editor.elements[key].value=value;
  }
  $("#editor").showModal();
}
async function saveMaterial(event) {
  event.preventDefault();
  const values=Object.fromEntries(new FormData(editor));
  const status=editor.querySelector(".dialog-status");
  const submit=editor.querySelector('[type="submit"]');
  const file=dropped || values.file;
  const url=sourceURL(values.url);
  if(values.url && !url) {status.textContent="请输入 http 或 https 链接。";return;}
  if(!url && !file?.size && !editing?.media){status.textContent="请贴链接或加入一个样片。";return;}
  const key=editing && url===editing.url && editing.sourceKey ? editing.sourceKey : editing?.source==="Motion Prompt" && url===editing.url ? editing.id : url ? sourceKey(url) : null;
  const duplicate=saved.find(c=>key && c.sourceKey===key && c.id!==editing?.id);
  if(duplicate){
    if(editing){$("#editor").close();navigate(duplicate.id);return;}
    submit.disabled=true;
    try {await setFavorite(duplicate.id,true);$("#editor").close();navigate(duplicate.id);notify("已加入我的收藏");}
    catch(error){status.textContent=error.message;}
    finally {submit.disabled=false;}
    return;
  }
  submit.disabled=true;
  try {
    const metadata=file?.size && file.type==="video/mp4" ? await videoMetadata(file) : {};
    const uploaded=file?.size?await api("/api/media",{method:"POST",headers:{"Content-Type":file.type},body:file}):null;
    const record={...editing,title:values.title.trim()||file?.name||new URL(url).hostname,kind:values.kind,note:values.note.trim(),prompt:values.prompt.trim(),url,sourceKey:key,source:editing?.source||(url?new URL(url).hostname:"本机"),media:uploaded?.url||editing?.media,mime:uploaded?.mime||editing?.mime};
    if(uploaded){
      for(const key of ["mediaWidth","mediaHeight","durationSeconds"]) delete record[key];
      Object.assign(record,metadata);
    }
    if(!record.id?.startsWith("local-")) delete record.id;
    if(!record.prompt && motionDetails.has(editing?.id)) record.prompt=motionDetails.get(editing.id).ask?.["zh-Hans"] || "";
    const data=await post("/api/saved",record);
    if(motionDetails.has(editing?.id))motionDetails.set(data.record.id,motionDetails.get(editing.id));
    saved=[data.record,...saved.filter(c=>c.id!==data.record.id)];
    const added=!editing;
    let message=added?'已保存并收藏':'已保存到本机';
    if(added){
      try {await setFavorite(data.record.id,true);}
      catch {message='素材已保存，收藏失败，可在详情重试';}
    }
    $("#editor").close();
    if(!$("#detail").hidden && editing?.id===data.record.id) renderDetail(data.record);
    else navigate(data.record.id);
    notify(message);
  } catch(error){status.textContent=error.message;}
  finally {submit.disabled=false;}
}
document.addEventListener("click",event=>{
  const control=event.target.closest("[data-action],[data-close]");
  if(!control)return;
  if(control.hasAttribute("data-close")){control.closest("dialog").close();return;}
  event.preventDefault();
  const {action,id}=control.dataset;
  const card=lookup(id);
  const current=lookup(new URLSearchParams(location.hash.slice(1)).get("item"));
  switch(action){
    case "tab": {
      const url=new URL(location.href);
      const collections={4:"cat-top3",5:"videos",6:"fonts",7:"bgm",8:"fredtalk"};
      if(collections[id])url.searchParams.set("collection",collections[id]);
      else if(Object.values(collections).includes(url.searchParams.get("collection")))url.searchParams.delete("collection");
      if(url.href!==location.href)history.replaceState(history.state,"",url);
      Object.assign(view,{tab:tabs[Number(id)],type:"全部",source:"",purposeGroup:"all",purposeScenario:""});
      changed();
      break;
    }
    case "type": view.type=id;changed();break;
    case "video-tag":
      view.videoTags=!id ? [] : view.videoTags.includes(id) ? view.videoTags.filter(tag=>tag!==id) : [...view.videoTags,id];
      changed();
      break;
    case "bgm-category":
      view.bgmCategory=id;
      changed();
      $("#types [aria-pressed=true]")?.focus({preventScroll:true});
      break;
    case "purpose-group":
      view.purposeGroup=id;
      view.purposeScenario="";
      changed();
      $("#types [data-action=purpose-group][aria-pressed=true]")?.focus({preventScroll:true});
      break;
    case "purpose-scenario": {
      view.purposeScenario=view.purposeScenario===id?"":id;
      changed();
      [...$("#types").querySelectorAll("[data-action=purpose-scenario]")].find(button=>button.dataset.id===id)?.focus({preventScroll:true});
      break;
    }
    case "bgm-credit": {
      const track=bgmTracks.find(item=>item.id===id);
      if(track)copy(bgmCredit(track),"署名已复制");
      break;
    }
    case "font-language":
      view.fontLanguage=id;
      view.fontStyle="";
      changed();
      $("#font-languages [aria-pressed=true]")?.focus({preventScroll:true});
      break;
    case "font-copy": {
      const font=findFont(id);
      if(font)copy(fontCode(font,fontSamples),"字体 CSS 已复制");
      break;
    }
    case "detail": navigate(id);break;
    case "zoom-video": zoomVideo(card,control);break;
    case "favorite": toggleFavorite(card);break;
    case "tile-embed": if(card)openTileEmbed(card,control);break;
    case "close-embed": {
      const player=control.closest(".tile-platform");
      closeTileEmbed(player);
      player.querySelector(".tile-embed").focus({preventScroll:true});
      break;
    }
    case "tile-play": closeTileEmbed($("#cards .tile-platform:has(iframe)"));toggleCardVideo(control.closest(".card"));break;
    case "tile-sound": toggleCardSound(control.closest(".card"));break;
    case "back": back();break;
    case "copy": {const prompt=cardPrompt(card); if(prompt)copy(prompt,"提示词已复制");break;}
    case "copy-source": copyCardCode(card);break;
    case "copy-python": if(card?.template?.code)copy(card.template.code,"Python 源码已复制");break;
    case "copy-card": {
      if(!card)break;
      if(hasCardCode(card)){copyCardCode(card);break;}
      const prompt=cardPrompt(card);
      if(prompt){copy(prompt,"提示词已复制");break;}
      const layout=cardLayout(card);
      copy([layout.effect,layout.subject,layout.scenes.join("、")].join("\n"),"素材信息已复制");
      break;
    }
    case "request-delete":
      if(!mayDelete(card) && !findFont(id))break;
      const font=findFont(id);
      deleteForm.dataset.id=id;
      $("#delete-card-title").textContent=font?"删除字体？":"删除素材卡？";
      deleteForm.querySelector(".dialog-status").textContent="";
      $("#delete-card-description").textContent="确认移除「"+(font?.title||cardLayout(card)?.effect||card.title)+"」？";
      deleteDialog.showModal();
      break;
    case "animate": control.textContent=togglePreview($("#preview canvas"))?"暂停示例":"播放示例";break;
    case "embed": {
      const {embed}=reference(card);
      if(!embed)break;
      $("#preview").innerHTML=embeddedPlayer(embed,card.title);control.remove();break;
    }
    case "collect": capture(card);break;
    case "preview":$("#preview").innerHTML=media(id,current?.mime,true,current?.title);break;
    case "variant":$("#variant").innerHTML='<div class="asset-preview">'+media(id,"video/mp4",true,"白模换皮对照")+'</div>';break;

  }
});
deleteForm.addEventListener("submit",async event=>{
  event.preventDefault();
  const id=deleteForm.dataset.id;
  const submit=deleteForm.querySelector('[type="submit"]');
  const status=deleteForm.querySelector(".dialog-status");
  const font=findFont(id);
  if(submit.disabled||(!font&&!mayDelete(lookup(id))))return;
  submit.disabled=true;
  try{
    await post("/api/saved/delete",{id,confirm:true});
    if(font)fonts=fonts.filter(item=>item.id!==id);
    saved=saved.filter(card=>card.id!==id);
    catalog=catalog.filter(card=>card.id!==id);
    favorites.delete(id);
    deleteDialog.close();
    if($("#library").hidden)back();
    else renderList();
    if(font)$("#font-languages [aria-pressed=true]")?.focus({preventScroll:true});
    notify(font?"已删除字体":"已删除素材卡");
  }catch(error){
    status.textContent=error.message;
  }finally{
    submit.disabled=false;
  }
});
editor.addEventListener("submit",saveMaterial);
$("#capture").addEventListener("click",()=>capture());
$("#search").addEventListener("input",event=>{
  if(fontTab())view.fontQuery=event.target.value;
  else if(bgmTab())view.bgmQuery=event.target.value;
  else if(fredtalkTab())view.fredtalkQuery=event.target.value;
  else view.query=event.target.value;
  changed();
});
$("#font-style").addEventListener("change",event=>{view.fontStyle=event.target.value;changed();});
$("#source").addEventListener("change",event=>{view.source=event.target.value;changed();});
$("#video-duration").addEventListener("change",event=>{view.videoDuration=event.target.value;changed();});
$("#orientation").addEventListener("change",event=>{view.orientation=event.target.value;changed();});
$("#more").addEventListener("click",()=>{
  view.limit+=48;
  state();renderList();
});
editor.elements.file.addEventListener("change",()=>{dropped=null;$("#filename").textContent=editor.elements.file.files[0]?.name||"";});
for(const type of ["dragover","dragleave","drop"]) $("#drop").addEventListener(type,event=>{
  event.preventDefault();
  $("#drop").classList.toggle("over",type==="dragover");
  if(type==="drop"){dropped=event.dataTransfer.files[0];$("#filename").textContent=dropped?.name||"";}
});
bindPreviewEvents($("#cards"));
$("#cards").addEventListener("play",event=>{
  if(!event.target.matches("audio"))return;
  $("#cards").querySelectorAll("audio").forEach(player=>{
    if(player!==event.target)player.pause();
  });
},true);
document.addEventListener("error",event=>{
  if(!event.target.matches?.("img[data-source-image]"))return;
  if(event.target.closest(".asset-preview")){
    const fallback=document.createElement("p");
    fallback.textContent="示例图暂时无法加载。";
    event.target.replaceWith(fallback);
  }else event.target.remove();
},true);
history.scrollRestoration="manual";
window.addEventListener("popstate",route);
window.addEventListener("hashchange",route);
try {
  const [index,local]=await Promise.all([api("/visual-motion-library/catalog.json",{cache:"no-cache"}),api("/visual-motion-library/library.json")]);
  const hidden=new Set(local.hiddenCatalog);
  catalog=index.filter(card=>!card.featured&&!hidden.has(card.id));saved=local.saved;
  const previews=await Promise.allSettled([api("/visual-motion-library/atlas-previews.json"),api("/visual-motion-library/source-covers.json"),api("/visual-motion-library/vendor/motion-prompt/api/v1/catalog.json"),api("/visual-motion-library/fonts/catalog.json"),api("/visual-motion-library/bgm/catalog.json",{cache:"no-cache"}),api("/visual-motion-library/fredtalk/catalog.json",{cache:"no-cache"})]);
  const incomingFredtalk=previews[5].value;
  fredtalkError=!Array.isArray(incomingFredtalk?.items);
  if(!fredtalkError){
    fredtalkCatalog=incomingFredtalk;
    const removed=new Set(local.hiddenFredtalk);
    fredtalk=fredtalkCards(fredtalkCatalog).filter(card=>!removed.has(card.id));
  }
  for(const id of savedFavorites())if(lookup(id))favorites.add(id);
  bgmTracks=previews[4].value||[];
  bgmError=previews[4].status==="rejected";
  const fontCatalog=previews[3].value;
  fontError=!fontCatalog;
  if(fontCatalog){
    const removed=new Set(local.hiddenFonts);
    fonts=fontCatalog.fonts.filter(font=>!removed.has(font.id));
    fontSamples=fontCatalog.sample;
    fontTypography=fontCatalog.typography;
  }
  atlasPreviews=previews[0].value || {};
  sourceCovers=previews[1].value || {};
  motionDetails=new Map((previews[2].value?.elements || []).map(item=>["motion-"+item.id,item]));
  for(const card of saved) {
    if(motionDetails.has(card.sourceKey))motionDetails.set(card.id,motionDetails.get(card.sourceKey));
  }
  if(!remembered || (requestedTab && requestedTab!==remembered.tab))state(0,null);
  route();
} catch(error) { $("#count").textContent="加载失败，可刷新重试。 "+error.message; }
