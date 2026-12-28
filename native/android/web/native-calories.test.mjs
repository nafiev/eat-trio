import test from 'node:test';
import assert from 'node:assert/strict';
import {readPreferences,writePreferences,adjustedBudget,caloriePresentation,adjustmentFromForm} from './native-calories.mjs';
test('calorie display and +/- adjustment persist, never change measured source',()=>{
 const storage={v:null,getItem(){return this.v},setItem(_,v){this.v=v}};
 assert.deepEqual(readPreferences(storage),{display:'remaining',adjustment:0});
 writePreferences({display:'eaten',adjustment:-300},storage);
 assert.deepEqual(readPreferences(storage),{display:'eaten',adjustment:-300});
 const b={estimated:true,budget:1800,target:1800,active:0,effective:{source:'manual'}};
 assert.deepEqual(adjustedBudget(b,readPreferences(storage)),{...b,target:1500,display:'eaten',adjustment:-300,adjustmentApplied:true,adjustmentInvalid:false});
 assert.equal(adjustedBudget({...b,estimated:false,target:2000},readPreferences(storage)).target,2000);
 assert.equal(adjustedBudget({...b,budget:800}, {display:'remaining',adjustment:-1000}).target,null);
 assert.equal(adjustedBudget({...b,budget:20000}, {display:'remaining',adjustment:1}).target,null);
 assert.throws(()=>writePreferences({display:'eaten',adjustment:2000},storage));
 assert.equal(adjustmentFromForm(new Map([['mode','deficit'],['magnitude','200']])),-200);
 assert.equal(adjustmentFromForm(new Map([['mode','surplus'],['magnitude','200']])),200);
 assert.throws(()=>adjustmentFromForm(new Map([['mode','deficit'],['magnitude','-1']])));
});
test('remaining distinguishes unknown, zero, partial upper bound, and over-budget lower bound',()=>{
 assert.equal(caloriePresentation(null,2000,false).value,null);
 assert.equal(caloriePresentation(0,2000,false).value,2000);
 assert.equal(caloriePresentation(1800,2000,true).prefix,'≤ ');
 assert.deepEqual(caloriePresentation(2200,2000,true),{label:'Over budget',value:200,prefix:'≥ +',known:true,goal:true});
 assert.equal(caloriePresentation(2200,2000,false).prefix,'+');
 assert.equal(caloriePresentation(1000,null,false).value,null);
 assert.equal(caloriePresentation(1000,null,false,'eaten').value,1000);
});
