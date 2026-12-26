// Optional genuine-browser gate. Run: EATTRIO_CHROME=/path/to/chrome-headless-shell node tests/browser-store.mjs
// Playwright is a test-only environment dependency; no runtime package dependency.
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
const {chromium}=require('playwright');
// Serve the exact storage module and its current explicit dependencies.
const modules=Object.fromEntries(await Promise.all(['store.js','capture.js','targets.js','jpeg.js'].map(async file=>['/'+file,await readFile(new URL('../src/'+file,import.meta.url))])));
const server=createServer((req,res)=>{
  if(Object.hasOwn(modules,req.url)){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'});res.end(modules[req.url]);}
  else if(req.url==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});res.end('<!doctype html><title>EatTrio synthetic storage test</title>');}
  else {res.writeHead(404);res.end();}
});
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
let browser,context;
try{
  browser=await chromium.launch({...(process.env.EATTRIO_CHROME?{executablePath:process.env.EATTRIO_CHROME}:{}),headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disable-background-networking']});
  context=await browser.newContext();
  await context.route('**/*',route=>{
    const url=new URL(route.request().url());
    return url.hostname==='127.0.0.1'&&url.port===String(server.address().port)?route.continue():route.abort();
  });
  const origin='http://127.0.0.1:'+server.address().port;
  const page=await context.newPage();await page.goto(origin);
  // Second page uses the same ephemeral context/origin: actual two-tab write serialization.
  const tab=await context.newPage();await tab.goto(origin);
  const dbName='eattrio-qa-'+Date.now();
  const setup=async n=>{
    const {openStore}=await import('/store.js');
    globalThis.db=await openStore(n);
  };
  await page.evaluate(setup,dbName);await tab.evaluate(setup,dbName);
  const stamp='2026-12-26T09:00:00.000Z';
  const meal={id:'meal',date:'2026-12-26',time:'14:00',name:'Synthetic bowl',note:'',mode:'text',assetId:null,portion:{amount:1,unit:'serving',baseAmount:1},base:{kcal:0,protein:20,fiber:null},provenance:{kcal:'manual',protein:'label',fiber:'unknown'},revision:1,createdAt:stamp,updatedAt:stamp};
  const draft={...meal,id:'draft',name:'',targetId:null,targetRevision:null,generation:0};
  assert.equal((await page.evaluate(()=>db.read())).meals.length,0);
  await page.evaluate(d=>db.update(s=>s.drafts.push(d)),draft);
  const commit=({meal,stamp})=>db.update(s=>{
    if(s.receipts.some(r=>r.id==='draft'))return;
    s.meals.push(meal);s.drafts=[];s.receipts.push({id:'draft',mealId:'meal',committedAt:stamp});
  });
  await Promise.all([page.evaluate(commit,{meal,stamp}),tab.evaluate(commit,{meal,stamp})]);
  const saved=await page.evaluate(()=>db.read());
  assert.equal(saved.meals.length,1);assert.equal(saved.receipts.length,1);assert.equal(saved.drafts.length,0);
  await page.evaluate(async()=>{const s=await db.read();s.meals[0].name='mutated outside transaction';});
  assert.equal((await tab.evaluate(()=>db.read())).meals[0].name,'Synthetic bowl');
  const validateFailure=await tab.evaluate(async()=>{try{await db.update(s=>{s.meals[0].base.kcal=-1});return false;}catch{return true;}});
  assert.equal(validateFailure,true);assert.equal((await page.evaluate(()=>db.read())).meals[0].base.kcal,0);
  const mutatorFailure=await tab.evaluate(async()=>{try{await db.update(s=>{s.meals[0].name='changed';throw Error('abort')});return false;}catch{return true;}});
  assert.equal(mutatorFailure,true);assert.equal((await page.evaluate(()=>db.read())).meals[0].name,'Synthetic bowl');
  const asyncRejected=await tab.evaluate(async()=>{try{await db.update(async s=>{s.meals[0].name='async'});return false;}catch{return true;}});
  assert.equal(asyncRejected,true);assert.equal((await page.evaluate(()=>db.read())).meals[0].name,'Synthetic bowl');
  await page.evaluate(()=>db.close());await tab.evaluate(()=>db.close());
  await page.reload();await page.evaluate(setup,dbName);
  const snap=await page.evaluate(()=>db.read());
  assert.equal(snap.meals.length,1);assert.equal(snap.meals[0].base.fiber,null);
  await page.evaluate(s=>db.restore(s),snap);
  assert.equal((await page.evaluate(()=>db.read())).meals.length,1);
  const incoming=structuredClone(snap);incoming.meals[0].name='conflict';
  const conflict=await page.evaluate(async s=>{try{await db.restore(s);return false;}catch{return true;}},incoming);
  assert.equal(conflict,true);assert.equal((await page.evaluate(()=>db.read())).meals[0].name,'Synthetic bowl');
  await page.evaluate(()=>db.close());
  console.log(JSON.stringify({result:'PASS',engine:'Chromium',version:browser.version(),origin:'ephemeral localhost',checks:['actual IndexedDB','two tabs concurrent serialized commit','one durable receipt','independent read snapshot','validation rollback','mutator rollback','async mutator rejected','reload persistence','duplicate restore idempotency','conflict rollback']},null,2));
}finally{if(context)await context.close();if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
