import test from 'node:test';
import assert from 'node:assert/strict';
import {promises as fs} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {packNutrition} from './pack-nutrition.mjs';
import {fileURLToPath} from 'node:url';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
test('Android generated journal/store roundtrip and legacy restore',async()=>{
 const out=await fs.mkdtemp(path.join(repo,'.nutrition-test-'));
 try{
  await fs.cp(path.join(repo,'src'),path.join(out,'src'),{recursive:true});await packNutrition(out);
  const imp=f=>import(pathToFileURL(path.join(out,'src',f)).href);
  const j=await imp('journal.js'),s=await imp('store.js'),d=await imp('domain.js'),n=await imp('nutrition-v2.js');
  const now='2026-12-27T12:00:00.000Z',date='2026-12-27',time='12:00',state=j.emptyState();
  state.drafts.push(j.makeDraft({id:'draft1',date,time,mode:'manual',now}));
  const old=s.exportBackup(state);assert.equal(JSON.parse(old).schemaVersion,1);assert.equal(s.parseBackup(old).drafts.length,1);
  j.applyDraftPatch(state,'draft1',1,{name:'Rice','nutrition.label':{grams:null,totals:{kcal:200,protein:5,fiber:2,fat:1,carbs:40}}},now);
  const meal=j.commitDraft(state,'draft1',now);assert.equal(n.nutritionView(meal).totals.kcal,200);
  state.drafts.push(j.makeDraft({id:'edit1',date,time,mode:'edit',now,target:meal}));
  j.applyDraftPatch(state,'edit1',1,{'nutrition.grams':100},now);
  assert.throws(()=>j.applyDraftPatch(state,'edit1',2,{'base.kcal':1},now));
  j.applyDraftPatch(state,'edit1',2,{'nutrition.grams':150},now);
  const updated=j.commitDraft(state,'edit1',now);assert.equal(updated.base.kcal,300);
  j.toggleFavorite(state,updated.id,now);assert.deepEqual(state.favorites[0].nutrition,updated.nutrition);
  state.drafts.push(j.repeatAsDraft(updated,{id:'repeat1',date,time,now}));assert.deepEqual(state.drafts[0].nutrition,updated.nutrition);
  assert.equal(d.daySummary(state,date,date).intake.kcal,300);
  const bundle=s.exportBackupBundle(state,{kcal:2000,protein:75,fiber:25},true);
  assert.equal(JSON.parse(bundle).schemaVersion,4);assert.deepEqual(s.parseBackupBundle(bundle).state,state);
 }finally{await fs.rm(out,{recursive:true,force:true});}
});
