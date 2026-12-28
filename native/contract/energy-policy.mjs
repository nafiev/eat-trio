// Candidate policy contract only; NOT imported by Phase 1 PWA and performs no native/API calls.
export const LOCAL_ORIGIN='https://appassets.androidplatform.net';
const METHODS=new Set(['status','requestConsent','readSelectedDay']);
const STATUS=new Set(['ready','no-data','permission-denied','unavailable','history-restricted','no-window','error']);
const KEYS=['version','id','method','status','date','zoneId','windowStart','windowEnd','wholeDay','readAt','totalKcal','activeKcal','totalOriginCount','coverageProof','through'];
const validId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(x);
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const fail=message=>{throw new Error(message);};
function parse(raw,limit){if(typeof raw!=='string'||new TextEncoder().encode(raw).length>limit)fail('Invalid message size');try{return JSON.parse(raw)}catch{fail('Invalid message JSON')}}
function validDate(d){if(typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d)||d<'1900-01-01')return false;const date=new Date(d+'T00:00:00Z');return !Number.isNaN(date.getTime())&&date.toISOString().slice(0,10)===d;}
const instant=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/.test(x)&&validDate(x.slice(0,10))&&Number.isFinite(Date.parse(x));
const amount=x=>x===null||typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=100000;
const zoneValid=z=>{if(typeof z!=='string'||z.length>80)return false;try{new Intl.DateTimeFormat('en',{timeZone:z});return true}catch{return false}};
function localDate(ms,zone){const entries=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(ms);const p=Object.fromEntries(entries.map(a=>[a.type,a.value]));return p.year+'-'+p.month+'-'+p.day;}
function shift(d){const x=new Date(d+'T00:00:00Z');x.setUTCDate(x.getUTCDate()+1);return x.toISOString().slice(0,10);}
export function bridgeAvailable({origin,bridge}){return origin===LOCAL_ORIGIN&&typeof bridge?.postMessage==='function';}
export function parseBridgeRequest(raw,{origin,isMainFrame,today}){
 if(origin!==LOCAL_ORIGIN||isMainFrame!==true)fail('Untrusted bridge frame');
 const x=parse(raw,1024);const method=x?.method;
 if(x?.version!==1||!validId(x?.id)||!METHODS.has(method))fail('Unsupported bridge request');
 const keys=method==='readSelectedDay'?['version','id','method','date']:['version','id','method'];
 if(!exact(x,keys))fail('Unexpected bridge fields');
 if(method==='readSelectedDay'&&(!validDate(x.date)||!validDate(today)||x.date>today))fail('Invalid selected date');
 return x;
}
export function parseEnergyResult(raw,request){
 const x=parse(raw,4096);
 if(!exact(x,KEYS)||x.version!==1||x.method!=='readSelectedDay'||request?.method!==x.method||x.id!==request.id||!validId(x.id)||x.date!==request.date||!validDate(x.date))fail('Mismatched native response');
 if(!STATUS.has(x.status)||!zoneValid(x.zoneId)||!instant(x.readAt)||typeof x.wholeDay!=='boolean'||!amount(x.totalKcal)||!amount(x.activeKcal)||!Number.isInteger(x.totalOriginCount)||x.totalOriginCount<0||x.totalOriginCount>100||typeof x.coverageProof!=='boolean')fail('Invalid native energy response');
 if(x.status!=='ready'){
   if(x.totalKcal!==null||x.activeKcal!==null||x.coverageProof||x.totalOriginCount!==0||x.through!==null)fail('Unavailable response must not invent values');
   if(x.windowStart!==null||x.windowEnd!==null)fail('Unavailable response omits uncertain interval');
   return x;
 }
 if(x.totalKcal===null&&x.activeKcal===null)fail('Ready response requires at least one actual metric');
 if(!instant(x.windowStart)||!instant(x.windowEnd))fail('Invalid interval');
 const start=Date.parse(x.windowStart),end=Date.parse(x.windowEnd),read=Date.parse(x.readAt);
 if(start>=end||end>read||end-start>26*3600000||localDate(start,x.zoneId)!==x.date||localDate(end-1,x.zoneId)!==x.date)fail('Native interval does not match selected local date');
 if(x.wholeDay&&localDate(end,x.zoneId)!==shift(x.date))fail('Whole-day interval must end on next civil date');
 if(x.through!==null&&(!instant(x.through)||Date.parse(x.through)<start||Date.parse(x.through)>end))fail('Coverage endpoint invalid');
 if(x.totalKcal===null&&(x.totalOriginCount!==0||x.coverageProof||x.through!==null))fail('Active-only response cannot prove total coverage');
 if(x.totalKcal!==null&&x.totalOriginCount<1)fail('Total aggregate provenance unavailable');
 if(x.coverageProof&&(x.totalKcal===null||x.totalOriginCount!==1||x.through===null||Date.parse(x.through)!==end))fail('Unverified coverage cannot be marked complete');
 return x;
}
const identity=x=>x.date+'|'+x.zoneId;
const canonical=x=>JSON.stringify(KEYS.filter(k=>k!=='id').map(k=>x[k]));
export function applyReadResult(previous,result){
 const next=parseEnergyResult(JSON.stringify(result),{method:'readSelectedDay',id:result.id,date:result.date});
 // Retain the complete return object between refreshes so monotonic ordering includes failures.
 const prior=previous&&Object.hasOwn(previous,'snapshot')?previous:previous?{snapshot:previous,lastReadAt:previous.readAt,stale:false,latestStatus:previous.status}:null;
 const saved=prior?.snapshot||null;
 if(saved&&identity(saved)!==identity(next))fail('Use a different date/zone snapshot key');
 if(prior?.lastReadAt&&Date.parse(next.readAt)<Date.parse(prior.lastReadAt))return {...prior,changed:false};
 if(next.status!=='ready')return {snapshot:saved,changed:false,stale:!!saved,latestStatus:next.status,lastReadAt:next.readAt};
 if(prior?.stale&&Date.parse(next.readAt)===Date.parse(prior.lastReadAt))return {...prior,changed:false};
 if(saved&&Date.parse(next.readAt)===Date.parse(saved.readAt)){
  if(canonical(saved)!==canonical(next))fail('Conflicting snapshot at same observation instant');
  return {snapshot:saved,changed:false,stale:false,latestStatus:'ready',lastReadAt:next.readAt};
 }
 return {snapshot:next,changed:true,stale:false,latestStatus:'ready',lastReadAt:next.readAt};
}
/** No automatic override. Return manual fallback explicitly on any failure.
 * UI keeps prior source choice and explains why native is currently unavailable.
 */
export function chooseEffective({manual,snapshot,useNative,date,zoneId,permissionCurrent,now,snapshotStale=false}){
 const localManual=manual?.source==='manual'&&manual.date===date?manual:null;
 const fallback=reason=>({source:localManual?'manual':'unknown',record:localManual,reason});
 if(useNative!==true)return fallback('manual-priority');
 if(permissionCurrent!==true||snapshotStale)return fallback('native-permission-or-freshness-unverified');
 let x;try{x=parseEnergyResult(JSON.stringify(snapshot),{method:'readSelectedDay',id:snapshot?.id,date:snapshot?.date})}catch{return fallback('native-invalid-or-unavailable');}
 if(x.date!==date||x.zoneId!==zoneId||x.status!=='ready'||x.totalKcal===null||!x.coverageProof)return fallback('native-total-coverage-unverified');
 if(!instant(now)||Date.parse(now)<Date.parse(x.readAt))return fallback('native-clock-unverified');
 if(!x.wholeDay&&(localDate(Date.parse(now),zoneId)!==date||Date.parse(now)-Date.parse(x.readAt)>15*60000))return fallback('native-so-far-stale');
 return {source:'health-connect',record:{date,kcal:x.totalKcal,type:'total',coverage:x.wholeDay?'whole-day':'so-far',source:'health-connect',updatedAt:x.readAt,zoneId:x.zoneId,windowStart:x.windowStart,windowEnd:x.windowEnd},reason:'explicit-native-selection'};
}
