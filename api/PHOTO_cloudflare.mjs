// Explicit Cloudflare Workers AI binding route; no OpenRouter or Gemini fallback.
// See the public model schema, Workers Free pricing, and data usage docs.
import {VoiceError} from './voice.mjs';
import {PhotoEstimateError, PHOTO_SYSTEM_PROMPT, validatePhotoInput, validatePhotoOutput} from './PHOTO_gemma.mjs';
export const CF_PHOTO_MODEL='@cf/google/gemma-4-26b-a4b-it';
// The call stays pinned to the exact CF binding. These exact metadata spellings
// describe the same model per Cloudflare catalog and Google's upstream model card.
// No substring matching, arbitrary case folding, version or provider fallback.
const MODEL_IDENTITIES=new Map([
 [CF_PHOTO_MODEL,'canonical'],
 // Observed service response metadata from an actual pinned Workers AI call;
 // not a callable catalog model, not a routing target or fallback.
 ['@cf/google/gemma-4-26b-a4b-it-external','service-alias'],
 ['google/gemma-4-26b-a4b-it','upstream-alias'],
 ['google/gemma-4-26B-A4B-it','upstream-alias'],
 ['gemma-4-26b-a4b-it','plain-name'],
 ['gemma-4-26B-A4B-it','plain-name']
]);
const MODEL_IDENTITY=Symbol('eattrio-model-identity');
export function estimateModelIdentity(result){
 const value=result?.[MODEL_IDENTITY];
 return ['canonical','upstream-alias','plain-name','service-alias','unspecified'].includes(value)?value:null;
}

const refuse=(code,status=503)=>{throw new PhotoEstimateError(code,status)};
const MAX_RESPONSE=64*1024;
// Model-specific Cloudflare schema exposes strict JSON-schema response format.
// Keep nullable nutrients and semantic/size validation independent of provider.
export function nutritionResponseFormat(){
 return {type:'json_schema',json_schema:{name:'eattrio_nutrition_estimate',strict:true,schema:{
  type:'object',additionalProperties:false,
  properties:{
   name:{type:'string',description:'Short meal name in the source language.'},
   kcal:{type:['number','null'],description:'Estimated kilocalories for the stated or visible entire portion; null when unknown.'},
   protein:{type:['number','null'],description:'Estimated protein grams for the entire portion; null when unknown.'},
   fiber:{type:['number','null'],description:'Estimated dietary fiber grams for the entire portion; null when unknown.'},
   portionLabel:{type:'string',description:'Main item quantities and assumed serving basis, not a generic serving label.'},
   uncertainty:{type:'string',description:'Specific unknown amounts, preparation or ingredient assumptions; not a confidence rating.'}
  },
  required:['name','kcal','protein','fiber','portionLabel','uncertainty']
 }}};
}

export function resultObject(response,validate=validatePhotoOutput){
 let serialized;
 try{serialized=JSON.stringify(response);}catch{refuse('PHOTO_PROVIDER_SERIALIZATION',502);}
 if(typeof serialized!=='string')refuse('PHOTO_PROVIDER_SERIALIZATION',502);
 if(new TextEncoder().encode(serialized).byteLength>MAX_RESPONSE)refuse('PHOTO_PROVIDER_SIZE',502);
 const modelIdentity=response?.model===undefined?'unspecified':MODEL_IDENTITIES.get(response.model);
 if(!modelIdentity)refuse('PHOTO_PROVIDER_MODEL_MISMATCH',502);
 let raw;
 if(response&&typeof response==='object'&&Object.hasOwn(response,'choices')){
  if(!Array.isArray(response.choices)||response.choices.length!==1)refuse('PHOTO_PROVIDER_CHOICE_COUNT',502);
  const choice=response.choices[0];
  if(choice?.finish_reason!=='stop'){
   const reason=choice?.finish_reason;
   const code=reason==='length'?'PHOTO_PROVIDER_FINISH_LENGTH':reason==='content_filter'?'PHOTO_PROVIDER_FINISH_FILTER':reason==='tool_calls'||reason==='function_call'?'PHOTO_PROVIDER_FINISH_TOOL':'PHOTO_PROVIDER_FINISH_UNKNOWN';
   refuse(code,502);
  }
  if(choice?.message?.tool_calls!==undefined&&(!Array.isArray(choice.message.tool_calls)||choice.message.tool_calls.length)||choice?.message?.function_call!=null)refuse('PHOTO_PROVIDER_FINISH_TOOL',502);
  if(typeof choice?.message?.content!=='string'||!choice.message.content.trim())refuse('PHOTO_PROVIDER_CONTENT',502);
  raw=choice.message.content;
 }else if(response&&typeof response==='object'&&Object.hasOwn(response,'response'))raw=response.response;
 else refuse('PHOTO_PROVIDER_ENVELOPE_INVALID',502);
 if(raw===null||raw===undefined||typeof raw==='string'&&!raw.trim())refuse('PHOTO_PROVIDER_CONTENT',502);
 if(typeof raw==='string'){try{raw=JSON.parse(raw);}catch{refuse('PHOTO_PROVIDER_JSON_INVALID',502);}}
 const result=validate(raw);
 Object.defineProperty(result,MODEL_IDENTITY,{value:modelIdentity,enumerable:false});
 return result;
}
export async function estimateCloudflareGemmaPhoto(input,{env={},reserveQuota}={}){
 // Set this attestation only after verifying the actual Workers *Free* plan: its
 // 10,000-neuron account-wide cap rejects requests rather than charging overage.
 // The gateway must revalidate plan/permissions operationally; this is not a billing query.
 if(env.EATTRIO_CF_WORKERS_FREE_CONFIRMED!=='1'||typeof env.AI?.run!=='function'||typeof reserveQuota!=='function')refuse('PHOTO_DISABLED');
 const {image,note}=validatePhotoInput(input);
 let permitted;try{permitted=await reserveQuota('photo',1);}catch(e){if(e instanceof VoiceError)throw e;refuse('PHOTO_QUOTA_UNAVAILABLE',503);}
 if(permitted!==true)refuse('PHOTO_RATE_LIMITED',429);
 const args={
  stream:false,store:false,max_completion_tokens:700,chat_template_kwargs:{enable_thinking:false},temperature:0.2,response_format:nutritionResponseFormat(),
  messages:[
   {role:'system',content:PHOTO_SYSTEM_PROMPT},
   {role:'user',content:[{type:'text',text:'Optional meal description supplied by user: '+JSON.stringify(note)},{type:'image_url',image_url:{url:image}}]}
  ]
 };
 let response,timer;
 try{
   // Binding API does not document AbortSignal; timeout ends the local wait only.
   // Reservation remains consumed; no retry, even if the original inference later finishes.
   response=await Promise.race([env.AI.run(CF_PHOTO_MODEL,args),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new PhotoEstimateError('PHOTO_TIMEOUT')),45000);})]);
 }catch(e){
   if(e instanceof PhotoEstimateError)throw e;
   const code=e?.status===429||e?.statusCode===429||(e?.code===3040||e?.code===3036)?'PHOTO_RATE_LIMITED':'PHOTO_PROVIDER_UNAVAILABLE';
   refuse(code,code==='PHOTO_RATE_LIMITED'?429:503);
 }finally{clearTimeout(timer);}
 return resultObject(response);
}
