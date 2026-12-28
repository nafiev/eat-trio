// The only displayed diagnostics are fixed codes; never display server/provider text.
const FIXED=Object.freeze({
 AI_QUOTA_DAILY:'Today’s free app allowance is used.',
 AI_QUOTA_LIFETIME:'The free pilot allowance is exhausted.',
 AI_QUOTA_UNAVAILABLE:'Free allowance could not be verified.',
 PHOTO_RATE_LIMITED:'The free AI provider is busy. Try later.',
 PHOTO_PROVIDER_UNAVAILABLE:'AI service unavailable. Try later.',
 AI_PROVIDER_BUSY:'The free AI provider is busy. Try later.',
 AI_PROVIDER_UNAVAILABLE:'AI service unavailable. Try later.',
 AI_PROVIDER_INVALID:'The AI result could not be verified.',
 AI_CONFIG_UNAVAILABLE:'This AI feature is not configured.',
 AI_REQUEST_INVALID:'The input did not meet safe upload limits.',
 AI_CONSENT:'Upload permission is missing. Confirm in EatTrio.',
 AI_NO_SPEECH:'No speech recognized. Record again.',
 AI_TIMEOUT:'The AI request timed out.',
 AI_NETWORK:'Could not connect. Check your internet.',
 AI_CANCELLED:'Analysis cancelled.',
 PHOTO_INVALID_IMAGE:'Photo format could not be accepted. Update EatTrio or choose another photo.',
 PHOTO_INVALID_NOTE:'Photo note is invalid or too long.',
 PHOTO_METADATA_NOT_STRIPPED:'Photo metadata was rejected. Update EatTrio or choose another photo.',
 PHOTO_IMAGE_DIMENSIONS:'Photo exceeds allowed dimensions. Choose another photo.',
 PHOTO_CONSENT_REQUIRED:'Confirm the selected photo upload.',
 PHOTO_LOCAL_PREPARATION:'Photo could not be prepared. Choose another photo.',
});
const estimateCodes=new Set(['PHOTO_PROVIDER_SERIALIZATION','PHOTO_PROVIDER_SIZE','PHOTO_PROVIDER_MODEL_MISMATCH','PHOTO_PROVIDER_CHOICE_COUNT','PHOTO_PROVIDER_FINISH_LENGTH','PHOTO_PROVIDER_FINISH_FILTER','PHOTO_PROVIDER_FINISH_TOOL','PHOTO_PROVIDER_FINISH_UNKNOWN','PHOTO_PROVIDER_CONTENT','PHOTO_PROVIDER_ENVELOPE_INVALID','PHOTO_PROVIDER_JSON_INVALID','PHOTO_ESTIMATE_KEYS','PHOTO_ESTIMATE_NAME','PHOTO_ESTIMATE_PORTION','PHOTO_ESTIMATE_UNCERTAINTY','PHOTO_ESTIMATE_KCAL','PHOTO_ESTIMATE_PROTEIN','PHOTO_ESTIMATE_FIBER','PHOTO_ESTIMATE_GENERIC','PHOTO_ESTIMATE_UNKNOWN']);
const safeCode=code=>typeof code==='string'&&(Object.hasOwn(FIXED,code)||estimateCodes.has(code))?code:null;
const resetTime=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}T00:00:00\.000Z$/.test(s)&&Number.isFinite(Date.parse(s))?s:null;
export class AiRequestError extends Error{
 constructor(code,resetAtUtc=null,providerReported=false){super(safeCode(code)||'AI_PROVIDER_UNAVAILABLE');this.code=this.message;this.resetAtUtc=resetTime(resetAtUtc);this.providerReported=providerReported===true;}
}
export function aiFailureMessage(error,feature){
 const code=error instanceof AiRequestError?error.code:'AI_PROVIDER_UNAVAILABLE';
 let message=FIXED[code]||(estimateCodes.has(code)?FIXED.AI_PROVIDER_INVALID:FIXED.AI_PROVIDER_UNAVAILABLE);
 if(code==='AI_QUOTA_DAILY'&&error.resetAtUtc)message+=' Resets '+error.resetAtUtc.slice(0,10)+' at 00:00 UTC.';
 return message+(feature==='voice'?' Recording kept. Type instead.':' No values changed. Enter manually.');
}
export function aiNetworkError(error,signal){
 if(signal?.aborted||error?.name==='AbortError')return new AiRequestError(signal?.reason==='timeout'?'AI_TIMEOUT':signal?.reason==='consent-revoked'?'AI_CONSENT':'AI_CANCELLED');
 return new AiRequestError('AI_NETWORK');
}
async function boundedJson(response,max){
 if(!response?.headers?.get('content-type')?.toLowerCase().includes('application/json'))throw new AiRequestError('AI_PROVIDER_INVALID');
 const len=response.headers.get('content-length');if(len&&(!/^\d+$/.test(len)||Number(len)>max))throw new AiRequestError('AI_PROVIDER_INVALID');
 // Bounded even when Content-Length is absent or wrong; never retain error bodies.
 const reader=response.body?.getReader();if(!reader)throw new AiRequestError('AI_PROVIDER_INVALID');
 const decoder=new TextDecoder('utf-8',{fatal:true});let raw='',size=0;
 try{
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){void reader.cancel().catch(()=>{});throw new AiRequestError('AI_PROVIDER_INVALID');}raw+=decoder.decode(value,{stream:true});}
  raw+=decoder.decode();return JSON.parse(raw);
 }catch{throw new AiRequestError('AI_PROVIDER_INVALID')}
 finally{reader.releaseLock();}
}
export async function aiResponseError(response,providerResponse=false){
 let data;try{data=await boundedJson(response,2048);}catch{/* only a fixed HTTP fallback */}
 const code=safeCode(data?.code)||(response.status===429?'AI_PROVIDER_BUSY':response.status===400||response.status===413?'AI_REQUEST_INVALID':response.status===403?'AI_CONSENT':response.status===422||response.status===502?'AI_PROVIDER_INVALID':'AI_PROVIDER_UNAVAILABLE');
 return new AiRequestError(code,code==='AI_QUOTA_DAILY'?data?.resetAtUtc:null,providerResponse===true&&safeCode(data?.code)!==null&&((response.status===429&&['AI_PROVIDER_BUSY','PHOTO_RATE_LIMITED'].includes(code))||(response.status===503&&['AI_PROVIDER_UNAVAILABLE','PHOTO_PROVIDER_UNAVAILABLE'].includes(code))));
}
function quotaError(q,feature){
 if(!q||typeof q!=='object'||Array.isArray(q)||q.state==='unavailable')return new AiRequestError('AI_QUOTA_UNAVAILABLE');
 const nonnegative=n=>Number.isSafeInteger(n)&&n>=0;
 const ints=nonnegative(q.dailyRemaining)&&nonnegative(q.lifetimeRemaining)&&(feature!=='voice'||nonnegative(q.lifetimeSecondsRemaining));
 if(!ints||!resetTime(q.resetAtUtc))return new AiRequestError('AI_QUOTA_UNAVAILABLE');
 const lifetime=q.lifetimeRemaining===0||feature==='voice'&&q.lifetimeSecondsRemaining===0;
 if(q.state==='lifetime-exhausted'&&lifetime)return new AiRequestError('AI_QUOTA_LIFETIME');
 if(q.state==='daily-exhausted'&&q.dailyRemaining===0&&!lifetime)return new AiRequestError('AI_QUOTA_DAILY',q.resetAtUtc);
 if(q.state!=='ready'||q.dailyRemaining===0||lifetime)return new AiRequestError('AI_QUOTA_UNAVAILABLE');
 return null;
}
export async function requireConfigured(feature,fetcher=globalThis.fetch,signal,expectedVoiceProvider){
 if(!['voice','photo','text'].includes(feature))throw new AiRequestError('AI_CONFIG_UNAVAILABLE');
 let r;try{r=await fetcher('/api/capabilities',{method:'GET',cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal});}catch(e){throw aiNetworkError(e,signal)}
 if(!r.ok)throw await aiResponseError(r);
 let x;try{x=await boundedJson(r,4096);}catch(e){if(signal?.aborted)throw aiNetworkError(e,signal);throw new AiRequestError('AI_CONFIG_UNAVAILABLE');}
 if(!x||typeof x!=='object'||Array.isArray(x)||x[feature+'Configured']!==true||expectedVoiceProvider&&(feature!=='voice'||x.voiceProvider!==expectedVoiceProvider))throw new AiRequestError('AI_CONFIG_UNAVAILABLE');
 // Older gateway clients and server roll-forward remain compatible: legacy
 // capabilities has no quota object, but the POST still atomically fails closed.
 // Once a structured snapshot is offered, a missing/invalid/unavailable row blocks POST.
 if(Object.hasOwn(x,'quota')){const error=quotaError(x.quota?.[feature],feature);if(error)throw error;}
 if(signal?.aborted)throw aiNetworkError(null,signal);
 return true;
}
// Explicit versioned ingredient contract; old /api/capabilities never qualifies it.
export async function requireIngredientConfigured(feature,fetcher=globalThis.fetch,signal){
 if(!['photo','text'].includes(feature))throw new AiRequestError('AI_CONFIG_UNAVAILABLE');
 let r;try{r=await fetcher('/api/v2/capabilities',{method:'GET',cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal});}catch(e){throw aiNetworkError(e,signal);}
 if(!r.ok)throw new AiRequestError('AI_CONFIG_UNAVAILABLE');
 let x;try{x=await boundedJson(r,4096);}catch(e){if(signal?.aborted)throw aiNetworkError(e,signal);throw new AiRequestError('AI_CONFIG_UNAVAILABLE');}
 if(x?.version!==2||x.model!=='@cf/google/gemma-4-26b-a4b-it'||x[feature+'Configured']!==true)throw new AiRequestError('AI_CONFIG_UNAVAILABLE');
 const error=quotaError(x?.quota?.[feature],feature);if(error)throw error;
 if(signal?.aborted)throw aiNetworkError(null,signal);
 return true;
}
export async function configured(...args){try{return await requireConfigured(...args)}catch{return false}}

// Optional Settings action only: no reservation, no request content, and no
// claimed live provider availability. Legacy or malformed counters are unknown.
export async function readAiAvailability(fetcher=globalThis.fetch,signal){
 const unavailable=()=>Object.fromEntries(['photo','text','voice'].map(k=>[k,{state:'unavailable'}]));
 let x;
 try{const r=await fetcher('/api/capabilities',{method:'GET',cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal});if(!r.ok)return unavailable();x=await boundedJson(r,4096);}
 catch{return unavailable();}
 if(!x||typeof x!=='object'||Array.isArray(x))return unavailable();
 return Object.fromEntries(['photo','text','voice'].map(kind=>{
  if(x[kind+'Configured']!==true||kind==='voice'&&x.voiceProvider!=='cloudflare-whisper-v3-turbo')return [kind,{state:'not-configured'}];
  const q=x.quota?.[kind],error=quotaError(q,kind);
  if(error&&!['AI_QUOTA_DAILY','AI_QUOTA_LIFETIME'].includes(error.code))return [kind,{state:'unavailable'}];
  return [kind,{state:q.state,dailyRemaining:q.dailyRemaining,lifetimeRemaining:q.lifetimeRemaining,resetAtUtc:q.resetAtUtc,...(kind==='voice'?{lifetimeSecondsRemaining:q.lifetimeSecondsRemaining}:{})}];
 }));
}

// Native Settings only: retain legacy voice status, replace text/photo with
// exact v2 configuration and quota. A legacy aggregate route cannot show as
// available ingredient analysis. Sequential GETs fit the native bridge.
export async function readNativeAiAvailability(fetcher=globalThis.fetch,signal){
 const legacy=await readAiAvailability(fetcher,signal);
 const unavailable={voice:legacy.voice,text:{state:'unavailable'},photo:{state:'unavailable'}};
 let x;
 try{
  const r=await fetcher('/api/v2/capabilities',{method:'GET',cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal});
  if(!r.ok)return unavailable;x=await boundedJson(r,4096);
 }catch{return unavailable;}
 if(x?.version!==2)return unavailable;
 const result={voice:legacy.voice};
 for(const kind of ['text','photo']){
  if(x[kind+'Configured']!==true){result[kind]={state:'not-configured'};continue;}
  if(x.model!=='@cf/google/gemma-4-26b-a4b-it'){result[kind]={state:'unavailable'};continue;}
  const q=x.quota?.[kind],error=quotaError(q,kind);
  result[kind]=error&&!['AI_QUOTA_DAILY','AI_QUOTA_LIFETIME'].includes(error.code)?{state:'unavailable'}:{state:q.state,dailyRemaining:q.dailyRemaining,lifetimeRemaining:q.lifetimeRemaining,resetAtUtc:q.resetAtUtc};
 }
 return result;
}

// Fixed routes only. The gateway independently rechecks Free/ZDR and
// the same aggregate quota on every POST; this GET is a fail-closed UX gate.
export const GROQ_MODELS=Object.freeze({text:'openai/gpt-oss-120b',voice:'whisper-large-v3',photo:'qwen/qwen3.8-27b'});
export function mayOfferGroq(error,feature){
 return error instanceof AiRequestError&&error.providerReported===true&&Object.hasOwn(GROQ_MODELS,feature)&&(['AI_PROVIDER_BUSY','AI_PROVIDER_UNAVAILABLE'].includes(error.code)||feature!=='voice'&&['PHOTO_RATE_LIMITED','PHOTO_PROVIDER_UNAVAILABLE'].includes(error.code));
}
export async function requireGroqConfigured(feature,fetcher=globalThis.fetch,signal){
 if(!Object.hasOwn(GROQ_MODELS,feature))throw new AiRequestError('AI_CONFIG_UNAVAILABLE');
 let r;try{r=await fetcher('/api/capabilities',{method:'GET',cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal});}catch(e){throw aiNetworkError(e,signal);}
 if(!r.ok)throw await aiResponseError(r);
 let x;try{x=await boundedJson(r,4096);}catch(e){if(signal?.aborted)throw aiNetworkError(e,signal);throw new AiRequestError('AI_CONFIG_UNAVAILABLE');}
 const option=x?.fallback?.[feature];
 if(option?.configured!==true||option.model!==GROQ_MODELS[feature]||feature==='photo'&&option.preview!==true)throw new AiRequestError('AI_CONFIG_UNAVAILABLE');
 const error=quotaError(x?.quota?.[feature],feature);if(error)throw error;
 if(signal?.aborted)throw aiNetworkError(null,signal);
 return true;
}
export async function groqAvailable(...args){try{return await requireGroqConfigured(...args);}catch{return false;}}
