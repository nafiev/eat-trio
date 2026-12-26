import test from 'node:test';
import assert from 'node:assert/strict';
import {daySummary,rolling,fmtDate,fmtNumber,fmtSigned,todayKey,portionTotals,recentMeals,validDate,dateShift,validateMeal,validatePortion,newId,nowISO,timeNow} from '../src/domain.js';
const state=()=>({meals:[],drafts:[],favorites:[],expenditures:[],days:[],assets:[],receipts:[]});
const date='2026-12-26';
const meal=(id,kcal,protein,fiber,over={})=>({id,date,time:'12:00',name:id,note:'',mode:'text',assetId:null,portion:{amount:1,unit:'serving',baseAmount:1},base:{kcal,protein,fiber},provenance:{kcal:kcal===null?'unknown':'manual',protein:protein===null?'unknown':'manual',fiber:fiber===null?'unknown':'manual'},revision:1,createdAt:'2026-12-26T05:00:00Z',updatedAt:'2026-12-26T05:00:00Z',...over});
const exp=(date,kcal,type='total',coverage='whole-day',over={})=>({id:'xp-'+date,date,kcal,type,coverage,source:'manual',revision:1,updatedAt:'2026-12-26T05:00:00Z',...over});
const day=(date,complete=true,intentionalZero=false,over={})=>({id:'day-'+date,date,complete,intentionalZero,revision:1,updatedAt:'2026-12-26T05:00:00Z',...over});
test('synthetic known subtotal and comparable signed energy math',()=>{
 const s=state();s.meals.push(meal('oat',420,18,7),meal('rice',640,42,6),meal('yogurt',400,34,8));s.expenditures.push(exp(date,1780,'total','so-far'));
 let d=daySummary(s,date,date);assert.deepEqual(d.intake,{kcal:1460,protein:94,fiber:21});assert.deepEqual(d.unknown,{kcal:0,protein:0,fiber:0});assert.equal(d.count,3);assert.equal(d.balance,-320);assert.equal(d.eligible,false);
 s.expenditures[0].kcal=1200;assert.equal(daySummary(s,date,date).balance,260);
 s.expenditures[0].type='active';assert.equal(daySummary(s,date,date).balance,null);s.expenditures=[];assert.equal(daySummary(s,date,date).balance,null);
});
test('positive portion scaling and nullable fields',()=>{
 const m=meal('x',320,20,null,{portion:{amount:1.5,unit:'serving',baseAmount:1}});
 assert.deepEqual(portionTotals(m),{kcal:480,protein:30,fiber:null});
 assert.deepEqual(portionTotals({...m,portion:{amount:175,unit:'g',baseAmount:100},base:{kcal:120,protein:2.5,fiber:1}}),{kcal:210,protein:4.375,fiber:1.75});
});
test('unknown kcal, no meals, explicit-zero and no draft inclusion',()=>{
 const s=state();s.expenditures=[exp(date,100)];s.drafts=[meal('draft',999,1,1)];assert.equal(daySummary(s,date,date).balance,null);
 s.days=[day(date,true,true)];assert.equal(daySummary(s,date,date).balance,-100);
 s.days=[];s.meals=[meal('known',0,10,null)];assert.equal(daySummary(s,date,date).balance,-100);
 s.meals.push(meal('unknown',null,2,3));const d=daySummary(s,date,date);assert.equal(d.balance,null);assert.deepEqual(d.intake,{kcal:0,protein:12,fiber:3});assert.deepEqual(d.unknown,{kcal:1,protein:0,fiber:1});
});
test('historical days require explicit complete + whole-day total',()=>{
 const s=state(),past='2026-12-25';s.meals.push(meal('m',100,2,1,{date:past}));s.expenditures=[exp(past,50)];
 assert.equal(daySummary(s,past,date).balance,null);s.days=[day(past)];assert.equal(daySummary(s,past,date).balance,50);assert.equal(daySummary(s,past,date).eligible,true);
 s.expenditures[0].coverage='so-far';assert.equal(daySummary(s,past,date).balance,null);
 s.expenditures[0].coverage='whole-day';s.drafts=[{targetId:'m',date:past}];assert.equal(daySummary(s,past,date).eligible,false);
});
test('rolling local windows preserve missing dates, zero covered is null',()=>{
 const s=state();assert.equal(rolling(s,date,7).total,null);
 for(let i=1;i<=30;i++){let p=dateShift(date,-i);s.meals.push(meal('m'+i,100,2,1,{date:p}));s.expenditures.push(exp(p,150));if(i!==2&&i!==20)s.days.push(day(p));}
 const r=rolling(s,date,7);assert.equal(r.n,7);assert.equal(r.days.length,7);assert.equal(r.covered,6);assert.equal(r.total,-300);assert.ok(r.days.some(x=>x.date===dateShift(date,-2)&&!x.eligible&&x.reason));assert.ok(!r.days.some(x=>x.date===date));
 assert.equal(rolling(s,date,30).covered,28);assert.equal(rolling(s,date,30).total,-1400);
});
test('revision replacement not a sum, future not counted',()=>{
 const s=state();s.meals.push(meal('m',50,1,2),meal('m',70,2,3,{revision:2}));s.expenditures.push(exp(date,100),exp(date,200,'active','whole-day',{revision:2}));assert.equal(daySummary(s,date,date).intake.kcal,70);assert.equal(daySummary(s,date,date).count,1);assert.equal(daySummary(s,date,date).balance,null);
 const f=dateShift(date,1);s.meals.push(meal('future',500,10,1,{date:f}));assert.equal(daySummary(s,f,date).count,0);assert.equal(daySummary(s,f,date).balance,null);
});
test('recent distinct confirmed meal signatures; ignore draft and portion variation',()=>{
 const s=state();s.meals=[meal('a',100,2,1,{name:' Rice  bowl ',time:'12:00'}),meal('b',100,2,1,{name:'rice bowl',time:'13:00',portion:{amount:2,unit:'serving',baseAmount:1}}),meal('c',200,2,1,{name:'rice bowl',time:'11:00'})];s.drafts=[meal('fake',10,2,1)];assert.deepEqual(recentMeals(s,date).map(m=>m.id),['b','c']);assert.equal(s.meals.length,3);
});
test('calendar shape/leap/year/DST, local formatting',()=>{
 assert.equal(validDate('2024-02-29'),true);assert.equal(validDate('2025-02-29'),false);assert.equal(validDate('2026-2-01'),false);assert.equal(validDate('0099-01-01'),false);assert.equal(validDate('2026-04-31'),false);assert.equal(dateShift('2024-03-01',-1),'2024-02-29');assert.equal(dateShift('2026-12-31',1),'2027-01-01');assert.equal(dateShift('2026-03-08',1),'2026-03-09');assert.equal(dateShift('2026-11-01',-1),'2026-10-31');assert.equal(fmtDate(date),'26-12-2026');assert.equal(fmtNumber(1460),'1,460');assert.equal(fmtSigned(260),'+260');assert.equal(fmtSigned(-320),'−320');assert.equal(fmtSigned(null),'—');assert.equal(validDate(todayKey()),true);assert.match(timeNow(),/^\d{2}:\d{2}$/);assert.equal(newId()===newId(),false);assert.ok(!Number.isNaN(Date.parse(nowISO())));
});
test('robust validation and rejection of future, impossible values and invalid provenance',()=>{
 assert.equal(validateMeal(meal('m',100,2,null),date),true);assert.equal(validatePortion({amount:1,baseAmount:1,unit:'g'}),true);
 for(const p of [{amount:0,baseAmount:1,unit:'g'},{amount:1,baseAmount:-1,unit:'g'},{amount:Infinity,baseAmount:1,unit:'g'},{amount:'1',baseAmount:1,unit:'g'},{amount:1,baseAmount:1,unit:'oz'}])assert.throws(()=>validatePortion(p));
 for(const m of [meal('m',-1,2,3),meal('m',Infinity,2,3),meal('m','100',2,3),meal('m',100,2,3,{date:'2026-02-30'}),meal('m',100,2,3,{date:'2026-12-27'}),meal('m',100,2,3,{time:'24:00'}),meal('m',100,2,3,{revision:0}),meal('m',null,2,3,{provenance:{kcal:'manual',protein:'manual',fiber:'manual'}})])assert.throws(()=>validateMeal(m,date));
});
test('rolling near minimum supported civil date remains unavailable without throwing',()=>{
 const result=rolling({meals:[],expenditures:[],days:[],drafts:[]},'1900-01-01',7);
 assert.equal(result.covered,0);assert.equal(result.total,null);assert.equal(result.n,7);
});
