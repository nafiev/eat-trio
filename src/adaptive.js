// Optional local estimate. Never a measured expenditure or a prescription.
export const EMPTY_ADAPTIVE=()=>({profile:null,activeOverrides:[]});
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const number=(v,a,b)=>typeof v==='number'&&Number.isFinite(v)&&v>=a&&v<=b;
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&v>='1900-01-01'&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const timestamp=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/.test(v)&&date(v.slice(0,10))&&Number.isFinite(Date.parse(v));
const fail=()=>{throw Error('INVALID_ADAPTIVE_ENERGY');};
export function validateProfile(p){
 if(p===null)return null;
 if(!exact(p,['sex','age','weightKg','heightCm'])||!['male','female'].includes(p.sex)||!Number.isInteger(p.age)||!number(p.age,19,78)||!number(p.weightKg,20,500)||!number(p.heightCm,100,250))fail();
 const out={sex:p.sex,age:p.age,weightKg:p.weightKg,heightCm:p.heightCm};
 if(mifflin(out)<=0)fail();
 return out;
}
export function mifflin(p){return 10*p.weightKg+6.25*p.heightCm-5*p.age+(p.sex==='male'?5:-161);}
export function profileFromForm(f){
 const s=k=>String(f.get(k)??'').trim();
 if(!s('age')||!s('weightKg')||!s('heightCm'))fail();
 return validateProfile({sex:s('sex'),age:Number(s('age')),weightKg:Number(s('weightKg')),heightCm:Number(s('heightCm'))});
}
export function validateOverride(x){
 if(!exact(x,['date','kcal','coverage','updatedAt','mode'])||!date(x.date)||!number(x.kcal,0,100000)||!['so-far','whole-day'].includes(x.coverage)||!timestamp(x.updatedAt)||!['manual','auto'].includes(x.mode))fail();
 return {date:x.date,kcal:x.kcal,coverage:x.coverage,updatedAt:x.updatedAt,mode:x.mode};
}
export function validateAdaptive(x){
 if(!exact(x,['profile','activeOverrides'])||!Array.isArray(x.activeOverrides)||x.activeOverrides.length>5000)fail();
 const seen=new Set(),activeOverrides=x.activeOverrides.map(v=>{const q=validateOverride(v);if(seen.has(q.date))fail();seen.add(q.date);return q;}).sort((a,b)=>a.date.localeCompare(b.date));
 return {profile:validateProfile(x.profile),activeOverrides};
}
export function hasAdaptive(x){return x.profile!==null||x.activeOverrides.length>0;}
export function savedManualFor(state,adaptive,d){
 const explicit=adaptive?.activeOverrides?.find(r=>r.date===d);
 if(explicit)return {...explicit,source:'manual'};
 const legacy=state?.expenditures?.find(r=>r.date===d&&r.type==='active'&&r.source==='manual');
 return legacy?{date:d,kcal:legacy.kcal,coverage:legacy.coverage,updatedAt:legacy.updatedAt,mode:'manual',source:'manual'}:null;
}
export function overrideFor(state,adaptive,d){const saved=savedManualFor(state,adaptive,d);return saved?.mode==='manual'?saved:null;}
export function mergeAdaptive(current,incoming){
 const merged=validateAdaptive(current),src=incoming==null?null:validateAdaptive(incoming);let added=0,duplicates=0,conflicts=0;
 if(src){
  if(src.profile!==null){if(merged.profile===null){merged.profile=src.profile;added++;}else if(JSON.stringify(merged.profile)===JSON.stringify(src.profile))duplicates++;else conflicts++;}
  for(const x of src.activeOverrides){const old=merged.activeOverrides.find(r=>r.date===x.date);if(!old){merged.activeOverrides.push(x);added++;}else if(JSON.stringify(old)===JSON.stringify(x))duplicates++;else conflicts++;}
 }
 return {merged:validateAdaptive(merged),added,duplicates,conflicts};
}
const validZone=z=>{if(typeof z!=='string'||z.length>80)return false;try{new Intl.DateTimeFormat('en',{timeZone:z});return true;}catch{return false;}};
export function normalizeNativeActive(v,d){
 if(!exact(v,['date','zoneId','status','kcal','readAt','source'])||v.source!=='health-connect'||v.date!==d||!date(d)||!['ready','stale','unavailable','no-data','permission-denied','error','disabled'].includes(v.status))return null;
 if(v.status==='ready'){if(!validZone(v.zoneId)||!timestamp(v.readAt)||!number(v.kcal,0,100000))return null;}
 else if(v.kcal!==null||v.zoneId!==null&&!validZone(v.zoneId)||v.readAt!==null&&!timestamp(v.readAt))return null;
 return {date:v.date,zoneId:v.zoneId,status:v.status,kcal:v.kcal,readAt:v.readAt,source:v.source};
}
export function estimatedBudget({state,adaptive,targets,date:d,nativeActive,today,now=Date.now()}){
 const profile=adaptive?.profile??null,bmr=profile===null?null:mifflin(validateProfile(profile));
 const savedManual=savedManualFor(state,adaptive,d),manual=savedManual?.mode==='manual'?savedManual:null,native=normalizeNativeActive(nativeActive,d);
 const ready=native?.status==='ready'&&Date.parse(native.readAt)<=now&&now-Date.parse(native.readAt)<=15*60000;
 const effective=manual??(ready?{date:d,kcal:native.kcal,coverage:d===today?'so-far':'unknown',updatedAt:native.readAt,source:'health-connect'}:null);
 const active=effective?.kcal??null,estimated=bmr!==null&&active!==null;
 return {bmr,active,effective,manual:manual!==null,savedManual,autoStatus:native?.status==='ready'&&!ready?'stale':native?.status??'not-checked',estimated,budget:estimated?bmr+active:null,target:estimated?bmr+active:(targets?.kcal??null),reason:bmr===null?'no-profile':active===null?'active-unknown':'estimated'};
}
