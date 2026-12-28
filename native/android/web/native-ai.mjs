// Native-only transport. No global fetch override, arbitrary destination, cookies or token.
const ORIGIN='https://appassets.androidplatform.net';
const routes=Object.freeze({
 '/api/capabilities':['GET',null,0],
 '/api/v2/capabilities':['GET',null,0],
 '/api/v2/analyze-text':['POST','text',13000],
 '/api/v2/analyze-photo':['POST','photo',2120000],
 '/api/analyze-text':['POST','text',13000],
 '/api/analyze-photo':['POST','photo',2120000],
 '/api/transcribe':['POST','voice',1440044],
 '/api/fallback-analyze-text':['POST','groq-text',13000],
 '/api/fallback-transcribe':['POST','groq-voice',1440044],
});
export async function nativeAiFetch(path,options={},win=globalThis.window){
 const bridge=win?.EatTrioAi,r=Object.hasOwn(routes,path)?routes[path]:null;
 if(win?.location?.origin!==ORIGIN||typeof bridge?.postMessage!=='function'||!r||options.method!==r[0])throw TypeError('AI unavailable');
 const [method,consent,limit]=r,signal=options.signal,h=new Headers(options.headers),voice=consent?.endsWith('voice')===true;
 if(signal?.aborted)throw new DOMException('Aborted','AbortError');
 if(consent&&h.get('X-EatTrio-Consent')!==consent)throw TypeError('Consent required');
 if(consent==='voice'&&h.get('X-EatTrio-Voice-Provider')!=='cloudflare-whisper-v3-turbo')throw TypeError('Provider mismatch');
 if(consent==='groq-text'&&h.get('X-EatTrio-Fallback-Model')!=='openai/gpt-oss-120b'||consent==='groq-voice'&&h.get('X-EatTrio-Fallback-Model')!=='whisper-large-v3')throw TypeError('Provider mismatch');
 let body='';
 if(method==='POST'){
  if(voice){
   if(h.get('Content-Type')!=='audio/wav'||!(options.body instanceof Blob)||options.body.size>limit)throw TypeError('Invalid audio');
   const bytes=new Uint8Array(await options.body.arrayBuffer());let raw='';
   for(let i=0;i<bytes.length;i+=16384)raw+=String.fromCharCode(...bytes.subarray(i,i+16384));
   body=btoa(raw);
  }else{
   if(h.get('Content-Type')!=='application/json'||typeof options.body!=='string'||new TextEncoder().encode(options.body).length>limit||JSON.parse(options.body)?.consent!==true)throw TypeError('Invalid request');
   body=options.body;
  }
 }else if(options.body!=null)throw TypeError('Invalid request');
 if(signal?.aborted)throw new DOMException('Aborted','AbortError');
 const id=crypto.randomUUID();
 return new Promise((resolve,reject)=>{
  let settled=false,timer;
  function finish(error,response){if(settled)return;settled=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);bridge.removeEventListener('message',receive);if(error)reject(error);else resolve(response);}
  function abort(){try{bridge.postMessage(JSON.stringify({version:1,id,method:'cancel'}));}catch{}finish(new DOMException('Aborted','AbortError'));}
  function receive(event){if(typeof event.data!=='string'||event.data.length>100000)return;let x;try{x=JSON.parse(event.data);}catch{return;}if(x?.id!==id)return;
   if(x.version!==1||x.method!=='response'||!Number.isInteger(x.status)||x.status<200||x.status>599||typeof x.body!=='string'||new TextEncoder().encode(x.body).length>16000){finish(TypeError('AI unavailable'));return;}
   try{finish(null,new Response(x.body,{status:x.status,headers:{'content-type':'application/json'}}));}catch{finish(TypeError('AI unavailable'));}
  }
  try{bridge.addEventListener('message',receive);signal?.addEventListener('abort',abort,{once:true});timer=setTimeout(abort,65000);if(signal?.aborted){abort();return;}
   bridge.postMessage(JSON.stringify({version:1,id,method,path,consent,body}));
  }catch{finish(TypeError('AI unavailable'));}
 });
}
