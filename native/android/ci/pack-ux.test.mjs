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
test('packaged Android renders four capture actions, collapsed energy controls, and consented native voice/actions',async()=>{
 const out=await mkdtemp(path.join(tmpdir(),'eattrio-ux-'));
 try{
  const p=spawnSync(process.execPath,[path.join(here,'pack-web.mjs'),dist,out],{encoding:'utf8'});assert.equal(p.status,0,p.stderr);
  const {renderScreen}=await import(pathToFileURL(path.join(out,'src/screens.js')));
  const {renderCapture}=await import(pathToFileURL(path.join(out,'src/capture.js')));
  const date='2026-12-28',state={meals:[],drafts:[],assets:[],expenditures:[],favorites:[],dayCompleteness:[]};
  const home=renderScreen({view:'home',date,state,targets:{kcal:2000,protein:75,fiber:25}});
  assert.deepEqual([...home.matchAll(/data-dock-action="([^"]+)"/g)].map(m=>m[1]),['text','voice','gallery','camera']);
  assert.doesNotMatch(home,/class="(?:budget-info|energy-summary|native-health-panel)/);
  assert.match(home,/native-calorie-mode">Remaining/);
  assert.match(home,/data-detail-trigger="calories"/);
  const sheet=renderScreen({view:'home',date,state,targets:{kcal:2000,protein:75,fiber:25},energyDetail:true});
  assert.match(sheet,/native-calorie-form/);assert.match(sheet,/Edit fixed target/);assert.match(sheet,/Active: [^]*Unknown/);assert.match(sheet,/native-health-anchor/);assert.match(sheet,/Recorded energy balance/);assert.match(sheet,/data-native-daily-nutrient="fat"/);assert.match(sheet,/native-sheet-hero/);assert.match(sheet,/data-calorie-remaining/);assert.match(sheet,/data-calorie-eaten/);assert.match(sheet,/data-calorie-target/);for(const key of ['calorie-target','calorie-other','calorie-balance'])assert.match(sheet,new RegExp('<details[^>]*data-disclosure="'+key+'"[^>]*>'));assert.doesNotMatch(sheet,/<details[^>]*data-disclosure="calorie-(?:target|other|balance)"[^>]*\bopen\b/);assert.doesNotMatch(home,/data-native-daily-nutrient/);
 const settings=renderScreen({view:'settings',date,state,targets:{kcal:2000,protein:75,fiber:25},consents:{text:true}});
 assert.match(settings,/aria-label="Nutrition"/);assert.match(settings,/Targets &amp; profile/);assert.match(settings,/data-action="settings-energy"/);
 assert.match(settings,/aria-label="Data and privacy"/);assert.match(settings,/data-view="ai-settings"/);assert.match(settings,/data-view="backup"/);
 assert.match(settings,/1 allowed/);assert.equal((settings.match(/data-native-update-host/g)||[]).length,1);assert.match(settings,/data-view="install"/);
 assert.doesNotMatch(settings,/Private APK updates|GitHub login|Connect once/);
 const targetSettings=renderScreen({view:'target-settings',date,state,targets:{kcal:2000,protein:75,fiber:25}});assert.match(targetSettings,/data-view="budget-profile"/);
 const install=renderScreen({view:'install',date,state,targets:{kcal:2000,protein:75,fiber:25}});
 assert.equal((install.match(/data-native-update-host/g)||[]).length,1);assert.match(install,/data-disclosure="native-app-storage"/);assert.match(install,/data-disclosure="native-app-verification"/);
 assert.match(install,/data-view="backup"/);assert.match(install,/data-view="about"/);assert.doesNotMatch(install,/<details[^>]*\sopen(?:\s|>)/);
 assert.match(await readFile(path.join(out,'src/app.js'),'utf8'),/case 'settings-energy'.*navigate\('home'\);energyDetail=true;energyOrigin='calories'/);
 assert.match(await readFile(path.join(dist,'src/screens.js'),'utf8'),/Install \/ update/);
  const d={id:'synthetic',mode:'voice',date,name:'',note:'typed local note'};
  const voice=renderCapture({view:'capture',date,state:{...state,drafts:[d]},activeDraftId:d.id,voiceState:{status:'recorded',supported:true,duration:1,audioUrl:'blob:demo'}});
  assert.match(voice,/<audio controls/);assert.match(voice,/typed local note/);
  assert.match(voice,/Enter manually/);assert.match(voice,/data-action="enable-voice-send"/);assert.match(voice,/data-action="enable-analyze-text"/);
  assert.match(await readFile(path.join(out,'index.html'),'utf8'),/media-src 'self' blob:/);
  const source=renderCapture({view:'photo-source',date,state:{...state,drafts:[{...d,mode:'photo'}]},activeDraftId:d.id});
  assert.match(source,/capture="environment"/);assert.match(source,/<strong>Camera<\/strong>/);
  // Real packed controller, deterministic device and bridge stubs.
  const {createVoiceController}=await import(pathToFileURL(path.join(out,'src/voice.js')));
  const calls=[],revoked=[];let denied=false,listener;
  const env={location:{origin:'https://appassets.androidplatform.net'},crypto:{randomUUID:()=> 'test-id'},
   EatTrioVoice:{addEventListener(_,f){listener=f;},removeEventListener(){listener=null;},postMessage(raw){const q=JSON.parse(raw);calls.push(q.method);queueMicrotask(()=>listener?.({data:JSON.stringify({...q,status:denied&&q.method==='start'?'denied':'ready',...(q.method==='stop'?{mime:'audio/mp4',base64:'AQIDBA=='}:{})})}));}},
   URL:{createObjectURL:()=> 'blob:synthetic',revokeObjectURL:x=>revoked.push(x)},fetch:()=>{throw Error('Remote fetch forbidden')}
  };
  const controller=createVoiceController({env});
  assert.equal(await controller.start('test'),true);assert.deepEqual(calls,['start']);await controller.stop();
  assert.equal(controller.state().audioUrl,'blob:synthetic');assert.equal(controller.state().status,'recorded');assert.deepEqual(calls,['start','stop']);
  controller.cancel();assert.deepEqual(revoked,['blob:synthetic']);
  denied=true;assert.equal(await controller.start('test'),false);assert.equal(controller.state().status,'error');assert.match(controller.state().message,/permission denied/i);
  assert.match(await readFile(path.join(out,'src/app.js'),'utf8'),/eattrio:native-back/);
 }finally{await rm(out,{recursive:true,force:true})}
});
