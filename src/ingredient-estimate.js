// Version-2 model estimate contract. No measured evidence, no missing-to-zero coercion.
export const INGREDIENT_LIMITS=Object.freeze({count:30,grams:100000,kcal:1000,nutrient:100,totalKcal:100000,totalNutrient:10000});
const KEYS=['kcal','protein','fiber','fat','carbs'];
const exact=(value,keys)=>!!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
const text=(v,n)=>typeof v==='string'&&v.length>0&&v.length<=n&&v===v.trim()&&!/[\x00-\x1f\x7f]/.test(v);
const num=(v,max)=>v===null||typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=max;
export function validIngredientEstimate(v){
 if(!exact(v,['name','ingredients','uncertainty'])||!text(v.name,120)||!text(v.uncertainty,600)||!Array.isArray(v.ingredients)||v.ingredients.length<1||v.ingredients.length>INGREDIENT_LIMITS.count)return false;
 let grams=0;const totals=Object.fromEntries(KEYS.map(k=>[k,0]));
 for(const row of v.ingredients){
  if(!exact(row,['name','grams','per100g'])||!text(row.name,120)||!num(row.grams,INGREDIENT_LIMITS.grams)||!exact(row.per100g,KEYS)||!KEYS.every(k=>num(row.per100g[k],k==='kcal'?INGREDIENT_LIMITS.kcal:INGREDIENT_LIMITS.nutrient)))return false;
  if(row.grams!==null){grams+=row.grams;for(const k of KEYS)if(row.per100g[k]!==null)totals[k]+=row.grams*row.per100g[k]/100;}
 }
 return new TextEncoder().encode(JSON.stringify(v)).length<=16000&&grams<=INGREDIENT_LIMITS.grams&&KEYS.every(k=>totals[k]<=(k==='kcal'?INGREDIENT_LIMITS.totalKcal:INGREDIENT_LIMITS.totalNutrient));
}
