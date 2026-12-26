/** Isolated Chromium + exact production gateway and validators + synthetic binding/D1.
 * No real model requests, credentials, account data, or external network.
 */
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import gateway from '../api/worker-entry.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const executablePath=process.env.EATTRIO_CHROME;
if(!executablePath)throw Error('Set EATTRIO_CHROME to installed Chromium.');
const origin='http://127.0.0.1:9876',publicOrigin='https://eat-trio.pages.dev';
const ledger=['photo','text','voice'].map(provider=>({provider,lifetime_calls:0,lifetime_units:0,day_calls:0,day_utc:''}));
const estimated={name:'Synthetic meal',kcal:255,protein:13,fiber:4,portionLabel:'Two eggs and one apple',uncertainty:'Size and preparation unknown.'};
let reads=0,reservations=[],modelCalls=[],posts=[],errors=[],nativeDialogs=0,external=[];
const db={prepare(sql){if(sql.startsWith('SELECT'))return {async all(){reads++;return {results:ledger.map(x=>({...x}))};}};
 return {bind(units,day,kind,maxCalls,maxUnits,daily){return {async first(){const r=ledger.find(x=>x.provider===kind);assert.ok(r);if(r.lifetime_calls>=maxCalls||r.lifetime_units+units>maxUnits||(r.day_utc===day&&r.day_calls>=daily))return null;r.day_calls=r.day_utc===day?r.day_calls+1:1;r.day_utc=day;r.lifetime_calls++;r.lifetime_units+=units;reservations.push(kind);return {lifetime_calls:r.lifetime_calls};}}}};}};
const env={EATTRIO_AI_ENABLE:'1',EATTRIO_CF_WORKERS_FREE_CONFIRMED:'1',EATTRIO_VOICE_PROVIDER:'cloudflare-whisper-v3-turbo',EATTRIO_AI_QUOTA:db,AI:{async run(model,args){
 modelCalls.push(model);if(model==='@cf/openai/whisper-large-v3-turbo'){assert.equal(args.task,'transcribe');assert.equal(args.language,undefined);return {text:'Two eggs and one apple',transcription_info:{language:'en',language_probability:.42},segments:[{avg_logprob:-1.3}]};}
 assert.equal(model,'@cf/google/gemma-4-26b-a4b-it');assert.equal(args.store,false);assert.equal(args.response_format.type,'json_schema');
 return {model,response:estimated};
}}};
const b=await chromium.launch({executablePath,args:['--no-sandbox','--disable-dev-shm-usage','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
const c=await b.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block',permissions:['microphone']});
const p=await c.newPage();p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(String(e)));p.on('dialog',d=>{nativeDialogs++;void d.dismiss()});
await c.route('**/*',async r=>{const q=r.request(),u=new URL(q.url());if(u.origin!==origin){external.push(u.origin);return r.abort();}
 if(u.pathname.startsWith('/api/')){if(q.method()==='POST')posts.push(u.pathname);
  const req=new Request(publicOrigin+u.pathname,{method:q.method(),headers:{...q.headers(),origin:publicOrigin},body:q.method()==='GET'?undefined:q.postDataBuffer()});
  const out=await gateway.fetch(req,env);return r.fulfill({status:out.status,headers:Object.fromEntries(out.headers),body:Buffer.from(await out.arrayBuffer())});}
 const f=resolve('dist','.'+(u.pathname==='/'?'/index.html':u.pathname));try{return r.fulfill({body:await readFile(f),contentType:f.endsWith('.js')?'text/javascript':f.endsWith('.css')?'text/css':f.endsWith('.html')?'text/html':'application/octet-stream'});}catch{return r.fulfill({status:404,body:''})}
});
const action=k=>p.locator('[data-action="'+k+'"]').first();
async function stable(){await p.waitForFunction(()=>document.querySelector('#app')?.getAttribute('aria-busy')==='false')}
async function draftSaved(){await stable();await p.getByText('Draft saved',{exact:true}).waitFor()}
try{
 await p.goto(origin+'/');await p.locator('.page-home').waitFor();
 const png=await p.evaluate(()=>{const x=document.createElement('canvas');x.width=640;x.height=480;const c=x.getContext('2d');c.fillStyle='#dacc9b';c.fillRect(0,0,640,480);c.fillStyle='#fff';c.beginPath();c.arc(320,240,205,0,Math.PI*2);c.fill();for(const [cx,cy] of [[235,180],[320,290]]){c.fillStyle='#fff7dd';c.beginPath();c.ellipse(cx,cy,65,82,.3,0,Math.PI*2);c.fill();c.fillStyle='#ffa900';c.beginPath();c.arc(cx,cy,36,0,Math.PI*2);c.fill()}c.fillStyle='#a82721';c.beginPath();c.arc(420,190,65,0,Math.PI*2);c.fill();return x.toDataURL('image/png').split(',')[1]});
 const [chooser]=await Promise.all([p.waitForEvent('filechooser'),p.locator('[data-dock-action="gallery"]').click()]);
 await chooser.setFiles({name:'synthetic-illustration.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
 await p.locator('[data-photo-preview] img').waitFor();await p.locator('[data-draft-field="note"]').fill('Two eggs and an apple');await draftSaved();assert.equal(posts.length,0);
 await action('enable-analyze-photo').click();await p.locator('[data-draft-field="total.kcal"]').waitFor();assert.equal(await p.locator('[data-draft-field="base.kcal"]').inputValue(),'255');assert.deepEqual(reservations,['photo']);
 await p.locator('[data-draft-field="total.kcal"]').fill('256');await action('save-meal').click();await p.locator('.page-home').waitFor();
 await p.locator('[data-dock-action="voice"]').click();await action('voice-record').click();await action('voice-stop').waitFor();await p.waitForTimeout(1100);await action('voice-stop').click();
 await action('enable-voice-send').waitFor();assert.equal(posts.length,1);await action('enable-voice-send').click();
 await p.waitForFunction(()=>document.querySelector('[data-draft-field="note"]')?.value==='Two eggs and one apple');
 assert.equal(await p.locator('[data-voice-transcript]').count(),0);assert.equal(await p.locator('audio').count(),1);assert.match(await p.locator('[data-voice-status]').innerText(),/inaccurate/);
 await p.locator('[data-draft-field="note"]').fill('Two eggs and one medium apple');await draftSaved();
 await action('enable-analyze-text').click();await p.locator('[data-draft-field="total.kcal"]').waitFor();assert.equal(await p.locator('[data-draft-field="base.kcal"]').inputValue(),'255');
 assert.deepEqual(posts,['/api/analyze-photo','/api/transcribe','/api/analyze-text']);assert.deepEqual(reservations,['photo','voice','text']);assert.equal(reads,3);assert.equal(modelCalls.length,3);
 await action('back-draft').click();await p.locator('.page-home').waitFor();await p.locator('.bottom-nav [data-view="history"]').click();await p.locator('.meal-card').waitFor();assert.equal(await p.locator('.meal-card').count(),1);assert.match(await p.locator('.meal-card').innerText(),/256/);
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);assert.equal(nativeDialogs,0);
 const result={status:'PASS',actualBrowser:true,actualGateway:true,mockBindingsOnly:true,realProviderCalls:0,posts,reservations,quotaReads:reads,models:modelCalls,localSavedMeals:1,voiceDescriptionAutoApplied:true,errors,external,nativeDialogs};
 await mkdir('.qa',{recursive:true});await writeFile('.qa/browser-exact-gateway.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}finally{await b.close()}
