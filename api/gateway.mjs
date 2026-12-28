import {ingredientV2Enabled,INGREDIENT_MODEL} from './INGREDIENT_cloudflare.mjs';
import {groqCapabilities,groqAlternative} from './groq-fallback.mjs';
import {estimateModelIdentity} from './PHOTO_cloudflare.mjs';
import {estimateDiagnostic} from './PHOTO_gemma.mjs';
import {VoiceError,transcribeVoice,readBounded,voiceProvider} from './voice.mjs';
// Dedicated atomic ledger, global per provider across all browser clients/redeploys.
// Independent lifetime cap is never silently replenished. A consumed attempt is not refunded.
export const LIMITS=Object.freeze({voice:{daily:30,calls:60,units:2700},photo:{daily:20,calls:50,units:50},text:{daily:30,calls:100,units:100}});
const SQL=`UPDATE eattrio_ai_quota SET lifetime_calls=lifetime_calls+1,lifetime_units=lifetime_units+?1,
day_calls=CASE WHEN day_utc=?2 THEN day_calls+1 ELSE 1 END,day_utc=?2
WHERE provider=?3 AND lifetime_calls<?4 AND lifetime_units+?1<=?5
AND (day_utc<>?2 OR day_calls<?6) RETURNING lifetime_calls`;
const QUOTA_READ_SQL='SELECT provider,lifetime_calls,lifetime_units,day_utc,day_calls FROM eattrio_ai_quota UNION ALL SELECT provider,lifetime_calls,lifetime_units,day_utc,day_calls FROM eattrio_ai_text_quota';
const unavailableQuota=kind=>({state:'unavailable',dailyRemaining:null,lifetimeRemaining:null,...(kind==='voice'?{lifetimeSecondsRemaining:null}:{}),resetAtUtc:null});
const integer=n=>Number.isSafeInteger(n)&&n>=0;
function quotaRow(kind,row,day,resetAtUtc){
 const limit=LIMITS[kind];
 if(!row||row.provider!==kind||!['lifetime_calls','lifetime_units','day_calls'].every(k=>integer(row[k]))||row.day_calls>row.lifetime_calls||row.lifetime_units<row.lifetime_calls||kind!=='voice'&&row.lifetime_units!==row.lifetime_calls||typeof row.day_utc!=='string'||row.day_utc!==''&&(!/^\d{4}-\d{2}-\d{2}$/.test(row.day_utc)||row.day_utc>day)||row.day_utc===''&&row.day_calls!==0)return unavailableQuota(kind);
 const dailyRemaining=Math.max(0,limit.daily-(row.day_utc===day?row.day_calls:0)),lifetimeRemaining=Math.max(0,limit.calls-row.lifetime_calls),unitsRemaining=Math.max(0,limit.units-row.lifetime_units);
 return {state:lifetimeRemaining===0||unitsRemaining===0?'lifetime-exhausted':dailyRemaining===0?'daily-exhausted':'ready',dailyRemaining,lifetimeRemaining,...(kind==='voice'?{lifetimeSecondsRemaining:unitsRemaining}:{}),resetAtUtc};
}
// Public app-wide allowance snapshot only: no diary, source, user identifiers or mutation.
// A snapshot is not a reservation or a guarantee of provider capacity.
export async function quotaSnapshot(env,clock=()=>new Date()){
 const quota=Object.fromEntries(Object.keys(LIMITS).map(k=>[k,unavailableQuota(k)]));
 try{
  const now=clock(),day=now.toISOString().slice(0,10),resetAtUtc=new Date(Date.parse(day+'T00:00:00Z')+86400000).toISOString();
  const result=await env.EATTRIO_AI_QUOTA.prepare(QUOTA_READ_SQL).all();
  if(result?.success===false||!Array.isArray(result?.results))return quota;
  for(const kind of Object.keys(LIMITS)){const matching=result.results.filter(r=>r?.provider===kind);if(matching.length===1)quota[kind]=quotaRow(kind,matching[0],day,resetAtUtc);}
 }catch{/* fail closed; never return provider/database diagnostics */}
 return quota;
}
export function quotaReserver(env,clock=()=>new Date()){
 return async(kind,units)=>{
  const limit=LIMITS[kind];if(!limit||!Number.isSafeInteger(units)||units<1)throw new VoiceError('AI request is unavailable.',503,'AI_QUOTA_UNAVAILABLE');
  if((kind==='photo'||kind==='text')&&units!==1||kind==='voice'&&units>45)throw new VoiceError('AI request exceeds allowed limits.',400,'AI_REQUEST_INVALID');
  const day=clock().toISOString().slice(0,10);let result;
  try{result=await env.EATTRIO_AI_QUOTA.prepare(kind==='text'?SQL.replace('eattrio_ai_quota','eattrio_ai_text_quota'):SQL).bind(units,day,kind,limit.calls,limit.units,limit.daily).first();}
  catch{throw new VoiceError('AI budget could not be verified.',503,'AI_QUOTA_UNAVAILABLE');}
  if(!result||!Number.isInteger(result.lifetime_calls)){
   // A failed atomic UPDATE never authorizes a retry. Re-read only to explain why.
   const q=(await quotaSnapshot(env,clock))[kind];
   if(q.state==='lifetime-exhausted'||kind==='voice'&&q.lifetimeSecondsRemaining!==null&&q.lifetimeSecondsRemaining<units)throw new VoiceError('Lifetime free pilot allowance exhausted.',429,'AI_QUOTA_LIFETIME');
   if(q.state==='daily-exhausted')throw new VoiceError('Daily free pilot allowance exhausted.',429,'AI_QUOTA_DAILY',q.resetAtUtc);
   throw new VoiceError('AI budget could not be verified. No model request sent.',503,'AI_QUOTA_UNAVAILABLE');
  }
  return true;
 };
}
export const jsonResponse=(data,status=200)=>{
 const identity=estimateModelIdentity(data);
 const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
 if(identity)headers['X-EatTrio-Model-Identity']=identity;
 return new Response(JSON.stringify(data),{status,headers});
};
function allowedOrigin(url){
 const host=url.hostname;
 return url.protocol==='https:'&&(host==='eat-trio.pages.dev'||/^[a-z0-9-]+\.eat-trio\.pages\.dev$/.test(host))&&url.port==='';
}
function photoConfigured(env){return env?.EATTRIO_AI_ENABLE==='1'&&env?.EATTRIO_CF_WORKERS_FREE_CONFIRMED==='1'&&typeof env?.AI?.run==='function'&&!!env.EATTRIO_AI_QUOTA;}
const API_ERRORS=Object.freeze({
 AI_QUOTA_DAILY:'Today’s app-wide free allowance is used. Enter values manually or try after the UTC reset.',
 AI_QUOTA_LIFETIME:'The free pilot allowance is exhausted. Enter nutrition manually.',
 AI_QUOTA_UNAVAILABLE:'Free allowance could not be verified. No model request sent.',
 AI_PROVIDER_BUSY:'The free AI provider is busy or unavailable. Try later or enter manually.',
 AI_PROVIDER_UNAVAILABLE:'AI service unavailable. Try later or enter manually.',
 AI_PROVIDER_INVALID:'The AI response could not be verified. Enter values manually.',
 AI_TIMEOUT:'AI request timed out. No automatic retry.',
 AI_CONFIG_UNAVAILABLE:'This AI feature is not configured. Enter manually.',
 AI_REQUEST_INVALID:'The request does not meet safe upload limits. Check it or enter manually.',
 AI_CONSENT:'Confirm the upload inside EatTrio.',
 AI_NO_SPEECH:'No speech recognized. Record again or type.',
 PHOTO_CONSENT_REQUIRED:'Confirm the selected photo upload inside EatTrio.',
 PHOTO_INVALID_NOTE:'The photo note is too long or invalid. Shorten it.',
 PHOTO_INVALID_IMAGE:'The photo format was rejected. Choose another photo or update EatTrio.',
 PHOTO_IMAGE_DIMENSIONS:'The photo exceeds allowed dimensions. Choose another photo.',
 PHOTO_METADATA_NOT_STRIPPED:'The photo contains unsupported metadata. Update EatTrio or choose another photo.',
});
const fixedError=(code,status,resetAtUtc)=>jsonResponse({error:API_ERRORS[code],code,...(code==='AI_QUOTA_DAILY'&&typeof resetAtUtc==='string'?{resetAtUtc}:{})},status);
function safeVoiceError(e){
 const d=estimateDiagnostic(e.code);
 if(d)return jsonResponse({error:'Nutrition analysis: '+d.reason+'. Enter values manually.',code:d.code},e.status);
 if(Object.hasOwn(API_ERRORS,e.code))return fixedError(e.code,e.status,e.resetAtUtc);
 const code=e.status===400||e.status===413?'AI_REQUEST_INVALID':e.status===403?'AI_CONSENT':e.status===422?'AI_NO_SPEECH':e.status===429?'AI_PROVIDER_BUSY':'AI_PROVIDER_UNAVAILABLE';
 return fixedError(code,[400,403,413,422,429,502,503].includes(e.status)?e.status:503);
}
export function makeGateway({fetchImpl=fetch,photoHandler=null,textHandler=null,ingredientsHandler=null,requiredVoiceProvider=null,clock=()=>new Date()}={}){
 return {async fetch(request,env){
  const url=new URL(request.url);
  if(!url.pathname.startsWith('/api/'))return env.ASSETS?.fetch?env.ASSETS.fetch(request):jsonResponse({error:'Not found.'},404);
  if(!allowedOrigin(url)||url.search)return jsonResponse({error:'Request not available.'},403);
  const selected=voiceProvider(env),effectiveVoice=requiredVoiceProvider&&selected!==requiredVoiceProvider?null:selected;
  if(url.pathname==='/api/capabilities'&&request.method==='GET')return jsonResponse({voiceConfigured:effectiveVoice!==null,voiceProvider:effectiveVoice,photoConfigured:photoConfigured(env),textConfigured:photoConfigured(env)&&typeof textHandler==='function',quota:await quotaSnapshot(env,clock),fallback:groqCapabilities(env),note:'Configured is not a guarantee of provider availability. Allowance is a read-only snapshot.'});
  const v2Ready=ingredientV2Enabled(env)&&typeof ingredientsHandler==='function';
  if(url.pathname==='/api/v2/capabilities'&&request.method==='GET')return jsonResponse({version:2,model:v2Ready?INGREDIENT_MODEL:null,textConfigured:v2Ready,photoConfigured:v2Ready,quota:await quotaSnapshot(env,clock)});
  const v2Kind=({'/api/v2/analyze-text':'text','/api/v2/analyze-photo':'photo'})[url.pathname];
  const alternate=({'/api/fallback-transcribe':'voice','/api/fallback-analyze-text':'text','/api/fallback-analyze-photo':'photo'})[url.pathname];
  const kind=v2Kind||alternate||(url.pathname==='/api/transcribe'?'voice':url.pathname==='/api/analyze-photo'?'photo':url.pathname==='/api/analyze-text'?'text':null);
  if(!kind)return jsonResponse({error:'Not found.'},404);
  if(request.method!=='POST')return jsonResponse({error:'POST required.'},405);
  // A same-origin consent header prevents ordinary cross-site form submission.
  // It is NOT authentication. Global persistent caps are mandatory even for spoofed clients.
  if(request.headers.get('Origin')!==url.origin||request.headers.get('X-EatTrio-Consent')!==(alternate?'groq-'+kind:kind))return fixedError('AI_CONSENT',403);
  try{
   const reserveQuota=quotaReserver(env,clock);
   if(v2Kind&&!v2Ready)throw new VoiceError('Ingredient analysis is not configured.',503,'AI_CONFIG_UNAVAILABLE');
   if(alternate)return jsonResponse(await groqAlternative(request,kind,{env,clock,fetchImpl,reserveQuota}));
   if(kind==='voice'){
    // The production service itself pins Whisper, so cached clients predating
    // this header remain compatible only with the disclosed current provider.
    if(effectiveVoice===null)throw new VoiceError('Voice transcription is not configured.',503,'AI_CONFIG_UNAVAILABLE');
    const expected=request.headers.get('X-EatTrio-Voice-Provider');if(expected!==null&&expected!==effectiveVoice)throw new VoiceError('Voice provider no longer matches your consent.',403,'AI_CONSENT');
    return jsonResponse(await transcribeVoice(request,{env,reserveQuota,fetchImpl}));
   }
   if(kind==='text'){
    if(!photoConfigured(env)||!v2Kind&&typeof textHandler!=='function')throw new VoiceError('Text analysis is not configured.',503,'AI_CONFIG_UNAVAILABLE');
    if((request.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase()!=='application/json')throw new VoiceError('Invalid text request.',400);
    const length=request.headers.get('Content-Length'),max=13000;
    if(length!==null&&(!/^\d+$/.test(length)||Number(length)>max))throw new VoiceError('Text request too large.',413);
    let body;try{body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await readBounded(request.body,max)));}catch(e){if(e instanceof VoiceError)throw e;throw new VoiceError('Invalid text request.',400);}
    if(body?.consent!==true)throw new VoiceError('Please confirm the text upload.',403);
    return jsonResponse(v2Kind?await ingredientsHandler(body,{env,reserveQuota,kind}):await textHandler(body,{env,reserveQuota}));
   }
   if(!photoConfigured(env)||!v2Kind&&typeof photoHandler!=='function')throw new VoiceError('Photo analysis is not configured.',503,'AI_CONFIG_UNAVAILABLE');
   if((request.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase()!=='application/json')throw new VoiceError('Invalid photo request.',400);
   const contentLength=request.headers.get('Content-Length'),max=2120000;
   if(contentLength!==null&&(!/^\d+$/.test(contentLength)||Number(contentLength)>max))throw new VoiceError('Photo request too large.',413);
   let body;try{body=JSON.parse(new TextDecoder().decode(await readBounded(request.body,max)));}catch(e){if(e instanceof VoiceError)throw e;throw new VoiceError('Invalid photo request.',400);}
   if(body?.consent!==true)throw new VoiceError('Please confirm the photo upload.',403);
   return jsonResponse(v2Kind?await ingredientsHandler(body,{env,reserveQuota,kind}):await photoHandler(body,{env,fetchImpl,reserveQuota}));
  }catch(e){
   // Never return provider diagnostic bodies, secrets, or raw errors.
   if(e instanceof VoiceError)return safeVoiceError(e);
   if(e?.name==='Error'&&typeof e.code==='string'&&/^PHOTO_[A-Z_]+$/.test(e.code)){
    const d=estimateDiagnostic(e.code);
    if(d&&[422,502].includes(e.status))return jsonResponse({error:'Photo analysis: '+d.reason+'. Enter values manually.',code:d.code},e.status);
    if(Object.hasOwn(API_ERRORS,e.code)&&e.status===400)return fixedError(e.code,400);
    if(e.code==='PHOTO_QUOTA_UNAVAILABLE')return fixedError('AI_QUOTA_UNAVAILABLE',503);
    if(e.code==='PHOTO_TIMEOUT')return fixedError('AI_TIMEOUT',503);
    if(e.code==='PHOTO_RATE_LIMITED')return fixedError('AI_PROVIDER_BUSY',429);
    return fixedError(e.status===400?'AI_REQUEST_INVALID':e.status===422||e.status===502?'AI_PROVIDER_INVALID':e.status===429?'AI_PROVIDER_BUSY':'AI_PROVIDER_UNAVAILABLE',[400,422,429,502,503].includes(e.status)?e.status:503);
   }
   return fixedError('AI_PROVIDER_UNAVAILABLE',503);
  }
 }};
}
