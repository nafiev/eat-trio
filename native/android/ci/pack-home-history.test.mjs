import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const here=path.dirname(fileURLToPath(import.meta.url)),dist=process.env.EATTRIO_APPROVED_DIST;
if(!dist)throw Error('Supply EATTRIO_APPROVED_DIST');
test('Android Home category lanes, complete lists and compact native History picker',async()=>{
 const out=await mkdtemp(path.join(tmpdir(),'eattrio-home-history-'));
 try{
  const p=spawnSync(process.execPath,[path.join(here,'pack-web.mjs'),dist,out],{encoding:'utf8'});assert.equal(p.status,0,p.stderr);
  const {renderScreen}=await import(pathToFileURL(path.join(out,'src/screens.js')));
  const date='2026-12-27',now=date+'T12:00:00.000Z',template=i=>({id:'meal'+i,date,time:'12:00',name:'Unique meal '+i,note:'',mode:'manual',assetId:null,portion:{amount:100,unit:'g',baseAmount:100},base:{kcal:100,protein:5,fiber:2},provenance:{kcal:'manual',protein:'manual',fiber:'manual'},createdAt:now,updatedAt:now,revision:1});
  const meals=Array.from({length:15},(_,i)=>template(i)),favorites=meals.map(m=>({...m,id:'fav:'+m.id}));
  const state={meals,favorites,drafts:[{...template(30),id:'draft',name:'Unfinished draft'}],assets:[],expenditures:[],days:[],receipts:[]};
  const render=(view,stateOverride=state)=>renderScreen({view,date,state:stateOverride,targets:{kcal:2000,protein:75,fiber:25}});
  const home=render('home');assert.doesNotMatch(home,/More meals/);
  assert.match(home,/data-view="favorites"/);assert.match(home,/data-view="recent"/);
  assert.equal((home.match(/class="native-lane-track"/g)||[]).length,2);
  assert.equal((home.match(/data-action="repeat"/g)||[]).length,24);
  assert.ok(home.indexOf('Daily coverage')<home.indexOf('Unfinished drafts'));
  assert.equal((home.match(/data-dock-action=/g)||[]).length,4);
  const fav=render('favorites'),recent=render('recent');
  assert.equal((fav.match(/data-action="repeat"/g)||[]).length,15);assert.equal((recent.match(/data-action="repeat"/g)||[]).length,15);
  assert.equal((fav.match(/data-action="remove-favorite"/g)||[]).length,15);assert.equal((recent.match(/data-action="edit-meal"/g)||[]).length,15);
  assert.doesNotMatch(fav,/data-kind="recent"/);assert.doesNotMatch(recent,/data-kind="favorite"/);
  const empty=render('home',{...state,meals:[],favorites:[]});assert.match(empty,/No recent meals yet/);assert.match(empty,/Save a favorite from History/);assert.doesNotMatch(empty,/data-action="repeat"/);
  const history=render('history');assert.doesNotMatch(history,/calendar-grid|calendar-day/);
  assert.match(history,/Diary date/);assert.match(history,/id="selected-date" type="date" value="2026-12-27"/);
  assert.match(history,/data-native-card-fat>Fat Unknown/);assert.match(history,/data-native-card-carbs>Carbs Unknown/);assert.doesNotMatch(home,/data-native-card-fat/);
  assert.match(history,/data-action="toggle-day"/);assert.match(history,/data-action="edit-meal"/);
  const app=await readFile(path.join(out,'src/app.js'),'utf8');assert.match(app,/'favorites','recent'/);assert.match(app,/await newDraft\('repeat',source\)/);
  const css=await readFile(path.join(out,'native-panel.css'),'utf8');assert.match(css,/\.native-lane-track\{[^}]*overflow-x:auto/);assert.match(css,/\.native-lane-track \.quick-plus\{[^}]*width:44px;height:44px/);
 }finally{await rm(out,{recursive:true,force:true});}
});
