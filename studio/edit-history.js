export class EditHistory {
  constructor(snapshot,limit=100){
    this.entries=[{snapshot,label:"打开项目",number:0}];
    this.cursor=0;
    this.limit=limit;
    this.pending=null;
  }
  get current(){
    return this.pending?.snapshot ?? this.entries[this.cursor].snapshot;
  }
  get changed(){
    return this.current!==this.entries[this.cursor].snapshot;
  }
  get canUndo(){
    return this.cursor>0 || this.changed;
  }
  get canRedo(){
    return !this.changed && this.cursor<this.entries.length-1;
  }
  view(){
    const entries=this.changed
      ? [...this.entries.slice(0,this.cursor+1),this.pending]
      : this.entries;
    const start=Math.max(0,entries.length-this.limit-1);
    const cursor=(this.changed?entries.length-1:this.cursor)-start;
    return {cursor,steps:entries.slice(start).map(({label,number})=>({label,number}))};
  }
  endGroup(group){
    if(!this.pending || group && this.pending.group!==group) return;
    if(this.changed){
      const {snapshot,label,number}=this.pending;
      this.entries.splice(this.cursor+1,this.entries.length,{snapshot,label,number});
      if(this.entries.length>this.limit+1) this.entries.shift();
      this.cursor=this.entries.length-1;
    }
    this.pending=null;
  }
  record(snapshot,group,label="编辑项目"){
    if(this.pending?.group!==group) this.endGroup();
    if(snapshot===this.current) return;
    this.pending={snapshot,group,label,number:this.entries[this.cursor].number+1};
    if(!group) this.endGroup();
  }
  jump(index){
    this.endGroup();
    if(!Number.isInteger(index) || index<0 || index>=this.entries.length || index===this.cursor) return null;
    this.cursor=index;
    return this.current;
  }
  step(direction){
    this.endGroup();
    return this.jump(this.cursor+(direction==="undo"?-1:1));
  }
}
