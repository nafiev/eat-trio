import test from 'node:test';
import assert from 'node:assert/strict';
import { exportBackup, parseBackup, previewRestore } from '../src/store.js';

const stamp='2026-12-26T09:00:00.000Z';
const empty=()=>({version:1,meals:[],drafts:[],favorites:[],expenditures:[],days:[],assets:[],receipts:[]});
const meal=(id='meal-a')=>({id,date:'2026-12-26',time:'14:00',name:'Oat bowl 食物',note:'',mode:'text',assetId:null,portion:{amount:1.5,unit:'serving',baseAmount:1},base:{kcal:0,protein:20,fiber:null},provenance:{kcal:'manual',protein:'label',fiber:'unknown'},revision:1,createdAt:stamp,updatedAt:stamp});
const expense=(id='expense-a',kcal=0)=>({id,date:'2026-12-26',kcal,type:'total',coverage:'so-far',source:'manual',updatedAt:stamp,revision:1});
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aQe0AAAAASUVORK5CYII=';
const withMeal=()=>({...empty(),meals:[meal()]});
test('round trip preserves explicit zero, null, decimals, Unicode, deleted meal receipt',()=>{
 const s=withMeal();s.receipts.push({id:'draft-previous',mealId:'deleted-meal',committedAt:stamp});s.expenditures.push(expense());
 assert.deepEqual(parseBackup(exportBackup(s)),s);
});
test('backup is strict and rejects malformed or unknown-version fields',()=>{
 const malformed=[{...withMeal(),version:2},{...withMeal(),extra:'secret'}, {...withMeal(),meals:[{...meal(),note:{malicious:true}}]}, {...withMeal(),meals:[{...meal(),date:'2026-02-30'}]}, {...withMeal(),meals:[{...meal(),time:'24:00'}]}, {...withMeal(),meals:[{...meal(),base:{...meal().base,fiber:-1}}]}, {...withMeal(),meals:[{...meal(),provenance:{...meal().provenance,fiber:'manual'}}]}];
 for(const s of malformed) assert.throws(()=>parseBackup(JSON.stringify(s)));
 assert.throws(()=>parseBackup('{ nope'));
});
test('reject invalid IDs, missing asset references and contradictory MIME/invalid base64',()=>{
 const s=withMeal();s.meals[0].assetId='missing';assert.throws(()=>parseBackup(JSON.stringify(s)));
 for(const asset of [{id:'asset',mime:'image/jpeg',data:png,createdAt:stamp},{id:'asset',mime:'image/png',data:'!!!=',createdAt:stamp}]) assert.throws(()=>parseBackup(JSON.stringify({...empty(),assets:[asset]})));
 s.assets=[{id:'missing',mime:'image/png',data:png,createdAt:stamp}]; assert.deepEqual(parseBackup(exportBackup(s)).assets,s.assets);
});
test('same content is duplicate regardless of property order; additive merge preserves originals',()=>{
 const old=withMeal();const incoming={...empty(),meals:[Object.fromEntries(Object.entries(meal()).reverse()),meal('new')]};
 const p=previewRestore(old,incoming);
 assert.equal(p.added,1);assert.equal(p.duplicates,1);assert.equal(p.conflicts,0);
 assert.equal(p.merged.meals.length,2); assert.equal(old.meals.length,1);
 const again=previewRestore(p.merged,incoming);assert.equal(again.added,0);assert.equal(again.duplicates,2);assert.equal(again.conflicts,0);
});
test('conflicting ID or expenditure/day date blocks entire restore (no merged state)',()=>{
 const current={...withMeal(),expenditures:[expense()]};
 const incoming={...empty(),meals:[{...meal(),name:'different'},meal('new')],expenditures:[expense('other-id',10)]};
 const p=previewRestore(current,incoming);
 assert.equal(p.conflicts,2);assert.equal(p.added,1);assert.equal(p.merged,undefined);
 assert.equal(current.meals.length,1);
});
test('duplicate ID or same-date singleton in one backup is invalid',()=>{
 assert.throws(()=>parseBackup(JSON.stringify({...empty(),meals:[meal(),meal()]})));
 assert.throws(()=>parseBackup(JSON.stringify({...empty(),expenditures:[expense(),expense('new')]})));
});
test('image byte limits reject oversized payloads without scanning via recursive regex',()=>{
 const s=empty();
 s.assets=[{id:'big',mime:'image/png',data:'iVBORw0KGgoAAAAB'+'A'.repeat(2097152),createdAt:stamp}];
 assert.throws(()=>exportBackup(s));
 s.assets[0].data='iVBORw0KGgoAAAAB'+'A'.repeat(2000000);
 assert.throws(()=>exportBackup(s));
 s.assets[0].data=png;assert.equal(parseBackup(exportBackup(s)).assets.length,1);
});
test('export envelope identifies EatTrio, version, timestamp and verified record counts',()=>{
 const s=withMeal();const raw=JSON.parse(exportBackup(s));
 assert.equal(raw.format,'EatTrio');assert.equal(raw.schemaVersion,1);
 assert.equal(Number.isFinite(Date.parse(raw.exportedAt)),true);
 assert.equal(raw.counts.meals,1);assert.deepEqual(raw.data.meals,s.meals);
 assert.deepEqual(parseBackup(JSON.stringify(raw)),s);
 raw.counts.meals=2;assert.throws(()=>parseBackup(JSON.stringify(raw)));
});
test('restore rejects draft whose ID already has a consumed receipt',()=>{
 const s=withMeal(),draft={...meal('draft-consumed'),name:'Draft before commit',targetId:null,targetRevision:null,generation:0};
 s.drafts=[draft];s.receipts=[{id:draft.id,mealId:s.meals[0].id,committedAt:stamp}];
 assert.throws(()=>exportBackup(s));
 const old=withMeal();old.receipts=[{id:draft.id,mealId:old.meals[0].id,committedAt:stamp}];
 const incoming={...empty(),drafts:[draft]};
 assert.equal(previewRestore(old,incoming).conflicts,1);
});
test('additive restore will not silently change a previously completed day',()=>{
 const current=withMeal();current.days=[{id:'day-a',date:'2026-12-26',complete:true,intentionalZero:false,updatedAt:stamp,revision:1}];
 const newcomer={...empty(),meals:[meal('meal-b')]};
 assert.equal(previewRestore(current,newcomer).conflicts,1);
 const other=withMeal();const completed={...empty(),meals:[meal('meal-b')],days:[{id:'day-b',date:'2026-12-26',complete:true,intentionalZero:false,updatedAt:stamp,revision:1}]};
 assert.equal(previewRestore(other,completed).conflicts,1);
});
test('backup image headers are validated and oversized decoded dimensions reject',()=>{
 const bytes=Buffer.from(png,'base64');bytes.writeUInt32BE(100000,16);bytes.writeUInt32BE(100000,20);
 const state={...empty(),assets:[{id:'hostile-png',mime:'image/png',data:bytes.toString('base64'),createdAt:stamp}]};
 assert.throws(()=>exportBackup(state),/IMAGE|ASSET/);
});
