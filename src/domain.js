// Pure diary arithmetic: no server, storage, or inference dependency.
// These generous bounds are technical safeguards, not nutrition targets.
const METRICS=['kcal','protein','fiber'];
const LIMITS={kcal:100000,protein:10000,fiber:10000};
const MAX_PORTION=100000;
const PROVENANCE=new Set(['manual','label','estimate','edited','unknown']);
const empty=()=>({kcal:0,protein:0,fiber:0});
const validNumber=(n,max)=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=max;
export function validDate(date){
  if(typeof date!=='string'||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date))return false;
  const [y,m,d]=date.split('-').map(Number);
  if(y<1900||m<1||m>12||d<1)return false;
  const leap=y%4===0&&(y%100!==0||y%400===0);
  return d<=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31][m-1];
}
const pad=n=>String(n).padStart(2,'0');
export function todayKey(now=new Date()){return String(now.getFullYear()).padStart(4,'0')+'-'+pad(now.getMonth()+1)+'-'+pad(now.getDate());}
export function timeNow(now=new Date()){return pad(now.getHours())+':'+pad(now.getMinutes());}
export const nowISO=()=>new Date().toISOString();
export function newId(){
  if(typeof globalThis.crypto?.randomUUID==='function')return globalThis.crypto.randomUUID();
  if(typeof globalThis.crypto?.getRandomValues!=='function')throw new Error('Secure random ID unavailable.');
  const b=globalThis.crypto.getRandomValues(new Uint8Array(16));b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;
  const s=Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
  return s.slice(0,8)+'-'+s.slice(8,12)+'-'+s.slice(12,16)+'-'+s.slice(16,20)+'-'+s.slice(20);
}
export function dateShift(date,days){
  if(!validDate(date)||!Number.isSafeInteger(days)||Math.abs(days)>3652059)throw new Error('Invalid calendar date or shift.');
  // UTC setters are used only as a timezone-free Gregorian calendar calculator;
  // input and output are local date labels, never time intervals/UTC diary dates.
  const [y,m,d]=date.split('-').map(Number);
  const dt=new Date(0);dt.setUTCFullYear(y,m-1,d);dt.setUTCDate(dt.getUTCDate()+days);
  const out=String(dt.getUTCFullYear()).padStart(4,'0')+'-'+pad(dt.getUTCMonth()+1)+'-'+pad(dt.getUTCDate());
  if(!validDate(out))throw new Error('Calendar shift out of range.');return out;
}
export function fmtDate(date){return validDate(date)?date.split('-').reverse().join('-'):'—';}
export function fmtNumber(n,digits=0){
  if(typeof n!=='number'||!Number.isFinite(n))return '—';
  if(!Number.isInteger(digits)||digits<0||digits>8)throw new Error('Invalid display precision.');
  return new Intl.NumberFormat('en-US',{maximumFractionDigits:digits,minimumFractionDigits:0}).format(Object.is(n,-0)?0:n);
}
export function fmtSigned(n,digits=0){
  if(typeof n!=='number'||!Number.isFinite(n))return '—';
  const magnitude=fmtNumber(Math.abs(n),digits);
  if(Number(magnitude.replaceAll(',',''))===0)return '0';
  return (n>0?'+':'−')+magnitude;
}
export function validatePortion(p){
  if(!p||typeof p!=='object'||!['serving','g'].includes(p.unit)||!validNumber(p.amount,MAX_PORTION)||p.amount<=0||!validNumber(p.baseAmount,MAX_PORTION)||p.baseAmount<=0)throw new Error('Enter a positive finite quantity and reference portion in servings or grams.');
  return true;
}
export function portionTotals(entry){
  validatePortion(entry?.portion);
  const ratio=entry.portion.amount/entry.portion.baseAmount;
  const out={};
  for(const key of METRICS){
    const raw=entry.base?.[key];
    if(raw===null){out[key]=null;continue;}
    if(!validNumber(raw,LIMITS[key]))throw new Error('Invalid '+key+' reference value.');
    const effective=raw*ratio;
    if(!validNumber(effective,LIMITS[key]))throw new Error('Portion gives an unusually large '+key+' value. Check quantity and reference.');
    out[key]=effective;
  }
  return out;
}
export function validateMeal(entry,today=todayKey()){
  const fail=message=>{throw new Error(message);};
  if(!entry||typeof entry!=='object'||typeof entry.id!=='string'||!entry.id.trim()||entry.id.length>128||!(/^[A-Za-z0-9_.:-]+$/.test(entry.id)))fail('Invalid meal ID.');
  if(!validDate(today)||!validDate(entry.date)||entry.date>today)fail('Choose a valid date, not in the future.');
  if(typeof entry.time!=='string'||!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(entry.time))fail('Choose a valid time.');
  if(typeof entry.name!=='string'||!entry.name.trim()||entry.name.length>240||typeof entry.note!=='string'||entry.note.length>2000)fail('Enter a meal name (at most 240 characters) and note (at most 2,000 characters).');
  if(!['photo','text','voice','repeat','favorite','recent','manual','edit'].includes(entry.mode))fail('Invalid capture mode.');
  if(entry.assetId!==null&&(typeof entry.assetId!=='string'||!entry.assetId.trim()||entry.assetId.length>128||!(/^[A-Za-z0-9_.:-]+$/.test(entry.assetId))))fail('Invalid asset reference.');
  if(!Number.isSafeInteger(entry.revision)||entry.revision<1)fail('Invalid meal revision.');
  for(const stamp of ['createdAt','updatedAt']){
    if(typeof entry[stamp]!=='string'||!Number.isFinite(Date.parse(entry[stamp])))fail('Invalid meal timestamp.');
  }
  if(Date.parse(entry.updatedAt)<Date.parse(entry.createdAt))fail('Update time precedes creation.');
  portionTotals(entry);
  for(const key of METRICS){
    const p=entry.provenance?.[key];
    if(!PROVENANCE.has(p)||(entry.base[key]===null)!==(p==='unknown'))fail('Invalid provenance for '+key+'. Mark missing values Unknown.');
  }
  return true;
}
const list=(state,key)=>Array.isArray(state?.[key])?state[key]:[];
function latestById(records){
  const map=new Map();
  for(const r of records){
    if(!r||typeof r!=='object'||typeof r.id!=='string'||!r.id||!Number.isSafeInteger(r.revision)||r.revision<1)continue;
    const old=map.get(r.id);
    if(!old||r.revision>old.revision||r.revision===old.revision&&String(r.updatedAt)>String(old.updatedAt))map.set(r.id,r);
  }
  return [...map.values()];
}
function latestDay(records,date){
  return latestById(records).filter(r=>r.date===date).sort((a,b)=>String(b.updatedAt||'').localeCompare(String(a.updatedAt||''))||b.revision-a.revision||a.id.localeCompare(b.id))[0]||null;
}
const validExp=r=>r&&r.source==='manual'&&validNumber(r.kcal,LIMITS.kcal)&&['total','active'].includes(r.type)&&['so-far','whole-day'].includes(r.coverage);
function details(state,date,today){
  if(!validDate(date)||!validDate(today))throw new Error('Invalid day.');
  const intake=empty(),unknown=empty(),comp=empty();
  const meals=date<=today?latestById(list(state,'meals')).filter(m=>m.date===date):[];
  for(const m of meals){
    let values;try{values=portionTotals(m);}catch{values={kcal:null,protein:null,fiber:null};}
    for(const k of METRICS){
      if(values[k]===null)unknown[k]++;
      else{ // Kahan summation preserves representable fractions without rounding stored values.
        const y=values[k]-comp[k],t=intake[k]+y;
        comp[k]=(t-intake[k])-y;intake[k]=t;
      }
    }
  }
  const record=date<=today?latestDay(list(state,'expenditures'),date):null;
  const expenditure=validExp(record)?record:null;
  const status=date<=today?latestDay(list(state,'days'),date):null;
  const ids=new Set(meals.map(m=>m.id));
  const allIds=new Set(latestById(list(state,'meals')).map(m=>m.id));
  const editing=list(state,'drafts').some(d=>{
    const target=d?.targetMealId??d?.mealId??d?.targetId;
    return typeof target==='string'&&(ids.has(target)||d.date===date&&allIds.has(target));
  });
  const intentionalZero=status?.intentionalZero===true&&unknown.kcal===0&&intake.kcal===0;
  const complete=Boolean((status?.complete===true||intentionalZero)&&!(status?.intentionalZero===true&&!intentionalZero)&&!editing&&(meals.length>0||intentionalZero));
  const known=(meals.length>0||intentionalZero)&&unknown.kcal===0;
  const comparable=expenditure?.type==='total'&&(date===today||date<today&&complete&&expenditure.coverage==='whole-day');
  const balance=known&&comparable&&date<=today?intake.kcal-expenditure.kcal:null;
  const eligible=date<today&&complete&&balance!==null&&expenditure.coverage==='whole-day';
  let reason=null;
  if(!eligible){
    if(date>=today)reason='Calendar day not completed';
    else if(editing)reason='Unresolved meal edit';
    else if(!meals.length&&!intentionalZero)reason='No meals or intentional zero';
    else if(unknown.kcal>0)reason='Unknown meal calories';
    else if(!complete)reason='Logging not marked complete';
    else if(!expenditure)reason='No expenditure recorded';
    else if(expenditure.type!=='total')reason='Active-only expenditure';
    else if(expenditure.coverage!=='whole-day')reason='Expenditure is not whole-day';
    else reason='Incomplete data';
  }
  return {summary:{intake,unknown,count:meals.length,expenditure,balance,complete,eligible},reason};
}
export function daySummary(state,date,referenceToday=todayKey()){return details(state,date,referenceToday).summary;}
export function rolling(state,date,n){
  if(!validDate(date)||!Number.isSafeInteger(n)||n<1||n>366)throw new Error('Invalid rolling period.');
  const today=todayKey(),days=[];let total=0,covered=0,comp=0;
  for(let i=1;i<=n;i++){
    let d;try{d=dateShift(date,-i);}catch{break;}const {summary,reason}=details(state,d,today);
    const eligible=d<date&&summary.eligible;const balance=eligible?summary.balance:null;
    days.push({date:d,eligible,balance,reason:eligible?null:reason});
    if(eligible){covered++;const y=balance-comp,t=total+y;comp=(t-total)-y;total=t;}
  }
  return {days,covered,total:covered?total:null,n};
}
const normalize=s=>String(s??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('en-US');
export function recentMeals(state,today=todayKey()){
  const seen=new Set(),out=[];
  const entries=latestById(list(state,'meals')).filter(m=>validDate(m.date)&&m.date<=today);
  entries.sort((a,b)=>(b.date+'T'+(b.time||'')).localeCompare(a.date+'T'+(a.time||''))||String(b.createdAt||'').localeCompare(String(a.createdAt||''))||a.id.localeCompare(b.id));
  for(const m of entries){
    const key=m.favoriteId?JSON.stringify(['favorite',m.favoriteId]):JSON.stringify([normalize(m.name),m.portion?.unit,m.portion?.baseAmount,...METRICS.map(k=>m.base?.[k]),...METRICS.map(k=>m.provenance?.[k])]);
    if(!seen.has(key)){seen.add(key);out.push(m);}
  }
  return out;
}
