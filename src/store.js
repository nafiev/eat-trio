import {EMPTY_TARGETS,STARTER_TARGETS,validateTargets,mergeTargets} from './targets.js';
import {inspectImage} from './capture.js';
import {EMPTY_ADAPTIVE,validateAdaptive,validateProfile,validateOverride,hasAdaptive,mergeAdaptive,savedManualFor} from './adaptive.js';
import {saveExpenditure} from './journal.js';
// EatTrio: versioned local snapshots, all durable edits in one IndexedDB transaction.
const VERSION=1;
const TABLES=['meals','drafts','favorites','expenditures','days','assets','receipts'];
const MIB=1024*1024;
const MAX_ASSET=1.5*MIB, MAX_ASSETS=25*MIB, MAX_BACKUP=36*MIB;
const CAPS={meals:5000,drafts:250,favorites:500,expenditures:5000,days:5000,assets:500,receipts:10000};
const empty=()=>({version:VERSION,...Object.fromEntries(TABLES.map(k=>[k,[]]))});
const fail=code=>{throw Error(code)};
const check=(yes,code)=>{if(!yes)fail(code)};
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&(Object.getPrototypeOf(x)===Object.prototype||Object.getPrototypeOf(x)===null);
const exact=(x,keys)=>object(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const finite=(x,min,max)=>typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max;
const text=(x,max=2000)=>typeof x==='string'&&x.length<=max&&!/\u0000/.test(x);
const id=x=>text(x,128)&&x.trim()===x&&!!x&&/^[A-Za-z0-9_.:-]+$/.test(x);
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&!Number.isNaN(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const time=x=>typeof x==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(x);
const timestamp=x=>typeof x==='string'&&x.length<=35&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(x)&&date(x.slice(0,10))&&time(x.slice(11,19))&&Number.isFinite(Date.parse(x));
const integer=(x,min=1)=>Number.isSafeInteger(x)&&x>=min;
const modes=['photo','text','voice','repeat','favorite','recent','manual','edit'];
const provenance=['manual','label','estimate','edited','unknown'];
const nutrients=['kcal','protein','fiber'];
const template=['id','name','note','mode','assetId','portion','base','provenance','createdAt','updatedAt'];
const mealkeys=[...template,'date','time','revision'];
const draftkeys=[...mealkeys,'targetId','targetRevision','generation'];

function templateFields(x,allowEmpty=false){
  check(id(x.id)&&text(x.name,240)&&(allowEmpty||x.name.trim().length>0)&&text(x.note,2000)&&modes.includes(x.mode),'INVALID_TEMPLATE');
  check(x.assetId===null||id(x.assetId),'INVALID_ASSET_REFERENCE');
  check(exact(x.portion,['amount','unit','baseAmount'])&&finite(x.portion.amount,Number.MIN_VALUE,100000)&&finite(x.portion.baseAmount,Number.MIN_VALUE,100000)&&['serving','g'].includes(x.portion.unit),'INVALID_PORTION');
  check(exact(x.base,nutrients)&&exact(x.provenance,nutrients),'INVALID_NUTRIENTS');
  for(const k of nutrients){
    const max=k==='kcal'?100000:10000;
    check((x.base[k]===null||finite(x.base[k],0,max))&&provenance.includes(x.provenance[k])&&((x.base[k]===null)===(x.provenance[k]==='unknown')),'INVALID_NUTRIENTS');
    if(x.base[k]!==null)check(finite(x.base[k]*x.portion.amount/x.portion.baseAmount,0,max),'INVALID_EFFECTIVE_NUTRIENT');
  }
  check(timestamp(x.createdAt)&&timestamp(x.updatedAt),'INVALID_TIMESTAMP');
  return {id:x.id,name:x.name,note:x.note,mode:x.mode,assetId:x.assetId,portion:{amount:x.portion.amount,unit:x.portion.unit,baseAmount:x.portion.baseAmount},
    base:Object.fromEntries(nutrients.map(k=>[k,x.base[k]])),provenance:Object.fromEntries(nutrients.map(k=>[k,x.provenance[k]])),createdAt:x.createdAt,updatedAt:x.updatedAt};
}
function validateTemplate(x,kind){
  check(exact(x,kind==='meal'?mealkeys:kind==='draft'?draftkeys:template),'INVALID_FIELDS');
  const out=templateFields(x,kind==='draft');
  if(kind==='favorite')return out;
  check(date(x.date)&&time(x.time)&&integer(x.revision),'INVALID_MEAL_DATE_OR_REVISION');
  Object.assign(out,{date:x.date,time:x.time,revision:x.revision});
  if(kind==='draft'){
    check((x.targetId===null&&x.targetRevision===null)||(id(x.targetId)&&integer(x.targetRevision)),'INVALID_DRAFT_TARGET');
    check(integer(x.generation,0),'INVALID_GENERATION');
    Object.assign(out,{targetId:x.targetId,targetRevision:x.targetRevision,generation:x.generation});
  }
  return out;
}
function decodeAsset(x){
  check(exact(x,['id','mime','data','createdAt'])&&id(x.id)&&timestamp(x.createdAt)&&['image/jpeg','image/png','image/webp'].includes(x.mime),'INVALID_ASSET');
  check(typeof x.data==='string'&&x.data.length>0&&x.data.length<=Math.ceil(MAX_ASSET/3)*4&&x.data.length%4===0&&/^[A-Za-z0-9+/]+={0,2}$/.test(x.data),'INVALID_ASSET_ENCODING');
  const size=x.data.length/4*3-(x.data.endsWith('==')?2:x.data.endsWith('=')?1:0);
  check(size<=MAX_ASSET,'ASSET_TOO_LARGE');
  // Compressed bytes are already bounded. Check file signature AND dimensions before any DOM decode.
  const raw=atob(x.data),bytes=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
  let image;try{image=inspectImage(bytes,x.mime);}catch{fail('INVALID_ASSET_IMAGE');}
  check(image.width<=1280&&image.height<=1280,'INVALID_ASSET_DIMENSIONS');
  return {value:{id:x.id,mime:x.mime,data:x.data,createdAt:x.createdAt},size};
}
function validated(raw){
  check(exact(raw,['version',...TABLES])&&raw.version===VERSION,'UNSUPPORTED_BACKUP_SCHEMA');
  const out=empty();
  for(const k of TABLES)check(Array.isArray(raw[k])&&raw[k].length<=CAPS[k],'INVALID_TABLE_OR_COUNT');
  let total=0;
  for(const k of TABLES){
    const ids=new Set(),dates=new Set();
    for(const x of raw[k]){
      check(object(x)&&id(x.id)&&!ids.has(x.id),'DUPLICATE_OR_INVALID_ID');ids.add(x.id);
      let v;
      switch(k){
        case 'meals':v=validateTemplate(x,'meal');break;
        case 'drafts':v=validateTemplate(x,'draft');break;
        case 'favorites':v=validateTemplate(x,'favorite');break;
        case 'assets':{const a=decodeAsset(x);v=a.value;total+=a.size;check(total<=MAX_ASSETS,'ASSET_TOTAL_TOO_LARGE');break;}
        case 'expenditures':
          check(exact(x,['id','date','kcal','type','coverage','source','updatedAt','revision'])&&date(x.date)&&finite(x.kcal,0,100000)&&['total','active'].includes(x.type)&&['so-far','whole-day'].includes(x.coverage)&&x.source==='manual'&&timestamp(x.updatedAt)&&integer(x.revision),'INVALID_EXPENDITURE');
          v={id:x.id,date:x.date,kcal:x.kcal,type:x.type,coverage:x.coverage,source:x.source,updatedAt:x.updatedAt,revision:x.revision};break;
        case 'days':
          check(exact(x,['id','date','complete','intentionalZero','updatedAt','revision'])&&date(x.date)&&typeof x.complete==='boolean'&&typeof x.intentionalZero==='boolean'&&(!x.intentionalZero||x.complete)&&timestamp(x.updatedAt)&&integer(x.revision),'INVALID_DAY');
          v={id:x.id,date:x.date,complete:x.complete,intentionalZero:x.intentionalZero,updatedAt:x.updatedAt,revision:x.revision};break;
        case 'receipts':
          check(exact(x,['id','mealId','committedAt'])&&id(x.mealId)&&timestamp(x.committedAt),'INVALID_RECEIPT');
          v={id:x.id,mealId:x.mealId,committedAt:x.committedAt};break;
      }
      if(k==='expenditures'||k==='days'){check(!dates.has(v.date),'DUPLICATE_DAY_KEY');dates.add(v.date);}
      out[k].push(v);
    }
  }
  const assets=new Set(out.assets.map(a=>a.id));
  for(const k of ['meals','drafts','favorites'])for(const x of out[k])check(x.assetId===null||assets.has(x.assetId),'MISSING_ASSET');
  const consumed=new Set(out.receipts.map(r=>r.id)), mealIds=new Set(out.meals.map(m=>m.id));
  for(const d of out.drafts){check(!consumed.has(d.id),'DRAFT_ALREADY_COMMITTED');check(d.targetId===null||mealIds.has(d.targetId),'MISSING_EDIT_TARGET');}
  for(const d of out.days)if(d.intentionalZero)check(!out.meals.some(m=>m.date===d.date),'INVALID_INTENTIONAL_ZERO');
  return out;
}
function textSize(s){return new TextEncoder().encode(s).byteLength;}
export function exportBackup(state){
  const data=validated(state),counts=Object.fromEntries(TABLES.map(k=>[k,data[k].length]));
  const result=JSON.stringify({format:'EatTrio',schemaVersion:VERSION,exportedAt:new Date().toISOString(),counts,data});
  check(textSize(result)<=MAX_BACKUP,'BACKUP_TOO_LARGE');return result;
}
export function parseBackup(text){
  check(typeof text==='string'&&text.length<=MAX_BACKUP&&textSize(text)<=MAX_BACKUP,'BACKUP_TOO_LARGE');
  let raw;try{raw=JSON.parse(text);}catch{fail('INVALID_BACKUP_JSON');}
  // Allow the exact early v1 internal snapshot format; all new exports carry a verifiable envelope.
  if(raw?.version===VERSION)return validated(raw);
  check(exact(raw,['format','schemaVersion','exportedAt','counts','data'])&&raw.format==='EatTrio'&&raw.schemaVersion===VERSION&&timestamp(raw.exportedAt)&&exact(raw.counts,TABLES),'INVALID_BACKUP_ENVELOPE');
  const data=validated(raw.data);
  for(const k of TABLES)check(raw.counts[k]===data[k].length,'INVALID_BACKUP_COUNTS');
  return data;
}
export function exportBackupBundle(state,targets,configured,adaptiveEnergy=EMPTY_ADAPTIVE()){
 const settings=validateTargets(targets),adaptive=validateAdaptive(adaptiveEnergy);
 if(hasAdaptive(adaptive)){const base=JSON.parse(exportBackup(state));base.schemaVersion=3;base.targets=configured===false?null:settings;base.adaptiveEnergy=adaptive;const result=JSON.stringify(base);check(textSize(result)<=MAX_BACKUP,'BACKUP_TOO_LARGE');return result;}
 // With a known absent key, export v1 (no settings) rather than freeze examples.
 // Explicit all-null settings use existing v2 so a portable opt-out survives.
 // Two-argument callers retain legacy behavior because their setting origin is unknown.
 if(configured===false||configured===undefined&&Object.values(settings).every(v=>v===null))return exportBackup(state);
 const base=JSON.parse(exportBackup(state));base.schemaVersion=2;base.targets=settings;
 const result=JSON.stringify(base);check(textSize(result)<=MAX_BACKUP,'BACKUP_TOO_LARGE');return result;
}
export function parseBackupBundle(text){
 check(typeof text==='string'&&text.length<=MAX_BACKUP&&textSize(text)<=MAX_BACKUP,'BACKUP_TOO_LARGE');
 let raw;try{raw=JSON.parse(text);}catch{fail('INVALID_BACKUP_JSON');}
 if(raw?.schemaVersion===3){check(exact(raw,['format','schemaVersion','exportedAt','counts','data','targets','adaptiveEnergy']),'INVALID_BACKUP_ENVELOPE');const adaptiveEnergy=validateAdaptive(raw.adaptiveEnergy),targets=raw.targets===null?null:validateTargets(raw.targets);delete raw.adaptiveEnergy;delete raw.targets;raw.schemaVersion=1;return {state:parseBackup(JSON.stringify(raw)),targets,adaptiveEnergy};}
 if(raw?.schemaVersion!==2)return {state:parseBackup(text),targets:null};
 check(exact(raw,['format','schemaVersion','exportedAt','counts','data','targets']),'INVALID_BACKUP_ENVELOPE');
 const settings=validateTargets(raw.targets);delete raw.targets;raw.schemaVersion=1;
 return {state:parseBackup(JSON.stringify(raw)),targets:settings};
}
export function previewRestoreBundle(current,incoming){
 const plan=previewRestore(current.state,incoming.state);
 // A fresh profile's displayed examples are not saved user settings. An explicit
 // v2 backup may replace those examples (including cleared/null values) without
 // manufacturing a conflict. Existing saved settings retain additive semantics.
 const adoptsBackupSettings=current.targetsConfigured===false&&incoming.targets!==null;
 const targetPlan=mergeTargets(adoptsBackupSettings?EMPTY_TARGETS():current.targets,incoming.targets);
 const adaptive=mergeAdaptive(current.adaptiveEnergy??EMPTY_ADAPTIVE(),incoming.adaptiveEnergy);
 // A restored override cannot silently replace a conflicting legacy manual active record.
 for(const [diary,own,overrides] of [[current.state,current.adaptiveEnergy?.activeOverrides??[],incoming.adaptiveEnergy?.activeOverrides??[]],[incoming.state,incoming.adaptiveEnergy?.activeOverrides??[],current.adaptiveEnergy?.activeOverrides??[]]])for(const v of overrides){const old=diary.expenditures.find(e=>e.date===v.date&&e.type==='active');if(old&&!own.some(e=>e.date===v.date)&&(old.kcal!==v.kcal||old.coverage!==v.coverage))adaptive.conflicts++;}
 return {...plan,conflicts:plan.conflicts+targetPlan.conflicts+adaptive.conflicts,targets:{...targetPlan,adoptsBackupSettings},adaptiveEnergy:adaptive};
}
export function previewRestore(current,incoming){
  const merged=validated(current), source=validated(incoming);
  let added=0,duplicates=0,conflicts=0;
  for(const k of TABLES){
    const byId=new Map(merged[k].map(x=>[x.id,x]));
    const byDate=new Map((k==='days'||k==='expenditures'?merged[k]:[]).map(x=>[x.date,x]));
    for(const item of source[k]){
      const existing=byId.get(item.id);
      if(existing){
        if(JSON.stringify(existing)===JSON.stringify(item))duplicates++;
        else conflicts++;
      }else if(byDate.has(item.date))conflicts++;
      else{merged[k].push(item);byId.set(item.id,item);if(k==='days'||k==='expenditures')byDate.set(item.date,item);added++;}
    }
  }
  if(!conflicts){
    // An additive restore must not silently assert an old full-day confirmation about new food.
    const existingMealIds=new Set(current.meals.map(m=>m.id)),incomingMealIds=new Set(source.meals.map(m=>m.id));
    const changedExistingComplete=source.meals.some(m=>!existingMealIds.has(m.id)&&current.days.some(d=>d.date===m.date&&d.complete));
    const changedIncomingComplete=source.days.some(d=>d.complete&&current.meals.some(m=>m.date===d.date&&!incomingMealIds.has(m.id)));
    if(changedExistingComplete||changedIncomingComplete)conflicts++;
    else try{validated(merged);}catch{conflicts++;}
  }
  return conflicts?{added,duplicates,conflicts}:{added,duplicates,conflicts,merged};
}
export async function openStore(name='eattrio-v1'){
  check(typeof indexedDB!=='undefined','INDEXEDDB_UNAVAILABLE');
  const db=await new Promise((resolve,reject)=>{
    const req=indexedDB.open(name,1);
    req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('state'))req.result.createObjectStore('state');};
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error||Error('STORE_OPEN_FAILED'));
    req.onblocked=()=>reject(Error('STORE_OPEN_BLOCKED'));
  });
  db.onversionchange=()=>db.close();
  function run(mode,mutator){
    return new Promise((resolve,reject)=>{
      let tx;try{tx=db.transaction('state',mode);}catch(err){reject(err);return;}
      let result,error;
      tx.oncomplete=()=>resolve(result);
      tx.onabort=()=>reject(error||tx.error||Error('STORE_TRANSACTION_ABORTED'));
      tx.onerror=()=>{ /* Abort is the authoritative outcome. */ };
      const os=tx.objectStore('state'), req=os.get('root');
      req.onsuccess=()=>{
        try{
          const current=req.result===undefined?empty():validated(req.result);
          if(mode==='readonly'){result=current;return;}
          const maybe=mutator(current);
          check(!(maybe&&typeof maybe.then==='function'),'ASYNC_MUTATOR_NOT_ALLOWED');
          result=validated(current);
          os.put(result,'root');
        }catch(err){error=err;tx.abort();}
      };
    });
  }
  function runBundle(mode,mutator){
    return new Promise((resolve,reject)=>{
      let tx;try{tx=db.transaction('state',mode);}catch(error){reject(error);return;}
      const os=tx.objectStore('state'),root=os.get('root'),settings=os.get('targets'),adaptive=os.get('adaptiveEnergy');let result,error;
      tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(error||tx.error||Error('STORE_TRANSACTION_ABORTED'));
      adaptive.onsuccess=()=>{try{
        const current={state:root.result===undefined?empty():validated(root.result),targets:settings.result===undefined?STARTER_TARGETS():validateTargets(settings.result),targetsConfigured:settings.result!==undefined,adaptiveEnergy:adaptive.result===undefined?EMPTY_ADAPTIVE():validateAdaptive(adaptive.result)};
        if(mode==='readonly'){result=current;return;}
        const next=mutator(current);result={state:validated(next.state),targets:validateTargets(next.targets),targetsConfigured:next.targetsConfigured===true,adaptiveEnergy:validateAdaptive(next.adaptiveEnergy??current.adaptiveEnergy)};
        // Separate key: old open tabs write only root and cannot erase targets.
        // Missing key remains missing on v1 restore; starter defaults are implicit.
        os.put(result.state,'root');if(result.targetsConfigured)os.put(result.targets,'targets');os.put(result.adaptiveEnergy,'adaptiveEnergy');
      }catch(e){error=e;tx.abort();}};
    });
  }
  const update=mutator=>{check(typeof mutator==='function','INVALID_MUTATOR');return run('readwrite',mutator);};
  return {
    read:()=>run('readonly'), update, close:()=>db.close(),
    readBundle:()=>runBundle('readonly'),
    updateTargets:(targets,expected)=>runBundle('readwrite',current=>{check(JSON.stringify(current.targets)===JSON.stringify(validateTargets(expected)),'TARGETS_CHANGED');return {...current,targets:validateTargets(targets),targetsConfigured:true};}),
    updateProfile:(profile,expected)=>runBundle('readwrite',current=>{check(JSON.stringify(current.adaptiveEnergy.profile)===JSON.stringify(validateProfile(expected)),'ADAPTIVE_CHANGED');return {...current,adaptiveEnergy:{...current.adaptiveEnergy,profile:validateProfile(profile)}};}),
    updateManualEnergy:(params,expectedOverride)=>runBundle('readwrite',current=>{
      const {date,kcal,type,coverage,now,expected}=params,old=current.state.expenditures.find(e=>e.date===date),a=current.adaptiveEnergy;
      const prev=a.activeOverrides.find(e=>e.date===date)??null;
      check(JSON.stringify(prev)===JSON.stringify(expectedOverride),'ADAPTIVE_CHANGED');
      check((old?.id??null)===(expected?.id??null)&&(old?.revision??null)===(expected?.revision??null),'ADAPTIVE_CHANGED');
      if(type==='active'){
       const value=validateOverride({date,kcal,coverage,updatedAt:now,mode:'manual'});
       a.activeOverrides=a.activeOverrides.filter(e=>e.date!==date);a.activeOverrides.push(value);
      }else{
       if(old?.type==='active'&&!prev)a.activeOverrides.push(validateOverride({date,kcal:old.kcal,coverage:old.coverage,updatedAt:new Date(old.updatedAt).toISOString(),mode:'manual'}));
       saveExpenditure(current.state,params);
      }
      return current;
    }),
    setActiveMode:(date,mode,expectedOverride,expectedLegacy)=>runBundle('readwrite',current=>{
      const a=current.adaptiveEnergy,prev=a.activeOverrides.find(e=>e.date===date)??null,legacy=current.state.expenditures.find(e=>e.date===date&&e.type==='active')??null;
      check(JSON.stringify(prev)===JSON.stringify(expectedOverride)&&(legacy?.id??null)===(expectedLegacy?.id??null)&&(legacy?.revision??null)===(expectedLegacy?.revision??null),'ADAPTIVE_CHANGED');
      const saved=savedManualFor(current.state,a,date);check(saved&&['manual','auto'].includes(mode),'INVALID_ADAPTIVE_ENERGY');
      a.activeOverrides=a.activeOverrides.filter(e=>e.date!==date);a.activeOverrides.push(validateOverride({date,kcal:saved.kcal,coverage:saved.coverage,updatedAt:new Date(saved.updatedAt).toISOString(),mode}));
      return current;
    }),
    restoreBundle:incoming=>runBundle('readwrite',current=>{const plan=previewRestoreBundle(current,incoming);check(!plan.conflicts,'BACKUP_CONFLICT');return {state:plan.merged,targets:plan.targets.merged,targetsConfigured:current.targetsConfigured||incoming.targets!==null,adaptiveEnergy:plan.adaptiveEnergy.merged};}),
    restore:incoming=>{const source=validated(incoming);return update(current=>{const plan=previewRestore(current,source);check(!plan.conflicts,'BACKUP_CONFLICT');for(const k of TABLES)current[k]=plan.merged[k];});}
  };
}
