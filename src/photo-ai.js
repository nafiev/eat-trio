import {configured} from './ai-capabilities.js';
// One explicit request per consent; only the selected normalized JPEG and its note.
export function validPhotoEstimate(x){
 const keys=['name','kcal','protein','fiber','portionLabel','uncertainty'];
 return !!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k))&&typeof x.name==='string'&&x.name.trim().length>0&&x.name.length<=120&&typeof x.portionLabel==='string'&&x.portionLabel.trim().length>0&&x.portionLabel.length<=180&&typeof x.uncertainty==='string'&&x.uncertainty.trim().length>0&&x.uncertainty.length<=600&&['kcal','protein','fiber'].some(k=>x[k]!==null)&&['kcal','protein','fiber'].every(k=>x[k]===null||typeof x[k]==='number'&&Number.isFinite(x[k])&&x[k]>=0&&x[k]<=(k==='kcal'?10000:1000));
}
export async function analyzePhoto({asset,note,consent,signal,fetcher=globalThis.fetch}){
 if(consent!==true||asset?.mime!=='image/jpeg'||typeof asset.data!=='string'||asset.data.length>Math.ceil(1.5*1024*1024/3)*4||!/^\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(asset.data)||typeof note!=='string'||note.length>1200)throw Error('Photo or consent invalid');
 if(!await configured('photo',fetcher,signal)||signal?.aborted)throw Error('Photo estimation not configured');
 const r=await fetcher('/api/analyze-photo',{method:'POST',headers:{'Content-Type':'application/json','X-EatTrio-Consent':'photo'},body:JSON.stringify({image:'data:image/jpeg;base64,'+asset.data,note,consent:true}),signal,redirect:'error',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});
 if(!r.ok)throw Error('Photo estimation unavailable');
 const len=r.headers?.get('content-length');if(len&&Number(len)>8192)throw Error('Estimate invalid');
 const raw=await r.text();if(raw.length>8192)throw Error('Estimate invalid');
 const value=JSON.parse(raw);if(!validPhotoEstimate(value))throw Error('Estimate invalid');
 return value;
}

// Free-form quantity description; a meal name and nutrition fields are not prerequisites.
export async function analyzeText({text,consent,signal,fetcher=globalThis.fetch}){
 if(consent!==true||typeof text!=='string'||!text.trim()||text.length>2000)throw Error('Description or consent invalid');
 if(!await configured('text',fetcher,signal)||signal?.aborted)throw Error('Nutrition estimation not configured');
 const r=await fetcher('/api/analyze-text',{method:'POST',headers:{'Content-Type':'application/json','X-EatTrio-Consent':'text'},body:JSON.stringify({text,consent:true}),signal,redirect:'error',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});
 if(!r.ok)throw Error('Nutrition estimation unavailable');
 const len=r.headers?.get('content-length');if(len&&Number(len)>8192)throw Error('Estimate invalid');
 const raw=await r.text();if(raw.length>8192)throw Error('Estimate invalid');
 const value=JSON.parse(raw);if(!validPhotoEstimate(value))throw Error('Estimate invalid');
 return value;
}
