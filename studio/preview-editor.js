export class PreviewEditor {
  constructor(root,handlers){
    this.root=root;
    this.handlers=handlers;
    this.boxes=new Map();
    this.layout();
    new ResizeObserver(()=>this.layout()).observe(root.parentElement);
    root.addEventListener("pointerdown",event=>this.down(event));
    root.addEventListener("pointermove",event=>this.move(event));
    root.addEventListener("pointerup",event=>this.end(event));
    root.addEventListener("pointercancel",event=>this.end(event));
    root.addEventListener("click",event=>{
      const hit=event.target.closest("[data-layer]");
      if(hit && event.detail===0) this.handlers.pick(hit.dataset.layer);
    });
  }
  layout(){
    const parent=this.root.parentElement;
    const width=Math.min(parent.clientWidth,parent.clientHeight*1280/720);
    this.root.style.width=width+"px";
    this.root.style.height=width*720/1280+"px";
  }
  draw(hits,selected){
    const visible=new Set();
    for(const [index,hit] of hits.entries()){
      visible.add(hit.id);
      let node=this.boxes.get(hit.id);
      if(!node){
        node=document.createElement("button");
        node.type="button";
        node.className="preview-hit";
        node.dataset.layer=hit.id;
        this.boxes.set(hit.id,node);
        this.root.append(node);
      }
      node.setAttribute("aria-label","选择"+hit.name);
      node.setAttribute("aria-pressed",String(hit.id===selected));
      node.style.left=hit.x/1280*100+"%";
      node.style.top=hit.y/720*100+"%";
      node.style.width=hit.w*hit.scale/1280*100+"%";
      node.style.height=hit.h*hit.scale/720*100+"%";
      node.style.zIndex=index+1;
    }
    for(const [id,node] of this.boxes){
      if(!visible.has(id)){node.remove();this.boxes.delete(id);}
    }
  }
  down(event){
    const hit=event.target.closest("[data-layer]");
    if(!hit || !event.isPrimary || event.button!==0) return;
    const data=this.handlers.pick(hit.dataset.layer);
    if(!data) return;
    event.preventDefault();
    this.root.setPointerCapture(event.pointerId);
    this.drag={id:hit.dataset.layer,pointer:event.pointerId,x:event.clientX,y:event.clientY,data,moved:false};
  }
  move(event){
    const drag=this.drag;
    if(!drag || drag.pointer!==event.pointerId) return;
    const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
    if(!drag.moved && Math.hypot(dx,dy)<3) return;
    drag.moved=true;
    const width=this.root.getBoundingClientRect().width;
    if(width>0) this.handlers.move(drag.data,dx*1280/width,dy*1280/width);
  }
  end(event){
    const drag=this.drag;
    if(!drag || drag.pointer!==event.pointerId) return;
    this.drag=null;
    if(drag.moved) this.handlers.finish(drag.data,event.type!=="pointercancel");
  }
}
