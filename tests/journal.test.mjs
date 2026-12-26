import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,makeDraft,commitDraft,removeMeal,markDay,saveExpenditure,clearExpenditure,toggleFavorite,repeatAsDraft,pruneAssets,applyDraftPatch} from '../src/journal.js';
const NOW='2026-12-26T07:00:00.000Z', date='2026-12-26';
const id=()=>crypto.randomUUID();
const example=()=>{const state=emptyState();const d=makeDraft({id:id(),date,time:'14:00',mode:'text',now:NOW});Object.assign(d,{name:'Rice bowl',base:{kcal:640,protein:42,fiber:6},provenance:{kcal:'manual',protein:'manual',fiber:'manual'}});state.drafts.push(d);return {state,d}};
test('commit is explicit, consumes a draft and repeated commit remains idempotent',()=>{const {state,d}=example();assert.equal(state.meals.length,0);let m=commitDraft(state,d.id,NOW);assert.equal(m.name,'Rice bowl');assert.equal(state.meals.length,1);assert.equal(state.drafts.length,0);assert.equal(commitDraft(state,d.id,NOW).id,m.id);assert.equal(state.meals.length,1);});
test('edit same meal identity rejects stale revision and never duplicates',()=>{const {state,d}=example();let m=commitDraft(state,d.id,NOW);let edit=makeDraft({id:id(),date,time:'14:00',mode:'text',now:NOW,target:m});state.drafts.push(edit);m.revision++;assert.throws(()=>commitDraft(state,edit.id,NOW),/changed/i);assert.equal(state.meals.length,1);assert.equal(state.drafts.length,1);});
test('editing changes same ID, moving date invalidates both existing day confirmations',()=>{const {state,d}=example();let m=commitDraft(state,d.id,NOW);markDay(state,date,true,NOW,id());markDay(state,'2026-12-25',true,NOW,id());let edit=makeDraft({id:id(),date,time:'14:00',mode:'text',now:NOW,target:m});edit.date='2026-12-25';edit.name='Edited rice';state.drafts.push(edit);const changed=commitDraft(state,edit.id,NOW);assert.equal(changed.id,m.id);assert.equal(changed.revision,2);assert.equal(state.meals.length,1);assert.equal(state.meals[0].date,'2026-12-25');assert.equal(state.days.every(x=>!x.complete),true);});
test('deleting meal keeps receipt, does not allow replay or erase favorite',()=>{const {state,d}=example();let m=commitDraft(state,d.id,NOW);toggleFavorite(state,m.id,NOW);assert.equal(state.favorites.length,1);removeMeal(state,m.id,NOW);assert.equal(state.meals.length,0);assert.equal(state.favorites.length,1);assert.equal(commitDraft(state,d.id,NOW),null);assert.equal(state.meals.length,0);});
test('repeat is separate fresh draft, portion changes never mutate favorite reference',()=>{const {state,d}=example();let m=commitDraft(state,d.id,NOW);toggleFavorite(state,m.id,NOW);const f=state.favorites[0];const repeat=repeatAsDraft(f,{id:id(),date,time:'14:00',now:NOW});repeat.portion.amount=2;assert.equal(f.portion.amount,1);assert.notEqual(repeat.id,m.id);assert.equal(state.meals.length,1);});
test('expenditure save replaces selected date and clear, zero distinct active',()=>{const state=emptyState();saveExpenditure(state,{id:id(),date,kcal:1780,type:'total',coverage:'so-far',now:NOW});const prev=state.expenditures[0];saveExpenditure(state,{id:id(),date,kcal:0,type:'active',coverage:'so-far',now:NOW});assert.equal(state.expenditures.length,1);assert.equal(state.expenditures[0].id,prev.id);assert.equal(state.expenditures[0].kcal,0);assert.equal(state.expenditures[0].revision,2);clearExpenditure(state,date);assert.equal(state.expenditures.length,0);});
test('day completion with no meals explicitly marks intentional zero',()=>{const s=emptyState();markDay(s,date,true,NOW,id());assert.deepEqual([s.days[0].complete,s.days[0].intentionalZero],[true,true]);markDay(s,date,false,NOW,id());assert.equal(s.days[0].intentionalZero,false);});
test('asset cleanup preserves shared reference and removes only orphan',()=>{const {state,d}=example();d.assetId='a';state.assets=[{id:'a'},{id:'b'}];pruneAssets(state);assert.deepEqual(state.assets.map(x=>x.id),['a']);});
test('draft patch only allows named fields, detects stale revision, and preserves unknown provenance',()=>{const {state,d}=example();let r=applyDraftPatch(state,d.id,d.revision,{'base.fiber':null,'portion.amount':1.5},NOW);assert.equal(r.provenance.fiber,'unknown');assert.equal(r.portion.amount,1.5);assert.throws(()=>applyDraftPatch(state,d.id,1,{name:'x'},NOW),/changed/i);assert.throws(()=>applyDraftPatch(state,d.id,r.revision,{'__proto__.polluted':true},NOW),/field/i);});
test('stale draft snapshot cannot be committed after another writer edits it',()=>{
 const {state,d}=example();const seen=d.revision;applyDraftPatch(state,d.id,d.revision,{name:'Another tab'},NOW);
 assert.throws(()=>commitDraft(state,d.id,NOW,seen),/changed/i);assert.equal(state.meals.length,0);
});
test('stale expense save/clear and stale meal deletion cannot erase newer edits',()=>{
 const s=emptyState();saveExpenditure(s,{id:id(),date,kcal:1780,type:'total',coverage:'so-far',now:NOW});const seen=structuredClone(s.expenditures[0]);
 saveExpenditure(s,{id:id(),date,kcal:1200,type:'total',coverage:'so-far',now:NOW});
 assert.throws(()=>saveExpenditure(s,{id:id(),date,kcal:2000,type:'total',coverage:'so-far',now:NOW,expected:seen}),/changed/i);
 assert.throws(()=>clearExpenditure(s,date,seen),/changed/i);assert.equal(s.expenditures[0].kcal,1200);
 const {state,d}=example();const m=commitDraft(state,d.id,NOW);m.revision++;
 assert.throws(()=>removeMeal(state,m.id,NOW,1),/changed/i);assert.equal(state.meals.length,1);
});
test('marking a day complete requires the same observed record revisions',()=>{
 const {state,d}=example();const m=commitDraft(state,d.id,NOW);const seen={revision:null,mealSignature:JSON.stringify([[m.id,m.revision]])};m.revision++;
 assert.throws(()=>markDay(state,date,true,NOW,id(),seen),/changed/i);assert.equal(state.days.length,0);
});
