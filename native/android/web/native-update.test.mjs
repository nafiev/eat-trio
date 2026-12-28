import test from 'node:test';
import assert from 'node:assert/strict';
import {parseUpdateState,updateModel,attachNativeUpdates} from './native-update.mjs';
const base={version:1,phase:'current',message:'No update',installedName:'0.2.5-pilot',installedCode:6,installedAt:1000,lastCheckedAt:2000,lastSuccessfulCheckAt:2100,receivedName:null,receivedAt:0,availableName:null,availableCode:null};
test('strict native state; downgrade, malformed, extra, giant rejected',()=>{
 assert.equal(parseUpdateState(JSON.stringify(base)).installedName,'0.2.5-pilot');
 for(const bad of [{...base,installedCode:0},{...base,extra:1},{...base,phase:'unknown'},{...base,availableName:'0.2.6',availableCode:5},{...base,receivedName:'0.2.5',receivedAt:0},{...base,message:'x'.repeat(401)}])assert.equal(parseUpdateState(bad),null);
});
test('last check/received, one update action and busy states',()=>{
 const ready=updateModel(parseUpdateState({...base,phase:'ready',availableName:'0.2.6',availableCode:7,receivedName:'0.2.6',receivedAt:3000}));
 assert.equal(ready.available,'0.2.6');assert.equal(ready.action,'Update');assert.equal(ready.busy,false);assert.match(ready.received,/0.2.6/);
 assert.equal(updateModel(parseUpdateState({...base,phase:'checking'})).busy,true);
 assert.equal(updateModel(parseUpdateState({...base,phase:'offline'})).busy,false);
 assert.equal(updateModel(null).installed,'Loading…');
});
test('wrong web origin cannot attach native update bridge',()=>{
 let called=0;
 assert.equal(attachNativeUpdates({location:{origin:'https://eat-trio.pages.dev'},EatTrioUpdater:{postMessage(){called++}},document:{}}),null);
 assert.equal(called,0);
});
