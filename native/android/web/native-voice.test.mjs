import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeVoice,canArmNativeVoice} from './native-voice.mjs';
function envFactory(fn){
 const listeners=new Set(),requests=[];let last=0;
 const env={location:{origin:'https://appassets.androidplatform.net'},crypto:{randomUUID:()=>String(++last)},EatTrioVoice:{addEventListener(_,h){listeners.add(h)},removeEventListener(_,h){listeners.delete(h)},postMessage(raw){const q=JSON.parse(raw);requests.push(q);const response=fn(q);if(response)queueMicrotask(()=>{for(const h of listeners)h({data:JSON.stringify({...q,...response})})});}}};
 return {env,requests,listeners};
}
test('native recording start, bounded AAC stop, no automatic send',async()=>{
 const {env,requests,listeners}=envFactory(q=>q.method==='stop'?{status:'ready',mime:'audio/mp4',base64:'AQIDBA=='}:{status:'ready'});
 assert.equal(canArmNativeVoice(env),true);
 assert.equal(await nativeVoice('start',env),true);
 const b=await nativeVoice('stop',env);
 assert.equal(b.type,'audio/mp4');assert.deepEqual([...new Uint8Array(await b.arrayBuffer())],[1,2,3,4]);
 assert.deepEqual(requests.map(r=>r.method),['start','stop']);assert.equal(listeners.size,0);
});
test('permission denial is surfaced; wrong-origin cannot start',async()=>{
 const {env,requests,listeners}=envFactory(()=>({status:'denied'}));
 await assert.rejects(nativeVoice('start',env),/permission denied/);
 assert.equal(listeners.size,0);env.location.origin='https://example.test';
 await assert.rejects(nativeVoice('start',env),/unavailable/);assert.equal(requests.length,1);
});
test('abort cancels local listener and timeout fails closed',async()=>{
 const {env,listeners}=envFactory(()=>null),ac=new AbortController(),p=nativeVoice('start',env,{signal:ac.signal});
 ac.abort();await assert.rejects(p,/cancelled/);assert.equal(listeners.size,0);
 await assert.rejects(nativeVoice('stop',env,{timeoutMs:2}),/timed out/);assert.equal(listeners.size,0);
});
test('wrong MIME and empty recording rejected',async()=>{
 const a=envFactory(()=>({status:'ready',mime:'audio/webm',base64:'AQ=='}));
 await assert.rejects(nativeVoice('stop',a.env),/Invalid audio/);
 const b=envFactory(()=>({status:'ready',mime:'audio/mp4',base64:''}));
 await assert.rejects(nativeVoice('stop',b.env),/Audio too large/);
});
