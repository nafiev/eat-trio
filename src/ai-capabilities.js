// A static SPA fallback must never be mistaken for a configured private gateway.
export async function configured(feature,fetcher=globalThis.fetch,signal,expectedVoiceProvider){
 if(!['voice','photo','text'].includes(feature))return false;
 try{
  const r=await fetcher('/api/capabilities',{method:'GET',cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal});
  if(!r.ok||!r.headers?.get('content-type')?.toLowerCase().includes('application/json'))return false;
  const len=r.headers.get('content-length');if(len&&Number(len)>2048)return false;
  const raw=await r.text();if(raw.length>2048)return false;
  const x=JSON.parse(raw);return !!x&&typeof x==='object'&&!Array.isArray(x)&&Object.hasOwn(x,feature+'Configured')&&x[feature+'Configured']===true&&(!expectedVoiceProvider||feature==='voice'&&x.voiceProvider===expectedVoiceProvider);
 }catch{return false;}
}
