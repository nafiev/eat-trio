import test from 'node:test';
import assert from 'node:assert/strict';
import {renderScreen} from '../src/screens.js';
import {todayKey,dateShift} from '../src/domain.js';
const date=todayKey(),stamp='2026-12-26T08:15:00.000Z';
const goals={kcal:2000,protein:100,fiber:30};
const meal=(id,kcal,protein,fiber)=>({id,date,time:'12:30',name:'Synthetic meal',note:'',mode:'manual',assetId:null,portion:{amount:1,unit:'serving',baseAmount:1},base:{kcal,protein,fiber},provenance:{kcal:kcal===null?'unknown':'manual',protein:protein===null?'unknown':'manual',fiber:fiber===null?'unknown':'manual'},revision:1,createdAt:stamp,updatedAt:stamp});
const state=meals=>({version:1,meals,drafts:[],favorites:[],expenditures:[],days:[],assets:[],receipts:[]});
const render=(s,targets=goals,selected=date)=>renderScreen({state:s,date:selected,view:'home',targets});
const vessel=(html,key)=> {
  const tag=key==='kcal'?'button':'div';
  const match=html.match(new RegExp('(<'+tag+'(?: type="button")? class="target-vessel target-'+key+'"[\\s\\S]*?<\\/'+tag+'>)'));
  assert.ok(match,'Missing '+key+' target vessel');return match[1];
};
const getClip=(html,key)=> {
  const match=html.match(new RegExp('<clipPath id="target-'+key+'-fill" clipPathUnits="objectBoundingBox"><rect x="0" y="([^"]+)" width="1" height="([^"]+)"'));
  assert.ok(match,'Missing exact clip for '+key);return match.slice(1).map(Number);
};
test('three independent intake target vessels with exact bottom-up clip and one accessible label each (Calories is a detail button)',()=>{
 for(const pct of [0,1,25,50,75,99,100,125]){
  const s=state([meal('m1',2000*pct/100,100*pct/100,30*pct/100)]);
  const h=render(s);
  assert.match(h,/<h1[^>]*>Intake targets<\/h1>/);
  assert.equal((h.match(/class="target-vessel target-/g)||[]).length,3);
  for(const key of Object.keys(goals)){
   const t=vessel(h,key),[y,height]=getClip(h,key),expected=Math.min(1,pct/100);
   assert.ok(Math.abs(height-expected)<1e-12);assert.ok(Math.abs(y-(1-expected))<1e-12);
   if(key==='kcal')assert.match(t,/<button[^>]+aria-haspopup="dialog"/);else assert.match(t,/role="img" aria-label="/);
   assert.match(t,new RegExp(pct+'% of target'));
   assert.equal((t.match(/aria-label="/g)||[]).length,1);
   assert.equal((t.match(/vessel-copy[^"]*" aria-hidden="true"/g)||[]).length,2);
   if(pct>100)assert.match(t,/\+\d[\d,.]* (kcal|g) over target/);
   else assert.doesNotMatch(t,/over target/);
  }
  assert.doesNotMatch(h,/style="[^"]*"/,'Do not weaken strict style-src CSP');
 }
});
test('empty, unknown, partial and unset never invent complete zero or exact progress',()=>{
 const empty=render(state([]));
 assert.match(vessel(empty,'kcal'),/No meals logged/);assert.match(vessel(empty,'kcal'),/Intake unknown/);assert.deepEqual(getClip(empty,'kcal'),[1,0]);
 const partial=render(state([meal('m1',800,20,null),meal('m2',null,null,null)]),{kcal:1000,protein:null,fiber:25});
 assert.match(vessel(partial,'kcal'),/Known subtotal/);assert.match(vessel(partial,'kcal'),/≥80% of target/);assert.match(vessel(partial,'kcal'),/partial/i);
 assert.match(vessel(partial,'protein'),/No target set/);assert.match(vessel(partial,'protein'),/Known subtotal/);assert.deepEqual(getClip(partial,'protein'),[1,0]);
 assert.match(vessel(partial,'fiber'),/Intake unknown/);assert.deepEqual(getClip(partial,'fiber'),[1,0]);
 const near=render(state([meal('m1',799.9,20,4),meal('m2',null,null,null)]),{kcal:1000,protein:100,fiber:25});
 assert.match(vessel(near,'kcal'),/≥79% of target/);
 const over=render(state([meal('m1',1250,20,4),meal('m2',null,null,null)]),{kcal:1000,protein:100,fiber:25});
 assert.match(vessel(over,'kcal'),/≥125% of target/);assert.match(vessel(over,'kcal'),/≥\+250 kcal over target/);
});
test('display never equates near-threshold fractions with achieved targets and retains tiny positive targets',()=>{
 const s=state([meal('m1',1999,100.1,0.000001)]);
 const h=render(s,{kcal:2000,protein:100,fiber:0.000002});
 assert.match(vessel(h,'kcal'),/&lt;100% of target/);assert.match(vessel(h,'protein'),/&gt;100% of target/);
 assert.match(vessel(h,'fiber'),/0\.000002 g/);assert.match(vessel(h,'fiber'),/50% of target/);
});
test('balance stays separate from personal intake targets and selected dates are not rewritten',()=>{
 const s=state([meal('m1',950,52.5,17.5)]);
 s.expenditures=[{id:'e1',date,kcal:2000,type:'total',coverage:'so-far',source:'manual',updatedAt:stamp,revision:1}];
 const h=render(s);
 assert.match(h,/−1,050 kcal/);assert.doesNotMatch(h,/<dialog/);
 const detail=renderScreen({state:s,date,view:'home',targets:goals,energyDetail:true});assert.match(detail,/So far/);
 assert.match(detail,/aria-label="Edit expenditure"/);assert.match(h,/aria-current="page">[\s\S]*?<span>Today<\/span>/);
 assert.equal((h.match(/data-dock-action="/g)||[]).length,4);
 const historical=render(s,goals,dateShift(date,-1));
 assert.match(vessel(historical,'kcal'),/Intake unknown/);assert.doesNotMatch(historical,/−1,050/);
});
test('intentional zero is different from an empty day even without expenditure',()=>{
 const s=state([]);s.days=[{id:'day-'+date,date,complete:true,intentionalZero:true,revision:1,updatedAt:stamp}];
 const h=renderScreen({state:s,date,view:'home',targets:goals,energyDetail:true});
 assert.match(vessel(h,'kcal'),/0 kcal, Target 2,000 kcal, 0% of target/);
 assert.match(h,/Enter a comparable total expenditure/);
 assert.doesNotMatch(h,/A missing record is not zero intake/);
});
