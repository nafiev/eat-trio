import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const here=path.dirname(fileURLToPath(import.meta.url));
const dist=process.env.EATTRIO_APPROVED_DIST;
if(!dist)throw Error('Supply EATTRIO_APPROVED_DIST');
test('packaged Android renders four capture actions, collapsed energy controls, and local voice without remote actions',async()=>{
 const out=await mkdtemp(path.join(tmpdir(),'eattrio-ux-'));
 try{
  const p=spawnSync(process.execPath,[path.join(here,'pack-web.mjs'),dist,out],{encoding:'utf8'});assert.equal(p.status,0,p.stderr);
  const {renderScreen}=await import(pathToFileURL(path.join(out,'src/screens.js')));
  const {renderCapture}=await import(pathToFileURL(path.join(out,'src/capture.js')));
  const date='2026-12-28',state={meals:[],drafts:[],assets:[],expenditures:[],favorites:[],dayCompleteness:[]};
  const home=renderScreen({view:'home',date,state,targets:{kcal:2000,protein:75,fiber:25}});
  assert.deepEqual([...home.matchAll(/data-dock-action="([^"]+)"/g)].map(m=>m[1]),['text','voice','gallery','camera']);
  assert.match(home,/<details class="budget-info native-budget" data-disclosure="native-budget">/);
  assert.match(home,/<summary[^>]*>[^]*Active: [^]*Unknown/);
 const install=renderScreen({view:'install',date,state,targets:{kcal:2000,protein:75,fiber:25}});assert.match(install,/data-action="native-update-open"/);
  const d={id:'synthetic',mode:'voice',date,name:'',note:'typed local note'};
  const voice=renderCapture({view:'capture',date,state:{...state,drafts:[d]},activeDraftId:d.id,voiceState:{status:'recorded',supported:true,duration:1,audioUrl:'blob:demo'}});
  assert.match(voice,/<audio controls/);assert.match(voice,/typed local note/);
  assert.match(voice,/Enter manually/);assert.doesNotMatch(voice,/data-action="(?:voice-send|enable-voice-send|analyze-text)"/);
  assert.match(await readFile(path.join(out,'index.html'),'utf8'),/media-src 'self' blob:/);
  const source=renderCapture({view:'photo-source',date,state:{...state,drafts:[{...d,mode:'photo'}]},activeDraftId:d.id});
  assert.match(source,/capture="environment"/);assert.match(source,/<strong>Camera<\/strong>/);
  // Real packed controller, deterministic device and bridge stubs.
  const {createVoiceController}=await import(pathToFileURL(path.join(out,'src/voice.js')));
  const calls=[],revoked=[];let armed=false,listener;
  const env={location:{origin:'https://appassets.androidplatform.net'},crypto:{randomUUID:()=> 'test-id'},isSecureContext:true,
   EatTrioVoice:{addEventListener(_,f){listener=f;},removeEventListener(){listener=null;},postMessage(raw){calls.push('arm');const q=JSON.parse(raw);queueMicrotask(()=>{armed=true;listener?.({data:JSON.stringify({...q,status:'ready'})});});}},
   navigator:{mediaDevices:{async getUserMedia(){assert.equal(armed,true);calls.push('mic');return{getTracks:()=>[{stop(){calls.push('stop-track')}}]}}}},
   MediaRecorder:class{static isTypeSupported(){return true;}constructor(){this.state='inactive';this.mimeType='audio/webm';}start(){this.state='recording';}stop(){this.state='inactive';this.ondataavailable?.({data:new Blob(['fake'])});this.onstop?.();}},
   URL:{createObjectURL:()=> 'blob:synthetic',revokeObjectURL:x=>revoked.push(x)},fetch:()=>{throw Error('Remote fetch forbidden')}
  };
  const controller=createVoiceController({env});
  assert.equal(await controller.start('test'),true);assert.deepEqual(calls.slice(0,2),['arm','mic']);controller.stop();
  assert.equal(controller.state().audioUrl,'blob:synthetic');assert.equal(await controller.send('test'),false);
  controller.cancel();assert.deepEqual(revoked,['blob:synthetic']);assert.ok(calls.includes('stop-track'));
  armed=false;env.EatTrioVoice.postMessage=raw=>{const q=JSON.parse(raw);listener?.({data:JSON.stringify({...q,status:'denied'})});};
  assert.equal(await controller.start('test'),false);assert.equal(calls.filter(x=>x==='mic').length,1);
 }finally{await rm(out,{recursive:true,force:true})}
});
