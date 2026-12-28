import {validIngredientEstimate} from './ingredient-estimate.js';
import {cleanJpegBase64} from './jpeg.js';
import {prepareImage} from './capture.js';
import {AiRequestError,aiNetworkError,aiResponseError,requireConfigured,requireIngredientConfigured,requireGroqConfigured,GROQ_MODELS} from './ai-capabilities.js';
// One explicit request per consent; only the selected normalized JPEG and its note.
export function validPhotoEstimate(x){
 const keys=['name','kcal','protein','fiber','portionLabel','uncertainty'];
 return !!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k))&&typeof x.name==='string'&&x.name.trim().length>0&&x.name.length<=120&&typeof x.portionLabel==='string'&&x.portionLabel.trim().length>0&&x.portionLabel.length<=180&&typeof x.uncertainty==='string'&&x.uncertainty.trim().length>0&&x.uncertainty.length<=600&&['kcal','protein','fiber'].some(k=>x[k]!==null)&&['kcal','protein','fiber'].every(k=>x[k]===null||typeof x[k]==='number'&&Number.isFinite(x[k])&&x[k]>=0&&x[k]<=(k==='kcal'?10000:1000));
}
async function analyzePhotoVersion(version,{asset,note,consent,authorize=()=>true,route='primary',signal,fetcher=globalThis.fetch,prepare=prepareImage}){
 if(!['primary','groq'].includes(route)||version===2&&route!=='primary')throw new AiRequestError('AI_CONFIG_UNAVAILABLE');
 if(consent!==true||asset?.mime!=='image/jpeg'||typeof asset.data!=='string'||asset.data.length>Math.ceil(1.5*1024*1024/3)*4||!/^\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(asset.data)||typeof note!=='string'||note.length>1200)throw new AiRequestError(consent!==true?'AI_CONSENT':'PHOTO_INVALID_IMAGE');
 // A recovered/backup JPEG is not trusted to consist solely of pixels just
 // because its marker headers pass. Decode and re-encode the selected image
 // locally, then strictly strip/validate the fresh canvas JPEG. Existing saved
 // bytes remain unchanged; only the pixel-derived copy leaves after consent.
 let imageBytes;try{imageBytes=atob(asset.data);if(btoa(imageBytes)!==asset.data)throw Error();}catch{throw new AiRequestError('PHOTO_INVALID_IMAGE');}
 await (version===2?requireIngredientConfigured:route==='groq'?requireGroqConfigured:requireConfigured)('photo',fetcher,signal);
 let prepared;try{prepared=await prepare(new Blob([Uint8Array.from(imageBytes,c=>c.charCodeAt(0))],{type:'image/jpeg'}));}catch{throw new AiRequestError('PHOTO_LOCAL_PREPARATION');}
 if(signal?.aborted)throw aiNetworkError(null,signal);
 if(prepared?.mime!=='image/jpeg')throw new AiRequestError('PHOTO_LOCAL_PREPARATION');
 let clean;try{clean=cleanJpegBase64(prepared.data)}catch{throw new AiRequestError('PHOTO_LOCAL_PREPARATION');}
 if(authorize()!==true)throw new AiRequestError('AI_CONSENT');
 let r;try{r=await fetcher(version===2?'/api/v2/analyze-photo':route==='groq'?'/api/fallback-analyze-photo':'/api/analyze-photo',{method:'POST',headers:{'Content-Type':'application/json','X-EatTrio-Consent':route==='groq'?'groq-photo':'photo',...(route==='groq'?{'X-EatTrio-Fallback-Model':GROQ_MODELS.photo}:{})},body:JSON.stringify({image:'data:image/jpeg;base64,'+clean,note,consent:true}),signal,redirect:'error',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});}catch(e){throw aiNetworkError(e,signal);}
 if(!r.ok)throw await aiResponseError(r,version===1&&route==='primary');
 const len=r.headers?.get('content-length');if(len&&Number(len)>(version===2?16000:8192))throw new AiRequestError('AI_PROVIDER_INVALID');
 let raw;try{raw=await r.text();}catch(e){throw aiNetworkError(e,signal);}if((version===2?new TextEncoder().encode(raw).length:raw.length)>(version===2?16000:8192))throw new AiRequestError('AI_PROVIDER_INVALID');
 let value;try{value=JSON.parse(raw);}catch{throw new AiRequestError('AI_PROVIDER_INVALID');}if(!(version===2?validIngredientEstimate(value):validPhotoEstimate(value)))throw new AiRequestError('AI_PROVIDER_INVALID');
 return value;
}

// Free-form quantity description; a meal name and nutrition fields are not prerequisites.
async function analyzeTextVersion(version,{text,consent,authorize=()=>true,route='primary',signal,fetcher=globalThis.fetch}){
 if(!['primary','groq'].includes(route)||version===2&&route!=='primary')throw new AiRequestError('AI_CONFIG_UNAVAILABLE');
 if(consent!==true||typeof text!=='string'||!text.trim()||text.length>2000)throw new AiRequestError(consent!==true?'AI_CONSENT':'AI_REQUEST_INVALID');
 await (version===2?requireIngredientConfigured:route==='groq'?requireGroqConfigured:requireConfigured)('text',fetcher,signal);
 if(authorize()!==true)throw new AiRequestError('AI_CONSENT');
 let r;try{r=await fetcher(version===2?'/api/v2/analyze-text':route==='groq'?'/api/fallback-analyze-text':'/api/analyze-text',{method:'POST',headers:{'Content-Type':'application/json','X-EatTrio-Consent':route==='groq'?'groq-text':'text',...(route==='groq'?{'X-EatTrio-Fallback-Model':GROQ_MODELS.text}:{})},body:JSON.stringify({text,consent:true}),signal,redirect:'error',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});}catch(e){throw aiNetworkError(e,signal);}
 if(!r.ok)throw await aiResponseError(r,version===1&&route==='primary');
 const len=r.headers?.get('content-length');if(len&&Number(len)>(version===2?16000:8192))throw new AiRequestError('AI_PROVIDER_INVALID');
 let raw;try{raw=await r.text();}catch(e){throw aiNetworkError(e,signal);}if((version===2?new TextEncoder().encode(raw).length:raw.length)>(version===2?16000:8192))throw new AiRequestError('AI_PROVIDER_INVALID');
 let value;try{value=JSON.parse(raw);}catch{throw new AiRequestError('AI_PROVIDER_INVALID');}if(!(version===2?validIngredientEstimate(value):validPhotoEstimate(value)))throw new AiRequestError('AI_PROVIDER_INVALID');
 return value;
}

// Legacy exports keep original aggregate response/consent contract exactly.
export const analyzePhoto=options=>analyzePhotoVersion(1,options);
export const analyzeText=options=>analyzeTextVersion(1,options);
// Explicit v2 only; neither helper retries, automatically falls back or invents ingredients.
export const analyzePhotoIngredients=options=>analyzePhotoVersion(2,options);
export const analyzeTextIngredients=options=>analyzeTextVersion(2,options);
