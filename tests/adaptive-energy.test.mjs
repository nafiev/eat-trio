import test from 'node:test';
import assert from 'node:assert/strict';
import {EMPTY_ADAPTIVE,validateProfile,validateAdaptive,profileFromForm,mifflin,estimatedBudget,normalizeNativeActive,mergeAdaptive} from '../src/adaptive.js';
import {exportBackupBundle,parseBackupBundle,previewRestoreBundle} from '../src/store.js';
import {daySummary,todayKey,dateShift} from '../src/domain.js';
import {renderScreen} from '../src/screens.js';
const d='2026-12-28',now=Date.parse(d+'T10:00:00Z'),stamp=d+'T09:59:00Z',profile={age:40,sex:'male',weightKg:70,heightCm:176},targets={kcal:2000,protein:75,fiber:25};
const mk=()=>({version:1,meals:[],drafts:[],favorites:[],expenditures:[],days:[],assets:[],receipts:[]});
const override={date:d,kcal:0,coverage:'so-far',updatedAt:stamp,mode:'manual'},native={date:d,zoneId:'Asia/Bangkok',status:'ready',kcal:400,readAt:stamp,source:'health-connect'};
const cfg={profile,activeOverrides:[override]},base={state:mk(),adaptive:cfg,targets,date:d,nativeActive:native,today:d,now};
test('Mifflin estimate uses supplied profile, both constants and validated adult range',()=>{
 assert.equal(mifflin(validateProfile(profile)),1605);assert.equal(mifflin(validateProfile({...profile,sex:'female'})),1439);
 assert.deepEqual(profileFromForm(new Map(Object.entries(profile))),{sex:'male',age:40,weightKg:70,heightCm:176});
 for(const bad of [{...profile,age:18},{...profile,age:79},{...profile,sex:'unknown'},{...profile,weightKg:'70'},{...profile,heightCm:0},{...profile,heightCm:Infinity},{...profile,name:'extra'}])assert.throws(()=>validateProfile(bad));
});
test('manual zero beats HC, explicit auto retains prior zero and uses current HC only',()=>{
 let b=estimatedBudget(base);assert.equal(b.budget,1605);assert.equal(b.active,0);assert.equal(b.effective.source,'manual');
 const auto={...cfg,activeOverrides:[{...override,mode:'auto'}]};b=estimatedBudget({...base,adaptive:auto});assert.equal(b.budget,2005);assert.equal(b.savedManual.kcal,0);assert.equal(b.effective.source,'health-connect');
 b=estimatedBudget({...base,adaptive:auto,nativeActive:{...native,status:'no-data',kcal:null,readAt:null,zoneId:null}});assert.equal(b.budget,null);assert.equal(b.active,null);assert.equal(b.target,2000);
 assert.equal(estimatedBudget({...base,adaptive:auto,nativeActive:{...native,kcal:0}}).budget,1605);
 assert.equal(estimatedBudget({...base,adaptive:auto,now:now+16*60000}).active,null);
 assert.equal(estimatedBudget({...base,adaptive:auto,date:'2026-12-27'}).active,null);
});
test('no profile fallback and no inferred active from total',()=>{
 let b=estimatedBudget({...base,adaptive:EMPTY_ADAPTIVE(),nativeActive:null,state:{...mk(),expenditures:[{id:'e1',date:d,type:'total',source:'manual',kcal:2000,coverage:'whole-day',updatedAt:stamp,revision:1}]}});
 assert.equal(b.active,null);assert.equal(b.budget,null);assert.equal(b.target,2000);
 b=estimatedBudget({...base,adaptive:{profile:null,activeOverrides:[override]}});assert.equal(b.active,0);assert.equal(b.target,2000);assert.equal(b.estimated,false);
});
test('legacy active applies only on that day; explicit auto suppresses without mutating original',()=>{
 const state=mk();state.expenditures=[{id:'e1',date:d,type:'active',source:'manual',kcal:441.194702,coverage:'so-far',updatedAt:stamp,revision:1}];
 let b=estimatedBudget({...base,state,adaptive:{profile,activeOverrides:[]}});assert.equal(b.active,441.194702);assert.equal(b.budget,2046.194702);
 b=estimatedBudget({...base,state,adaptive:{profile,activeOverrides:[{...override,kcal:441.194702,mode:'auto'}]}});assert.equal(b.active,400);assert.equal(state.expenditures[0].kcal,441.194702);
 assert.equal(daySummary(state,d,d).balance,null);
});
test('native event exact schema matches date; stale/denied and invalid numbers never become zero',()=>{
 assert.equal(normalizeNativeActive({...native,kcal:0},d).kcal,0);
 assert.equal(normalizeNativeActive({...native,status:'stale',kcal:null,zoneId:null,readAt:null},d).kcal,null);
 for(const bad of [{...native,kcal:-1},{...native,kcal:NaN},{...native,status:'error'},{...native,date:'2026-12-27'},{...native,zoneId:'bad'},{...native,source:'manual'},{...native,extra:'x'}])assert.equal(normalizeNativeActive(bad,d),null);
});
test('local v3 backup precise manual values, mode, profile, no HC data, additive atomic conflicts',()=>{
 const config={profile,activeOverrides:[{...override,kcal:441.194702,mode:'auto'}]},state=mk();
 const blob=exportBackupBundle(state,targets,false,config),raw=JSON.parse(blob);
 assert.equal(raw.schemaVersion,3);assert.equal(raw.targets,null);const parsed=parseBackupBundle(blob);assert.deepEqual(parsed.adaptiveEnergy,validateAdaptive(config));assert.doesNotMatch(blob,/health-connect|nativeActive/);
 const plan=previewRestoreBundle({state,targets,targetsConfigured:false,adaptiveEnergy:EMPTY_ADAPTIVE()},parsed);assert.equal(plan.conflicts,0);assert.equal(plan.adaptiveEnergy.added,2);assert.deepEqual(plan.adaptiveEnergy.merged,validateAdaptive(config));
 assert.equal(previewRestoreBundle({state,targets,adaptiveEnergy:{...config,profile:{...profile,age:41}}},parsed).conflicts,1);
 assert.equal(mergeAdaptive(validateAdaptive(config),config).duplicates,2);
 assert.throws(()=>validateAdaptive({...config,activeOverrides:[override,override]}));
 assert.throws(()=>parseBackupBundle(JSON.stringify({...raw,adaptiveEnergy:{...config,activeOverrides:[{...override,kcal:-1}]}})));
});
test('visibility: Home budget and separate recorded true balance; zero not unknown; history and edit route',()=>{
 const today=todayKey(),state=mk(),now=new Date().toISOString(),past=dateShift(today,-1);
 state.expenditures=[{id:'e1',date:today,type:'total',source:'manual',kcal:2100,coverage:'so-far',updatedAt:now,revision:1}];
 const ctx={state,date:today,targets,adaptiveEnergy:{profile,activeOverrides:[{...override,date:today,updatedAt:now}]},view:'home'};
 const h=renderScreen(ctx);assert.match(h,/Estimated budget 1,605 kcal/);assert.match(h,/Active: <strong>0 kcal<\/strong> · Manual/);assert.match(h,/data-energy-type="active"/);assert.match(h,/Not total expenditure/);
 assert.match(renderScreen({...ctx,view:'expenditure',expenseType:'active'}),/name="kcal"[^>]*value="0"/);
 const history=renderScreen({...ctx,date:past});assert.match(history,/Active: <strong>Unknown<\/strong>/);assert.match(history,/Fixed target · Active unknown/);
 const fallback=renderScreen({...ctx,adaptiveEnergy:EMPTY_ADAPTIVE()});assert.match(fallback,/Fixed target · No profile/);
});

test('unqueried and disabled automatic activity stay distinct and historical reads expire',()=>{const auto={...cfg,activeOverrides:[{...override,mode:'auto'}]};assert.equal(estimatedBudget({...base,adaptive:auto,nativeActive:null}).autoStatus,'not-checked');assert.equal(estimatedBudget({...base,adaptive:auto,nativeActive:{...native,status:'disabled',kcal:null,readAt:null,zoneId:null}}).autoStatus,'disabled');const old=estimatedBudget({...base,adaptive:auto,today:'2026-12-29',now:now+16*60000});assert.equal(old.autoStatus,'stale');assert.equal(old.active,null);});
