import test from 'node:test';
import assert from 'node:assert/strict';
import {estimateNutrition,labelNutrition,legacyNutrition,changeWeight,nutritionView,dayNutrition,projectNutrition} from './nutrition-v2.js';
const all=(kcal,protein,fiber,fat=null,carbs=null)=>({kcal,protein,fiber,fat,carbs});
const model=()=>estimateNutrition({name:'Lunch',ingredients:[{name:'Rice',grams:100,per100g:all(130,3,1,1,28)},{name:'Fish',grams:50,per100g:all(200,20,null,10,0)}],uncertainty:'Estimated'});
test('immutable densities and whole/individual scaling',()=>{
 const n=model(),scaled=changeWeight(n,null,300),edited=changeWeight(scaled,1,25);
 assert.equal(n.ingredients[0].grams,100);assert.deepEqual(edited.ingredients[1].per100g,n.ingredients[1].per100g);
 assert.equal(nutritionView({nutrition:edited}).totals.kcal,310);assert.equal(nutritionView({nutrition:edited}).grams,225);
});
test('known partial, explicit zero, unknown',()=>{
 const n=model();assert.equal(nutritionView({nutrition:n}).partial.fiber,true);assert.equal(nutritionView({nutrition:n}).totals.fiber,1);
 const z=changeWeight(n,1,0);assert.equal(nutritionView({nutrition:z}).partial.fiber,false);
 const d=dayNutrition({meals:[{date:'2026-12-27',nutrition:n}]},'2026-12-27');assert.equal(d.partial.fiber,true);
 const unknown=estimateNutrition({name:'X',ingredients:[{name:'X',grams:null,per100g:all(1,2,3)}]});
 assert.equal(nutritionView({nutrition:unknown}).totals.kcal,null);
});
test('legacy known and unknown weight retain effective totals',()=>{
 const base={kcal:200,protein:8,fiber:2},e={portion:{amount:2,baseAmount:1,unit:'serving'},base};
 const n=legacyNutrition(e);assert.equal(n.ingredients[0].grams,null);assert.equal(nutritionView({nutrition:n}).totals.kcal,400);
 const anchor=changeWeight(n,null,100);assert.equal(nutritionView({nutrition:anchor}).totals.kcal,400);
 assert.equal(nutritionView({nutrition:changeWeight(anchor,null,125)}).totals.kcal,500);
 const g=legacyNutrition({...e,portion:{amount:200,baseAmount:100,unit:'g'}});assert.equal(g.ingredients[0].grams,200);
});
test('null label preserves totals until explicit positive weight',()=>{
 const n=labelNutrition({grams:null,totals:all(123,4,2,5,6)});assert.equal(nutritionView({nutrition:n}).totals.kcal,123);
 assert.throws(()=>changeWeight(n,null,0));assert.equal(nutritionView({nutrition:changeWeight(n,null,50)}).totals.kcal,123);
 assert.equal(nutritionView({nutrition:changeWeight(changeWeight(n,null,50),null,100)}).totals.kcal,246);
});
test('positive grams-only label does not invent nutrients',()=>{
 const n=labelNutrition({grams:70,totals:all(null,null,null,null,null)});assert.equal(nutritionView({nutrition:n}).totals.kcal,null);
 assert.throws(()=>labelNutrition({grams:0,totals:all(1,2,3,4,5)}));assert.equal(projectNutrition({},n).base.kcal,null);
});
