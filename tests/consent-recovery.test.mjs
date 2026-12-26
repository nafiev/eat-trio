import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import {renderCapture} from '../src/capture.js';
import {renderScreen} from '../src/screens.js';
import {makeDraft} from '../src/journal.js';
import {todayKey} from '../src/domain.js';
const date=todayKey(), now=new Date().toISOString();
const init=(mode)=>makeDraft({id:'d1',mode,date,time:'12:30',now});
const state=drafts=>({version:1,meals:[],drafts,favorites:[],expenditures:[],days:[],assets:[],receipts:[]});
const storage=()=>{const m=new Map;return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k),m};};
test('explicit consent is separate, exact scope-version bound, revocable, no content and no persistence when storage fails',async()=>{
 const {createConsentStore,CONSENT_POLICY}=await import('../src/consent.js');const a=storage(),c=createConsentStore(a);
 assert.deepEqual(c.snapshot(),{photo:false,text:false,voice:false,'groq-text':false,'groq-voice':false,'groq-photo':false});assert.equal(c.enable('photo'),true);assert.equal(c.has('photo'),true);assert.equal(c.has('text'),false);assert.equal(c.has('voice'),false);
 assert.equal(createConsentStore(a).has('photo'),true);
 assert.equal(c.enable('text'),true);assert.equal(c.enable('voice'),true);assert.deepEqual(c.snapshot(),{photo:true,text:true,voice:true,'groq-text':false,'groq-voice':false,'groq-photo':false});
 const changed={...CONSENT_POLICY,photo:{...CONSENT_POLICY.photo,version:'changed-disclosure-v2'}};assert.equal(createConsentStore(a,changed).has('photo'),false);assert.equal(createConsentStore(a,changed).has('text'),true);
 assert.equal(c.revoke('photo'),true);assert.deepEqual(c.snapshot(),{photo:false,text:true,voice:true,'groq-text':false,'groq-voice':false,'groq-photo':false});assert.equal(c.enable('unknown'),false);
 for(const v of a.m.values())assert.doesNotMatch(v,/egg|meal note|recording bytes|secret/i);
 const bad=createConsentStore({getItem(){throw Error('blocked')},setItem(){throw Error('blocked')},removeItem(){throw Error('blocked')}});assert.equal(bad.enable('photo'),false);assert.equal(bad.has('photo'),false);
});
test('first explicit authorization is inline and per purpose, subsequent action uses same explicit button route without native popup',()=>{
 const draft=init('text');let html=renderCapture({state:state([draft]),date,view:'capture',activeDraftId:draft.id,consents:{text:false,photo:true,voice:true}});
 assert.match(html,/data-action="enable-analyze-text"/);assert.match(html,/Gemma/);assert.match(html,/Enable &amp; estimate/);assert.doesNotMatch(html,/data-action="analyze-text"/);
 html=renderCapture({state:state([draft]),date,view:'capture',activeDraftId:draft.id,consents:{text:true}});assert.match(html,/data-action="analyze-text"/);assert.doesNotMatch(html,/data-action="enable-analyze-text"/);
 const photo=init('photo');html=renderCapture({state:state([photo]),date,view:'capture',activeDraftId:photo.id,consents:{photo:false,text:true}});assert.match(html,/data-action="enable-analyze-photo"[^>]*disabled/);
 const voice=init('voice');html=renderCapture({state:state([voice]),date,view:'capture',activeDraftId:voice.id,consents:{voice:false,text:false},voiceState:{status:'recorded',supported:true,online:true}});assert.match(html,/data-action="enable-voice-send"/);assert.match(html,/Whisper/);
});
test('every saved draft is reachable and settings exposes purpose-specific revocation only for enabled purposes',()=>{
 const a={...init('text'),id:'draft-a',updatedAt:'2026-12-25T10:00:00Z'},b={...init('photo'),id:'draft-b',updatedAt:'2026-12-26T10:00:00Z'};
 const home=renderScreen({state:state([a,b]),date,view:'home'});
 assert.match(home,/data-action="resume" data-id="draft-b"/);assert.match(home,/data-action="resume" data-id="draft-a"/);
 const settings=renderScreen({state:state([]),date,view:'ai-settings',consents:{photo:true,text:false,voice:true}});
 assert.match(settings,/data-action="revoke-ai-consent" data-kind="photo"/);assert.match(settings,/data-action="revoke-ai-consent" data-kind="voice"/);assert.doesNotMatch(settings,/data-action="revoke-ai-consent" data-kind="text"/);
});
