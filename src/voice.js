import {AiRequestError,aiFailureMessage,aiNetworkError,aiResponseError,requireConfigured,requireGroqConfigured,GROQ_MODELS,mayOfferGroq,groqAvailable} from './ai-capabilities.js';
// A recording is transient, scoped to its draft, and never sent until user presses Transcribe.
export const MAX_AUDIO_BYTES=2*1024*1024,MAX_SECONDS=45;
const FORMATS=['audio/webm;codecs=opus','audio/webm','audio/mp4','audio/ogg;codecs=opus','audio/ogg'];
const MIME=new Set(['audio/webm','audio/mp4','audio/ogg']);
const stopTracks=stream=>{for(const t of stream?.getTracks?.()||[])try{t.stop();}catch{}};
const mimeBase=s=>String(s||'').split(';')[0].trim().toLowerCase();
export function wavFromAudioBuffer(buffer){
 const rate=buffer?.sampleRate,length=buffer?.length,channels=buffer?.numberOfChannels;
 if(!Number.isFinite(rate)||rate<8000||rate>192000||!Number.isSafeInteger(length)||length<1||!Number.isInteger(channels)||channels<1||channels>2||length/rate>45.2||!Number.isFinite(buffer.duration)||buffer.duration>45.2)throw Error('Unsupported audio duration');
 const n=Math.min(720000,Math.floor(length*16000/rate));if(n<1)throw Error('Empty audio');
 const data=new ArrayBuffer(44+n*2),v=new DataView(data),ascii=(pos,x)=>{for(let i=0;i<x.length;i++)v.setUint8(pos+i,x.charCodeAt(i));};
 ascii(0,'RIFF');v.setUint32(4,36+n*2,true);ascii(8,'WAVE');ascii(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);ascii(36,'data');v.setUint32(40,n*2,true);
 const samples=Array.from({length:channels},(_,i)=>buffer.getChannelData(i));
 for(let i=0;i<n;i++){const pos=i*rate/16000,lo=Math.floor(pos),hi=Math.min(length-1,lo+1),mix=samples.reduce((sum,x)=>sum+x[lo]+(x[hi]-x[lo])*(pos-lo),0)/channels;if(!Number.isFinite(mix))throw Error('Invalid audio sample');const clamp=Math.max(-1,Math.min(1,mix));v.setInt16(44+2*i,Math.round(clamp*(clamp<0?32768:32767)),true);}
 return new Blob([data],{type:'audio/wav'});
}
async function convertAudio(blob,env) {
 const Audio=env.AudioContext||env.webkitAudioContext;if(typeof Audio!=='function')throw Error('Audio decoding unavailable');
 const context=new Audio();try{const data=await blob.arrayBuffer();if(data.byteLength>MAX_AUDIO_BYTES)throw Error('Audio too large');return wavFromAudioBuffer(await context.decodeAudioData(data));}finally{try{await context.close();}catch{}}
}
export function voiceSupport(env=globalThis){
 if(!env.isSecureContext||typeof env.navigator?.mediaDevices?.getUserMedia!=='function'||typeof env.MediaRecorder!=='function')return false;
 return typeof env.MediaRecorder.isTypeSupported==='function'&&FORMATS.some(t=>env.MediaRecorder.isTypeSupported(t));
}
export function createVoiceController({env=globalThis,onChange=()=>{},onTranscript=()=>{},onTranscriptReady=()=>false,timeoutMs=60000}={}){
 let token=0,session=null,status='idle',message='',transcript='',duration=0,detection=null,transcriptApplied=false;
 const state=()=>({status,message,transcript,duration,detection,transcriptApplied,audioUrl:session?.audioUrl||'',groqAvailable:session?.groqAvailable===true,supported:voiceSupport(env),online:env.navigator?.onLine!==false});
 const emit=()=>onChange(state());
 function release(s){if(!s)return;clearTimeout(s.limit);clearInterval(s.tick);clearTimeout(s.deadline);s.abort?.abort();if(s.recorder?.state!=='inactive')try{s.recorder?.stop();}catch{}stopTracks(s.stream);if(s.audioUrl){env.URL?.revokeObjectURL(s.audioUrl);s.audioUrl=null;}s.parts=[];s.blob=null;}
 function cancel({notify=true}={}){token++;release(session);session=null;status='idle';message='';transcript='';duration=0;detection=null;transcriptApplied=false;if(notify)emit();}
 function fail(s,text){if(session!==s)return;token++;release(s);session=null;status='error';message=text;transcript='';duration=0;detection=null;transcriptApplied=false;emit();}
 function stop(){const s=session;if(!s||status!=='recording')return;status='finalizing';clearInterval(s.tick);clearTimeout(s.limit);duration=Math.min(MAX_SECONDS,Math.max(1,Math.round((Date.now()-s.started)/1000)));try{s.recorder.stop();stopTracks(s.stream);if(session===s&&status==='finalizing')s.deadline=setTimeout(()=>fail(s,'The recording could not finish. Try again or type instead.'),5000);}catch{fail(s,'Could not finish recording. Try again or type.');}emit();}
 async function start(draftId){
  if(!['idle','error','review'].includes(status)||typeof draftId!=='string'||!draftId)return false;
  cancel({notify:false});if(!voiceSupport(env)){status='error';message='Recording is unavailable in this browser. Type the description instead.';emit();return false;}
  const s={token:++token,draftId,parts:[],bytes:0};session=s;status='requesting';message='Waiting for microphone permission…';emit();
  let stream;
  try{
   stream=await env.navigator.mediaDevices.getUserMedia({audio:true,video:false});
   if(session!==s){stopTracks(stream);return false;}
   if(env.document?.visibilityState==='hidden'){stopTracks(stream);fail(s,'Recording stopped because the app is not visible.');return false;}
   s.stream=stream;
   const format=FORMATS.find(t=>env.MediaRecorder.isTypeSupported(t));
   s.recorder=new env.MediaRecorder(stream,{mimeType:format,audioBitsPerSecond:64000});
   s.recorder.ondataavailable=e=>{
    if(session!==s||!['recording','finalizing'].includes(status)||!e.data?.size)return;
    s.bytes+=e.data.size;if(s.bytes>MAX_AUDIO_BYTES){fail(s,'Recording exceeded 2 MiB. Try a shorter recording or type instead.');return;}s.parts.push(e.data);
   };
   s.recorder.onerror=()=>fail(s,'Recording failed. Check microphone access or type instead.');
   s.recorder.onstop=()=>{
    if(session!==s||status!=='finalizing')return;
    clearTimeout(s.deadline);stopTracks(s.stream);s.stream=null;
    const type=s.recorder.mimeType||format;if(!MIME.has(mimeBase(type))||!s.bytes){fail(s,'No supported audio was recorded. Try again or type instead.');return;}
    s.blob=new Blob(s.parts,{type:mimeBase(type)});s.parts=[];try{s.audioUrl=env.URL?.createObjectURL(s.blob);}catch{}
    status='recorded';message='Recording ready. Audio stays in memory until you choose Transcribe.';emit();
   };
   s.started=Date.now();s.recorder.start(250);status='recording';message='Recording…';s.limit=setTimeout(stop,MAX_SECONDS*1000);
   s.tick=setInterval(()=>{if(session===s&&status==='recording'){duration=Math.min(MAX_SECONDS,Math.floor((Date.now()-s.started)/1000));emit();}},1000);emit();return true;
  }catch(e){
   stopTracks(stream);
   fail(s,e?.name==='NotAllowedError'||e?.name==='PermissionDeniedError'?'Microphone permission denied. You can enable it in browser settings or type instead.':'Microphone unavailable. Try again or type instead.');
   return false;
  }
 }
 async function send(draftId,authorize=()=>true,route='primary'){
  const s=session;if(!s||s.draftId!==draftId||status!=='recorded'||!s.blob||!['primary','groq'].includes(route)||route==='groq'&&!s.groqAvailable)return false;
  if(env.navigator?.onLine===false){message='Offline. Reconnect to transcribe or discard and type instead.';emit();return false;}
  if(s.blob.size<1||s.blob.size>MAX_AUDIO_BYTES||!MIME.has(s.blob.type)){fail(s,'Unsupported audio. Try a new recording.');return false;}
  s.groqAvailable=false;status='transcribing';message='Checking transcription availability…';s.abort=new AbortController();s.deadline=setTimeout(()=>s.abort.abort('timeout'),timeoutMs);emit();
  try{
   // No automatic retries. A repeated upload requires a new explicit Transcribe action.
   await (route==='groq'?requireGroqConfigured:requireConfigured)('voice',env.fetch,s.abort.signal,'cloudflare-whisper-v3-turbo');if(session!==s)return false;clearTimeout(s.deadline);
   message='Preparing audio locally…';emit();const body=await convertAudio(s.blob,env);if(session!==s)return false;message='Transcribing…';s.deadline=setTimeout(()=>s.abort.abort('timeout'),timeoutMs);emit();
   if(s.abort.signal.aborted)throw aiNetworkError(null,s.abort.signal);if(authorize()!==true)throw new AiRequestError('AI_CONSENT');
   let r;try{r=await env.fetch(route==='groq'?'/api/fallback-transcribe':'/api/transcribe',{method:'POST',body,headers:{'Content-Type':'audio/wav','X-EatTrio-Consent':route==='groq'?'groq-voice':'voice',...(route==='groq'?{'X-EatTrio-Fallback-Model':GROQ_MODELS.voice}:{'X-EatTrio-Voice-Provider':'cloudflare-whisper-v3-turbo'})},signal:s.abort.signal,cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});}catch(e){throw aiNetworkError(e,s.abort.signal);}
   if(session!==s)return false;
   if(!r.ok)throw await aiResponseError(r,route==='primary');
   const len=r.headers?.get('content-length');if(len&&Number(len)>16000)throw new AiRequestError('AI_PROVIDER_INVALID');
   let raw;try{raw=await r.text();}catch(e){throw aiNetworkError(e,s.abort.signal);}if(raw.length>16000)throw new AiRequestError('AI_PROVIDER_INVALID');
   let result;try{result=JSON.parse(raw)}catch{throw new AiRequestError('AI_PROVIDER_INVALID')};if(!result||typeof result.text!=='string'||!result.text.trim()||result.text.length>2000)throw new AiRequestError('AI_PROVIDER_INVALID');
   if(session!==s)return false;clearTimeout(s.deadline);
   // Keep this temporary local recording available while the transcript is reviewed.
   // Only explicit use/discard, re-record, leaving the draft or page close releases it.
   const meta=result.detection,lang=typeof meta?.language==='string'&&/^[a-z]{2,3}(?:-[A-Za-z]{2,8}){0,2}$/.test(meta.language)?meta.language:null;
   detection=lang||meta?.needsReview===true?{language:lang,needsReview:meta?.needsReview===true}:null;
   status='review';transcript=result.text.trim();
   try{transcriptApplied=onTranscriptReady(transcript,s.draftId)===true;}catch{transcriptApplied=false;}
   message=transcriptApplied?(detection?.needsReview?'Check the description: recognition may be inaccurate.':'Transcript added to the description. Check or edit it.'): (detection?.needsReview?'Recognition may be inaccurate. ':'')+'Existing description kept. Review the transcript before adding or replacing it.';
   emit();return true;
  }catch(e){
  // Only a typed primary POST capacity error can make a local recording
  // eligible. Never resend here, and never retain a provider result.
  if(session===s){
   const eligible=route==='primary'&&!s.abort.signal.aborted&&authorize()===true&&mayOfferGroq(e,'voice');
   if(eligible)s.groqAvailable=await groqAvailable('voice',env.fetch,s.abort.signal);
   if(session!==s)return false;
   clearTimeout(s.deadline);status='recorded';message=aiFailureMessage(s.abort.signal.aborted?aiNetworkError(e,s.abort.signal):e,'voice');emit();
  }return false;
 }
 }
 function edit(value){if(status==='review'&&typeof value==='string'&&value.length<=2000)transcript=value;}
 function use(draftId,options={}){
  if(!session||session.draftId!==draftId||status!=='review'||transcriptApplied||!transcript.trim())return false;
  const text=transcript.trim();const ok=onTranscript(text,draftId,options);
  if(ok===false){message='Could not use transcript. Shorten it or copy your text manually.';emit();return false;}
  cancel({notify:false});message='Transcript added. Check and edit the description.';emit();return true;
 }
 function abortSend(reason='consent-revoked'){if(session&&status==='transcribing'){session.abort?.abort(reason);return true;}return false;}
 return {state,start,stop,send,edit,use,cancel,abortSend};
}
