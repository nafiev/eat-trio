import test from 'node:test';
import assert from 'node:assert/strict';
import * as diag from '../src/ai-capabilities.js';
import {analyzeText} from '../src/photo-ai.js';
const resetAtUtc='2026-12-27T00:00:00.000Z',snapshot=(state)=>({textConfigured:true,quota:{text:{state,dailyRemaining:state==='daily-exhausted'?0:5,lifetimeRemaining:state==='lifetime-exhausted'?0:70,resetAtUtc}}});
test('server says daily or lifetime exhausted, preflight stops before POST and shows reset only for daily',async()=>{
 for(const state of ['daily-exhausted','lifetime-exhausted','unavailable']){
  let posts=0;await assert.rejects(analyzeText({text:'2 eggs',consent:true,fetcher:async(url,opt)=>{if(opt.method==='POST')posts++;return Response.json(snapshot(state));}}),e=>e.code==={ 'daily-exhausted':'AI_QUOTA_DAILY','lifetime-exhausted':'AI_QUOTA_LIFETIME','unavailable':'AI_QUOTA_UNAVAILABLE'}[state]);
  assert.equal(posts,0);
 }
});
test('client maps only fixed error codes, ignores upstream arbitrary messages and distinguishes provider',async()=>{
 for(const [code,expect] of [['AI_PROVIDER_BUSY',/provider.*busy/i],['AI_QUOTA_DAILY',/00:00 UTC/i],['PHOTO_METADATA_NOT_STRIPPED',/photo/i]]){
  const fetcher=async(url)=>url==='/api/capabilities'?Response.json({textConfigured:true}):Response.json({error:'PRIVATE_MARKER',code,resetAtUtc},{status:429});
  await assert.rejects(analyzeText({text:'2 eggs',consent:true,fetcher}),e=>e.code===code&&expect.test(diag.aiFailureMessage(e,'text'))&&!diag.aiFailureMessage(e,'text').includes('PRIVATE_MARKER'));
 }
});
test('missing configured, offline/network and invalid response are distinct fixed diagnostics',async()=>{
 for(const [fetcher,code] of [[async()=>Response.json({textConfigured:false}),'AI_CONFIG_UNAVAILABLE'],[async()=>{throw new TypeError('PRIVATE_NETWORK')},'AI_NETWORK'],[async url=>url==='/api/capabilities'?Response.json({textConfigured:true}):Response.json({name:'bad'}),'AI_PROVIDER_INVALID']]){
  await assert.rejects(analyzeText({text:'2 eggs',consent:true,fetcher}),e=>e.code===code&&!diag.aiFailureMessage(e,'text').includes('PRIVATE_NETWORK'));
 }
});

test('malformed quota snapshots and oversized error body fail closed with no POST and no arbitrary copy',async()=>{
 const malformed={textConfigured:true,quota:{text:{state:'ready',dailyRemaining:0,lifetimeRemaining:70,resetAtUtc}}};let posts=0;
 await assert.rejects(analyzeText({text:'2 eggs',consent:true,fetcher:async(url,o)=>{if(o.method==='POST')posts++;return Response.json(malformed)}}),e=>e.code==='AI_QUOTA_UNAVAILABLE');
 assert.equal(posts,0);
 const error=await diag.aiResponseError(Response.json({error:'PRIVATE_MARKER'.repeat(400),code:'AI_QUOTA_DAILY'},{status:429}));
 assert.equal(error.code,'AI_PROVIDER_BUSY');assert.doesNotMatch(diag.aiFailureMessage(error,'text'),/PRIVATE_MARKER/);
});

test('explicit availability read returns sanitized counts, never raw diagnostics and never POST',async()=>{
 const rows={photo:{state:'ready',dailyRemaining:7,lifetimeRemaining:47,resetAtUtc},text:{state:'daily-exhausted',dailyRemaining:0,lifetimeRemaining:70,resetAtUtc},voice:{state:'ready',dailyRemaining:3,lifetimeRemaining:51,lifetimeSecondsRemaining:2651,resetAtUtc}};
 const methods=[];const r=await diag.readAiAvailability(async(url,opts)=>{assert.equal(url,'/api/capabilities');methods.push(opts.method);return Response.json({photoConfigured:true,textConfigured:true,voiceConfigured:true,voiceProvider:'cloudflare-whisper-v3-turbo',quota:rows,extra:'PRIVATE_MARKER'})});
 assert.deepEqual(methods,['GET']);assert.deepEqual(r.photo,rows.photo);assert.deepEqual(r.text,rows.text);assert.deepEqual(r.voice,rows.voice);assert.doesNotMatch(JSON.stringify(r),/PRIVATE_MARKER/);
 const old=await diag.readAiAvailability(async()=>Response.json({photoConfigured:true,textConfigured:true,voiceConfigured:false}));assert.equal(old.photo.state,'unavailable');assert.equal(old.voice.state,'not-configured');
});
