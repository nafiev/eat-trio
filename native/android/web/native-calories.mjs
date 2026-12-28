// Native-only display and adjustment; never changes recorded intake or expenditure.
export const PREF_KEY='eattrio.native.calories.v1';
export const DEFAULT_PREFS=Object.freeze({display:'remaining',adjustment:0});
export function parsePreferences(raw){
 if(!raw||!['remaining','eaten'].includes(raw.display)||!Number.isInteger(raw.adjustment)||Math.abs(raw.adjustment)>1500)return {...DEFAULT_PREFS};
 return {display:raw.display,adjustment:raw.adjustment};
}
export function readPreferences(storage){
 try{return parsePreferences(JSON.parse((storage??globalThis.localStorage).getItem(PREF_KEY)));}catch{return {...DEFAULT_PREFS};}
}
export function writePreferences(prefs,storage){
 const v=parsePreferences(prefs);
 if(v.display!==prefs.display||v.adjustment!==prefs.adjustment)throw Error('Invalid calorie preferences');
 (storage??globalThis.localStorage).setItem(PREF_KEY,JSON.stringify(v));
 return v;
}
export function adjustmentFromForm(form){
 const mode=String(form.get('mode')??''),raw=String(form.get('magnitude')??'').trim(),value=Number(raw);
 if(!['none','deficit','surplus'].includes(mode)||raw===''||!Number.isInteger(value)||value<0||value>1500)throw Error('Enter a whole adjustment from 0 to 1,500 kcal.');
 return mode==='none'?0:mode==='deficit'?-value:value;
}
export function adjustedBudget(base,prefs){
 const {display,adjustment}=parsePreferences(prefs);
 if(!base.estimated)return {...base,display,adjustment,adjustmentApplied:false,adjustmentInvalid:false};
 const target=base.budget+adjustment;
 // A bounded engineering guard, not a personalised recommendation.
 const valid=Number.isFinite(target)&&target>=500&&target<=20000;
 return {...base,display,adjustment,target:valid?target:null,adjustmentApplied:valid,adjustmentInvalid:!valid};
}
export function caloriePresentation(actual,target,partial,display='remaining'){
 const known=Number.isFinite(actual)&&actual>=0,goal=Number.isFinite(target)&&target>0;
 if(display==='eaten')return {label:'Eaten',value:known?actual:null,prefix:partial&&known?'≥':'',known,goal};
 if(!known||!goal)return {label:'Remaining',value:null,prefix:'',known,goal};
 const difference=target-actual;
 return difference<0?{label:'Over budget',value:-difference,prefix:partial?'≥ +':'+',known,goal}:{label:'Remaining',value:difference,prefix:partial?'≤ ':'',known,goal};
}
