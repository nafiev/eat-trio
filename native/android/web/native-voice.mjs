// The installed offline shell alone may arm one microphone request.
// No audio, diary value, or provider data crosses this bridge.
const ORIGIN='https://appassets.androidplatform.net';
export function canArmNativeVoice(env=globalThis){
 return env.location?.origin===ORIGIN&&typeof env.EatTrioVoice?.postMessage==='function'&&typeof env.crypto?.randomUUID==='function';
}
export function armNativeVoice(env=globalThis,{signal,timeoutMs=8000}={}){
 if(!canArmNativeVoice(env)||signal?.aborted)return Promise.reject(Error('Native microphone unavailable'));
 const bridge=env.EatTrioVoice,id=env.crypto.randomUUID(),request={version:1,id,method:'arm'};
 return new Promise((resolve,reject)=>{
  let timer,done=false;
  const finish=(error)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);
   if(typeof bridge.removeEventListener==='function')bridge.removeEventListener('message',receive);
   else if(bridge.onmessage===receive)bridge.onmessage=null;
   if(error)reject(error);else resolve(true);
  };
  const cancel=()=>finish(Error('Native microphone cancelled'));
  const receive=event=>{
   if(typeof event?.data!=='string'||event.data.length>512)return;
   let reply;try{reply=JSON.parse(event.data);}catch{return;}
   if(!reply||reply.id!==id||reply.method!=='arm')return;
   if(Object.keys(reply).sort().join(',')!=='id,method,status,version'||reply.version!==1||reply.status!=='ready')finish(Error('Native microphone permission unavailable'));
   else finish();
  };
  if(typeof bridge.addEventListener==='function')bridge.addEventListener('message',receive);else bridge.onmessage=receive;
  signal?.addEventListener('abort',cancel,{once:true});
  timer=setTimeout(()=>finish(Error('Native microphone timed out')),timeoutMs);
  try{bridge.postMessage(JSON.stringify(request));}catch{finish(Error('Native microphone unavailable'));}
 });
}
