// Native Android package only. Save existing validated backup bytes via SAF.
const ORIGIN='https://appassets.androidplatform.net', LIMIT=10*1024*1024;
let pending=false;
export async function saveNativeBackup(text,{win=globalThis.window,timeout=300000,idFactory=()=>crypto.randomUUID()}={}){
 const bridge=win?.EatTrioBackup;
 if(win?.location?.origin!==ORIGIN||typeof bridge?.postMessage!=='function')return {status:'unavailable'};
 if(pending)return {status:'busy'};
 if(typeof text!=='string'||text.length>LIMIT||new TextEncoder().encode(text).byteLength>LIMIT)return {status:'too-large'};
 const id=idFactory();if(!/^[A-Za-z0-9_-]{1,80}$/.test(id))return {status:'error'};
 pending=true;
 try{return await new Promise(resolve=>{
   let settled=false,timer;const receive=event=>{
     if(typeof event?.data!=='string'||event.data.length>512)return;
     let x;try{x=JSON.parse(event.data);}catch{return;}
     if(x?.id!==id||x.method!=='saveBackup')return;
     if(x.version!==1||Object.keys(x).length!==4||!['saved','cancelled','error'].includes(x.status))finish('error');
     else finish(x.status);
   };
   function finish(status){
     if(settled)return;settled=true;clearTimeout(timer);
     if(typeof bridge.removeEventListener==='function')bridge.removeEventListener('message',receive);else if(bridge.onmessage===receive)bridge.onmessage=null;
     resolve({status});
   }
   try{
     if(typeof bridge.addEventListener==='function')bridge.addEventListener('message',receive);else bridge.onmessage=receive;
     timer=setTimeout(()=>finish('timeout'),timeout);
     const raw=JSON.stringify({version:1,id,method:'saveBackup',text});
     if(raw.length>20*1024*1024){finish('too-large');return;}
     bridge.postMessage(raw);
   }catch{finish('error');}
 });}finally{pending=false;}
}
