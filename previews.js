const vendor = "/visual-motion-library/vendor/motion-prompt/";
const loads = new Map();
const canvases = new WeakMap();
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
let currentCard;
let hoverPlayback=false;
let currentAnimation;

function script(url) {
  if (!loads.has(url)) {
    loads.set(url, new Promise((resolve, reject) => {
      const element = document.createElement("script");
      element.src = url;
      element.onload = resolve;
      element.onerror = reject;
      document.head.append(element);
    }).catch(error => {
      loads.delete(url);
      throw error;
    }));
  }
  return loads.get(url);
}

async function loadPack(name) {
  await script(vendor + "assets/runtime.js");
  const base = vendor + "packs/" + name + "/";
  await script(base + "pack.js");
  const pack = window.MotionPrompt.packs[name];
  await pack.ready;
  if (!loads.has(base)) {
    loads.set(base, window.MotionPrompt.loadFonts(pack, new URL(base, location.href)));
  }
  await loads.get(base);
  return pack;
}

function draw(canvas, data, time) {
  const { pack, cell, ctx } = data;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.filter = "none";
  ctx.globalCompositeOperation = "source-over";
  ctx.clearRect(0, 0, pack.width, pack.height);
  ctx.save();
  try { cell(ctx, pack.width, pack.height, time % pack.cycle); }
  finally { ctx.restore(); }
}

function prepare(canvas) {
  if (!canvases.has(canvas)) {
    canvases.set(canvas, loadPack(canvas.dataset.pack).then(pack => {
      const cell = pack.cells[Number(canvas.dataset.cell) - 1];
      if (!cell) throw new Error("Missing preview cell");
      canvas.width = pack.width;
      canvas.height = pack.height;
      const data = { pack, cell, ctx: canvas.getContext("2d") };
      draw(canvas, data, 1.1);
      canvas.dataset.ready = "true";
      return data;
    }).catch(() => {
      canvas.dataset.failed = "true";
      return null;
    }));
  }
  return canvases.get(canvas);
}

const observer = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (entry.isIntersecting) {
      observer.unobserve(entry.target);
      if(entry.target.matches("video"))entry.target.preload="metadata";
      else prepare(entry.target);
    }
  }
}, { rootMargin:"100px" });

export function observePreviews(root) {
  root.querySelectorAll("canvas[data-pack]").forEach(canvas => observer.observe(canvas));
  root.querySelectorAll("video[data-hover]").forEach(video => observer.observe(video));
}

function stopAnimation() {
  if (!currentAnimation) return;
  const {canvas, frame} = currentAnimation;
  cancelAnimationFrame(frame);
  canvas.dataset.playing = "false";
  currentAnimation = undefined;
}

async function animate(canvas, card) {
  stopAnimation();
  const animation = { canvas, frame:0 };
  currentAnimation = animation;
  const data = await prepare(canvas);
  if (!data || currentAnimation !== animation || (card && currentCard !== card)) return;
  const start = performance.now();
  canvas.dataset.playing = "true";
  const step = time => {
    if (!canvas.isConnected || currentAnimation !== animation) {
      if (currentAnimation === animation) stopAnimation();
      return;
    }
    draw(canvas, data, 0.35 + (time - start) / 1000);
    animation.frame = requestAnimationFrame(step);
  };
  animation.frame = requestAnimationFrame(step);
}

export function stopCard() {
  const video = currentCard?.querySelector("video[data-tile-video]");
  if(video)video.pause();
  if (currentCard) updateTile(currentCard,false);
  currentCard = undefined;
  hoverPlayback=false;
  stopAnimation();
}

export function resetPreviews(root) {
  stopCard();
  root.querySelectorAll("canvas[data-pack],video[data-hover]").forEach(element => observer.unobserve(element));
}

function updateTile(card, playing) {
  const button=card.querySelector('[data-action="tile-play"]');
  if(button){
    const title=button.dataset.title;
    button.setAttribute("aria-label", (playing ? "暂停预览 " : "播放预览 ")+title);
    button.setAttribute("aria-pressed", String(playing));
  }
}

function playVideo(card, video) {
  video.play().then(()=>{
    if(currentCard===card && !video.paused){
      card.dataset.previewFrame="true";
      updateTile(card,true);
    }
  }).catch(()=>{
    if(currentCard===card)updateTile(card,false);
  });
}

function enter(card) {
  if (!card || card === currentCard || reduceMotion.matches) return;
  const video=card.querySelector("video[data-hover]");
  const canvas=card.querySelector("canvas[data-pack]");
  if(!canvas && (!video || !video.muted))return;
  stopCard();
  currentCard=card;
  hoverPlayback=true;
  if(video)playVideo(card,video);
  if(canvas)animate(canvas,card);
}

export function toggleCardVideo(card) {
  const video=card?.querySelector("video[data-tile-video]");
  if(!video)return;
  hoverPlayback=false;
  if(currentCard===card && !video.paused){
    video.pause();
    updateTile(card,false);
    return;
  }
  if(currentCard!==card)stopCard();
  currentCard=card;
  playVideo(card,video);
}

export function toggleCardSound(card) {
  const video=card.querySelector("video[data-tile-video]");
  if(!video)return;
  if(currentCard===card)hoverPlayback=false;
  video.muted=!video.muted;
}

export function playbackTime(seconds) {
  if(!Number.isFinite(seconds))return "–:––";
  const total=Math.floor(seconds);
  const minutes=Math.floor(total/60);
  const part=String(total%60).padStart(2,"0");
  if(minutes>=60)return Math.floor(minutes/60)+":"+String(minutes%60).padStart(2,"0")+":"+part;
  return String(minutes).padStart(2,"0")+":"+part;
}

export function playbackLabel(current,duration,compact=false) {
  const times=[playbackTime(current),playbackTime(duration)];
  return compact?times.map(value=>value.replace(/^0(?=\d:)/,"")).join("/"):times.join(" / ");
}

function updatePlayback(video) {
  const card=video.closest(".card");
  const seek=card.querySelector("[data-seek]");
  const time=card.querySelector(".card-time");
  const sound=card.querySelector(".card-sound");
  const duration=Number.isFinite(video.duration)?video.duration:Number(seek.max);
  const label=playbackLabel(video.currentTime,duration||NaN);
  seek.disabled=!duration || !!video.error;
  seek.max=duration;
  seek.value=video.currentTime;
  seek.setAttribute("aria-valuetext",label);
  seek.style.setProperty("--elapsed", (duration?video.currentTime/duration*100:0)+"%");
  time.textContent=time.parentElement.hasAttribute("data-compact-time")?playbackLabel(video.currentTime,duration||NaN,true):label;
  sound.setAttribute("aria-pressed",String(!video.muted));
  sound.title=video.muted?"开启原声":"关闭原声";
}

export function bindPreviewEvents(root) {
  root.addEventListener("error",event=>{
    const video=event.target;
    if(!video.matches("video[data-tile-video]"))return;
    const card=video.closest(".card");
    card.querySelector(".tile-error").hidden=false;
    card.querySelector('[data-action="tile-play"]').disabled=true;
    card.querySelector('[data-action="tile-sound"]').disabled=true;
    card.querySelector("[data-seek]").disabled=true;
    updateTile(card,false);
  },true);
  for(const eventName of ["loadedmetadata","durationchange","timeupdate","seeked","volumechange","play","pause","ended"]){
    root.addEventListener(eventName,event=>{
      const video=event.target;
      if(!video.matches("video[data-tile-video]"))return;
      updatePlayback(video);
      if(["play","pause","ended"].includes(eventName))updateTile(video.closest(".card"),!video.paused && !video.ended);
    },true);
  }
  root.addEventListener("input",event=>{
    if(!event.target.matches("[data-seek]"))return;
    const card=event.target.closest(".card");
    const video=card.querySelector("video[data-tile-video]");
    if(video.readyState===0){
      video.addEventListener("seeked",()=>{card.dataset.previewFrame="true";},{once:true});
    }else card.dataset.previewFrame="true";
    video.currentTime=Number(event.target.value);
    updatePlayback(video);
  });
  root.addEventListener("pointerover", event => {
    if(event.pointerType==="touch")return;
    const card=event.target.closest(".card");
    if((currentCard && !hoverPlayback) || root.querySelector(".tile-platform iframe"))return;
    if(event.target.closest(".tile-video")?.querySelector("video[data-hover]") || card?.querySelector("canvas[data-pack]"))enter(card);
  });
  root.addEventListener("pointerout", event => {
    if(event.pointerType==="touch" || !hoverPlayback) return;
    const area=currentCard?.querySelector(".tile-player") || currentCard;
    if(area?.contains(event.target) && !area.contains(event.relatedTarget))stopCard();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopCard();
  });
}

export function videoMetadata(file) {
  return new Promise(resolve=>{
    const video=document.createElement("video");
    const url=URL.createObjectURL(file);
    const finish=metadata=>{
      clearTimeout(timeout);
      video.onloadedmetadata=video.onerror=null;
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
      resolve(metadata);
    };
    const timeout=setTimeout(()=>finish({}),5000);
    video.preload="metadata";
    video.onloadedmetadata=()=>finish({mediaWidth:video.videoWidth,mediaHeight:video.videoHeight,
      ...(Number.isFinite(video.duration)?{durationSeconds:video.duration}:{})});
    video.onerror=()=>finish({});
    video.src=url;
  });
}

export function togglePreview(canvas) {
  if (!canvas) return false;
  if (currentAnimation?.canvas === canvas) {
    stopAnimation();
    return false;
  }
  animate(canvas);
  return true;
}
