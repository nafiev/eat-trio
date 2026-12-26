import test from 'node:test';
import assert from 'node:assert/strict';
import { renderScreen } from '../src/screens.js';
import { todayKey, dateShift } from '../src/domain.js';
const today=todayKey(),stamp='2026-12-26T08:15:00.000Z';
const state=()=>({version:1,meals:[],drafts:[],favorites:[],expenditures:[],days:[],assets:[],receipts:[]});
function meal(id,name,kcal,protein,fiber,date=today){
  return {id,date,time:'12:30',name,note:'',mode:'manual',assetId:null,
    portion:{amount:1,unit:'serving',baseAmount:1},base:{kcal,protein,fiber},provenance:{kcal:kcal===null?'unknown':'manual',protein:protein===null?'unknown':'manual',fiber:fiber===null?'unknown':'manual'},revision:1,createdAt:stamp,updatedAt:stamp};
}
const render=(view,s,extra={})=>renderScreen({state:s,date:today,view,...extra});
test('empty home stays empty, links actual capture routes and no balance fabrication',()=>{
  const html=render('home',state());assert.match(html,/No meals logged/);assert.match(html,/Add expenditure/);assert.match(html,/0\/7 days covered/);assert.match(html,/data-action="direct-photo" data-source="camera"/);assert.match(html,/data-action="direct-photo" data-source="gallery"/);assert.match(html,/data-action="capture" data-mode="voice"/);assert.doesNotMatch(html,/1,460|1,780|-320/);
});
test('signed recorded comparison, selected metric details and real timestamp are visible',()=>{
  const s=state();s.meals=[meal('m1','Oat bowl',420,18,7),meal('m2','Rice bowl',640,42,6),meal('m3','Yogurt',400,34,8)];s.expenditures=[{id:'e1',date:today,kcal:1780,type:'total',coverage:'so-far',source:'manual',updatedAt:stamp,revision:1}];
  const html=render('home',s,{energyDetail:true});assert.match(html,/−320/);assert.match(html,/1,460/);assert.match(html,/94/);assert.match(html,/21/);assert.match(html,/So far/);assert.doesNotMatch(html,/Time not recorded/);
});
test('active-only and null calories never display an exact balance',()=>{
  const s=state();s.meals=[meal('m1','<script>fake</script>',null,3,null)];s.expenditures=[{id:'e1',date:today,kcal:441.194702,type:'active',coverage:'so-far',source:'manual',updatedAt:stamp,revision:1}];
  const html=render('home',s,{energyDetail:true});assert.match(html,/Balance unavailable/);assert.match(html,/Active only/);assert.match(html,/441 kcal/);assert.match(html,/Known subtotal/);assert.doesNotMatch(html,/<script>fake<\/script>/);assert.match(html,/&lt;script&gt;/);
});
test('history recognizes independent favorite ID and can move date',()=>{
  const s=state();s.meals=[meal('m1','Favorite meal',125,5,1)];s.favorites=[{...s.meals[0],id:'fav:m1'}];const html=render('history',s);assert.match(html,/Unfavorite/);assert.match(html,/id="selected-date"/);assert.match(html,/data-action="toggle-day"/);
});
test('newest saved draft is first and shows its selected date if different',()=>{
  const s=state();const past=dateShift(today,-2);s.drafts=[{...meal('d1','Old draft',null,null,null,past),updatedAt:'2026-12-24T09:00:00Z'},{...meal('d2','New draft',null,null,null,past),updatedAt:'2026-12-26T10:00:00Z'}];
  const html=render('home',s);assert.match(html,/New draft/);assert.match(html,/data-action="resume" data-id="d2"/);assert.match(html,/Diary date|Draft date/);
});
test('install affordance follows feature detection and conflict blocks restore',()=>{
  assert.match(render('install',state(),{installStatus:{promptAvailable:true}}),/data-action="request-install"/);
  assert.doesNotMatch(render('install',state(),{installStatus:{promptAvailable:false}}),/data-action="request-install"/);
  let html=render('backup',state(),{backupPreview:{added:1,duplicates:2,conflicts:3}});
  assert.match(html,/data-action="restore"[^>]*disabled/);assert.match(html,/conflict blocks the import/);
});
test('favorite removal is attached to independent template identity, whole-day estimate is labeled',()=>{
  const s=state();s.meals=[meal('m1','Old meal',100,1,1)];
  s.favorites=[{...meal('m2','Template',200,5,2),id:'fav:m2'}];
  s.expenditures=[{id:'e',date:today,kcal:450,type:'total',coverage:'whole-day',source:'manual',updatedAt:stamp,revision:1}];
  assert.match(render('repeat',s),/data-action="remove-favorite" data-id="fav:m2"/);
  assert.match(render('home',s,{energyDetail:true}),/Balance vs\. whole-day estimate/);
});
test('every normal header uses exact approved lockup in semantic Today button; install uses icon asset',()=>{
 for(const view of ['home','history','settings','rolling','repeat','expenditure','install','backup']){
  const h=render(view,state());assert.match(h,/button[^>]+data-action="today"[^>]+aria-label="EatTrio — go to Today"[^>]*><img[^>]+src="\.\/icons\/brand-lockup.svg"[^>]+alt=""/);
 }
 assert.match(render('install',state()),/src="\.\/icons\/icon.svg" alt=""/);
});
test('home date navigation is local, leap-safe and replaces Your day label',async()=>{
 const {homeDateSelector}=await import('../src/screens.js');const h=homeDateSelector('2024-02-29','2024-03-01');
 assert.match(h,/data-date="2024-02-28"/);assert.match(h,/data-date="2024-03-01"/);assert.match(h,/29-02-2024/);assert.match(h,/max="2024-03-01"/);
 const todayHtml=homeDateSelector('2024-03-01','2024-03-01');assert.match(todayHtml,/aria-label="Next day" disabled/);assert.match(todayHtml,/aria-label="Go to today" disabled/);
 assert.doesNotMatch(render('home',state()),/Your day/);assert.match(render('home',state()),/id="selected-date"/);
});
