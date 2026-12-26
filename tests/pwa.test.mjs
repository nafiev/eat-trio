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
  const data = new Map();
  const calls = [];
  const handlers = new Map();
  const norm = request => typeof request === 'string' ? request : request.url;
  const cacheFor = key => {
    if (!data.has(key)) data.set(key,new Map());
    const table = data.get(key);
    return {
      async put(req, res) { table.set(norm(req),res.clone()); },
      async match(req) { return table.get(norm(req))?.clone(); }
    };
  };
  let network = async () => { throw Error('offline'); };
  const context = {
    URL, Request, Response, crypto: globalThis.crypto,
    caches: {
      async open(key) { return cacheFor(key); },
      async keys() { return [...data.keys()]; },
      async delete(key) { return data.delete(key); }
    },
    fetch: async req => { calls.push(norm(req)); return network(req); },
    self: {
      registration:{scope}, location:{origin:new URL(scope).origin},
      addEventListener: (type, h) => handlers.set(type,h)
    }
  };
  vm.runInNewContext(workerScript, context);
  return { scope, data, calls, handlers, setNetwork(fn){network=fn;}, cacheFor };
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
