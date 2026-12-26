import {estimateModelIdentity} from './PHOTO_cloudflare.mjs';
import {estimateDiagnostic} from './PHOTO_gemma.mjs';
import {VoiceError,transcribeVoice,readBounded,voiceProvider} from './voice.mjs';
// Dedicated atomic ledger, global per provider across all browser clients/redeploys.
// Independent lifetime cap is never silently replenished. A consumed attempt is not refunded.
export const LIMITS=Object.freeze({voice:{daily:12,calls:60,units:2700},photo:{daily:10,calls:50,units:50},text:{daily:20,calls:100,units:100}});
const SQL=`UPDATE eattrio_ai_quota SET lifetime_calls=lifetime_calls+1,lifetime_units=lifetime_units+?1,
day_calls=CASE WHEN day_utc=?2 THEN day_calls+1 ELSE 1 END,day_utc=?2
WHERE provider=?3 AND lifetime_calls<?4 AND lifetime_units+?1<=?5
AND (day_utc<>?2 OR day_calls<?6) RETURNING lifetime_calls`;
export function quotaReserver(env,clock=()=>new Date()){
 return async(kind,units)=>{
  const limit=LIMITS[kind];if(!limit||!Number.isSafeInteger(units)||units<1)throw new VoiceError('AI request is unavailable.',503);
  if((kind==='photo'||kind==='text')&&units!==1||kind==='voice'&&units>45)throw new VoiceError('AI request exceeds the allowed limit.',400);
  const day=clock().toISOString().slice(0,10);let result;
  try{result=await env.EATTRIO_AI_QUOTA.prepare(kind==='text'?SQL.replace('eattrio_ai_quota','eattrio_ai_text_quota'):SQL).bind(units,day,kind,limit.calls,limit.units,limit.daily).first();}
  catch{throw new VoiceError('AI budget could not be verified. Please use manual entry.',503);}
  if(!result||!Number.isInteger(result.lifetime_calls))throw new VoiceError('The free pilot allowance is unavailable or exhausted. Please use manual entry.',429);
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
export function makeGateway({fetchImpl=fetch,photoHandler=null,textHandler=null,requiredVoiceProvider=null,clock=()=>new Date()}={}){
 return {async fetch(request,env){
  const url=new URL(request.url);
  if(!url.pathname.startsWith('/api/'))return env.ASSETS?.fetch?env.ASSETS.fetch(request):jsonResponse({error:'Not found.'},404);
  if(!allowedOrigin(url)||url.search)return jsonResponse({error:'Request not available.'},403);
  const selected=voiceProvider(env),effectiveVoice=requiredVoiceProvider&&selected!==requiredVoiceProvider?null:selected;
  if(url.pathname==='/api/capabilities'&&request.method==='GET')return jsonResponse({voiceConfigured:effectiveVoice!==null,voiceProvider:effectiveVoice,photoConfigured:photoConfigured(env),textConfigured:photoConfigured(env)&&typeof textHandler==='function',note:'Configured is not a guarantee of provider availability.'});
  const kind=url.pathname==='/api/transcribe'?'voice':url.pathname==='/api/analyze-photo'?'photo':url.pathname==='/api/analyze-text'?'text':null;
  if(!kind)return jsonResponse({error:'Not found.'},404);
  if(request.method!=='POST')return jsonResponse({error:'POST required.'},405);
  // A same-origin consent header prevents ordinary cross-site form submission.
  // It is NOT authentication. Global persistent caps are mandatory even for spoofed clients.
  if(request.headers.get('Origin')!==url.origin||request.headers.get('X-EatTrio-Consent')!==kind)return jsonResponse({error:'Please confirm the upload inside EatTrio.'},403);
  try{
   const reserveQuota=quotaReserver(env,clock);
   if(kind==='voice'){
    // The production service itself pins Whisper, so cached clients predating
    // this header remain compatible only with the disclosed current provider.
    if(effectiveVoice===null)throw new VoiceError('Voice transcription is not configured.',503);
    const expected=request.headers.get('X-EatTrio-Voice-Provider');if(expected!==null&&expected!==effectiveVoice)throw new VoiceError('Voice provider no longer matches your consent. Reopen the app or type instead.',403);
    return jsonResponse(await transcribeVoice(request,{env,reserveQuota,fetchImpl}));
   }
   if(kind==='text'){
    if(!photoConfigured(env)||typeof textHandler!=='function')throw new VoiceError('Text analysis is not configured.',503);
    if((request.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase()!=='application/json')throw new VoiceError('Invalid text request.',400);
    const length=request.headers.get('Content-Length'),max=13000;
    if(length!==null&&(!/^\d+$/.test(length)||Number(length)>max))throw new VoiceError('Text request too large.',413);
    let body;try{body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await readBounded(request.body,max)));}catch(e){if(e instanceof VoiceError)throw e;throw new VoiceError('Invalid text request.',400);}
    if(body?.consent!==true)throw new VoiceError('Please confirm the text upload.',403);
    return jsonResponse(await textHandler(body,{env,reserveQuota}));
   }
   if(!photoConfigured(env)||typeof photoHandler!=='function')throw new VoiceError('Photo analysis is not configured. Please enter the nutrition values manually.',503);
   if((request.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase()!=='application/json')throw new VoiceError('Invalid photo request.',400);
   const contentLength=request.headers.get('Content-Length'),max=2120000;
   if(contentLength!==null&&(!/^\d+$/.test(contentLength)||Number(contentLength)>max))throw new VoiceError('Photo request too large.',413);
   let body;try{body=JSON.parse(new TextDecoder().decode(await readBounded(request.body,max)));}catch(e){if(e instanceof VoiceError)throw e;throw new VoiceError('Invalid photo request.',400);}
   if(body?.consent!==true)throw new VoiceError('Please confirm the photo upload.',403);
   return jsonResponse(await photoHandler(body,{env,fetchImpl,reserveQuota}));
  }catch(e){
   // Never return provider diagnostic bodies, secrets, or raw errors.
   if(e instanceof VoiceError){const d=estimateDiagnostic(e.code);return jsonResponse(d?{error:e.message,code:d.code}:{error:e.message},e.status);}
   if(e?.name==='Error'&&typeof e.code==='string'&&/^PHOTO_[A-Z_]+$/.test(e.code)){const d=estimateDiagnostic(e.code);if(d&&[422,502].includes(e.status))return jsonResponse({error:'Photo analysis: '+d.reason+'. Please review or enter values manually.',code:d.code},e.status);const copy=e.status===429?'Photo analysis allowance or capacity is unavailable. Please enter values manually.':e.status===400?'Photo or note does not meet the safe upload limits. Please adjust it or enter values manually.':e.status===422?'The photo does not support a reliable estimate. Please enter values manually.':'Photo analysis is unavailable. Please enter values manually.';return jsonResponse({error:copy},[400,422,429,502,503].includes(e.status)?e.status:503);}
   return jsonResponse({error:'AI assistance is unavailable. Your manual diary still works.'},503);
  }
 }};
}
