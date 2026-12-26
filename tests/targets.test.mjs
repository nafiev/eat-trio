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
test('settings no invented defaults and targets do not replace calorie balance',()=>{
 const h=renderScreen({state:empty(),date:'2026-12-26',view:'settings',targets:EMPTY_TARGETS()});
 assert.match(h,/Daily nutrition targets/);assert.match(h,/name="kcal" value="" placeholder="Not set"/);assert.match(h,/separate from energy expenditure/);
});
