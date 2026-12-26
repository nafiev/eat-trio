import test from 'node:test';
import assert from 'node:assert/strict';
import {aiResponseError} from '../src/ai-capabilities.js';
import * as diag from '../src/ai-capabilities.js';
import {analyzeText} from '../src/photo-ai.js';
import {createConsentStore} from '../src/consent.js';
import {makeDraft} from '../src/journal.js';
import {todayKey} from '../src/domain.js';
import {renderCapture} from '../src/capture.js';
import {renderScreen} from '../src/screens.js';
const quota={state:'ready',dailyRemaining:3,lifetimeRemaining:10,resetAtUtc:'2026-12-28T00:00:00.000Z'};
const configured=(overrides={})=>({textConfigured:true,quota:{text:quota},fallback:{text:{configured:true,model:'openai/gpt-oss-120b'}},...overrides});
const result={name:'Synthetic meal',kcal:150,protein:10,fiber:3,portionLabel:'One serving',uncertainty:'Portion estimated'};
test('only an explicitly typed recognized provider error is eligible for Groq option',async()=>{
 for(const [status,code,kind,ok] of [[429,'PHOTO_RATE_LIMITED','text',true],[503,'PHOTO_PROVIDER_UNAVAILABLE','photo',true],[429,'AI_PROVIDER_BUSY','voice',true],[503,'AI_PROVIDER_UNAVAILABLE','voice',true],[429,null,'text',false],[429,'AI_QUOTA_DAILY','text',false],[503,'AI_QUOTA_UNAVAILABLE','voice',false],[422,'AI_PROVIDER_INVALID','voice',false],[429,'AI_CONSENT','text',false],[400,'PHOTO_PROVIDER_UNAVAILABLE','photo',false]]){
  const error=await aiResponseError(Response.json(code?{code}:{},{status}),true);
  assert.equal(diag.mayOfferGroq(error,kind),ok,code);
 }
});
test('fresh exact Groq capability with structured shared quota only; false/wrong model/legacy/malformed/cap fail closed',async()=>{
 for(const [payload,ok] of [[configured(),true],[configured({fallback:{text:{configured:false,model:null}}}),false],[configured({fallback:{text:{configured:true,model:'other'}}}),false],[configured({fallback:null}),false],[configured({quota:null}),false],[configured({quota:{text:{...quota,state:'daily-exhausted',dailyRemaining:0}}}),false]])assert.equal(await diag.groqAvailable('text',async()=>Response.json(payload)),ok);
});
test('only explicit separate Groq route sends specified input and exact pinned consent/model; revoke after GET blocks POST',async()=>{
 const calls=[],fetcher=async(url,o)=>{calls.push([url,o]);return Response.json(url==='/api/capabilities'?configured():result)};
 assert.deepEqual(await analyzeText({text:'Synthetic two eggs',consent:true,route:'groq',fetcher}),result);
 assert.deepEqual(calls.map(x=>[x[0],x[1].method]),[['/api/capabilities','GET'],['/api/fallback-analyze-text','POST']]);
 assert.equal(calls[1][1].headers['X-EatTrio-Consent'],'groq-text');assert.equal(calls[1][1].headers['X-EatTrio-Fallback-Model'],'openai/gpt-oss-120b');
 assert.deepEqual(JSON.parse(calls[1][1].body),{text:'Synthetic two eggs',consent:true});
 calls.length=0;let allowed=true;
 await assert.rejects(analyzeText({text:'Synthetic two eggs',consent:true,route:'groq',authorize:()=>allowed,fetcher:async(url,o)=>{calls.push([url,o]);allowed=false;return Response.json(configured())}}),e=>e.code==='AI_CONSENT');
 assert.equal(calls.length,1);
});
test('Groq permission is distinct provider and purpose; no default alternate UI and explicit first/next action, settings revoke',()=>{
 const m=new Map,c=createConsentStore({getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)});c.enable('text');
 assert.equal(c.has('groq-text'),false);assert.equal(c.enable('groq-text'),true);assert.equal(c.has('groq-voice'),false);c.revoke('groq-text');
 const date=todayKey(),draft=makeDraft({id:'synthetic',date,time:'12:00',mode:'text',now:new Date().toISOString()}),state={drafts:[draft],assets:[],meals:[]},ctx={state,date,view:'capture',activeDraftId:draft.id,consents:c.snapshot(),photoState:{}};
 assert.doesNotMatch(renderCapture(ctx),/groq-analyze/);
 assert.match(renderCapture({...ctx,photoState:{groqAvailable:true}}),/data-action="enable-groq-analyze-text"/);
 c.enable('groq-text');
 assert.match(renderCapture({...ctx,consents:c.snapshot(),photoState:{groqAvailable:true}}),/data-action="groq-analyze-text"/);
 assert.match(renderScreen({state,date,view:'ai-settings',consents:c.snapshot()}),/data-kind="groq-text"/);
});

test('Groq reviewed estimate is attributed compactly without repeating a long notice',()=>{
 const date=todayKey(),draft=makeDraft({id:'synthetic',date,time:'12:00',mode:'photo',now:new Date().toISOString()});
 const assumptions='One small bowl. '+ 'Reference portion and preparation uncertain. '.repeat(12);
 draft.name='Synthetic bowl';draft.base={kcal:150,protein:10,fiber:3};draft.provenance={kcal:'estimate',protein:'estimate',fiber:'estimate'};
 draft.note='Groq preview AI estimate assumptions: '+assumptions;
 const html=renderCapture({state:{drafts:[draft],assets:[],meals:[]},date,view:'review',activeDraftId:draft.id,notice:'Groq preview AI estimate assumptions: '+assumptions+' Confirm or edit all values before saving.'});
 assert.doesNotMatch(html,/data-capture-notice/);
 assert.match(html,/class="review-estimate">Groq preview estimate · check values/);
 assert.match(html,/class="muted review-assumptions">.{1,110}<\/p>/s);
 assert.match(html,/AI estimate assumptions: One small bowl/);
});
