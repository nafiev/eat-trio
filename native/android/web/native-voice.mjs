const ORIGIN='https://appassets.androidplatform.net',MAX=2*1024*1024;
export function canArmNativeVoice(env=globalThis){return env.location?.origin===ORIGIN&&typeof env.EatTrioVoice?.postMessage==='function'&&typeof env.crypto?.randomUUID==='function';}
export function nativeVoice(method,env=globalThis,{signal,timeoutMs=method==='start'?60000:8000}={}){
 if(!canArmNativeVoice(env)||signal?.aborted||!['start','stop','cancel'].includes(method))return Promise.reject(Error('Native microphone unavailable'));
 const bridge=env.EatTrioVoice,id=env.crypto.randomUUID();
 return new Promise((resolve,reject)=>{
  let timer,done=false;
  function finish(error,value){if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);if(typeof bridge.removeEventListener==='function')bridge.removeEventListener('message',receive);else if(bridge.onmessage===receive)bridge.onmessage=null;error?reject(error):resolve(value);}
  function cancel(){finish(Error('Native microphone cancelled'));}
  function receive(event){if(typeof event?.data!=='string'||event.data.length>Math.ceil(MAX*4/3)+1024)return;
   let r;try{r=JSON.parse(event.data);}catch{return;}
   if(!r||r.id!==id||r.method!==method)return;
   if(r.version!==1||r.status!=='ready'){finish(Error(r.status==='denied'?'Microphone permission denied':'Native microphone unavailable'));return;}
   if(method!=='stop'){finish(null,true);return;}
   try{if(r.mime!=='audio/mp4'||typeof r.base64!=='string')throw Error('Invalid audio');const raw=atob(r.base64);if(!raw.length||raw.length>MAX)throw Error('Audio too large');const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));finish(null,new Blob([bytes],{type:r.mime}));}catch(e){finish(e);}
  }
  if(typeof bridge.addEventListener==='function')bridge.addEventListener('message',receive);else bridge.onmessage=receive;
  signal?.addEventListener('abort',cancel,{once:true});timer=setTimeout(()=>finish(Error('Native microphone timed out')),timeoutMs);
  try{bridge.postMessage(JSON.stringify({version:1,id,method}));}catch(e){finish(e);}
 });
}
