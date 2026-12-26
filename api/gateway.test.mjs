import test from 'node:test';
import assert from 'node:assert/strict';
import {wavDuration,MAX_WAV_BYTES} from './voice.mjs';
import {makeGateway,LIMITS,quotaReserver} from './gateway.mjs';
const BASE='https://eat-trio.pages.dev';
function wav(seconds=1){
 const n=seconds*32000,b=new Uint8Array(44+n),v=new DataView(b.buffer);
 for(const [offset,s] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])b.set(new TextEncoder().encode(s),offset);
 v.setUint32(4,b.length-8,true);v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);v.setUint32(40,n,true);
 return b;
}
function dbMock(){
 const rows={},stats={reservations:0};
 return {stats,prepare(sql){if(/^SELECT/.test(sql)){return{async all(){return{results:['voice','photo','text'].map(provider=>{const r=rows[provider]||{calls:0,units:0,day:'',dayCalls:0};return{provider,lifetime_calls:r.calls,lifetime_units:r.units,day_utc:r.day,day_calls:r.dayCalls}})}}}}assert.match(sql,/UPDATE eattrio_ai_quota.*SET lifetime_calls=lifetime_calls\+1/s);
  return {bind(units,day,kind,calls,maxUnits,daily){return {async first(){const old=rows[kind]||{calls:0,units:0,day:'',dayCalls:0},n=old.day===day?old.dayCalls:0;if(old.calls>=calls||old.units+units>maxUnits||n>=daily)return null;rows[kind]={calls:old.calls+1,units:old.units+units,day,dayCalls:n+1};stats.reservations++;return {lifetime_calls:old.calls+1};}}}};
 }};
}
const env=(db=dbMock())=>({EATTRIO_AI_ENABLE:'1',EATTRIO_DEEPGRAM_NO_AUTORECHARGE_CONFIRMED:'1',EATTRIO_DEEPGRAM_API_KEY:'synthetic-test-key-not-real',EATTRIO_CF_WORKERS_FREE_CONFIRMED:'1',AI:{run:async()=>{throw Error('mock only');}},EATTRIO_AI_QUOTA:db,ASSETS:{fetch:async()=>new Response('static')}});
const req=(body=wav(),headers={})=>new Request(BASE+'/api/transcribe',{method:'POST',body,headers:{Origin:BASE,'X-EatTrio-Consent':'voice','Content-Type':'audio/wav',...headers}});
const clock=()=>new Date('2026-12-26T12:00:00Z');
const success=()=>Response.json({results:{channels:[{alternatives:[{transcript:' Oats, yogurt and berries. '}]}]}});
test('canonical WAV duration verified at sample count boundaries',()=>{
 assert.equal(wavDuration(wav(1)),1);assert.equal(wavDuration(wav(45)),45);assert.equal(wav(45).length,MAX_WAV_BYTES);
 for(const offset of [0,4,20,22,24,28,32,34,36,40]){const x=wav();x[offset]^=0xFF;assert.throws(()=>wavDuration(x));}
 assert.throws(()=>wavDuration(wav(46)));assert.throws(()=>wavDuration(wav(0)));
});
test('unconfigured key or billing gate fails closed before body or upstream',async()=>{
 let posts=0;const g=makeGateway({fetchImpl:async()=>{posts++;return success();},clock});
 const a=env();delete a.EATTRIO_DEEPGRAM_API_KEY;assert.equal((await g.fetch(req(),a)).status,503);
 const b=env();delete b.EATTRIO_DEEPGRAM_NO_AUTORECHARGE_CONFIRMED;assert.equal((await g.fetch(req(),b)).status,503);
 assert.equal(posts,0);assert.equal(a.EATTRIO_AI_QUOTA.stats.reservations,0);
});
test('cross-site or missing explicit consent rejected; no CORS or provider calls',async()=>{
 let posts=0;const g=makeGateway({fetchImpl:async()=>{posts++;return success();},clock});
 for(const h of [{Origin:'https://other.example'},{'X-EatTrio-Consent':''}]){const r=await g.fetch(req(wav(),h),env());assert.equal(r.status,403);assert.equal(r.headers.get('Access-Control-Allow-Origin'),null);}
 assert.equal(posts,0);
});
test('validated audio reserves persistent cap before one fixed no-retention Deepgram POST',async()=>{
 const e=env();let calls=0;
 const g=makeGateway({clock,fetchImpl:async(url,opt)=>{
  calls++;assert.equal(e.EATTRIO_AI_QUOTA.stats.reservations,1);const u=new URL(url);
  assert.equal(u.origin,'https://api.deepgram.com');assert.equal(u.pathname,'/v1/listen');
  assert.equal(u.searchParams.get('mip_opt_out'),'true');assert.equal(u.searchParams.get('redact_usage'),'true');
  assert.equal(u.searchParams.get('model'),'nova-3');assert.equal(opt.redirect,'error');
  assert.equal(opt.headers['Content-Type'],'audio/wav');assert.equal(wavDuration(opt.body),1);return success();
 }});
 const r=await g.fetch(req(),e);assert.equal(r.status,200);assert.deepEqual(await r.json(),{text:'Oats, yogurt and berries.'});assert.equal(r.headers.get('Cache-Control'),'no-store');assert.equal(calls,1);
});
test('compressed or over-duration uploads rejected before reservation',async()=>{
 let calls=0;const g=makeGateway({clock,fetchImpl:async()=>{calls++;return success();}}),e=env();
 for(const r of [req(wav(),{'Content-Type':'audio/webm'}),req(wav(46)),req(new Uint8Array(100))])assert.ok([400,413].includes((await g.fetch(r,e)).status));
 assert.equal(calls,0);assert.equal(e.EATTRIO_AI_QUOTA.stats.reservations,0);
});
test('provider 402/429/invalid transcript/timeout are explicit errors, never retried',async()=>{
 for(const result of [new Response('private provider response',{status:402}),new Response('private provider response',{status:429}),Response.json({results:{}}),null]){
 const e=env();let calls=0;const g=makeGateway({clock,fetchImpl:async()=>{calls++;if(!result)throw Error('private upstream diagnostics');return result;}});
 const r=await g.fetch(req(),e);assert.equal(r.status,result?.status===429?429:503);const payload=await r.json();assert.ok(payload.error);if(result?.status===402||result?.status===429)assert.equal(payload.code,'AI_PROVIDER_BUSY');assert.doesNotMatch(JSON.stringify(payload),/private upstream|private provider/);assert.equal(calls,1);assert.equal(e.EATTRIO_AI_QUOTA.stats.reservations,1);
 }
});
test('empty speech is not successful transcription',async()=>{
 const g=makeGateway({clock,fetchImpl:async()=>Response.json({results:{channels:[{alternatives:[{transcript:'   '}]}]}})});
 const r=await g.fetch(req(),env());assert.equal(r.status,422);assert.equal((await r.json()).text,undefined);
});
test('daily and lifetime caps never replenish across days or concurrent calls',async()=>{
 const e=env();let now='2026-12-26',reserve=quotaReserver(e,()=>new Date(now+'T12:00:00Z'));
 const first=await Promise.allSettled(Array.from({length:LIMITS.voice.daily+8},()=>reserve('voice',45)));
 assert.equal(first.filter(x=>x.status==='fulfilled').length,LIMITS.voice.daily);
 now='2026-12-27';const second=await Promise.allSettled(Array.from({length:LIMITS.voice.calls-LIMITS.voice.daily+8},()=>reserve('voice',45)));
 assert.equal(second.filter(x=>x.status==='fulfilled').length,LIMITS.voice.calls-LIMITS.voice.daily);
 now='2026-12-31';await assert.rejects(reserve('voice',1),/allowance/);
 assert.equal(e.EATTRIO_AI_QUOTA.stats.reservations,LIMITS.voice.calls);
});
test('quota storage failure blocks actual provider request',async()=>{
 const e=env({prepare(){throw Error('database error');}});let calls=0;const g=makeGateway({clock,fetchImpl:async()=>{calls++;return success();}});
 assert.equal((await g.fetch(req(),e)).status,503);assert.equal(calls,0);
});
test('photo requires actual enabled handler and explicit consent; no fabricated output',async()=>{
 const e=env();let calls=0;const g=makeGateway({clock,photoHandler:async(x,{reserveQuota})=>{calls++;await reserveQuota('photo',1);return {name:'synthetic fixture',kcal:120,protein:4,fiber:3,portionLabel:'1 bowl',uncertainty:'Estimate only'};}});
 const make=(consent)=>new Request(BASE+'/api/analyze-photo',{method:'POST',headers:{Origin:BASE,'X-EatTrio-Consent':'photo','Content-Type':'application/json'},body:JSON.stringify({image:'data:image/jpeg;base64,fixture',note:'',consent})});
 assert.equal((await g.fetch(make(false),e)).status,403);const r=await g.fetch(make(true),e);assert.equal(r.status,200);assert.equal((await r.json()).kcal,120);assert.equal(calls,1);
 const off=env();delete off.EATTRIO_CF_WORKERS_FREE_CONFIRMED;assert.equal((await g.fetch(make(true),off)).status,503);assert.equal(calls,1);
});

test('actual service entry integrates exact Gemma adapter with atomic quota permit, unknown nutrient preserved',async()=>{
 const entry=(await import('./worker-entry.mjs')).default, e=env();let calls=0;
 const fixture= {name:'Synthetic bowl',kcal:250,protein:12.5,fiber:null,portionLabel:'One bowl',uncertainty:'Fiber unknown.'};
 e.AI.run=async(model,input)=>{calls++;assert.equal(model,'@cf/google/gemma-4-26b-a4b-it');assert.equal(input.store,false);assert.equal(input.chat_template_kwargs.enable_thinking,false);assert.equal(e.EATTRIO_AI_QUOTA.stats.reservations,1);return {model,choices:[{finish_reason:'stop',message:{content:JSON.stringify(fixture)}}]};};
 const make=()=>new Request(BASE+'/api/analyze-photo',{method:'POST',headers:{Origin:BASE,'X-EatTrio-Consent':'photo','Content-Type':'application/json'},body:JSON.stringify({image:'data:image/jpeg;base64,/9j/wAALCAABAAEBAREA/9oACAEBAAA/AAH/2Q==',note:'Synthetic bowl',consent:true})});
 const r=await entry.fetch(make(),e);assert.equal(r.status,200);assert.deepEqual(await r.json(),fixture);assert.equal(calls,1);
 delete e.EATTRIO_CF_WORKERS_FREE_CONFIRMED;const off=await entry.fetch(make(),e);assert.equal(off.status,503);assert.equal(calls,1);
});

test('hosted Nova-3 uses exact raw WAV stream and no direct credential/network',async()=>{
 const e=env();e.EATTRIO_VOICE_PROVIDER='cloudflare-nova3';delete e.EATTRIO_DEEPGRAM_API_KEY;delete e.EATTRIO_DEEPGRAM_NO_AUTORECHARGE_CONFIRMED;
 let upstream=0,direct=0;e.AI.run=async(model,args,opts)=>{upstream++;assert.equal(e.EATTRIO_AI_QUOTA.stats.reservations,1);assert.equal(model,'@cf/deepgram/nova-3');assert.equal(args.audio.contentType,'audio/wav');assert.equal(args.detect_language,true);assert.equal(args.language,undefined);assert.equal(args.mip_opt_out,true);assert.equal(opts.returnRawResponse,true);assert.equal(wavDuration(new Uint8Array(await new Response(args.audio.body).arrayBuffer())),1);return success();};
 const g=makeGateway({clock,fetchImpl:async()=>{direct++;throw Error('must not call direct');}});
 const c=await g.fetch(new Request(BASE+'/api/capabilities'),e);assert.equal((await c.json()).voiceProvider,'cloudflare-nova3');
 const r=await g.fetch(req(),e);assert.equal(r.status,200);assert.deepEqual(await r.json(),{text:'Oats, yogurt and berries.'});assert.equal(upstream,1);assert.equal(direct,0);
 delete e.EATTRIO_CF_WORKERS_FREE_CONFIRMED;assert.equal((await g.fetch(req(),e)).status,503);assert.equal(upstream,1);assert.equal(direct,0);
});
test('hosted voice fails closed without fallback even if direct is configured',async()=>{
 const e=env();e.EATTRIO_VOICE_PROVIDER='cloudflare-nova3';let direct=0,hosted=0;
 const g=makeGateway({clock,fetchImpl:async()=>{direct++;return success();}});
 for(const result of [new Response('private upstream',{status:429}),Response.json({results:{}}),Response.json({results:{channels:[{alternatives:[{transcript:'   '}]}]}})]){
  e.AI.run=async()=>{hosted++;return result;};const r=await g.fetch(req(),e);assert.ok([422,429,503].includes(r.status));const payload=await r.json();if(result.status===429){assert.equal(r.status,429);assert.equal(payload.code,'AI_PROVIDER_BUSY');}assert.doesNotMatch(JSON.stringify(payload),/private upstream/);
 }
 assert.equal(hosted,3);assert.equal(direct,0);assert.equal(e.EATTRIO_AI_QUOTA.stats.reservations,3);
});

test('hosted Whisper exact zero-cost gated binding, autodetect, bounded WAV and bounded metadata output',async()=>{
 const e=env();e.EATTRIO_VOICE_PROVIDER='cloudflare-whisper-v3-turbo';delete e.EATTRIO_DEEPGRAM_API_KEY;delete e.EATTRIO_DEEPGRAM_NO_AUTORECHARGE_CONFIRMED;
 let upstream=0,direct=0;const audio=wav(45);
 e.AI.run=async(model,args,opts)=>{
  upstream++;assert.equal(e.EATTRIO_AI_QUOTA.stats.reservations,1);assert.equal(model,'@cf/openai/whisper-large-v3-turbo');
  assert.equal(args.task,'transcribe');assert.equal(args.language,undefined);assert.equal(args.vad_filter,true);assert.equal(args.condition_on_previous_text,false);assert.equal(opts.returnRawResponse,true);
  assert.deepEqual(new Uint8Array(Buffer.from(args.audio,'base64')),audio);
  return Response.json({text:'  Рис и курица.  ',transcription_info:{language:'ru'},segments:[{text:'private metadata'}]});
 };
 const g=makeGateway({clock,fetchImpl:async()=>{direct++;throw Error('must not call direct');}});
 const c=await g.fetch(new Request(BASE+'/api/capabilities'),e);assert.equal((await c.json()).voiceProvider,'cloudflare-whisper-v3-turbo');
 const r=await g.fetch(req(audio),e);assert.equal(r.status,200);assert.deepEqual(await r.json(),{text:'Рис и курица.',detection:{language:'ru'}});assert.equal(upstream,1);assert.equal(direct,0);
 delete e.EATTRIO_CF_WORKERS_FREE_CONFIRMED;assert.equal((await g.fetch(req(),e)).status,503);assert.equal(upstream,1);assert.equal(e.EATTRIO_AI_QUOTA.stats.reservations,1);
});
test('hosted Whisper verified one-shot response variants; never falls through to direct',async()=>{
 const e=env();e.EATTRIO_VOICE_PROVIDER='cloudflare-whisper-v3-turbo';let direct=0,hosted=0;
 const g=makeGateway({clock,fetchImpl:async()=>{direct++;return success();}});
 for(const [response,status] of [[{text:'Rice.'},200],[new Response('private provider',{status:429}),429],[{text:'   '},422],[{text:'\u0000\u0009'},422],[{text:1},503],[{text:'x'.repeat(2001)},503],[{text:'good',other:'x'.repeat(200001)},503],[success(),503],[{text:'Hallucinated speech',segments:[{no_speech_prob:0.9}]},422]]){
  e.AI.run=async()=>{hosted++;return response;};
  const r=await g.fetch(req(),e);assert.equal(r.status,status);const body=await r.text();assert.doesNotMatch(body,/private provider|Hallucinated speech/);
  if(status===200)assert.deepEqual(JSON.parse(body),{text:'Rice.'});else assert.equal(JSON.parse(body).text,undefined);
 }
 e.AI.run=async()=>{hosted++;throw Object.assign(Error('provider secret'),{status:429});};
 const r=await g.fetch(req(),e);assert.equal(r.status,429);const err=await r.json();assert.equal(err.code,'AI_PROVIDER_BUSY');assert.doesNotMatch(JSON.stringify(err),/provider secret/);
 assert.equal(hosted,10);assert.equal(direct,0);assert.equal(e.EATTRIO_AI_QUOTA.stats.reservations,10);
});
test('hosted Whisper invalid WAV and quota failure do not contact binding',async()=>{
 const e=env();e.EATTRIO_VOICE_PROVIDER='cloudflare-whisper-v3-turbo';let hosted=0;e.AI.run=async()=>{hosted++;return {text:'must not run'};};
 const g=makeGateway({clock});assert.equal((await g.fetch(req(wav(46)),e)).status,413);
 assert.equal(e.EATTRIO_AI_QUOTA.stats.reservations,0);
 e.EATTRIO_AI_QUOTA={prepare(){throw Error('private database error');}};
 assert.equal((await g.fetch(req(),e)).status,503);assert.equal(hosted,0);
});

test('Whisper returns optional sanitized detected language and low-confidence caution, never fabricated metadata',async()=>{
 const e=env();e.EATTRIO_VOICE_PROVIDER='cloudflare-whisper-v3-turbo';let i=0;
 const cases=[{text:'Два яйца',transcription_info:{language:'ru',language_probability:0.42},segments:[{avg_logprob:-0.8}]},{text:'Eggs',transcription_info:{language:'en',language_probability:0.96},segments:[{avg_logprob:-1.4}]},{text:'Eggs',transcription_info:{language:'<script>',language_probability:5}},{text:'Eggs',transcription_info:{language:'en',language_probability:0.93},segments:[{avg_logprob:-0.2}]}];
 e.AI.run=async(model,body)=>{assert.equal(model,'@cf/openai/whisper-large-v3-turbo');assert.equal(body.language,undefined);return cases[i++];};
 const g=makeGateway();const req=()=>new Request(BASE+'/api/transcribe',{method:'POST',headers:{origin:BASE,'content-type':'audio/wav','x-eattrio-consent':'voice'},body:wav()});
 for(const expected of [{text:'Два яйца',detection:{language:'ru',needsReview:true}},{text:'Eggs',detection:{language:'en',needsReview:true}},{text:'Eggs'},{text:'Eggs',detection:{language:'en'}}]){const res=await g.fetch(req(),e);assert.equal(res.status,200);assert.deepEqual(await res.json(),expected);}
 assert.equal(i,4);
});


test('production entry cannot switch voice provider after capability or reinterpret consent; cached client stays pinned',async()=>{
 const entry=(await import('./worker-entry.mjs')).default,e=env();e.EATTRIO_VOICE_PROVIDER='cloudflare-whisper-v3-turbo';let calls=0;e.AI.run=async(model)=>{calls++;assert.equal(model,'@cf/openai/whisper-large-v3-turbo');return {text:'Eggs'};};
 const cap=new Request(BASE+'/api/capabilities');assert.equal((await (await entry.fetch(cap,e)).json()).voiceProvider,'cloudflare-whisper-v3-turbo');
 const pin={'X-EatTrio-Voice-Provider':'cloudflare-whisper-v3-turbo'};assert.equal((await entry.fetch(req(wav(),{'X-EatTrio-Voice-Provider':'cloudflare-nova3'}),e)).status,403);assert.equal(calls,0);assert.equal(e.EATTRIO_AI_QUOTA.stats.reservations,0);
 e.EATTRIO_VOICE_PROVIDER='cloudflare-nova3';assert.equal((await (await entry.fetch(cap,e)).json()).voiceConfigured,false);assert.equal((await entry.fetch(req(wav(),pin),e)).status,503);assert.equal((await entry.fetch(req(),e)).status,503);assert.equal(calls,0);assert.equal(e.EATTRIO_AI_QUOTA.stats.reservations,0);
 e.EATTRIO_VOICE_PROVIDER='deepgram-direct';assert.equal((await entry.fetch(req(),e)).status,503);assert.equal(calls,0);
 e.EATTRIO_VOICE_PROVIDER='cloudflare-whisper-v3-turbo';assert.equal((await entry.fetch(req(wav(),pin),e)).status,200);assert.equal((await entry.fetch(req(),e)).status,200);assert.equal(calls,2);assert.equal(e.EATTRIO_AI_QUOTA.stats.reservations,2);
});
