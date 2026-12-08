let database;

function openStore(){
  if(!database){
    database=new Promise((resolve,reject)=>{
      const request=indexedDB.open("visual-motion-studio",1);
      request.onupgradeneeded=()=>request.result.createObjectStore("audio");
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error);
    }).catch(error=>{database=null;throw error;});
  }
  return database;
}

async function storeRequest(mode,action){
  const db=await openStore();
  return new Promise((resolve,reject)=>{
    const transaction=db.transaction("audio",mode);
    const request=action(transaction.objectStore("audio"));
    transaction.oncomplete=()=>resolve(request.result);
    transaction.onabort=()=>reject(transaction.error||new Error("本机音频存储失败"));
  });
}

export const readAudio=id=>storeRequest("readonly",store=>store.get(id));
export const writeAudio=(id,file)=>storeRequest("readwrite",store=>store.put(file,id));

export function waveform(buffer){
  const data=buffer.getChannelData(0),count=48;
  const size=Math.ceil(data.length/count);
  return Array.from({length:count},(_,index)=>{
    let peak=0;
    const start=index*size,end=Math.min(data.length,start+size);
    const stride=Math.max(1,Math.floor(size/128));
    for(let i=start;i<end;i+=stride) peak=Math.max(peak,Math.abs(data[i]));
    return Math.round(100*peak);
  });
}
