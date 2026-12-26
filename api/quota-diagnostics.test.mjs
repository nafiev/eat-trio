import test from 'node:test';
import assert from 'node:assert/strict';
import {makeGateway,LIMITS,quotaReserver} from './gateway.mjs';
import {estimateCloudflareGemmaText} from './TEXT_cloudflare.mjs';
import {estimateCloudflareGemmaPhoto} from './PHOTO_cloudflare.mjs';
const BASE='https://eat-trio.pages.dev',NOW='2026-12-26T17:42:00Z',clock=()=>new Date(NOW),CAP=()=>new Request(BASE+'/api/capabilities');
const row=(provider,lifetime_calls,lifetime_units,day_calls,day_utc='2026-12-26')=>({provider,lifetime_calls,lifetime_units,day_calls,day_utc});
function db(rows=[row('photo',3,3,3),row('text',14,14,14),row('voice',12,61,12)]){
 const stats={reads:0,writes:0};return {stats,prepare(sql){
  if(/^SELECT\b/.test(sql)){stats.reads++;return{async all(){assert.match(sql,/eattrio_ai_quota/);assert.match(sql,/eattrio_ai_text_quota/);return{results:rows.map(x=>({...x}))}}};}
  assert.match(sql,/^UPDATE\b/);return{bind(units,day,kind,maxCalls,maxUnits,daily){return {async first(){stats.writes++;const r=rows.find(x=>x.provider===kind);if(!r||r.lifetime_calls>=maxCalls||r.lifetime_units+units>maxUnits||(r.day_utc===day&&r.day_calls>=daily))return null;r.lifetime_calls++;r.lifetime_units+=units;r.day_calls=r.day_utc===day?r.day_calls+1:1;r.day_utc=day;return{lifetime_calls:r.lifetime_calls}}}}};
 }};
}
const env=(dbInstance=db(),run=async()=>{throw Error('Do not call model')})=>({EATTRIO_AI_ENABLE:'1',EATTRIO_CF_WORKERS_FREE_CONFIRMED:'1',EATTRIO_VOICE_PROVIDER:'cloudflare-whisper-v3-turbo',AI:{run},EATTRIO_AI_QUOTA:dbInstance});
const g=makeGateway({clock,photoHandler:estimateCloudflareGemmaPhoto,textHandler:estimateCloudflareGemmaText,requiredVoiceProvider:'cloudflare-whisper-v3-turbo'});
const post=(kind,body)=>new Request(BASE+'/api/analyze-'+kind,{method:'POST',headers:{Origin:BASE,'Content-Type':'application/json','X-EatTrio-Consent':kind},body:JSON.stringify(body)});
const validPhoto={image:'data:image/jpeg;base64,/9j/wAALCAABAAEBAREA/9oACAEBAAA/AAH/2Q==',note:'synthetic bowl',consent:true};
test('read-only capabilities distinguish daily limits, lifetime units, reset UTC and do not save requests',async()=>{
 const d=db();const r=await g.fetch(CAP(),env(d));assert.equal(r.status,200);assert.equal(r.headers.get('Cache-Control'),'no-store');
 const x=await r.json();assert.equal(x.textConfigured,true);assert.equal(x.voiceConfigured,true);assert.equal(x.quota.photo.dailyRemaining,17);assert.equal(x.quota.text.dailyRemaining,16);
 assert.deepEqual(x.quota.voice,{state:'ready',dailyRemaining:18,lifetimeRemaining:48,lifetimeSecondsRemaining:2639,resetAtUtc:'2026-12-27T00:00:00.000Z'});
 assert.deepEqual(d.stats,{reads:1,writes:0});
});
test('UTC rollover read counts current day without resetting stored row; missing/corrupt fail closed',async()=>{
 const d=db([row('photo',49,49,10,'2026-12-25'),row('text',100,100,20,'2026-12-25'),row('voice',2,-5,1)]);const x=await (await g.fetch(CAP(),env(d))).json();
 assert.equal(x.quota.photo.dailyRemaining,LIMITS.photo.daily);assert.equal(x.quota.photo.lifetimeRemaining,1);assert.equal(x.quota.photo.state,'ready');
 assert.equal(x.quota.text.state,'lifetime-exhausted');assert.equal(x.quota.voice.state,'unavailable');assert.equal(d.stats.writes,0);
 const outage=await (await g.fetch(CAP(),env({prepare(){throw Error('PRIVATE_D1')}}))).json();
 assert.equal(outage.quota.photo.state,'unavailable');assert.equal(outage.quota.voice.dailyRemaining,null);assert.doesNotMatch(JSON.stringify(outage),/PRIVATE_D1/);
});
test('atomically rejected reservation reports daily or permanent lifetime, not provider capacity or retry',async()=>{
 for(const [r,code] of [[row('text',30,30,30),'AI_QUOTA_DAILY'],[row('text',100,100,0),'AI_QUOTA_LIFETIME']]){
  let calls=0;const d=db([r]);const out=await g.fetch(post('text',{text:'2 eggs',consent:true}),env(d,async()=>{calls++}));
  assert.equal(out.status,429);const x=await out.json();assert.equal(x.code,code);if(code==='AI_QUOTA_DAILY')assert.equal(x.resetAtUtc,'2026-12-27T00:00:00.000Z');else assert.equal(x.resetAtUtc,undefined);
  assert.equal(calls,0);assert.equal(d.stats.writes,1);
 }
 const d=db([row('photo',50,50,1)]);const r=await g.fetch(post('photo',validPhoto),env(d));assert.equal(r.status,429);assert.equal((await r.json()).code,'AI_QUOTA_LIFETIME');
 const short=db([row('voice',1,2699,1)]);await assert.rejects(quotaReserver(env(short),clock)('voice',2),e=>e.code==='AI_QUOTA_LIFETIME');
});
test('provider 429 distinct from quota, malformed photo before ledger and no raw body returned',async()=>{
 let calls=0;const d=db();
 const r=await g.fetch(post('text',{text:'2 eggs',consent:true}),env(d,async()=>{calls++;throw Object.assign(Error('PRIVATE_PROVIDER'),{status:429})}));
 assert.equal(r.status,429);const out=await r.json();assert.equal(out.code,'AI_PROVIDER_BUSY');assert.doesNotMatch(JSON.stringify(out),/PRIVATE_PROVIDER/);assert.equal(calls,1);assert.equal(d.stats.writes,1);
 const x=await g.fetch(post('photo',{image:'PRIVATE_JPEG',consent:true}),env(d));assert.equal(x.status,400);assert.equal((await x.json()).code,'PHOTO_INVALID_IMAGE');assert.equal(d.stats.writes,1);
});

test('explicit daily increase preserves existing usage and hard lifetime cap for every route',async()=>{
 const expected={voice:{daily:30,calls:60,units:2700},photo:{daily:20,calls:50,units:50},text:{daily:30,calls:100,units:100}};
 assert.deepEqual(LIMITS,expected);
 const existing=[row('photo',5,5,5),row('text',14,14,14),row('voice',12,61,12)];
 const d=db(existing);const reserve=quotaReserver(env(d),clock);
 const capBefore=(await (await g.fetch(CAP(),env(d))).json()).quota;
 assert.equal(capBefore.photo.dailyRemaining,15);assert.equal(capBefore.text.dailyRemaining,16);assert.equal(capBefore.voice.dailyRemaining,18);
 assert.equal(capBefore.voice.lifetimeSecondsRemaining,2639);assert.equal(d.stats.writes,0);
 for(const kind of ['photo','text','voice']){
  const n=capBefore[kind].dailyRemaining;
  const results=await Promise.allSettled(Array.from({length:n+5},()=>reserve(kind,kind==='voice'?45:1)));
  assert.equal(results.filter(x=>x.status==='fulfilled').length,n);
  assert.equal(results.filter(x=>x.status==='rejected'&&x.reason?.code==='AI_QUOTA_DAILY').length,5);
 }
 assert.deepEqual(existing.map(r=>[r.provider,r.lifetime_calls,r.lifetime_units,r.day_calls]),[['photo',20,20,20],['text',30,30,30],['voice',30,871,30]]);
 const capAfter=(await (await g.fetch(CAP(),env(d))).json()).quota;
 for(const kind of ['photo','text','voice'])assert.equal(capAfter[kind].state,'daily-exhausted');
 // The increase does not reinitialize a record or reopen a consumed lifetime cap.
 for(const [kind,units] of [['photo',50],['text',100],['voice',2700]]){
  const spent=db([row(kind,LIMITS[kind].calls,units,0,'2026-12-25')]);
  await assert.rejects(quotaReserver(env(spent),clock)(kind,1),e=>e.code==='AI_QUOTA_LIFETIME');
 }
});
