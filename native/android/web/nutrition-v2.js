// Android-only nutrition: reference values are immutable, weights are editable.
export const NUTRIENTS=['kcal','protein','fiber','fat','carbs'];
const trio=NUTRIENTS.slice(0,3),max=k=>k==='kcal'?100000:10000;
const fail=()=>{throw Error('Invalid nutrition or weight.');};
const num=(v,m=100000)=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=m;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const vals=(v,limit)=>exact(v,NUTRIENTS)&&NUTRIENTS.every(k=>v[k]===null||num(v[k],limit(k)));
const map=f=>Object.fromEntries(NUTRIENTS.map(k=>[k,f(k)]));
const nameOk=v=>typeof v==='string'&&v.trim()&&v.length<=240;
const clone=v=>structuredClone(v);
export function validateNutrition(n){
 if(!exact(n,['ingredients','uncertainty'])||!Array.isArray(n.ingredients)||!n.ingredients.length||n.ingredients.length>30||!(n.uncertainty===null||typeof n.uncertainty==='string'&&n.uncertainty.length<=2000))fail();
 for(const i of n.ingredients){
  if(!exact(i,['name','grams','per100g','referenceTotals','referenceGrams','weightSource','source'])||!nameOk(i.name)||!(i.grams===null||num(i.grams))||!['estimated','user','unknown'].includes(i.weightSource)||((i.grams===null)!==(i.weightSource==='unknown')))fail();
  if(i.source==='estimate'){
   if(!vals(i.per100g,k=>k==='kcal'?1000:100)||i.referenceTotals!==null||i.referenceGrams!==null)fail();
  }else if(['legacy','label'].includes(i.source)){
   if(n.ingredients.length!==1||i.per100g!==null||!vals(i.referenceTotals,max)||!(i.referenceGrams===null||num(i.referenceGrams)&&i.referenceGrams>0)||((i.referenceGrams===null)!==(i.grams===null)))fail();
  }else fail();
 }
 if(n.ingredients.reduce((s,i)=>s+(i.grams??0),0)>100000)fail();
 const v=compute(n);for(const k of NUTRIENTS)if(v.totals[k]!==null&&!num(v.totals[k],max(k)))fail();
 return n;
}
export function estimateNutrition(e){
 if(!e||!Array.isArray(e.ingredients)||!nameOk(e.name))fail();
 return validateNutrition({ingredients:e.ingredients.map(i=>({name:i.name,grams:i.grams,per100g:clone(i.per100g),referenceTotals:null,referenceGrams:null,weightSource:i.grams===null?'unknown':'estimated',source:'estimate'})),uncertainty:e.uncertainty??null});
}
export function labelNutrition({grams,totals}){
 if(!(grams===null||num(grams)&&grams>0)||!vals(totals,max))fail();
 return validateNutrition({ingredients:[{name:'Whole meal',grams,per100g:null,referenceTotals:clone(totals),referenceGrams:grams,weightSource:grams===null?'unknown':'user',source:'label'}],uncertainty:null});
}
export function legacyNutrition(e){
 const grams=e.portion?.unit==='g'?e.portion.amount:null,r=e.portion.amount/e.portion.baseAmount;
 const totals=map(k=>trio.includes(k)&&e.base[k]!==null?e.base[k]*r:null);
 const n=labelNutrition({grams,totals});n.ingredients[0].source='legacy';return n;
}
const value=(i,k)=>i.grams===0?0:i.source==='estimate'?(i.grams===null||i.per100g[k]===null?null:i.per100g[k]*i.grams/100):i.referenceTotals[k]===null?null:i.referenceGrams===null?i.referenceTotals[k]:i.referenceTotals[k]*i.grams/i.referenceGrams;
function compute(n){
 const ingredients=n.ingredients;
 const entries=Object.fromEntries(NUTRIENTS.map(k=>[k,ingredients.map(i=>value(i,k))]));
 const totals=map(k=>entries[k].some(x=>x!==null)?entries[k].reduce((s,x)=>s+(x??0),0):null);
 const partial=map(k=>entries[k].some(x=>x===null)&&totals[k]!==null);
 return {ingredients,grams:ingredients.some(i=>i.grams===null)?null:ingredients.reduce((s,i)=>s+i.grams,0),totals,partial};
}
export function nutritionView(e){return compute(e.nutrition?validateNutrition(e.nutrition):legacyNutrition(e));}
export function dayNutrition(state,date){
 const rows=(state.meals??[]).filter(m=>m.date===date).map(nutritionView);
 const totals=map(k=>rows.some(r=>r.totals[k]!==null)?rows.reduce((s,r)=>s+(r.totals[k]??0),0):null);
 return {totals,partial:map(k=>totals[k]!==null&&rows.some(r=>r.partial[k]||r.totals[k]===null)),count:rows.length};
}
function setWeight(i,g){
 if(!num(g))fail();
 if(i.source!=='estimate'&&i.referenceGrams===null){if(g===0)fail();i.referenceGrams=g;}
 i.grams=g;i.weightSource='user';
}
export function changeWeight(n,index,g){
 const result=clone(validateNutrition(n));
 if(index===null){
  if(!num(g))fail();
  if(result.ingredients.length===1)setWeight(result.ingredients[0],g);
  else{
   const old=compute(result).grams;if(old===null||old===0)fail();
   for(const i of result.ingredients)setWeight(i,i.grams*g/old);
  }
 }else{if(!Number.isInteger(index)||!result.ingredients[index])fail();setWeight(result.ingredients[index],g);}
 return validateNutrition(result);
}
// Compatibility projection: existing three totals use exact computed values; partial values
// are handled by the Android summary and never serve as complete-day claims.
export function projectNutrition(e,n){
 const v=compute(validateNutrition(n));e.nutrition=n;
 e.portion={unit:v.grams!==null&&v.grams>0?'g':'serving',amount:v.grams!==null&&v.grams>0?v.grams:1,baseAmount:v.grams!==null&&v.grams>0?v.grams:1};
 e.base=Object.fromEntries(trio.map(k=>[k,v.totals[k]]));
 e.provenance=Object.fromEntries(trio.map(k=>[k,v.totals[k]===null?'unknown':n.ingredients[0].source==='estimate'?'estimate':n.ingredients[0].source==='label'?'label':'edited']));
 return e;
}
export function patchNutrition(d,key,v){
 if(key==='nutrition.estimate'){
  if(d.targetId!==null||d.mode==='repeat'||d.nutrition)fail();
  projectNutrition(d,estimateNutrition(v));return;
 }
 if(key==='nutrition.label'){
  if(d.targetId!==null||d.mode==='repeat'||d.nutrition||trio.some(k=>d.base[k]!==null))fail();
  projectNutrition(d,labelNutrition(v));return;
 }
 const n=d.nutrition??legacyNutrition(d);
 if(key==='nutrition.grams')projectNutrition(d,changeWeight(n,null,v));
 else if(/^nutrition\.ingredient\.\d+$/.test(key))projectNutrition(d,changeWeight(n,Number(key.split('.')[2]),v));
 else fail();
}
export function assertNutritionProjection(e){
 if(!Object.hasOwn(e,'nutrition'))return;
 const expected=projectNutrition({},clone(validateNutrition(e.nutrition)));
 for(const k of ['base','portion','provenance'])if(!exact(e[k],Object.keys(expected[k]))||Object.keys(expected[k]).some(key=>e[k][key]!==expected[k][key]))fail();
}
