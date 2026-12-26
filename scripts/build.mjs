import { promises as fs } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DEFAULT_ROOT = fileURLToPath(new URL('..', import.meta.url));
const MARKER = '/* Generated EatTrio static app-shell service worker. */';
const required = ['index.html', 'style.css', 'manifest.webmanifest'];
const categories = {
  src: new Set(['.js', '.mjs', '.css', '.json']),
  fonts: new Set(['.woff2', '.woff', '.ttf', '.otf', '.txt', '.md']),
  icons: new Set(['.png', '.svg', '.webp', '.ico'])
};
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

async function collect(root) {
  const files = [];
  const add = async relative => {
    const full = path.join(root, relative);
    const stat = await fs.lstat(full);
    if (!stat.isFile() || stat.isSymbolicLink()) throw Error('Expected a regular app-shell file: ' + relative);
    files.push({ path: relative.replaceAll(path.sep, '/'), bytes: await fs.readFile(full) });
  };
  for (const relative of required) await add(relative);
  async function walk(folder, extensions) {
    let entries;
    try { entries = await fs.readdir(path.join(root, folder), { withFileTypes: true }); }
    catch (e) { if (e.code === 'ENOENT' && folder === 'fonts') return; throw e; }
    for (const entry of entries) {
      if (!/^[a-zA-Z0-9_][a-zA-Z0-9._-]*$/.test(entry.name) || entry.isSymbolicLink()) continue;
      const relative = path.join(folder, entry.name);
      if (entry.isDirectory()) await walk(relative, extensions);
      else if (entry.isFile() && extensions.has(path.extname(entry.name).toLowerCase())
          && !/\.(?:test|spec)\.[a-z]+$/.test(entry.name)) await add(relative);
    }
  }
  for (const [folder, extensions] of Object.entries(categories)) await walk(folder, extensions);
  return files.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}

// Keep this function self-contained: build serializes it into the versioned worker.
function shellWorker() {
  const scope = self.registration.scope;
  const scopeURL = new URL(scope);
  const cachePrefix = 'eattrio-shell:' + scope + ':';
  const cacheName = cachePrefix + VERSION;
  const assets = new Map(ASSETS.map(a => [new URL(a.path, scope).href, a]));
  const indexURL = new URL('index.html', scope).href;

  async function fetchVerified(url, asset) {
    // Pages canonicalizes /index.html to /; fetch the scoped root directly.
    // Retain the index URL as the digest-bound cache key, never follow redirects.
    const fetchURL = url === indexURL ? scope : url;
    const response = await fetch(new Request(fetchURL, {
      cache: 'reload', credentials: 'same-origin', redirect: 'error'
    }));
    if (!response.ok || response.status !== 200 || response.redirected) {
      throw new Error('Incomplete app shell');
    }
    const bytes = await response.clone().arrayBuffer();
    const sum = await crypto.subtle.digest('SHA-256', bytes);
    const actual = Array.from(new Uint8Array(sum), n => n.toString(16).padStart(2, '0')).join('');
    if (actual !== asset.sha256) throw new Error('App-shell version mismatch');
    return response;
  }

  self.addEventListener('install', event => {
    event.waitUntil((async () => {
      // A different build has a different name. Never remove the active version here.
      try {
        const cache = await caches.open(cacheName);
        for (const [url, asset] of assets) {
          const response = await fetchVerified(url, asset);
          await cache.put(url, response);
        }
      } catch (error) {
        await caches.delete(cacheName);
        throw error;
      }
    })());
    // Deliberately no skipWaiting: active tabs keep one consistent app version.
  });

  self.addEventListener('activate', event => {
    event.waitUntil((async () => {
      const names = await caches.keys();
      await Promise.all(names.filter(name => name.startsWith(cachePrefix) && name !== cacheName)
        .map(name => caches.delete(name)));
    })());
    // Deliberately no forced reload or takeover of an already-open page.
  });

  async function serve(url, navigation = false) {
    try {
      const cache = await caches.open(cacheName);
      const cached = await cache.match(url);
      if (cached) return cached;
      // Storage can be evicted. A network response must match the current version.
      const verified = await fetchVerified(url, assets.get(url));
      try { await cache.put(url, verified.clone()); } catch { /* storage may be full */ }
      return verified;
    } catch {
      return new Response(navigation
        ? 'EatTrio is not available offline yet. Connect once, open the app, and wait until Settings reports offline readiness.'
        : 'This app-shell file is not available for the current version. Close and reopen EatTrio when online.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
      });
    }
  }

  self.addEventListener('fetch', event => {
    const request = event.request;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    if (url.origin !== scopeURL.origin) return;
    // App navigation is hash/state based. Do not rewrite unknown routes or API paths.
    if (request.mode === 'navigate') {
      if (url.pathname === scopeURL.pathname || url.pathname === new URL(indexURL).pathname) {
        event.respondWith(serve(indexURL, true));
      }
      return;
    }
    // Only explicit build assets with exact clean URLs; no runtime data/HTTP cache.
    if (!url.search && assets.has(url.href)) event.respondWith(serve(url.href));
  });

  async function completeCache(verifyBytes = false) {
    try {
      const cache = await caches.open(cacheName);
      for (const [url,asset] of assets) {
        const response=await cache.match(url);
        if (!response) return false;
        if (verifyBytes) {
          const bytes=await response.arrayBuffer();
          const sum=await crypto.subtle.digest('SHA-256',bytes);
          if (Array.from(new Uint8Array(sum), n=>n.toString(16).padStart(2,'0')).join('')!==asset.sha256) return false;
        }
      }
      return true;
    } catch { return false; }
  }

  function inScope(url) {
    try {
      const u = new URL(url);
      return u.origin === scopeURL.origin && u.pathname.startsWith(scopeURL.pathname);
    } catch { return false; }
  }

  self.addEventListener('message', event => {
    if (!event.ports?.[0]) return;
    const port = event.ports[0];
    if (event.data?.type === 'EATTRIO_CHECK_CACHE') {
      event.waitUntil((async () => {
        port.postMessage({ type: 'EATTRIO_CACHE_STATE', ready: await completeCache(), version: VERSION, applyLeaseVersion: 1 });
      })());
      return;
    }
    if (event.data?.type !== 'EATTRIO_APPLY_UPDATE') return;
    // The page requests activation only after safely flushing all edits. A
    // waiting worker must also verify its own version, complete verified cache,
    // and that no other scoped browser client can have unsaved work.
    event.waitUntil((async () => {
      const reject = reason => port.postMessage({ type: 'EATTRIO_UPDATE_RESULT', accepted: false, version: VERSION, reason });
      if (event.data.version !== VERSION) return reject('version');
      if (!event.source || event.source.type !== 'window' || !inScope(event.source.url)) return reject('source');
      // A delayed async cache/client check must never activate after the
      // requesting editor has timed out and unlocked. Both clocks share the
      // same browser's time origin; reject malformed or overly long leases.
      const expiresAt = event.data.expiresAt;
      const validLease = () => {
        if (!Number.isSafeInteger(expiresAt)) return false;
        const remaining = expiresAt - Date.now();
        return remaining > 0 && remaining <= 4000;
      };
      if (!validLease()) return reject('expired');
      try {
        if (!await completeCache(true)) return reject('incomplete-cache');
        if (!validLease()) return reject('expired');
        const windows = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter(c => inScope(c.url));
        if (windows.length !== 1 || windows[0].id !== event.source.id) return reject('other-clients');
        if (!validLease()) return reject('expired');
        // Deliberate, user-initiated exception to ordinary no-skipWaiting.
        // No client is forcibly reloaded by the worker.
        await self.skipWaiting();
        port.postMessage({ type: 'EATTRIO_UPDATE_RESULT', accepted: true, version: VERSION });
      } catch { reject('activation'); }
    })());
  });

}

export async function build({ root = DEFAULT_ROOT } = {}) {
  root = path.resolve(root);
  const files = await collect(root);
  const assets = files.map(({ path: relative, bytes }) => ({ path: relative, sha256: sha256(bytes) }));
  const runtime = shellWorker.toString();
  const version = sha256(JSON.stringify(assets) + '\n' + runtime).slice(0, 20);
  const worker = MARKER + '\nconst VERSION = ' + JSON.stringify(version) +
    ';\nconst ASSETS = ' + JSON.stringify(assets) + ';\n(' + runtime + ')();\n';
  const stage = await fs.mkdtemp(path.join(root, '.eattrio-build-'));
  let backupDir;
  const finalDir = path.join(root, 'dist');
  try {
    for (const item of files) {
      const dest = path.join(stage, item.path);
      await fs.mkdir(path.dirname(dest), { recursive: true });
      await fs.writeFile(dest, item.bytes);
    }
    await fs.writeFile(path.join(stage, 'sw.js'), worker, 'utf8');
    // Deployment metadata is not a cached app-shell asset.
    const headers=await fs.readFile(path.join(root,'_headers')).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
    if(headers)await fs.writeFile(path.join(stage,'_headers'),headers);
    try {
      const stat = await fs.lstat(finalDir);
      if (!stat.isDirectory() || stat.isSymbolicLink()) throw Error('Refusing to overwrite non-build output');
      const previous = await fs.readFile(path.join(finalDir, 'sw.js'), 'utf8').catch(() => '');
      if (!previous.startsWith(MARKER)) throw Error('Refusing to overwrite a dist directory not generated by EatTrio');
      backupDir = await fs.mkdtemp(path.join(root, '.eattrio-prior-build-'));
      await fs.rename(finalDir, path.join(backupDir, 'dist'));
    } catch (e) { if (e.code !== 'ENOENT') throw e; }
    try { await fs.rename(stage, finalDir); }
    catch (e) {
      if (backupDir) await fs.rename(path.join(backupDir, 'dist'), finalDir);
      throw e;
    }
    if (backupDir) await fs.rm(backupDir, { recursive: true, force: true });
  } catch (e) {
    await fs.rm(stage, { recursive: true, force: true });
    throw e;
  }
  return { version, assets, output: finalDir };
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const result = await build();
  console.log('EatTrio static build', result.version, '—', result.assets.length, 'verified app-shell assets');
}
