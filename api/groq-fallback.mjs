// Explicit alternative only. No automatic resend, no fallback to paid models.
import {VoiceError,readBounded,wavDuration,MAX_WAV_BYTES,cleanWhisper} from './voice.mjs';
import {TEXT_SYSTEM_PROMPT,validateTextInput} from './TEXT_cloudflare.mjs';
import {PHOTO_SYSTEM_PROMPT,validatePhotoInput,validatePhotoOutput} from './PHOTO_gemma.mjs';
import {nutritionResponseFormat} from './PHOTO_cloudflare.mjs';
export const GROQ_MODELS=Object.freeze({text:'openai/gpt-oss-120b',voice:'whisper-large-v3',photo:'qwen/qwen3.8-27b'});
const BASE='https://api.groq.com/openai/v1';
const FLAGS=['EATTRIO_AI_ENABLE','EATTRIO_GROQ_ENABLE','EATTRIO_GROQ_FREE_CONFIRMED','EATTRIO_GROQ_NO_PAYMENT_CONFIRMED','EATTRIO_GROQ_ZDR_CONFIRMED','EATTRIO_GROQ_DEDICATED_KEY_CONFIRMED'];
const fail=(code,status=503)=>{throw new VoiceError('Groq alternative unavailable.',status,code);};
export function groqConfigured(env,kind){
 if(!Object.hasOwn(GROQ_MODELS,kind)||!FLAGS.every(k=>env?.[k]==='1')||!env?.EATTRIO_AI_QUOTA||typeof env.EATTRIO_GROQ_API_KEY!=='string'||!/^\S{16,256}$/.test(env.EATTRIO_GROQ_API_KEY)||typeof env.EATTRIO_GROQ_ALLOWED_MODELS!=='string')return false;
 const ids=env.EATTRIO_GROQ_ALLOWED_MODELS.split(',');
 if(new Set(ids).size!==ids.length||ids.some(id=>!Object.values(GROQ_MODELS).includes(id)))return false;
 return ids.includes(GROQ_MODELS[kind])&&(kind!=='photo'||env.EATTRIO_GROQ_PHOTO_PREVIEW==='1');
}
export function groqCapabilities(env){
 return Object.fromEntries(Object.keys(GROQ_MODELS).map(k=>{const configured=groqConfigured(env,k);return[k,{configured,model:configured?GROQ_MODELS[k]:null,...(k==='photo'?{preview:true}:{})}];}));
}
// Shared single in-flight/cooldown gate prevents cross-model bursts too. No reset
// across redeploys; day rollover never resets last_ms. Local pilot caps deliberately
// below Free provider allowance; counters reserve even failed attempts.
export const GROQ_RESERVE_SQL=`UPDATE eattrio_groq_quota
SET lifetime_calls=lifetime_calls+1,last_ms=?1,day_utc=?2,
day_calls=CASE WHEN day_utc=?2 THEN day_calls+1 ELSE 1 END,
day_tokens=CASE WHEN day_utc=?2 THEN day_tokens+?3 ELSE ?3 END,
day_audio_seconds=CASE WHEN day_utc=?2 THEN day_audio_seconds+?4 ELSE ?4 END
WHERE id=1 AND last_ms<=?1-65000 AND lifetime_calls<40 AND (day_utc='' OR day_utc<=?2)
AND (day_utc<>?2 OR (day_calls<20 AND day_tokens+?3<=100000 AND day_audio_seconds+?4<=900))
AND ?3 BETWEEN 0 AND 7500 AND ?4 BETWEEN 0 AND 45
RETURNING lifetime_calls`;
async function reserveGroq(env,clock,tokens,audio){
 const now=clock(),ms=now.getTime(),day=now.toISOString().slice(0,10);
 let result;try{result=await env.EATTRIO_AI_QUOTA.prepare(GROQ_RESERVE_SQL).bind(ms,day,tokens,audio).first();}catch{fail('AI_QUOTA_UNAVAILABLE');}
 if(!result){
  // The row must actually exist. Missing/invalid storage is not a provider
  // cooldown and must never turn into an outbound request.
  let row;try{row=await env.EATTRIO_AI_QUOTA.prepare('SELECT id FROM eattrio_groq_quota WHERE id=1').first();}catch{fail('AI_QUOTA_UNAVAILABLE');}
  if(row?.id!==1)fail('AI_QUOTA_UNAVAILABLE');
  fail('AI_PROVIDER_BUSY',429);
 }
 if(!Number.isInteger(result.lifetime_calls)||result.lifetime_calls<1)fail('AI_QUOTA_UNAVAILABLE');
}
const bytes=s=>new TextEncoder().encode(s).byteLength;
const RESULT_LIMIT=200000,OUTPUT_LIMIT=700;
function textBudget(messages,image=false){
 // UTF-8 byte upper bound for content, generous 1024 token framing/reasoning
 // envelope, 2048 image tokens from documented Qwen model limit. Reject long
 // source rather than assume chars/token, never count image base64 as text.
 const content=messages.flatMap(m=>typeof m.content==='string'?[m.content]:m.content.filter(x=>x.type==='text').map(x=>x.text));
 const n=content.reduce((a,b)=>a+bytes(b),0)+1024+OUTPUT_LIMIT+(image?2048:0);
 if(n>7500)fail('AI_REQUEST_INVALID',400);return n;
}
async function upstream(path,{env,fetchImpl,body,json,timeout}){
 let response;
 const timer=AbortSignal.timeout(timeout);
 try{response=await fetchImpl(BASE+path,{method:'POST',headers:{Authorization:'Bearer '+env.EATTRIO_GROQ_API_KEY,Accept:'application/json',...(json?{'Content-Type':'application/json'}:{})},body,signal:timer,redirect:'error'});}
 catch(e){fail(e?.name==='TimeoutError'||e?.name==='AbortError'?'AI_TIMEOUT':'AI_PROVIDER_UNAVAILABLE');}
 if(!response?.ok){try{await response?.body?.cancel();}catch{}if(response?.status===429||response?.status===402)fail('AI_PROVIDER_BUSY',429);fail('AI_PROVIDER_UNAVAILABLE');}
 try{const length=response.headers.get('Content-Length');if(length!==null&&(!/^\d+$/.test(length)||Number(length)>RESULT_LIMIT))fail('AI_PROVIDER_INVALID',502);return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await readBounded(response.body,RESULT_LIMIT)));}catch{fail('AI_PROVIDER_INVALID',502);}
}
function nutrition(data,model){
 if(data?.model!==model||!Array.isArray(data.choices)||data.choices.length!==1)fail('AI_PROVIDER_INVALID',502);
 const c=data.choices[0],m=c?.message;
 if(c?.finish_reason!=='stop'||typeof m?.content!=='string'||!m.content.trim()||m.function_call!=null||(m.tool_calls!==undefined&&(!Array.isArray(m.tool_calls)||m.tool_calls.length)))fail('AI_PROVIDER_INVALID',502);
 let raw;try{raw=JSON.parse(m.content);}catch{fail('AI_PROVIDER_INVALID',502);}
 return validatePhotoOutput(raw);
}
function schema(){
 const f=nutritionResponseFormat();for(const k of ['kcal','protein','fiber']){const p=f.json_schema.schema.properties[k];delete p.type;p.anyOf=[{type:'number'},{type:'null'}];}return f;
}
async function jsonInput(request,max){
 if((request.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase()!=='application/json')fail('AI_REQUEST_INVALID',400);
 const length=request.headers.get('Content-Length');if(length!==null&&(!/^\d+$/.test(length)||Number(length)>max))fail('AI_REQUEST_INVALID',413);
 let body;try{body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await readBounded(request.body,max)));}catch{fail('AI_REQUEST_INVALID',400);}
 if(body?.consent!==true)fail('AI_CONSENT',403);return body;
}
const LANGS=Object.freeze({english:'en',russian:'ru',thai:'th',chinese:'zh',mandarin:'zh',japanese:'ja',french:'fr',german:'de',spanish:'es'});
export async function groqAlternative(request,kind,{env,clock,fetchImpl,reserveQuota}){
 if(!groqConfigured(env,kind))fail('AI_CONFIG_UNAVAILABLE');
 const model=GROQ_MODELS[kind],selected=request.headers.get('X-EatTrio-Fallback-Model');
 if(selected!==null&&selected!==model)fail('AI_CONSENT',403);
 if(kind==='voice'){
  if((request.headers.get('Content-Type')||'').trim().toLowerCase()!=='audio/wav')fail('AI_REQUEST_INVALID',400);
  const length=request.headers.get('Content-Length');if(length!==null&&(!/^\d+$/.test(length)||Number(length)>MAX_WAV_BYTES))fail('AI_REQUEST_INVALID',413);
  const audio=await readBounded(request.body,MAX_WAV_BYTES),seconds=Math.ceil(wavDuration(audio));
  await reserveGroq(env,clock,0,Math.max(10,seconds));
  if(await reserveQuota(kind,seconds)!==true)fail('AI_QUOTA_UNAVAILABLE');
  const form=new FormData();form.set('file',new Blob([audio],{type:'audio/wav'}),'recording.wav');form.set('model',model);form.set('response_format','verbose_json');
  const data=await upstream('/audio/transcriptions',{env,fetchImpl,body:form,json:false,timeout:35000});
  if(data?.model!==undefined&&data.model!==model)fail('AI_PROVIDER_INVALID',502);
  const l=typeof data?.language==='string'?data.language.toLowerCase():'';
  return cleanWhisper({text:data?.text,segments:data?.segments,transcription_info:{language:LANGS[l]||(/^[a-z]{2,3}$/.test(l)?l:null)}});
 }
 let messages;
 if(kind==='text'){
  const text=validateTextInput(await jsonInput(request,13000));messages=[{role:'system',content:TEXT_SYSTEM_PROMPT},{role:'user',content:'Food description only: '+JSON.stringify(text)}];
 }else{
  const {image,note}=validatePhotoInput(await jsonInput(request,2120000));messages=[{role:'system',content:PHOTO_SYSTEM_PROMPT},{role:'user',content:[{type:'text',text:'Optional meal description supplied by user: '+JSON.stringify(note)},{type:'image_url',image_url:{url:image}}]}];
 }
 const tokens=textBudget(messages,kind==='photo');
 await reserveGroq(env,clock,tokens,0);
 if(await reserveQuota(kind,1)!==true)fail('AI_QUOTA_UNAVAILABLE');
 const payload={model,stream:false,max_completion_tokens:OUTPUT_LIMIT,reasoning_effort:kind==='text'?'low':'none',temperature:0.2,response_format:schema(),messages};
 const data=await upstream('/chat/completions',{env,fetchImpl,body:JSON.stringify(payload),json:true,timeout:45000});
 return nutrition(data,model);
}
