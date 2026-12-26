"""Actual EatTrio PWA installation/offline smoke with synthetic diary UI data.
Copies existing dist to an isolated temporary snapshot; never modifies dist.
Run: python tests/pwa-actual-browser.py --chrome /path/to/chrome-headless-shell --port 4175
"""
import argparse, hashlib, json, os, re, shutil, subprocess, tempfile, time
from pathlib import Path
import urllib.request
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]

def poll(page, predicate, arg=None, timeout=15):
    until=time.monotonic()+timeout
    while time.monotonic()<until:
        if page.evaluate(predicate,arg): return
        time.sleep(.08)
    raise AssertionError('Timed out waiting for browser state: '+predicate)

def wait_text(page, selector, text):
    poll(page,"args => document.querySelector(args[0])?.textContent.includes(args[1])",[selector,text])

def ready(page):
    page.evaluate("async()=>{window.__eatTrioTestStatus=(await import('/src/pwa.js')).installStatus;}")
    poll(page,"()=>window.__eatTrioTestStatus?.().offlineReady === true")

def expenditure(page, value):
    if page.locator('.energy-summary').get_attribute('data-action')=='nav':page.locator('.energy-summary').click()
    else:
        page.locator('.energy-summary').click();page.locator('dialog [data-action="nav"][data-view="expenditure"]').click()
    page.locator('#expenditure-form [name="kcal"]').fill(str(value))
    page.locator('#expenditure-form button[type="submit"]').click()
    page.locator('.page-home').wait_for()

def start_text(page, name, note='synthetic test only'):
    page.locator('[data-action="capture"][data-mode="text"]').click()
    page.locator('[data-draft-field="name"]').fill(name)
    page.locator('[data-draft-field="note"]').fill(note)

def complete_meal(page,kcal,protein,fiber):
    page.locator('[data-action="to-review"]').click()
    for field,value in [('kcal',kcal),('protein',protein),('fiber',fiber)]:
        page.locator('[data-draft-field="base.'+field+'"]').fill(str(value))
    page.locator('[data-action="save-meal"]').click()
    page.locator('.page-home').wait_for()

def main():
    ap=argparse.ArgumentParser();ap.add_argument('--chrome',default=os.environ.get('EATTRIO_CHROMIUM'),required=not os.environ.get('EATTRIO_CHROMIUM'));ap.add_argument('--port',type=int,default=4175)
    args=ap.parse_args()
    with tempfile.TemporaryDirectory(prefix='eattrio-actual-sw-') as tmp:
        root=Path(tmp)/'snapshot';shutil.copytree(ROOT/'dist',root)
        sw=(root/'sw.js').read_bytes()
        version=re.search(rb'const VERSION = "([a-f0-9]+)"',sw).group(1).decode()
        manifest_assets=json.loads(re.search(rb'const ASSETS = (\[.*?\]);\n',sw).group(1))
        sha=hashlib.sha256(sw).hexdigest()
        for asset in manifest_assets:
            assert hashlib.sha256((root/asset['path']).read_bytes()).hexdigest()==asset['sha256']
        env={**os.environ,'PORT':str(args.port)}
        proc=subprocess.Popen(['node',str(ROOT/'scripts/serve.mjs'),str(root)],env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
        origin=f'http://127.0.0.1:{args.port}/'
        try:
            for _ in range(80):
                if proc.poll() is not None:raise RuntimeError(proc.stderr.read())
                try:
                    with urllib.request.urlopen(origin,timeout=.5) as r:
                        if r.status==200:break
                except Exception:time.sleep(.1)
            else:raise RuntimeError('local server not ready')
            with sync_playwright() as p:
                browser=p.chromium.launch(executable_path=args.chrome,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
                context=browser.new_context(service_workers='allow',viewport={'width':390,'height':844},accept_downloads=True)
                seen=[]; errors=[]; failed=[]
                context.on('request',lambda req:seen.append(req.url))
                context.on('requestfailed',lambda req:failed.append(req.url))
                def new_page():
                    page=context.new_page();page.on('pageerror',lambda err:errors.append(str(err)))
                    page.on('dialog',lambda d:d.accept())
                    return page
                page=new_page()
                page.goto(origin,wait_until='domcontentloaded')
                page.locator('.page-home').wait_for()
                ready(page)
                page.close()
                page=new_page();page.goto(origin,wait_until='domcontentloaded')
                ready(page)
                poll(page,'()=>!!navigator.serviceWorker.controller')
                state=page.evaluate("async()=>(await import('/src/pwa.js')).installStatus()")
                assert state['cacheVersion']==version
                # Browser decodes every regular and maskable icon from the actual manifest.
                manifest=page.request.get(origin+'manifest.webmanifest')
                assert manifest.ok and 'application/manifest+json' in manifest.headers['content-type']
                icons=page.evaluate("""async()=>{const m=await fetch('/manifest.webmanifest').then(r=>r.json());return Promise.all(m.icons.map(async i=>{const image=new Image();image.src=i.src;await image.decode();return {src:i.src,purpose:i.purpose,w:image.naturalWidth,h:image.naturalHeight}}))}""")
                for icon in icons:
                    expected=192 if '192' in icon['src'] else 512 if '512' in icon['src'] else None
                    assert icon['w']>0 and icon['h']>0
                    if expected:assert icon['w']==icon['h']==expected
                cacheinfo=page.evaluate("""async()=>{const names=await caches.keys(),current=names.find(n=>n.includes('eattrio-shell:'));const c=await caches.open(current);return (await c.keys()).map(r=>r.url)}""")
                assert len(cacheinfo)==len(manifest_assets)
                assert any(u.endswith('/icons/brand-lockup.svg') for u in cacheinfo)
                assert all(u.startswith(origin) and '?' not in u for u in cacheinfo)
                page.evaluate("fetch('/api/synthetic-not-a-shell-asset').then(r=>r.status)")
                untouched=page.evaluate("""async()=>{const n=(await caches.keys()).find(n=>n.includes('eattrio-shell:'));return (await (await caches.open(n)).keys()).map(r=>r.url)}""")
                assert untouched==cacheinfo and not any('/api/' in x for x in untouched)
                start_text(page,'Offline oats')
                complete_meal(page,420,18,7)
                wait_text(page,'.target-kcal .vessel-copy-base','420')
                expenditure(page,600)
                wait_text(page,'.energy-summary','180')
                assert page.locator('.energy-summary strong').inner_text().replace('−','-').replace(' kcal','')=='-180'
                start_text(page,'Offline draft','Keep this synthetic draft across restart')
                page.get_by_role('button',name='Keep draft and close').click()
                wait_text(page,'.draft-row','Offline draft')
                # Truly new page after closing the previous tab with network disabled.
                context.set_offline(True); page.close()
                proc.terminate();proc.wait(timeout=5)  # physical local test server is down
                offline=new_page();nav=offline.goto(origin,wait_until='domcontentloaded')
                assert nav.from_service_worker and nav.status==200
                offline.locator('.page-home').wait_for()
                assert offline.locator('.brand-lockup').evaluate('async img=>{await img.decode();return img.naturalWidth>0 && img.naturalHeight>0}')
                wait_text(offline,'.target-kcal .vessel-copy-base','420')
                wait_text(offline,'.draft-row','Offline draft')
                assert offline.locator('.energy-summary strong').inner_text().replace('−','-').replace(' kcal','')=='-180'
                assert offline.evaluate('!!navigator.serviceWorker.controller')
                offline.locator('.draft-row [data-action="resume"]').click()
                offline.get_by_role('button',name='Resume draft').click()
                assert offline.locator('[data-draft-field="name"]').input_value()=='Offline draft'
                assert offline.locator('[data-draft-field="note"]').input_value()=='Keep this synthetic draft across restart'
                complete_meal(offline,100,4,2)
                wait_text(offline,'.target-kcal .vessel-copy-base','520')
                assert offline.locator('.energy-summary strong').inner_text().replace('−','-').replace(' kcal','')=='-80'
                expenditure(offline,650)
                assert offline.locator('.energy-summary strong').inner_text().replace('−','-').replace(' kcal','')=='-130'
                # Prove another saved meal can be edited offline without adding a duplicate.
                offline.locator('.bottom-nav [data-view="history"]').click()
                offline.get_by_role('button',name='Edit Offline oats').click()
                offline.locator('[data-draft-field="base.kcal"]').fill('430')
                offline.locator('[data-action="save-meal"]').click()
                wait_text(offline,'.target-kcal .vessel-copy-base','530')
                assert offline.locator('.energy-summary strong').inner_text().replace('−','-').replace(' kcal','')=='-120'
                # Explicit repeat opens a new draft; no calorie delta before save.
                offline.locator('.quick-card [data-action="repeat"]').first.click()
                # Repeat creates the draft transactionally through IndexedDB; await
                # the real review screen instead of racing the asynchronous mutation.
                offline.locator('[data-action="save-meal"]').wait_for(state='visible', timeout=10000)
                assert offline.locator('[data-action="save-meal"]').is_visible()
                offline.get_by_role('button',name='Keep draft and close').click()
                wait_text(offline,'.target-kcal .vessel-copy-base','530')
                offline.locator('.bottom-nav [data-view="settings"]').click()
                with offline.expect_download() as di:
                    offline.locator('[data-action="export"]').click()
                downloaded=Path(di.value.path()).read_bytes()
                backup=json.loads(downloaded)
                payload=backup.get('records',backup.get('data',backup))
                assert 'Offline oats' in downloaded.decode() and 'Offline draft' in downloaded.decode()
                # JSON bytes captured locally in an isolated test profile only.
                assert 'synthetic test only' in downloaded.decode()
                offline.close()
                reopened=new_page();nav=reopened.goto(origin,wait_until='domcontentloaded')
                assert nav.from_service_worker and nav.status==200
                reopened.locator('.page-home').wait_for()
                wait_text(reopened,'.target-kcal .vessel-copy-base','530')
                wait_text(reopened,'.draft-row','Unfinished draft')
                assert reopened.locator('.energy-summary strong').inner_text().replace('−','-').replace(' kcal','')=='-120'
                proc=subprocess.Popen(['node',str(ROOT/'scripts/serve.mjs'),str(root)],env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
                context.set_offline(False);ready(reopened)
                assert reopened.evaluate('navigator.onLine')
                assert all(u.startswith(origin) or u.startswith('blob:') or u.startswith('data:') for u in seen),seen
                assert not errors,errors
                browser.close()
            print(json.dumps({'status':'PASS','version':version,'workerSha256':sha,'assetCount':len(manifest_assets),'decodedIcons':len(icons),
              'checks':['actual app shell cached with expected digest','new offline navigation after closing tab','confirmed meals and unfinished draft restored',
              'offline create/edit manual nutrition and expenditure','offline repeat draft without auto-logging','offline backup actual download bytes',
              'online return and ready state','unrelated API URL not cached','no third-party requests or JS exceptions'],
              'failedRequestCount':len(failed),'failedRequestPaths':[x.replace(origin,'/') for x in failed]},indent=2))
        finally:
            proc.terminate()
            try:proc.wait(timeout=5)
            except subprocess.TimeoutExpired:proc.kill()
if __name__=='__main__':main()
