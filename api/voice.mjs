/**
 * Explicitly selected pre-recorded STT for an explicit, bounded recording only.
 * No credentials, audio, provider bodies, or transcript are logged here.
 */
export const MAX_SECONDS=45, MAX_WAV_BYTES=44+16000*2*MAX_SECONDS;
const ENDPOINT='https://api.deepgram.com/v1/listen?model=nova-3&language=multi&smart_format=true&mip_opt_out=true&redact_usage=true';
export class VoiceError extends Error{
 constructor(message,status=503,code=null,resetAtUtc=null){super(message);this.status=status;this.code=code;this.resetAtUtc=resetAtUtc;}
}
function invalid(){throw new VoiceError('Unsupported recording format. Please record again or type your meal.',400);}
export function wavDuration(buffer){
 if(!(buffer instanceof Uint8Array)||buffer.byteLength<44+3200||buffer.byteLength>MAX_WAV_BYTES)invalid();
 const d=new DataView(buffer.buffer,buffer.byteOffset,buffer.byteLength);
 const ascii=(offset,s)=>[...s].every((x,i)=>buffer[offset+i]===x.charCodeAt(0));
 if(!ascii(0,'RIFF')||d.getUint32(4,true)!==buffer.length-8||!ascii(8,'WAVE')||!ascii(12,'fmt ')||
  d.getUint32(16,true)!==16||d.getUint16(20,true)!==1||d.getUint16(22,true)!==1||
  d.getUint32(24,true)!==16000||d.getUint32(28,true)!==32000||d.getUint16(32,true)!==2||d.getUint16(34,true)!==16||
  !ascii(36,'data')||d.getUint32(40,true)!==buffer.length-44||(buffer.length-44)%2!==0)invalid();
 const seconds=(buffer.length-44)/32000;
 if(seconds>MAX_SECONDS)invalid();
 return seconds;
}
export async function readBounded(body,limit){
 if(!body)throw new VoiceError('Request body is missing.',400);
 const reader=body.getReader();let parts=[],n=0;
 try{
  while(true){const {done,value}=await reader.read();if(done)break;if(!(value instanceof Uint8Array))throw new VoiceError('Invalid request body.',400);n+=value.byteLength;
   if(n>limit){await reader.cancel();throw new VoiceError('Recording or image is too large.',413);}parts.push(value);}
 }finally{reader.releaseLock();}
 const bytes=new Uint8Array(n);let at=0;for(const b of parts){bytes.set(b,at);at+=b.byteLength;}return bytes;
}
export const CF_VOICE_MODEL='@cf/deepgram/nova-3';
export const CF_WHISPER_MODEL='@cf/openai/whisper-large-v3-turbo';
export function voiceProvider(env){
 if(env?.EATTRIO_AI_ENABLE!=='1'||!env.EATTRIO_AI_QUOTA)return null;
 if(['cloudflare-nova3','cloudflare-whisper-v3-turbo'].includes(env.EATTRIO_VOICE_PROVIDER))return env.EATTRIO_CF_WORKERS_FREE_CONFIRMED==='1'&&typeof env.AI?.run==='function'?env.EATTRIO_VOICE_PROVIDER:null;
 if(env.EATTRIO_VOICE_PROVIDER!==undefined&&env.EATTRIO_VOICE_PROVIDER!=='deepgram-direct')return null;
 return env.EATTRIO_DEEPGRAM_NO_AUTORECHARGE_CONFIRMED==='1'&&typeof env.EATTRIO_DEEPGRAM_API_KEY==='string'&&env.EATTRIO_DEEPGRAM_API_KEY.length>=16?'deepgram-direct':null;
}
export function voiceConfigured(env){return voiceProvider(env)!==null;}
function verifyEnvelope(json){
 let raw;try{raw=JSON.stringify(json);}catch{throw new VoiceError('Transcription could not be verified.',503,'AI_PROVIDER_INVALID');}
 if(typeof raw!=='string'||new TextEncoder().encode(raw).length>200000)throw new VoiceError('Transcription could not be verified.',503,'AI_PROVIDER_INVALID');
}
function cleanText(text){
 if(typeof text!=='string'||text.length>2000)throw new VoiceError('Transcription could not be verified. Please type your meal.',503,'AI_PROVIDER_INVALID');
 const clean=text.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,'').trim();
 if(!clean)throw new VoiceError('No speech was recognized. Record again or type your meal.',422,'AI_NO_SPEECH');
 return {text:clean};
}
function cleanTranscript(json){
 verifyEnvelope(json);return cleanText(json?.results?.channels?.[0]?.alternatives?.[0]?.transcript);
}
export function cleanWhisper(json){
 verifyEnvelope(json);
 // The model can indicate that all detected segments contain no speech.
 // Never return such text as a successful transcription.
 const segments=json?.segments;
 if(Array.isArray(segments)&&segments.length>0&&segments.every(x=>typeof x?.no_speech_prob==='number'&&Number.isFinite(x.no_speech_prob)&&x.no_speech_prob>0.6))throw new VoiceError('No speech was recognized. Record again or type your meal.',422,'AI_NO_SPEECH');
 const result=cleanText(json?.text),info=json?.transcription_info;
 // The schema exposes language and language_probability and segment metadata.
 // These are provider-reported signals, not calibrated transcript accuracy.
 // Omit missing or malformed metadata rather than inventing a confidence score.
 const language=typeof info?.language==='string'&&/^[a-z]{2,3}(?:-[A-Za-z]{2,8}){0,2}$/.test(info.language)?info.language:null;
 const probability=typeof info?.language_probability==='number'&&Number.isFinite(info.language_probability)&&info.language_probability>=0&&info.language_probability<=1?info.language_probability:null;
 const weakSegment=Array.isArray(segments)&&segments.some(x=>
  typeof x?.avg_logprob==='number'&&Number.isFinite(x.avg_logprob)&&x.avg_logprob< -1 ||
  typeof x?.compression_ratio==='number'&&Number.isFinite(x.compression_ratio)&&x.compression_ratio>2.4 ||
  typeof x?.no_speech_prob==='number'&&Number.isFinite(x.no_speech_prob)&&x.no_speech_prob>0.6&&x.no_speech_prob<=1);
 // 0.70 is a conservative product warning threshold for language detection,
 // not an estimate of word correctness. The user always reviews/edit manually.
 const needsReview=probability!==null&&probability<0.70||weakSegment;
 if(language!==null||needsReview)result.detection={...(language?{language}:{}),...(needsReview?{needsReview:true}:{})};
 return result;
}
function base64Audio(bytes){
 // Worker-compatible, bounded by MAX_WAV_BYTES before this function.
 // Chunk conversion avoids passing the entire WAV as function arguments.
 let binary='';
 for(let at=0;at<bytes.byteLength;at+=16384)binary+=String.fromCharCode(...bytes.subarray(at,at+16384));
 return btoa(binary);
}
function hostedError(status){
 return new VoiceError(status===402||status===429?'Free transcription capacity is unavailable.':'Transcription is unavailable.',status===429?429:503,status===402||status===429?'AI_PROVIDER_BUSY':'AI_PROVIDER_UNAVAILABLE');
}
export async function transcribeVoice(request,{env,reserveQuota,fetchImpl=fetch}){
 if(!voiceConfigured(env))throw new VoiceError('Voice transcription is not configured.',503,'AI_CONFIG_UNAVAILABLE');
 if((request.headers.get('Content-Type')||'').toLowerCase().trim()!=='audio/wav')invalid();
 const length=request.headers.get('Content-Length');
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>MAX_WAV_BYTES))throw new VoiceError('Recording is too large.',413);
 const bytes=await readBounded(request.body,MAX_WAV_BYTES);
 const seconds=wavDuration(bytes);
 // Reservation happens before inference. Fail closed if persistent quota is unavailable;
 // no refund or retry for an attempted upstream call (even on a timeout).
 await reserveQuota('voice',Math.ceil(seconds));
 if(voiceProvider(env)==='cloudflare-whisper-v3-turbo'){
  let result,timer;
  try{
   // Exact account schema accepts bounded raw audio as base64, task=transcribe.
   // No language parameter: model detects the spoken language; never translate.
   result=await Promise.race([env.AI.run(CF_WHISPER_MODEL,{audio:base64Audio(bytes),task:'transcribe',vad_filter:true,condition_on_previous_text:false},{returnRawResponse:true}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new VoiceError('Transcription timed out.',503,'AI_TIMEOUT')),35000);})]);
  }catch(error){if(error instanceof VoiceError)throw error;throw hostedError(error?.status??error?.statusCode??([3036,3040].includes(error?.code)?429:undefined));}
  finally{clearTimeout(timer);}
  if(result instanceof Response){
   if(!result.ok)throw hostedError(result.status);
   try{result=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await readBounded(result.body,200000)));}catch{throw new VoiceError('Transcription could not be verified.',503,'AI_PROVIDER_INVALID');}
  }
  return cleanWhisper(result);
 }
 if(voiceProvider(env)==='cloudflare-nova3'){
  let result,timer;
  try{result=await Promise.race([env.AI.run(CF_VOICE_MODEL,{audio:{body:new Blob([bytes],{type:'audio/wav'}).stream(),contentType:'audio/wav'},detect_language:true,smart_format:true,mip_opt_out:true},{returnRawResponse:true}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new VoiceError('Transcription timed out.',503,'AI_TIMEOUT')),35000);})]);}
  catch(error){if(error instanceof VoiceError)throw error;throw hostedError(error?.status??error?.statusCode??([3036,3040].includes(error?.code)?429:undefined));}
  finally{clearTimeout(timer);}
  if(result instanceof Response){
   if(!result.ok)throw hostedError(result.status);
   try{result=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await readBounded(result.body,200000)));}catch{throw new VoiceError('Transcription could not be verified.',503,'AI_PROVIDER_INVALID');}
  }
  return cleanTranscript(result);
 }
 let response;
 try{response=await fetchImpl(ENDPOINT,{method:'POST',headers:{Authorization:'Token '+env.EATTRIO_DEEPGRAM_API_KEY,'Content-Type':'audio/wav'},body:bytes,redirect:'error',signal:AbortSignal.timeout(20000)});}
 catch{throw new VoiceError('Transcription timed out or could not connect. Type your meal or try later.',503);}
 if(!response.ok){
  // Don't expose/log the body or request metadata; do not retry or fall back.
  if(response.status===402||response.status===429)throw hostedError(response.status);
  throw new VoiceError('Transcription is unavailable. Please type your meal.',503);
 }
 let json;try{json=JSON.parse(new TextDecoder().decode(await readBounded(response.body,200000)));}catch{throw new VoiceError('Transcription could not be verified. Please type your meal.',503,'AI_PROVIDER_INVALID');}
 return cleanTranscript(json);
}
