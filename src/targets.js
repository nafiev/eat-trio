// Editable illustrative starter comparison values, never personal nutritional recommendations.
export const TARGET_KEYS=['kcal','protein','fiber'];
export const EMPTY_TARGETS=()=>({kcal:null,protein:null,fiber:null});
// Only a missing settings key is eligible. Existing explicit/ambiguous nulls stay empty.
export const STARTER_TARGETS=()=>({kcal:2000,protein:75,fiber:25});
const limit=k=>k==='kcal'?100000:10000;
export function validateTargets(x){
 if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).length!==3||!TARGET_KEYS.every(k=>Object.hasOwn(x,k)&&(x[k]===null||typeof x[k]==='number'&&Number.isFinite(x[k])&&x[k]>=0.000001&&x[k]<=limit(k))))throw Error('INVALID_TARGETS');
 return Object.fromEntries(TARGET_KEYS.map(k=>[k,x[k]]));
}
export function targetsFromForm(values){
 const out=Object.fromEntries(TARGET_KEYS.map(k=>{const raw=String(values.get(k)??'').trim();return [k,raw===''?null:Number(raw)];}));
 return validateTargets(out);
}
export function mergeTargets(current,incoming){
 const merged=validateTargets(current);if(incoming===null)return {merged,added:0,duplicates:0,conflicts:0};
 const source=validateTargets(incoming);let added=0,duplicates=0,conflicts=0;
 for(const k of TARGET_KEYS){if(source[k]===null)continue;if(merged[k]===null){merged[k]=source[k];added++;}else if(merged[k]===source[k])duplicates++;else conflicts++;}
 return {merged,added,duplicates,conflicts};
}
export function targetProgress(summary,targets,key){
 const goal=targets?.[key]??null;if(goal===null)return {status:'unset',target:null};
 const count=summary.count,unknown=summary.unknown[key],actual=summary.intake[key];
 if((count===0&&!summary.complete)||count>0&&unknown===count||!Number.isFinite(actual))return {status:'unknown',target:goal,actual:null};
 return {status:unknown>0?'partial':'known',target:goal,actual,ratio:actual/goal};
}
