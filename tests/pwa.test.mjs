import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import vm from 'node:vm';

const root = fileURLToPath(new URL('..', import.meta.url));
const pngSize = (bytes) => [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

test('EatTrio manifest has stable relative scope, standalone display and real regular/maskable icons', async () => {
  const m = JSON.parse(await fs.readFile(path.join(root, 'manifest.webmanifest'), 'utf8'));
  assert.equal(m.name, 'EatTrio');
  assert.equal(m.display, 'standalone');
  assert.ok(m.id.startsWith('./'));
  assert.equal(m.scope, './');
  assert.equal(m.start_url, './');
  for (const purpose of ['any', 'maskable']) for (const size of [192, 512]) {
    const asset = m.icons.find(i => i.purpose === purpose && i.sizes === `${size}x${size}` && i.type === 'image/png');
    assert.ok(asset, `missing ${purpose} ${size}`);
    assert.deepEqual(pngSize(await fs.readFile(path.join(root, asset.src))), [size, size]);
  }
  assert.ok(m.icons.some(i => i.type === 'image/svg+xml' && i.purpose === 'any'));
  assert.ok(m.icons.some(i => i.type === 'image/svg+xml' && i.purpose === 'maskable'));
});

async function fixture(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'eattrio-test-build-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.mkdir(path.join(dir, 'src'));
  await fs.mkdir(path.join(dir, 'icons'));
  await fs.mkdir(path.join(dir, 'fonts'));
  await fs.writeFile(path.join(dir,'index.html'), '<!doctype html><script type="module" src="./src/main.js"></script>');
  await fs.writeFile(path.join(dir,'style.css'), 'body{color:#2c1647}');
  await fs.writeFile(path.join(dir,'src/main.js'), 'export const first=1;');
  await fs.writeFile(path.join(dir,'manifest.webmanifest'), '{}');
  await fs.writeFile(path.join(dir,'src/private.env'), 'not a static asset');
  await fs.writeFile(path.join(dir,'private.txt'), 'not a static asset');
  await fs.writeFile(path.join(dir,'icons/icon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  await fs.writeFile(path.join(dir,'fonts/local.woff2'), 'font fixture');
  return dir;
}

function mapShell(workerScript, scope = 'https://example.test/eattrio/') {
  let now=Date.now(), onMatch=()=>{}, onClients=()=>{};
  const data = new Map();
  const calls = [];
  const handlers = new Map();
  const norm = request => typeof request === 'string' ? request : request.url;
  const cacheFor = key => {
    if (!data.has(key)) data.set(key,new Map());
    const table = data.get(key);
    return {
      async put(req, res) { table.set(norm(req),res.clone()); },
      async match(req) { await onMatch(); return table.get(norm(req))?.clone(); }
    };
  };
  let network = async () => { throw Error('offline'); };
  let clients=[],skips=0;
  const context = {
    URL, Request, Response, Date:class extends Date {static now(){return now;}}, crypto: globalThis.crypto,
    caches: {
      async open(key) { return cacheFor(key); },
      async keys() { return [...data.keys()]; },
      async delete(key) { return data.delete(key); }
    },
    fetch: async req => { calls.push(norm(req)); return network(req); },
    self: {
      registration:{scope}, location:{origin:new URL(scope).origin},
      clients:{matchAll:async()=>{await onClients();return clients;}}, skipWaiting:async()=>{skips++;},
      addEventListener: (type, h) => handlers.set(type,h)
    }
  };
  vm.runInNewContext(workerScript, context);
  return { scope, data, calls, handlers, setNetwork(fn){network=fn;}, cacheFor, setClients(x){clients=x}, skipped(){return skips;}, now:()=>now, advance(ms){now+=ms;}, matchHook(fn){onMatch=fn;}, clientsHook(fn){onClients=fn;} };
}
async function lifecycle(env,type) {
  let promise;
  env.handlers.get(type)({waitUntil(x){promise=x;}});
  assert.ok(promise,`missing ${type} waitUntil`);
  return promise;
}
function intercept(env, request) {
  let promise;
  env.handlers.get('fetch')({request,respondWith(x){promise=x;}});
  return promise;
}

test('build contains deterministic whitelist and cryptographically verified app-shell assets', async t=>{
  const dir=await fixture(t);
  const {build}=await import('../scripts/build.mjs');
  const first=await build({root:dir});
  const second=await build({root:dir});
  assert.equal(first.version,second.version);
  assert.equal(first.assets.length,6);
  for(const asset of first.assets) {
    const bytes=await fs.readFile(path.join(dir,'dist',asset.path));
    assert.equal(asset.sha256,digest(bytes));
  }
  await assert.rejects(fs.stat(path.join(dir,'dist/private.txt')));
  await assert.rejects(fs.stat(path.join(dir,'dist/src/private.env')));
  await fs.writeFile(path.join(dir,'src/main.js'),'export const first=2;');
  const changed=await build({root:dir});
  assert.notEqual(changed.version,first.version);
});

test('service worker pre-caches only explicit shell, offline navigation stays version-consistent, foreign requests untouched', async t=>{
  const dir=await fixture(t);
  const {build}=await import('../scripts/build.mjs');
  const output=await build({root:dir});
  const script=await fs.readFile(path.join(dir,'dist/sw.js'),'utf8');
  const env=mapShell(script);
  env.setNetwork(async req=>{
    const p=new URL(req.url).pathname.replace('/eattrio/','');
    assert.notEqual(p,'index.html','Pages redirects /index.html to root');
    return new Response(await fs.readFile(path.join(dir,'dist',p||'index.html')));
  });
  await lifecycle(env,'install');
  assert.equal(env.calls.length,output.assets.length);
  const key=[...env.data.keys()][0];
  assert.equal(env.data.get(key).size,output.assets.length);
  env.cacheFor('unrelated-app');
  env.cacheFor(key.replace(output.version,'older'));
  await lifecycle(env,'activate');
  assert.ok(env.data.has('unrelated-app'));
  assert.ok(env.data.has(key));
  assert.equal(env.data.size,2);
  env.setNetwork(async()=>{throw Error('offline');});
  const original=await (await intercept(env,{url:env.scope,method:'GET',mode:'navigate'})).text();
  assert.match(original,/src\/main.js/);
  assert.match(await (await intercept(env,{url:env.scope+'src/main.js',method:'GET',mode:'cors'})).text(),/first=1/);
  assert.equal(intercept(env,{url:env.scope+'api/estimate',method:'POST',mode:'cors'}),undefined);
  assert.equal(intercept(env,{url:env.scope+'asset-personal.jpg',method:'GET',mode:'cors'}),undefined);
  assert.equal(intercept(env,{url:'https://elsewhere.test/eattrio/',method:'GET',mode:'navigate'}),undefined);
  assert.equal(intercept(env,{url:env.scope+'src/main.js?token=example',method:'GET',mode:'cors'}),undefined);
  assert.equal(intercept(env,{url:env.scope+'other-page',method:'GET',mode:'navigate'}),undefined);
  assert.equal(env.data.get(key).size,output.assets.length);
  let posted;
  let messagePromise;
  env.handlers.get('message')({data:{type:'EATTRIO_CHECK_CACHE'},ports:[{postMessage(v){posted=v}}],waitUntil(p){messagePromise=p;}});
  await messagePromise;
  assert.equal(posted.ready,true);
});

test('failed install rejects mixed build bytes and does not leave a partial shell', async t=>{
  const dir=await fixture(t);
  const {build}=await import('../scripts/build.mjs');
  await build({root:dir});
  const env=mapShell(await fs.readFile(path.join(dir,'dist/sw.js'),'utf8'));
  env.setNetwork(async req=>{
    const p=new URL(req.url).pathname.replace('/eattrio/','');
    assert.notEqual(p,'index.html','Pages redirects /index.html to root');
    return new Response(p==='src/main.js'?'mismatched JS build':await fs.readFile(path.join(dir,'dist',p||'index.html')));
  });
  await assert.rejects(lifecycle(env,'install'));
  assert.equal(env.data.size,0);
});

test('PWA install status is honest, idempotent and driven by real prompt/cache events', async t => {
  const descriptors = new Map();
  const setGlobal = (name, value) => {
    descriptors.set(name,Object.getOwnPropertyDescriptor(globalThis,name));
    Object.defineProperty(globalThis,name,{value,writable:true,configurable:true});
  };
  t.after(() => {
    for(const [name, descriptor] of descriptors) {
      if(descriptor) Object.defineProperty(globalThis,name,descriptor);
      else delete globalThis[name];
    }
  });
  const browserWindow=new EventTarget();
  browserWindow.isSecureContext=true;
  browserWindow.matchMedia=()=>({matches:false,addEventListener(){}});
  const serviceWorker=new EventTarget();
  const registration=new EventTarget();
  let registrations=0;
  serviceWorker.register=async()=>{registrations++;return registration;};
  serviceWorker.controller=null;
  registration.active={state:'activated',postMessage(message,ports){
    assert.equal(message.type,'EATTRIO_CHECK_CACHE');
    ports[0].postMessage({type:'EATTRIO_CACHE_STATE',ready:true,version:'test'});
    ports[0].close();
  }};
  setGlobal('window',browserWindow);
  setGlobal('navigator',{serviceWorker,onLine:true,storage:{persisted:async()=>false,persist:async()=>true}});
  const module=await import('../src/pwa.js?test-browser');
  await Promise.all([module.registerPWA(),module.registerPWA()]);
  assert.equal(registrations,1);
  assert.equal(module.installStatus().offlineReady,true);
  assert.equal(module.installStatus().controlled,false);
  assert.equal(module.installStatus().installed,false);
  assert.equal((await module.requestInstall()).outcome,'unavailable');
  const prompt=new Event('beforeinstallprompt',{cancelable:true});
  let asked=0;
  prompt.prompt=async()=>{asked++;};
  prompt.userChoice=Promise.resolve({outcome:'accepted'});
  browserWindow.dispatchEvent(prompt);
  assert.equal(module.installStatus().promptAvailable,true);
  assert.equal((await module.requestInstall()).outcome,'accepted');
  assert.equal(asked,1);
  assert.equal(module.installStatus().installed,false,'prompt acceptance is not an installed app event');
  assert.equal(module.installStatus().promptAvailable,false);
  browserWindow.dispatchEvent(new Event('appinstalled'));
  assert.equal(module.installStatus().installed,true);
  assert.equal(await module.requestPersistentStorage(),true);
  assert.equal(module.installStatus().storagePersistent,true);
});

test('without service-worker/install API, provide browser guidance rather than a false installed result', async () => {
  const module=await import('../src/pwa.js?test-no-browser');
  const s=await module.registerPWA();
  assert.equal(s.supported,false);
  assert.equal(s.offlineReady,false);
  assert.equal(s.installed,false);
  assert.equal((await module.requestInstall()).outcome,'unavailable');
  assert.match(s.installationHelp,/Safari/);
});

test('verified waiting worker only activates on explicit exact-version request from sole scoped app window',async t=>{
  const dir=await fixture(t),{build}=await import('../scripts/build.mjs');
  const output=await build({root:dir}),env=mapShell(await fs.readFile(path.join(dir,'dist/sw.js'),'utf8'));
  env.setNetwork(async req=>new Response(await fs.readFile(path.join(dir,'dist',new URL(req.url).pathname.replace('/eattrio/','')||'index.html'))));
  await lifecycle(env,'install');
  assert.equal(env.skipped(),0,'ordinary installation must not force takeover');
  const requester={type:'window',id:'one',url:env.scope},another={type:'window',id:'two',url:env.scope};
  async function apply(version=output.version,source=requester,expiresAt=env.now()+4000){
    let posted,promise;
    env.handlers.get('message')({source,data:{type:'EATTRIO_APPLY_UPDATE',version,expiresAt},ports:[{postMessage(v){posted=v}}],waitUntil(v){promise=v}});
    if(promise)await promise;
    return posted;
  }
  env.setClients([requester,another]);
  assert.equal((await apply())?.reason,'other-clients','no takeover while another app window may have unsaved work');
  assert.equal(env.skipped(),0);
  env.setClients([requester]);
  assert.equal((await apply('wrong-version'))?.reason,'version');
  assert.equal((await apply(output.version,{...requester,id:'spoofed'}))?.reason,'other-clients');
  assert.equal(env.skipped(),0);
  const key=[...env.data.keys()][0],cache=env.data.get(key),missing=[...cache.keys()][0],saved=cache.get(missing);cache.delete(missing);
  assert.equal((await apply())?.reason,'incomplete-cache','never activate an incomplete cache');
  cache.set(missing,new Response('incorrect bytes'));
  assert.equal((await apply())?.reason,'incomplete-cache','corrupt cached bytes cannot be installed');
  cache.set(missing,saved);
  for(const invalid of [null,NaN,'4000',env.now(),env.now()+4001,Infinity])assert.equal((await apply(output.version,requester,invalid))?.reason,'expired');
  env.matchHook(()=>{env.advance(4001);env.matchHook(()=>{});});
  assert.equal((await apply())?.reason,'expired','late cache verification must not activate');
  env.clientsHook(()=>{env.advance(4001);env.clientsHook(()=>{});});
  assert.equal((await apply())?.reason,'expired','late sole-window verification must not activate');
  assert.equal(env.skipped(),0);
  assert.equal((await apply())?.accepted,true);
  assert.equal(env.skipped(),1);
});

test('explicit client update waits for draft guard and verified target controller; refusal safely unlocks',async t=>{
  const descriptors=new Map();
  const set=(k,value)=>{descriptors.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{value,writable:true,configurable:true});};
  t.after(()=>{for(const [k,d] of descriptors){if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];}});
  const browserWindow=new EventTarget();browserWindow.isSecureContext=true;browserWindow.matchMedia=()=>({matches:false,addEventListener(){}});
  const sw=new EventTarget(),reg=new EventTarget();let messages=0,reloads=0,unlocks=0,reply='other-clients',lease=0;
  const worker=version=>({state:'activated',postMessage(msg,ports){
    const p=ports[0];
    if(msg.type==='EATTRIO_CHECK_CACHE'){p.postMessage({type:'EATTRIO_CACHE_STATE',ready:true,version,applyLeaseVersion:lease});p.close();return;}
    assert.equal(msg.type,'EATTRIO_APPLY_UPDATE');assert.equal(msg.version,version);assert.ok(Number.isSafeInteger(msg.expiresAt)&&msg.expiresAt>Date.now()&&msg.expiresAt-Date.now()<=4000);messages++;
    if(reply==='accepted'||reply==='lost-ack'){reg.active=this;reg.waiting=null;sw.controller=this;sw.dispatchEvent(new Event('controllerchange'));}
    if(reply==='lost-ack'){p.close();return;}
    p.postMessage({type:'EATTRIO_UPDATE_RESULT',version,accepted:reply==='accepted',reason:reply});p.close();
  }});
  reg.active=worker('a'.repeat(20));reg.waiting=worker('b'.repeat(20));sw.controller=reg.active;sw.register=async()=>reg;
  set('window',browserWindow);set('navigator',{serviceWorker:sw,onLine:true});
  const m=await import('../src/pwa.js?update-guard-test');await m.registerPWA();
  const unlock=()=>{unlocks++};
  assert.equal((await m.requestAppUpdate({beforeActivate:async()=>({allowed:false}),reload:()=>{reloads++;}})).outcome,'blocked');
  assert.equal(messages,0);
  const args={beforeActivate:async()=>({allowed:true,release:unlock}),reload:()=>{reloads++;}};
  assert.equal((await m.requestAppUpdate(args)).outcome,'unavailable','legacy waiting worker cannot prove bounded APPLY');
  assert.equal(messages,0);lease=1;
  assert.equal((await m.requestAppUpdate(args)).outcome,'other-clients');
  assert.equal(unlocks,2);assert.equal(reloads,0);assert.equal(messages,1);
  reply='lost-ack';
  const waiting=m.requestAppUpdate(args);
  await new Promise(resolve=>setTimeout(resolve,100));
  assert.equal(reloads,0,'no reload before acknowledgement deadline');
  assert.equal(unlocks,2,'editor remains locked while activation acknowledgement is unknown');
  assert.equal((await waiting).outcome,'reloading','lost ACK can recover only when exact requested controller is verified');
  assert.equal(messages,2);assert.equal(reloads,1);
});

test('foreground/online/periodic update checks share a bounded throttle and never check offline or while waiting',async t=>{
  const descriptors=new Map();
  const set=(k,v)=>{descriptors.set(k,Object.getOwnPropertyDescriptor(globalThis,k));Object.defineProperty(globalThis,k,{value:v,writable:true,configurable:true})};
  const realNow=Date.now;let now=1000000;Date.now=()=>now;
  t.after(()=>{Date.now=realNow;for(const [k,d] of descriptors){if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k];}});
  const win=new EventTarget();win.isSecureContext=true;win.matchMedia=()=>({matches:false,addEventListener(){}});
  const sw=new EventTarget(),reg=new EventTarget();
  const worker={state:'activated',postMessage(m,ports){ports[0].postMessage({type:'EATTRIO_CACHE_STATE',ready:true,version:'a'.repeat(20)});ports[0].close();}};
  reg.active=sw.controller=worker;sw.register=async()=>reg;
  let calls=0;reg.update=async()=>{calls++};
  const nav={serviceWorker:sw,onLine:true};
  set('window',win);set('navigator',nav);
  const m=await import('../src/pwa.js?update-throttle-test');await m.registerPWA();
  assert.equal(await m.checkForUpdate(),false);assert.equal(calls,0);
  now+=120001;
  assert.deepEqual(await Promise.all([m.checkForUpdate(),m.checkForUpdate()]),[true,true]);assert.equal(calls,1);
  assert.equal(await m.checkForUpdate(),false);
  now+=120001;nav.onLine=false;assert.equal(await m.checkForUpdate(),false);
  nav.onLine=true;reg.waiting=worker;assert.equal(await m.checkForUpdate(),false);assert.equal(calls,1);
  reg.waiting=null;assert.equal(await m.checkForUpdate(),true);assert.equal(calls,2);
});
