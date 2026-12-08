import {clamp} from "./scenes.js";

export function packRows(items){
  const ends=[];
  const entries=[...items].sort((a,b)=>a.start-b.start).map(item=>{
    let row=ends.findIndex(end=>end<=item.start+.0001);
    if(row<0) row=ends.length;
    ends[row]=item.start+item.duration;
    return {item,row};
  });
  return {entries,count:Math.max(1,ends.length)};
}

const base=50,edge=12;
const scales=[.25,.5,1,2,5,10,15,30,60,120,300,600,1200];
const rulerLabel=time=>{
  if(time<60) return time+"s";
  return Math.floor(time/60)+":"+String(time%60).padStart(2,"0");
};

export class Timeline {
  constructor(board,handlers){
    this.board=board;
    this.handlers=handlers;
    this.zoom=1;
    this.x=edge;
    this.time=0;
    this.length=0;
    this.ruler=board.querySelector("#ruler");
    this.playhead=board.querySelector("#playhead");
    board.addEventListener("pointerdown",event=>this.down(event));
    board.addEventListener("pointermove",event=>this.move(event));
    board.addEventListener("pointerup",event=>this.end(event));
    board.addEventListener("pointercancel",event=>this.end(event));
    board.addEventListener("wheel",event=>{
      if(event.shiftKey || Math.abs(event.deltaX)>Math.abs(event.deltaY)){
        event.preventDefault();
        this.x-=event.deltaX || event.deltaY;
        this.render();
      }else if(event.ctrlKey || this.board.parentElement.scrollHeight<=this.board.parentElement.clientHeight+2){
        event.preventDefault();
        this.zoomTo(this.zoom*Math.exp(-clamp(event.deltaY,-120,120)/480),event.clientX-board.getBoundingClientRect().left);
      }
    },{passive:false});
    new ResizeObserver(()=>{
      if(this.fitted) this.fit();
      else this.render();
    }).observe(board);
  }
  get pixels(){return base*this.zoom;}
  get minX(){return Math.min(edge,this.board.clientWidth-edge-this.length*this.pixels);}
  render(){
    this.x=clamp(this.x,this.minX,edge);
    this.board.style.setProperty("--origin",this.x+"px");
    this.board.style.setProperty("--px",this.pixels);
    this.handlers.scale(Math.round(this.zoom*100)+"%");
    const step=scales.find(value=>value*this.pixels>=64) ?? 3600;
    const first=Math.max(0,Math.ceil(-this.x/(step*this.pixels)));
    const last=Math.floor((this.board.clientWidth-this.x)/(step*this.pixels));
    const ticks=[];
    for(let tick=first;tick<=last;tick++){
      const time=tick*step,mark=document.createElement("span");
      mark.style.left=(this.x+time*this.pixels)+"px";
      mark.textContent=rulerLabel(time);
      ticks.push(mark);
    }
    this.ruler.replaceChildren(...ticks);
    this.board.style.setProperty("--grid",step*this.pixels+"px");
    this.position(this.time);
  }
  position(time){
    this.time=time;
    const x=this.x+time*this.pixels;
    this.playhead.style.left=x+"px";
    this.playhead.hidden=x<0 || x>this.board.clientWidth;
  }
  setLength(length){
    this.length=length;
    if(this.fitted) this.fit();
    else this.render();
  }
  fit(){
    this.fitted=true;
    this.zoom=Math.min(1,Math.max(.001,(this.board.clientWidth-edge*2)/(base*Math.max(1,this.length))));
    this.x=edge;
    this.render();
  }
  zoomTo(next,anchor=this.board.clientWidth/2){
    this.fitted=false;
    next=clamp(next,.001,5);
    this.x=anchor-(anchor-this.x)*next/this.zoom;
    this.zoom=next;
    this.render();
  }
  reveal(start,span){
    const left=this.x+start*this.pixels;
    const right=left+Math.min(span*this.pixels,this.board.clientWidth-edge*2);
    if(left<edge || right>this.board.clientWidth-edge){
      this.x=edge-start*this.pixels;
      this.render();
    }
  }
  down(event){
    if(event.button!==0 || !event.isPrimary) return;
    const item=event.target.closest("[data-id]");
    const edge=event.target.closest("[data-edge]")?.dataset.edge;
    const trim=edge && item?this.handlers.beginTrim(item.dataset.id,edge):null;
    if(trim) this.board.setPointerCapture(event.pointerId);
    this.drag={pointer:event.pointerId,clientX:event.clientX,origin:this.x,item,trim,
      ruler:this.ruler.contains(event.target),moved:false,oldTime:item?Number(item.dataset.start):0};
  }
  pointerTime(clientX){
    return (clientX-this.board.getBoundingClientRect().left-this.x)/this.pixels;
  }
  move(event){
    const drag=this.drag;
    if(!drag || drag.pointer!==event.pointerId) return;
    const dx=event.clientX-drag.clientX;
    if(!drag.moved && Math.abs(dx)<(drag.trim?2:5)) return;
    if(!drag.moved){
      this.board.setPointerCapture(event.pointerId);
      drag.moved=true;
      this.fitted=false;
    }
    if(drag.ruler){
      this.handlers.seek(clamp(this.pointerTime(event.clientX),0,this.length));
    }else if(drag.item){
      const bounds=this.board.getBoundingClientRect();
      const nudge=event.clientX<bounds.left+22?12:event.clientX>bounds.right-22?-12:0;
      if(nudge){this.x+=nudge;this.render();}
      if(drag.trim){
        this.handlers.applyTrim(drag.trim,(dx+drag.origin-this.x)/this.pixels,drag.item);
        return;
      }
      drag.item.classList.add("dragging");
      if(drag.item.dataset.lane==="shot"){
        const target=clamp(this.pointerTime(event.clientX),0,this.length);
        this.handlers.mark(drag.item.dataset.id,target);
      }else{
        drag.item.style.translate=(dx+drag.origin-this.x)+"px 0";
      }
    }else{
      this.x=drag.origin+dx;
      this.render();
    }
  }
  end(event){
    const drag=this.drag;
    if(!drag || drag.pointer!==event.pointerId) return;
    this.drag=null;
    if(drag.item){
      drag.item.classList.remove("dragging");
      drag.item.style.translate="";
      this.handlers.mark(null,0);
    }
    if(drag.trim){
      if(drag.moved) this.handlers.endTrim(drag.trim,event.type!=="pointercancel");
      return;
    }
    if(event.type==="pointercancel") return;
    if(drag.ruler || !drag.item && !drag.moved){
      this.handlers.seek(clamp(this.pointerTime(event.clientX),0,this.length));
    }
    if(drag.moved && drag.item){
      this.suppressClick=true;
      setTimeout(()=>{this.suppressClick=false;},0);
      const time=drag.item.dataset.lane==="shot"?this.pointerTime(event.clientX):
        drag.oldTime+(event.clientX-drag.clientX+drag.origin-this.x)/this.pixels;
      this.handlers.drop(drag.item.dataset.lane,drag.item.dataset.id,Math.max(0,time));
    }
  }
}
