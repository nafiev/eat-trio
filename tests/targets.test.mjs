import test from 'node:test';
import assert from 'node:assert/strict';
import {EMPTY_TARGETS,validateTargets,targetsFromForm,mergeTargets,targetProgress} from '../src/targets.js';
import {exportBackup,exportBackupBundle,parseBackupBundle,previewRestoreBundle} from '../src/store.js';
import {targetProgressLabel,renderScreen} from '../src/screens.js';
const empty=()=>({version:1,meals:[],drafts:[],favorites:[],expenditures:[],days:[],assets:[],receipts:[]});
const goals={kcal:1900,protein:120,fiber:25};
test('optional configured targets positive finite, clear blank, reject nonsense without defaults',()=>{
 assert.deepEqual(EMPTY_TARGETS(),{kcal:null,protein:null,fiber:null});
 assert.deepEqual(targetsFromForm(new Map([['kcal','1900'],['protein','120'],['fiber','']])),{kcal:1900,protein:120,fiber:null});
 for(const x of [0,-1,Infinity,NaN,'10',100001,Number.MIN_VALUE])assert.throws(()=>validateTargets({...goals,kcal:x}));
});
test('target progress known, partial, unknown, explicit zero, over-target neutral and unset',()=>{
 const summary={count:2,complete:false,unknown:{kcal:1,protein:2,fiber:0},intake:{kcal:2200,protein:0,fiber:30}};
 assert.equal(targetProgress(summary,goals,'kcal').status,'partial');assert.equal(targetProgress(summary,goals,'protein').status,'unknown');
 assert.equal(targetProgress(summary,goals,'fiber').ratio,1.2);assert.match(targetProgressLabel(summary,goals,'fiber'),/120%/);
 assert.equal(targetProgress({...summary,count:0,complete:false},goals,'fiber').status,'unknown');
 assert.equal(targetProgress({...summary,count:0,complete:true,unknown:{fiber:0},intake:{fiber:0}},goals,'fiber').actual,0);
 assert.equal(targetProgress(summary,EMPTY_TARGETS(),'fiber').status,'unset');
});
test('old v1 backups work; targets v2 includes targets without changing root schema; additive merge and conflict',()=>{
 const state=empty();assert.equal(parseBackupBundle(exportBackup(state)).targets,null);assert.equal(JSON.parse(exportBackupBundle(state,EMPTY_TARGETS())).schemaVersion,1);
 const v2=exportBackupBundle(state,goals);assert.equal(JSON.parse(v2).schemaVersion,2);assert.deepEqual(parseBackupBundle(v2),{state,targets:goals});
 assert.deepEqual(mergeTargets(goals,null).merged,goals);
 assert.equal(previewRestoreBundle({state,targets:EMPTY_TARGETS()},parseBackupBundle(v2)).targets.added,3);
 assert.equal(previewRestoreBundle({state,targets:{...goals,kcal:2300}},parseBackupBundle(v2)).conflicts,1);
 const corrupt=JSON.parse(v2);corrupt.targets.kcal=0;assert.throws(()=>parseBackupBundle(JSON.stringify(corrupt)));
});
test('Settings renders explicit cleared targets and explains illustrative starters, not energy balance',()=>{
 const h=renderScreen({state:empty(),date:'2026-12-26',view:'target-settings',targets:EMPTY_TARGETS()});
 assert.match(h,/<h1>Targets<\/h1>/);assert.match(h,/name="kcal" value="" placeholder="Not set"/);assert.match(h,/Intake ≠ expenditure/);
});

test('illustrative starter defaults are a new object and empty remains explicit clear',async()=>{
 const {STARTER_TARGETS}=await import('../src/targets.js');
 assert.equal(typeof STARTER_TARGETS,'function');
 const first=STARTER_TARGETS();assert.deepEqual(first,{kcal:2000,protein:75,fiber:25});first.kcal=1;
 assert.deepEqual(STARTER_TARGETS(),{kcal:2000,protein:75,fiber:25});assert.deepEqual(EMPTY_TARGETS(),{kcal:null,protein:null,fiber:null});
});
test('backup distinguishes implicit starter from deliberate clear using existing v1/v2 formats',()=>{
 const state=empty(),starter={kcal:2000,protein:75,fiber:25};
 const b=JSON.parse(exportBackupBundle(state,starter,false));assert.equal(b.schemaVersion,1);assert.equal(Object.hasOwn(b,'targets'),false);
 const clear=JSON.parse(exportBackupBundle(state,EMPTY_TARGETS(),true));assert.equal(clear.schemaVersion,2);assert.deepEqual(parseBackupBundle(JSON.stringify(clear)).targets,EMPTY_TARGETS());
});
test('first restore adopts backup targets over implicit starter, v1 preserves implicit values, explicit settings conflict unchanged',()=>{
 const state=empty(),starter={kcal:2000,protein:75,fiber:25},b={state,targets:{kcal:1850,protein:null,fiber:35}};
 const unconfigured={state,targets:starter,targetsConfigured:false};
 const preview=previewRestoreBundle(unconfigured,b);assert.equal(preview.conflicts,0);assert.deepEqual(preview.targets.merged,b.targets);assert.equal(preview.targets.adoptsBackupSettings,true);
 const cleared=previewRestoreBundle(unconfigured,{state,targets:EMPTY_TARGETS()});assert.equal(cleared.conflicts,0);assert.deepEqual(cleared.targets.merged,EMPTY_TARGETS());assert.equal(cleared.targets.adoptsBackupSettings,true);
 const old=previewRestoreBundle(unconfigured,{state,targets:null});assert.deepEqual(old.targets.merged,starter);assert.equal(old.targets.adoptsBackupSettings,false);
 const explicit=previewRestoreBundle({...unconfigured,targetsConfigured:true},b);assert.equal(explicit.conflicts,2);assert.equal(explicit.targets.adoptsBackupSettings,false);
});
