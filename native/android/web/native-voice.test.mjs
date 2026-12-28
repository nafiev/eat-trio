import test from 'node:test';
import assert from 'node:assert/strict';
import {armNativeVoice,canArmNativeVoice} from './native-voice.mjs';
function fixture(origin='https://appassets.androidplatform.net'){
 const listeners=new Set(),posts=[];
 const env={location:{origin},crypto:{randomUUID:()=> 'test-id'},EatTrioVoice:{addEventListener(_,f){listeners.add(f);},removeEventListener(_,f){listeners.delete(f);},postMessage(x){posts.push(JSON.parse(x));}}};
 const respond=reply=>{for(const fn of [...listeners])fn({data:JSON.stringify(reply)})};
 return {env,posts,respond,listeners};
}
test('native microphone arm rejects wrong origin and missing bridge before sending',async()=>{
 const f=fixture('https://example.invalid');assert.equal(canArmNativeVoice(f.env),false);
 await assert.rejects(armNativeVoice(f.env));assert.equal(f.posts.length,0);
 await assert.rejects(armNativeVoice({location:{origin:'https://appassets.androidplatform.net'}}));
});
test('only matching exact ready reply permits local microphone; foreign reply ignored',async()=>{
 const f=fixture(),p=armNativeVoice(f.env,{timeoutMs:100});
 const req=f.posts[0];assert.deepEqual(req,{version:1,id:'test-id',method:'arm'});
 f.respond({...req,id:'stale-id',status:'ready'});assert.equal(f.listeners.size,1);
 f.respond({...req,status:'ready'});assert.equal(await p,true);assert.equal(f.listeners.size,0);
 const blocked=armNativeVoice(f.env,{timeoutMs:100});
 f.respond({...req,status:'denied'});await assert.rejects(blocked);assert.equal(f.listeners.size,0);
});
test('cancel and timeout revoke listeners and reject late/native malformed replies',async()=>{
 const f=fixture(),ac=new AbortController(),p=armNativeVoice(f.env,{signal:ac.signal});ac.abort();await assert.rejects(p);assert.equal(f.listeners.size,0);
 f.respond({version:1,id:'test-id',method:'arm',status:'ready'});
 const timeout=armNativeVoice(f.env,{timeoutMs:10});await assert.rejects(timeout);assert.equal(f.listeners.size,0);
 const invalid=armNativeVoice(f.env,{timeoutMs:100});f.respond({version:2,id:'test-id',method:'arm',status:'ready'});await assert.rejects(invalid);
});
