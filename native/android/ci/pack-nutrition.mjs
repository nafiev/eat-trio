import {promises as fs} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const here=path.dirname(fileURLToPath(import.meta.url));
export async function packNutrition(out){
 await fs.copyFile(path.join(here,'../web/nutrition-v2.js'),path.join(out,'src/nutrition-v2.js'));
 const edit=async(file,replacements,header='')=>{
  const p=path.join(out,'src',file);let t=await fs.readFile(p,'utf8');
  for(const [a,b] of replacements){if(t.split(a).length!==2)throw Error('Unexpected nutrition anchor: '+file+' '+a);t=t.replace(a,b);}
  await fs.writeFile(p,header+t);
 };
 await edit('journal.js',[
 ['provenance:copy(e.provenance)}','provenance:copy(e.provenance),...(e.nutrition?{nutrition:copy(e.nutrition)}:{})}'],
 ["if(!draftFields.has(k))err('Invalid draft field.');", "if(k.startsWith('nutrition.')){patchNutrition(d,k,v);continue;}\n    if((d.nutrition||d.targetId!==null||d.mode==='repeat')&&/^(base|provenance|portion)\\./.test(k))err('Edit weight instead of nutrient values.');\n    if(!draftFields.has(k))err('Invalid draft field.');"],
 ["meals.some(m=>m.base.kcal===null)","meals.some(m=>m.base.kcal===null||m.nutrition&&nutritionView(m).partial.kcal)"]
 ],"import {patchNutrition,nutritionView} from './nutrition-v2.js';\n");
 await edit('domain.js',[
 ["const intake=empty(),unknown=empty(),comp=empty();","const intake=empty(),unknown=empty(),comp=empty(),knownCounts=empty();"],
 ["for(const m of meals){","const native=meals.some(m=>m.nutrition);\n  for(const m of meals){"],
 ["if(values[k]===null)unknown[k]++;\n      else{","if(values[k]===null||m.nutrition&&nutritionView(m).partial[k])unknown[k]++;\n      if(values[k]!==null){knownCounts[k]++;"],
 ["summary:{intake,unknown,count:meals.length,","summary:{intake,unknown,...(native?{knownCounts}:{}),count:meals.length,"],
 ["...METRICS.map(k=>m.provenance?.[k])]", "...METRICS.map(k=>m.provenance?.[k]),m.nutrition??null]"]
 ],"import {nutritionView} from './nutrition-v2.js';\n");
 await edit('targets.js',[
 ["count>0&&unknown===count","count>0&&(summary.knownCounts?summary.knownCounts[key]===0:unknown===count)"]
 ]);
 await edit('store.js',[
 ["check(exact(x,kind==='meal'?mealkeys:kind==='draft'?draftkeys:template),'INVALID_FIELDS');","const keys=kind==='meal'?mealkeys:kind==='draft'?draftkeys:template;\n  check(exact(x,Object.hasOwn(x,'nutrition')?[...keys,'nutrition']:keys),'INVALID_FIELDS');"],
 ["const out=templateFields(x,kind==='draft');","const out=templateFields(x,kind==='draft');\n  if(Object.hasOwn(x,'nutrition')){assertNutritionProjection(x);out.nutrition=structuredClone(x.nutrition);}"],
 ["schemaVersion:VERSION,exportedAt","schemaVersion:hasNutrition(data)?4:VERSION,exportedAt"],
 ["raw.schemaVersion===VERSION&&timestamp","[VERSION,4].includes(raw.schemaVersion)&&timestamp"],
 ["const data=validated(raw.data);","const data=validated(raw.data);check(raw.schemaVersion===4||!hasNutrition(data),'INVALID_NUTRITION_BACKUP_VERSION');"],
 ["if(hasAdaptive(adaptive)){","if(hasNutrition(state)){const base=JSON.parse(exportBackup(state));base.targets=configured===false?null:settings;base.adaptiveEnergy=adaptive;const result=JSON.stringify(base);check(textSize(result)<=MAX_BACKUP,'BACKUP_TOO_LARGE');return result;}\n if(hasAdaptive(adaptive)){"],
 ["if(raw?.schemaVersion===3){","if(raw?.schemaVersion===4&&Object.hasOwn(raw,'targets')){check(exact(raw,['format','schemaVersion','exportedAt','counts','data','targets','adaptiveEnergy']),'INVALID_BACKUP_ENVELOPE');const adaptiveEnergy=validateAdaptive(raw.adaptiveEnergy),targets=raw.targets===null?null:validateTargets(raw.targets);delete raw.adaptiveEnergy;delete raw.targets;return {state:parseBackup(JSON.stringify(raw)),targets,adaptiveEnergy};}\n if(raw?.schemaVersion===3){"]
 ],"import {assertNutritionProjection} from './nutrition-v2.js';\nconst hasNutrition=s=>['meals','drafts','favorites'].some(k=>s[k].some(x=>Object.hasOwn(x,'nutrition')));\n");
}
