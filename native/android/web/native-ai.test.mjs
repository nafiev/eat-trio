import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeAiFetch} from './native-ai.mjs';
function mock({respond=true,status=200}={}){
 const events=[],handlers=new Set();
 const bridge={postMessage(raw){const x=JSON.parse(raw);events.push(x);if(respond&&x.method!=='cancel')queueMicrotask(()=>handlers.forEach(f=>f({data:JSON.stringify({version:1,id:x.id,method:'response',status,body:'{"ready":true}'})})))},addEventListener(_,f){handlers.add(f)},removeEventListener(_,f){handlers.delete(f)}};
 return {win:{location:{origin:'https://appassets.androidplatform.net'},EatTrioAi:bridge},events,handlers};
}
test('read-only capability request and bounded response',async()=>{const {win,events,handlers}=mock();const res=await nativeAiFetch('/api/capabilities',{method:'GET'},win);assert.equal(res.ok,true);assert.deepEqual(await res.json(),{ready:true});assert.equal(events[0].body,'');assert.equal(handlers.size,0)});
test('deny external host, query, raw image missing consent, wrong provider, unqualified photo fallback',async()=>{const {win,events}=mock();for(const [p,o] of [['https://evil.test/api/capabilities',{method:'GET'}],['/api/capabilities?x=1',{method:'GET'}],['/api/analyze-photo',{method:'POST',headers:{'Content-Type':'application/json','X-EatTrio-Consent':'photo'},body:'{"consent":false}'}],['/api/transcribe',{method:'POST',headers:{'Content-Type':'audio/wav','X-EatTrio-Consent':'voice','X-EatTrio-Voice-Provider':'wrong'},body:new Blob(['a'])}],['/api/fallback-analyze-photo',{method:'POST'}]])await assert.rejects(nativeAiFetch(p,o,win));assert.equal(events.length,0)});
test('text and photo explicit consent body is preserved; no automatic retries',async()=>{const {win,events}=mock({status:429});for(const [kind,body] of [['text','{"consent":true,"text":"synthetic"}'],['photo','{"consent":true,"image":"data:image/jpeg;base64,a","note":""}']]){const r=await nativeAiFetch('/api/analyze-'+kind,{method:'POST',headers:{'Content-Type':'application/json','X-EatTrio-Consent':kind},body},win);assert.equal(r.status,429);assert.equal(events.at(-1).body,body);}assert.equal(events.length,2)});
test('canonical WAV serialization, explicit route and cancellation',async()=>{const {win,events,handlers}=mock({respond:false}), abort=new AbortController();const payload=new Uint8Array(3244);payload[0]=82;payload[1]=73;payload[2]=70;payload[3]=70;const promise=nativeAiFetch('/api/transcribe',{method:'POST',headers:{'Content-Type':'audio/wav','X-EatTrio-Consent':'voice','X-EatTrio-Voice-Provider':'cloudflare-whisper-v3-turbo'},body:new Blob([payload]),signal:abort.signal},win);await new Promise(r=>setTimeout(r,10));abort.abort();await assert.rejects(promise,{name:'AbortError'});assert.equal(events.length,2);assert.equal(events[1].method,'cancel');assert.equal(Buffer.from(events[0].body,'base64').length,3244);assert.equal(handlers.size,0)});
test('versioned ingredient routes exact and separately gated (no new fallback)',async()=>{
 const {win,events}=mock();
 await nativeAiFetch('/api/v2/capabilities',{method:'GET'},win);
 for(const kind of ['text','photo']){
  const body=kind==='text'?'{"consent":true,"text":"synthetic"}':'{"consent":true,"image":"synthetic","note":""}';
  const path='/api/v2/analyze-'+kind;
  await nativeAiFetch(path,{method:'POST',headers:{'Content-Type':'application/json','X-EatTrio-Consent':kind},body},win);
  assert.equal(events.at(-1).path,path);
  await assert.rejects(nativeAiFetch(path,{method:'POST',headers:{'Content-Type':'application/json','X-EatTrio-Consent':'groq-'+kind},body},win));
 }
 await assert.rejects(nativeAiFetch('/api/v2/fallback-analyze-text',{method:'POST'},win));
 await assert.rejects(nativeAiFetch('/api/v2/capabilities?x=1',{method:'GET'},win));assert.equal(events.length,3);
});
