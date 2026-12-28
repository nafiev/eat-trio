import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzePhotoIngredients,analyzeTextIngredients,analyzeText} from '../src/photo-ai.js';
const v2={name:'Synthetic meal',ingredients:[{name:'Rice',grams:100,per100g:{kcal:120,protein:3,fiber:null,fat:0,carbs:25}}],uncertainty:'Estimate only'};
const q={state:'ready',dailyRemaining:2,lifetimeRemaining:10,resetAtUtc:'2027-01-01T00:00:00.000Z'},cap={version:2,model:'@cf/google/gemma-4-26b-a4b-it',textConfigured:true,photoConfigured:true,quota:{text:q,photo:q}};
function f(c=cap,output=v2){const calls=[];return {calls,fetcher:async(path,options)=>{calls.push([path,options]);return Response.json(options.method==='GET'?c:output)}}}
test('native-capable client explicitly selects v2, verifies capability and preserves original consent; no fallback',async()=>{
 let x=f();assert.deepEqual(await analyzeTextIngredients({text:'Synthetic',consent:true,fetcher:x.fetcher}),v2);assert.deepEqual(x.calls.map(([path])=>path),['/api/v2/capabilities','/api/v2/analyze-text']);assert.equal(x.calls[1][1].headers['X-EatTrio-Consent'],'text');
 const jpeg='/9j/wAALCAABAAEBAREA/9oACAEBAAA/AAH/2Q==';x=f();assert.deepEqual(await analyzePhotoIngredients({asset:{mime:'image/jpeg',data:jpeg},note:'synthetic',consent:true,prepare:async()=>({mime:'image/jpeg',data:jpeg}),fetcher:x.fetcher}),v2);assert.deepEqual(x.calls.map(([path])=>path),['/api/v2/capabilities','/api/v2/analyze-photo']);
});
test('no consent, revoked consent, disabled/wrong version or model, invalid quota and aggregate response fail closed',async()=>{
 let x=f();await assert.rejects(analyzeTextIngredients({text:'Synthetic',consent:false,fetcher:x.fetcher}));assert.equal(x.calls.length,0);
 for(const c of [{...cap,version:1},{...cap,textConfigured:false},{...cap,model:'other'},{...cap,quota:null}]){
  x=f(c);await assert.rejects(analyzeTextIngredients({text:'Synthetic',consent:true,fetcher:x.fetcher}));assert.equal(x.calls.length,1);
 }
 x=f();await assert.rejects(analyzeTextIngredients({text:'Synthetic',consent:true,authorize:()=>false,fetcher:x.fetcher}));assert.equal(x.calls.length,1);
 x=f(cap,{name:'Legacy',kcal:120,protein:3,fiber:null,portionLabel:'100 g',uncertainty:'Estimate'});await assert.rejects(analyzeTextIngredients({text:'Synthetic',consent:true,fetcher:x.fetcher}));assert.equal(x.calls.length,2);
 x=f();await assert.rejects(analyzeTextIngredients({text:'Synthetic',consent:true,route:'groq',fetcher:x.fetcher}));assert.equal(x.calls.length,0);
});
test('native Settings uses exact V2 text/photo availability and unchanged voice, never legacy aggregate',async()=>{
 const {readNativeAiAvailability,readAiAvailability}=await import('../src/ai-capabilities.js');
 const voiceQ={...q,lifetimeSecondsRemaining:30};
 const legacy={textConfigured:true,photoConfigured:true,voiceConfigured:true,voiceProvider:'cloudflare-whisper-v3-turbo',quota:{text:q,photo:q,voice:voiceQ}};
 const disabled={...cap,textConfigured:false,photoConfigured:false,model:null};
 const fetcher=async path=>Response.json(path==='/api/capabilities'?legacy:disabled);
 assert.equal((await readAiAvailability(fetcher)).text.state,'ready');
 const native=await readNativeAiAvailability(fetcher);
 assert.equal(native.text.state,'not-configured');assert.equal(native.photo.state,'not-configured');assert.equal(native.voice.state,'ready');
 const enabled=await readNativeAiAvailability(async path=>Response.json(path==='/api/capabilities'?legacy:cap));
 assert.equal(enabled.text.state,'ready');assert.equal(enabled.photo.state,'ready');
 const missing=await readNativeAiAvailability(async path=>path==='/api/capabilities'?Response.json(legacy):Response.json({}, {status:404}));
 assert.equal(missing.text.state,'unavailable');assert.equal(missing.voice.state,'ready');
});
