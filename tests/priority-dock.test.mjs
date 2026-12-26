import test from 'node:test';
import assert from 'node:assert/strict';
import {renderScreen} from '../src/screens.js';
import {todayKey,dateShift} from '../src/domain.js';
const date=todayKey(),stamp='2026-12-26T08:15:00.000Z',goals={kcal:2000,protein:110,fiber:30};
const meal=(id,kcal,protein,fiber,day=date)=>({id,date:day,time:'12:30',name:'Synthetic meal',note:'',mode:'manual',assetId:null,portion:{amount:1,unit:'serving',baseAmount:1},base:{kcal,protein,fiber},provenance:{kcal:kcal===null?'unknown':'manual',protein:protein===null?'unknown':'manual',fiber:fiber===null?'unknown':'manual'},revision:1,createdAt:stamp,updatedAt:stamp});
const state=(meals=[],expenditures=[],days=[])=>({version:1,meals,drafts:[],favorites:[],expenditures,days,assets:[],receipts:[]});
const expense=(day=date,type='total',coverage='so-far')=>({id:'e1',date:day,kcal:2000,type,coverage,source:'manual',updatedAt:stamp,revision:1});
const render=(s,opts={})=>renderScreen({state:s,date,view:'home',targets:goals,...opts});
test('fixed dock has direct controls in approved order, not old photo launcher or decorative headings',()=>{
 const h=render(state([meal('m1',950,52.5,17.5)]));
 const dock=h.match(/<section class="action-dock"[\s\S]*?<\/section>/)?.[0];assert.ok(dock);
 assert.deepEqual([...dock.matchAll(/data-dock-action="([^"]+)"/g)].map(x=>x[1]),['text','voice','gallery','camera']);
 assert.match(dock,/data-action="direct-photo" data-source="gallery"/);
 assert.match(dock,/data-action="direct-photo" data-source="camera"/);
 assert.doesNotMatch(h,/Photo \+ note|>Log food<|>Quick repeat<|01 \/|02 \/|class="hero-bottom"|class="balance-card card"/);
 assert.match(h,/class="bottom-nav"/);
});
test('calorie vessel accessible as button; other two standalone graphs, short visible percentages retain explicit spoken context',()=>{
 const h=render(state([meal('m1',950,52.5,17.5)]));
 assert.match(h,/<button[^>]+class="target-vessel target-kcal"[^>]+aria-label="Calories, 950 kcal, Target 2,000 kcal, 48% of target"[^>]+aria-haspopup="dialog"/);
 assert.match(h,/<div[^>]+class="target-vessel target-protein"[^>]+role="img"/);
 assert.match(h,/<div[^>]+class="target-vessel target-fiber"[^>]+role="img"/);
 assert.match(h,/<span class="vessel-percent">48%<\/span>/);
 assert.doesNotMatch(h,/class="vessel-percent"[^>]*>[^<]+of target/);
});
test('compact signed balance is not a target or duplicate intake, details exist only when requested',()=>{
 const s=state([meal('m1',950,52.5,17.5)],[expense()]);
 const h=render(s);assert.match(h,/class="energy-summary"[^>]*data-action="energy-detail"/);assert.match(h,/−1,050 kcal/);assert.doesNotMatch(h,/<dialog|Total expenditure|Manual ·/);
 const modal=render(s,{energyDetail:true});
 assert.match(modal,/<dialog class="energy-dialog"[^>]*aria-labelledby="energy-dialog-title"/);
 assert.match(modal,/950 kcal/);assert.match(modal,/2,000 kcal/);assert.match(modal,/−1,050/);assert.match(modal,/Manual ·/);assert.match(modal,/So far/);
 assert.match(modal,/data-action="close-energy-detail"/);assert.match(modal,/aria-label="Edit expenditure"/);
});
test('unknown balance offers add expenditure only when comparable expenditure missing; present but incomplete data opens honest detail',()=>{
 const no=render(state([meal('m1',950,52.5,17.5)]));assert.match(no,/data-action="nav" data-view="expenditure"[^>]*>[\s\S]*?Add expenditure/);
 const incomplete=render(state([meal('m1',null,52.5,17.5)],[expense()]),{energyDetail:true});
 assert.match(incomplete,/Balance unavailable/);assert.match(incomplete,/Some meals have unknown calories/);assert.match(incomplete,/2,000 kcal/);
 const active=render(state([meal('m1',950,52.5,17.5)],[expense(date,'active')]),{energyDetail:true});assert.match(active,/Add total expenditure/);assert.match(active,/Active energy is not total expenditure|Active only/);
 const old=dateShift(date,-1),historic=render(state([meal('m1',950,52.5,17.5,old)],[expense(old,'total','so-far')]),{date:old,energyDetail:true});
 assert.match(historic,/The saved expenditure covers only part of this day/);assert.match(historic,/Edit expenditure/);
});
test('detail expenditure control has the same accessible action as its visible Add/Edit label',()=>{
 const missing=render(state([meal('m1',950,52.5,17.5)]),{energyDetail:true});assert.match(missing,/aria-label="Add expenditure">Add expenditure<\/button>/);
 const active=render(state([meal('m1',950,52.5,17.5)],[expense(date,'active')]),{energyDetail:true});assert.match(active,/aria-label="Add total expenditure">Add total expenditure<\/button>/);
 const known=render(state([meal('m1',950,52.5,17.5)],[expense()]),{energyDetail:true});assert.match(known,/aria-label="Edit expenditure">Edit expenditure<\/button>/);
});
