import test from 'node:test';
import assert from 'node:assert/strict';
import {renderScreen} from '../src/screens.js';
import {renderCapture,consumedInputValue} from '../src/capture.js';
import {todayKey} from '../src/domain.js';
const date=todayKey(), state={version:1,meals:[],drafts:[],favorites:[],expenditures:[],days:[],assets:[],receipts:[]};
const draft={id:'d1',name:'Rice bowl',note:'AI estimate assumptions: one bowl. Oil uncertain.',mode:'photo',date,time:'00:45',assetId:null,portion:{amount:150,baseAmount:100,unit:'g'},base:{kcal:120,protein:0,fiber:null},provenance:{kcal:'estimate',protein:'manual',fiber:'unknown'}};
const capture=(mode,view,extra={})=>renderCapture({state:{...state,drafts:[{...draft,mode}]},date,view,activeDraftId:'d1',...extra});
test('review shows exactly three editable consumed totals separately from advanced reference values and fixed single Save',()=>{
 const html=capture('photo','review');
 assert.match(html,/class="review-nutrition"/);
 assert.match(html,/data-draft-field="total.kcal"[^>]*value="180"/);
 assert.match(html,/data-draft-field="total.protein"[^>]*value="0"/);
 assert.match(html,/data-draft-field="total.fiber"[^>]*value=""/);
 assert.match(html,/<details[^>]*>.*?Reference &amp; sources/s);
 assert.match(html,/data-draft-field="base.kcal"[^>]*value="120"/);
 assert.match(html,/class="capture-primary[^"]*"[^>]*>.*?data-action="save-meal"/s);
 assert.equal((html.match(/data-action="save-meal"/g)||[]).length,1);
});
test('capture action dock keeps purpose scope and explicit opt-in, primary once',()=>{
 const html=capture('text','capture',{consents:{}});
 assert.match(html,/class="capture-primary[^"]*"[^>]*>.*?Gemma.*?data-action="enable-analyze-text"/s);
 assert.equal((html.match(/data-action="enable-analyze-text"/g)||[]).length,1);
 assert.match(html,/data-action="to-review"/);
});
test('one editable description after voice applied; sticky explicit estimate, no automatic send',()=>{
 const html=capture('voice','capture',{voiceState:{status:'review',supported:true,transcriptApplied:true,audioUrl:'blob:local'},consents:{text:true,voice:true}});
 assert.equal((html.match(/data-draft-field="note"/g)||[]).length,1);
 assert.doesNotMatch(html,/data-voice-transcript|data-action="voice-use"/);
 assert.match(html,/class="capture-primary[^"]*"[^>]*>.*?data-action="analyze-text"/s);
});
test('settings has compact routes and AI/target controls live in distinct subviews',()=>{
 const ctx={state,date,targets:{kcal:2000,protein:75,fiber:25},consents:{photo:true}};
 const h=renderScreen({...ctx,view:'settings'});
 for(const v of ['target-settings','ai-settings','backup','install','about'])assert.match(h,new RegExp('data-view="'+v+'"'));
 assert.doesNotMatch(h,/id="targets-form"|data-action="revoke-ai-consent"/);
 assert.match(renderScreen({...ctx,view:'target-settings'}),/id="targets-form"/);
 assert.match(renderScreen({...ctx,view:'ai-settings'}),/data-action="revoke-ai-consent" data-kind="photo"/);
});
test('home uses one Set goals route, no repeated visible No target set / Logged intake while aria semantics remain',()=>{
 const h=renderScreen({state,date,view:'home',targets:{kcal:null,protein:null,fiber:null}});
 assert.equal((h.match(/>Set goals</g)||[]).length,1);
 assert.doesNotMatch(h,/>No target set</);
 assert.doesNotMatch(h,/>Logged intake</);
 assert.match(h,/aria-label="Calories, Intake unknown, No target set/);
 assert.match(h,/class="nav-tab"/);
});

test('consumed display removes floating tails without making known tiny amounts zero',()=>{assert.equal(consumedInputValue(0.1*3),"0.3");assert.equal(consumedInputValue(123.45),"123.45");assert.equal(consumedInputValue(0),"0");assert.equal(consumedInputValue(null),"");assert.ok(Number(consumedInputValue(1e-9))>0);});