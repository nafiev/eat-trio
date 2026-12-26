// Explicit Cloudflare Workers AI binding route; no OpenRouter or Gemini fallback.
// See the public model schema, Workers Free pricing, and data usage docs.
import {PhotoEstimateError, PHOTO_SYSTEM_PROMPT, validatePhotoInput, validatePhotoOutput} from './PHOTO_gemma.mjs';
export const CF_PHOTO_MODEL='@cf/google/gemma-4-26b-a4b-it';
const refuse=(code,status=503)=>{throw new PhotoEstimateError(code,status)};
const MAX_RESPONSE=64*1024;
export function resultObject(response){
 let serialized;
 try{serialized=JSON.stringify(response);}catch{refuse('PHOTO_PROVIDER_RESPONSE_INVALID',502);}
 if(typeof serialized!=='string'||new TextEncoder().encode(serialized).byteLength>MAX_RESPONSE)refuse('PHOTO_PROVIDER_RESPONSE_INVALID',502);
 if(response?.model!==undefined&&response.model!==CF_PHOTO_MODEL)refuse('PHOTO_PROVIDER_MODEL_MISMATCH',502);
 // The model-specific API docs specify the chat-completion shape; generic Workers AI JSON mode
 // additionally documents {response:{...}}. Neither can escape the same strict local schema.
 let raw;
 if(Array.isArray(response?.choices)){
  if(response.choices.length!==1||response.choices[0]?.finish_reason!=='stop'||typeof response.choices[0]?.message?.content!=='string')refuse('PHOTO_ESTIMATE_INVALID',502);
  raw=response.choices[0].message.content;
 }else if(Object.hasOwn(response??{},'response'))raw=response.response;
 else refuse('PHOTO_ESTIMATE_INVALID',502);
 if(typeof raw==='string'){try{raw=JSON.parse(raw);}catch{refuse('PHOTO_ESTIMATE_INVALID',502);}}
 return validatePhotoOutput(raw);
}
export async function estimateCloudflareGemmaPhoto(input,{env={},reserveQuota}={}){
 // Set this attestation only after verifying the actual Workers *Free* plan: its
 // 10,000-neuron account-wide cap rejects requests rather than charging overage.
 // The gateway must revalidate plan/permissions operationally; this is not a billing query.
 if(env.EATTRIO_CF_WORKERS_FREE_CONFIRMED!=='1'||typeof env.AI?.run!=='function'||typeof reserveQuota!=='function')refuse('PHOTO_DISABLED');
 const {image,note}=validatePhotoInput(input);
 let permitted;try{permitted=await reserveQuota('photo',1);}catch(e){refuse(e?.status===429?'PHOTO_RATE_LIMITED':'PHOTO_QUOTA_UNAVAILABLE',e?.status===429?429:503);}
 if(permitted!==true)refuse('PHOTO_RATE_LIMITED',429);
 const args={
  stream:false,store:false,max_completion_tokens:700,chat_template_kwargs:{enable_thinking:false},temperature:0.2,response_format:{type:'json_object'},
  messages:[
   {role:'system',content:PHOTO_SYSTEM_PROMPT},
   {role:'user',content:[{type:'text',text:'Optional meal description supplied by user: '+JSON.stringify(note)},{type:'image_url',image_url:{url:image}}]}
  ]
 };
 let response,timer;
 try{
   // Binding API does not document AbortSignal; timeout ends the local wait only.
   // Reservation remains consumed; no retry, even if the original inference later finishes.
   response=await Promise.race([env.AI.run(CF_PHOTO_MODEL,args),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new PhotoEstimateError('PHOTO_TIMEOUT')),25000);})]);
 }catch(e){
   if(e instanceof PhotoEstimateError)throw e;
   const code=e?.status===429||e?.statusCode===429||(e?.code===3040||e?.code===3036)?'PHOTO_RATE_LIMITED':'PHOTO_PROVIDER_UNAVAILABLE';
   refuse(code,code==='PHOTO_RATE_LIMITED'?429:503);
 }finally{clearTimeout(timer);}
 return resultObject(response);
}
