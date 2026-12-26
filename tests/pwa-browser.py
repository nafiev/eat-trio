"""Real Chromium service-worker lifecycle smoke on a synthetic test-only shell.

Pass --chrome /path/to/chrome-headless-shell or set EATTRIO_CHROMIUM.
Does not exercise the production diary's UI/storage; run integrated acceptance separately.
"""
import argparse
import functools
import http.server
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time
import threading

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]

class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      '.webmanifest': 'application/manifest+json', '.js': 'text/javascript'}
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

def make_fixture(base):
    source = base / 'fixture'
    source.mkdir()
    (source / 'src').mkdir()
    shutil.copyfile(ROOT / 'manifest.webmanifest', source / 'manifest.webmanifest')
    shutil.copytree(ROOT / 'icons', source / 'icons')
    shutil.copyfile(ROOT / 'src' / 'pwa.js', source / 'src' / 'pwa.js')
    (source / 'index.html').write_text('''<!doctype html><html lang="en">
    <meta charset="utf-8"><meta name="theme-color" content="#7029B9">
    <link rel="manifest" href="./manifest.webmanifest"><link rel="stylesheet" href="./style.css">
    <title>EatTrio synthetic SW test</title><body><main id="version"></main>
    <script type="module" src="./src/main.js"></script></body></html>''', encoding='utf-8')
    (source / 'style.css').write_text('body{color:#2C1647}', encoding='utf-8')
    (base / 'outside.html').write_text('<!doctype html><title>Outside worker scope</title>', encoding='utf-8')
    return source

def version(source, marker):
    (source / 'src' / 'main.js').write_text(f'''import {{ registerPWA, installStatus }} from './pwa.js';
    document.getElementById('version').textContent = '{marker}';
    window.addEventListener('eattrio:pwa-status', () => {{ window.testPwaStatus = installStatus(); }});
    await registerPWA(); window.testPwaStatus = installStatus();''', encoding='utf-8')
    code = 'import {build} from ' + json.dumps((ROOT / 'scripts' / 'build.mjs').as_uri()) + ';\n' + \
           'const result=await build({root:process.argv[1]});console.log(result.version);'
    return subprocess.check_output(['node', '--input-type=module', '-e', code, str(source)], text=True).strip()

def db_write(page):
    return page.evaluate('''async () => {
      const db = await new Promise((resolve,reject) => {
        const req = indexedDB.open('eattrio-sw-fixture',1);
        req.onupgradeneeded=()=>req.result.createObjectStore('markers');
        req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error);
      });
      await new Promise((resolve,reject)=>{
        const tx=db.transaction('markers','readwrite');
        tx.objectStore('markers').put('synthetic-draft','fixture');
        tx.oncomplete=resolve; tx.onerror=()=>reject(tx.error);
      });
      db.close(); return true;
    }''')

def db_read(page):
    return page.evaluate('''async () => {
      const db = await new Promise((resolve,reject) => {
        const req=indexedDB.open('eattrio-sw-fixture',1);
        req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error);
      });
      const val=await new Promise((resolve,reject)=>{
        const req=db.transaction('markers','readonly').objectStore('markers').get('fixture');
        req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
      });
      db.close();return val;
    }''')

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--chrome', default=os.environ.get('EATTRIO_CHROMIUM'))
    args=parser.parse_args()
    with tempfile.TemporaryDirectory(prefix='eattrio-pwa-browser-') as temp:
        base=Path(temp)
        source=make_fixture(base)
        v1=version(source, 'version-one')
        server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(base)))
        thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
        origin=f'http://127.0.0.1:{server.server_address[1]}'
        scope=origin+'/fixture/dist/'
        try:
            with sync_playwright() as p:
                kwargs={'headless': True, 'args':['--no-sandbox','--disable-dev-shm-usage']}
                if args.chrome: kwargs['executable_path']=args.chrome
                browser=p.chromium.launch(**kwargs)
                context=browser.new_context(service_workers='allow',viewport={'width':390,'height':844})
                page=context.new_page()
                page.goto(scope,wait_until='domcontentloaded')
                page.wait_for_function('window.testPwaStatus?.offlineReady === true')
                assert page.locator('#version').inner_text()=='version-one'
                assert page.evaluate('window.testPwaStatus.cacheVersion')==v1
                assert db_write(page)
                page.evaluate("caches.open('unrelated-test-cache')")
                # First actual offline cold navigation, not just current in-memory page.
                context.set_offline(True)
                page.reload(wait_until='domcontentloaded')
                page.wait_for_function("document.querySelector('#version').textContent==='version-one'")
                assert db_read(page)=='synthetic-draft'
                assert page.evaluate('!!navigator.serviceWorker.controller')
                context.set_offline(False)
                page.wait_for_function('window.testPwaStatus?.offlineReady === true')
                # Keep a controlled tab alive while the next app-shell version installs.
                v2=version(source,'version-two');assert v1!=v2
                page.evaluate('(async () => {const reg=await navigator.serviceWorker.getRegistration();await reg.update();})()')
                for _ in range(200):
                    if page.evaluate('async()=>!!(await navigator.serviceWorker.getRegistration()).waiting'):break
                    page.wait_for_timeout(100)
                else:raise AssertionError('updated worker never entered waiting state')
                assert page.locator('#version').inner_text()=='version-one'
                # A controlled navigation still returns the version-one shell.
                page.reload(wait_until='domcontentloaded')
                page.wait_for_function("document.querySelector('#version').textContent==='version-one'")
                outside=context.new_page()
                outside.goto(origin+'/outside.html',wait_until='domcontentloaded')
                page.close()
                for _ in range(200):
                    if outside.evaluate('async scope=>{const r=await navigator.serviceWorker.getRegistration(scope);return !!r?.active && !r.waiting && !r.installing;}',scope):break
                    outside.wait_for_timeout(100)
                else:raise AssertionError('new worker did not activate after closing old page')
                reopened=context.new_page()
                reopened.goto(scope,wait_until='domcontentloaded')
                reopened.wait_for_function("document.querySelector('#version').textContent==='version-two'")
                reopened.wait_for_function('window.testPwaStatus?.offlineReady === true')
                assert reopened.evaluate('window.testPwaStatus.cacheVersion')==v2
                assert db_read(reopened)=='synthetic-draft'
                names=reopened.evaluate('caches.keys()')
                assert 'unrelated-test-cache' in names
                assert any(v2 in n for n in names)
                assert not any(v1 in n for n in names)
                cache_urls=reopened.evaluate('''async v=>{const n=(await caches.keys()).find(x=>x.includes(v));return (await (await caches.open(n)).keys()).map(x=>x.url)}''',v2)
                assert all(u.startswith(scope) and '?' not in u for u in cache_urls)
                assert (reopened.request.get(scope+'manifest.webmanifest').headers.get('content-type') or '').startswith('application/manifest+json')
                browser.close()
        finally:
            server.shutdown();server.server_close();thread.join(timeout=2)
    print(json.dumps({'status':'PASS','scope':'synthetic service-worker shell only','browser':'Chromium headless',
      'checks':['actual active/cache response','offline new navigation/reload','IndexedDB synthetic record persists',
                'version update waits until old controlled tab closed','old cache removed; unrelated cache preserved',
                'relative subpath manifest scope and MIME']},indent=2))
if __name__=='__main__': main()
