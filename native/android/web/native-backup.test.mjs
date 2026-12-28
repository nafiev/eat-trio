import test from 'node:test';
import assert from 'node:assert/strict';
import {saveNativeBackup} from './native-backup.mjs';
function fixture(origin='https://appassets.androidplatform.net'){
 let listener;const bridge={sent:[],postMessage(s){this.sent.push(JSON.parse(s));},addEventListener(_,fn){listener=fn;},removeEventListener(){listener=null;},reply(x){listener?.({data:JSON.stringify(x)});}};return {win:{location:{origin},EatTrioBackup:bridge},bridge};
}
test('public origin blocks backup, oversized bytes do not post',async()=>{const {win,bridge}=fixture('https://eattrio.example');assert.equal((await saveNativeBackup('{}',{win})).status,'unavailable');assert.equal(bridge.sent.length,0);const f=fixture();assert.equal((await saveNativeBackup('x'.repeat(10*1024*1024+1),{win:f.win})).status,'too-large');assert.equal(f.bridge.sent.length,0);});
test('exact bytes, wrong response ignored, duplicate blocked; save only on actual reported success',async()=>{const {win,bridge}=fixture(),text='{"value":"ไทย"}';const result=saveNativeBackup(text,{win,idFactory:()=> 'a',timeout:1000});assert.deepEqual(bridge.sent,[{version:1,id:'a',method:'saveBackup',text}]);assert.equal((await saveNativeBackup(text,{win})).status,'busy');bridge.reply({version:1,id:'old',method:'saveBackup',status:'saved'});bridge.reply({version:1,id:'a',method:'saveBackup',status:'cancelled'});assert.equal((await result).status,'cancelled');const again=saveNativeBackup(text,{win,idFactory:()=> 'b',timeout:1000});bridge.reply({version:1,id:'b',method:'saveBackup',status:'saved'});assert.equal((await again).status,'saved');});
test('no response times out and does not imply saved',async()=>{const{win}=fixture();assert.equal((await saveNativeBackup('{}',{win,idFactory:()=> 'a',timeout:10})).status,'timeout');});
