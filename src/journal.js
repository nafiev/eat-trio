// Deterministic journal mutations. Caller runs each within an atomic store transaction.
const metrics=['kcal','protein','fiber'];
const copy=x=>structuredClone(x);
const err=message=>{throw new Error(message);};
export const emptyState=()=>({version:1,meals:[],drafts:[],favorites:[],expenditures:[],days:[],assets:[],receipts:[]});
const emptyBase=()=>({kcal:null,protein:null,fiber:null});
const emptyProvenance=()=>({kcal:'unknown',protein:'unknown',fiber:'unknown'});
function template(e){return {name:e.name,note:e.note,mode:e.mode,assetId:e.assetId,portion:copy(e.portion),base:copy(e.base),provenance:copy(e.provenance)};}
export function makeDraft({id,date,time,mode,now,target=null}){
  if(target)return {id,date:target.date,time:target.time,...template(target),mode:'edit',revision:1,createdAt:now,updatedAt:now,targetId:target.id,targetRevision:target.revision,generation:0};
  return {id,date,time,name:'',note:'',mode,assetId:null,portion:{amount:1,unit:'serving',baseAmount:1},base:emptyBase(),provenance:emptyProvenance(),revision:1,createdAt:now,updatedAt:now,targetId:null,targetRevision:null,generation:0};
}
export function repeatAsDraft(source,{id,date,time,now}){
  return {...makeDraft({id,date,time,mode:'repeat',now}),...template(source),mode:'repeat',assetId:null};
}
const draftFields=new Set(['name','note','date','time','portion.amount','portion.baseAmount','portion.unit',...metrics.flatMap(k=>['base.'+k,'provenance.'+k])]);
export function applyDraftPatch(state,id,revision,patch,now){
  const d=state.drafts.find(x=>x.id===id);
  if(!d||d.revision!==revision)err('Draft changed elsewhere. Reopen it before editing.');
  for(const [k,v] of Object.entries(patch)){
    if(!draftFields.has(k))err('Invalid draft field.');
    if(k.includes('.')){const [a,b]=k.split('.');d[a][b]=v;}
    else d[k]=v;
    if(k.startsWith('base.')){
      const metric=k.split('.')[1];
      if(v===null)d.provenance[metric]='unknown';
      else d.provenance[metric]=['estimate','edited'].includes(d.provenance[metric])?'edited':d.provenance[metric]==='unknown'?'manual':d.provenance[metric];
    }
  }
  for(const m of metrics){if(d.base[m]===null)d.provenance[m]='unknown';else if(d.provenance[m]==='unknown')d.provenance[m]='manual';}
  d.revision++;d.updatedAt=now;return d;
}
export function pruneAssets(state){
  const used=new Set([...state.meals,...state.drafts,...state.favorites].map(x=>x.assetId).filter(Boolean));
  state.assets=state.assets.filter(a=>used.has(a.id));
}
function invalidateDay(state,date,now){
  const d=state.days.find(x=>x.date===date);
  if(d?.complete){d.complete=false;d.intentionalZero=false;d.updatedAt=now;d.revision++;}
}
export function commitDraft(state,id,now,expectedRevision){
  const receipt=state.receipts.find(r=>r.id===id);
  if(receipt)return state.meals.find(m=>m.id===receipt.mealId)||null;
  const index=state.drafts.findIndex(d=>d.id===id);
  if(index<0)err('Draft no longer exists.');
  const d=state.drafts[index];
  if(expectedRevision!==undefined&&d.revision!==expectedRevision)err('Draft changed elsewhere. Reopen it before saving.');
  if(!d.name.trim())err('Enter a meal name before saving.');
  const target=d.targetId===null?null:state.meals.find(m=>m.id===d.targetId);
  if(d.targetId!==null&&(!target||target.revision!==d.targetRevision))err('Meal changed elsewhere. Reopen it before saving.');
  const meal={id:target?.id||d.id,date:d.date,time:d.time,...template(d),name:d.name.trim(),mode:target?.mode||d.mode,revision:target?target.revision+1:1,createdAt:target?.createdAt||now,updatedAt:now};
  if(target){invalidateDay(state,target.date,now);state.meals[state.meals.indexOf(target)]=meal;}
  else {if(state.meals.some(m=>m.id===meal.id))err('Meal identity conflict. Reopen the diary.');state.meals.push(meal);}
  invalidateDay(state,meal.date,now);
  state.receipts.push({id:d.id,mealId:meal.id,committedAt:now});
  state.drafts.splice(index,1);pruneAssets(state);return meal;
}
export function removeMeal(state,id,now,expectedRevision){
  const m=state.meals.find(x=>x.id===id);if(expectedRevision!==undefined&&(!m||m.revision!==expectedRevision))err('Meal changed elsewhere. Reopen it before deleting.');if(!m)return null;
  state.meals=state.meals.filter(x=>x.id!==id);invalidateDay(state,m.date,now);pruneAssets(state);return m;
}
export const mealSignature=(state,date)=>JSON.stringify(state.meals.filter(m=>m.date===date).map(m=>[m.id,m.revision]).sort((a,b)=>a[0].localeCompare(b[0])));
export function markDay(state,date,complete,now,id,expected){
  const meals=state.meals.filter(m=>m.date===date);
  const seen=state.days.find(x=>x.date===date);
  if(expected&&((seen?.revision??null)!==expected.revision||mealSignature(state,date)!==expected.mealSignature))err('The day changed elsewhere. Reopen History before marking it complete.');
  if(complete&&meals.some(m=>m.base.kcal===null))err('Some logged calories are unknown. Complete those entries first.');
  const prev=state.days.find(x=>x.date===date);
  const item={id:prev?.id||id,date,complete,intentionalZero:complete&&meals.length===0,updatedAt:now,revision:(prev?.revision||0)+1};
  if(prev)state.days[state.days.indexOf(prev)]=item;else state.days.push(item);return item;
}
function assertExpense(prev,expected){if(expected!==undefined&&((expected===null)!=(prev===undefined)||expected!==null&&(!prev||prev.id!==expected.id||prev.revision!==expected.revision)))err('Expenditure changed elsewhere. Reopen the day before editing.');}
export function saveExpenditure(state,{id,date,kcal,type,coverage,now,expected}){
  if(!Number.isFinite(kcal)||kcal<0||kcal>100000||!['total','active'].includes(type)||!['so-far','whole-day'].includes(coverage))err('Enter a valid nonnegative energy value.');
  const prev=state.expenditures.find(x=>x.date===date);assertExpense(prev,expected);
  const value={id:prev?.id||id,date,kcal,type,coverage,source:'manual',updatedAt:now,revision:(prev?.revision||0)+1};
  if(prev)state.expenditures[state.expenditures.indexOf(prev)]=value;else state.expenditures.push(value);return value;
}
export function clearExpenditure(state,date,expected){assertExpense(state.expenditures.find(x=>x.date===date),expected);state.expenditures=state.expenditures.filter(x=>x.date!==date);}
export function toggleFavorite(state,mealId,now,expected){
  const fid='fav:'+mealId,existing=state.favorites.find(f=>f.id===fid||f.id===mealId);
  if(expected!==undefined&&Boolean(existing)!==expected)err('Favorite changed elsewhere. Reopen the list.');
  if(existing){state.favorites=state.favorites.filter(f=>f.id!==existing.id);pruneAssets(state);return false;}
  const m=state.meals.find(x=>x.id===mealId);if(!m)err('Meal no longer exists.');
  state.favorites.push({id:fid,...template(m),assetId:null,createdAt:now,updatedAt:now});return true;
}
