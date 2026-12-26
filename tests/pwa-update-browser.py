from browser_ui_helpers import editable,open_settings
"""Real Chromium controlled old→new migration + explicit single-window update + offline diary.
Run after npm run build. Supply the exact preceding deployed static shell with --old-dist.
Only synthetic data in an isolated localhost browser profile; no provider or external requests.
"""
import argparse, json, os, re, shutil, subprocess, tempfile, time
from pathlib import Path
import urllib.request
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]

def version(folder):
    return re.search(r'const VERSION = "([a-f0-9]{20})"',(folder/'sw.js').read_text()).group(1)

def poll(page,js,arg=None,timeout=40):
    page.wait_for_function(js,arg=arg,timeout=timeout*1000)

def status(page):
    return page.evaluate("async()=> (await import('/src/pwa.js')).installStatus()")

def ready(page,target):
    page.locator('.page-home').wait_for(timeout=40000)
    poll(page,"async v=>{const x=(await import('/src/pwa.js')).installStatus();return x.offlineReady && x.cacheVersion===v}",target)

def controlled(page,target):
    ready(page,target)
    if not page.evaluate('!!navigator.serviceWorker.controller'):
        page.reload(wait_until='domcontentloaded')
        ready(page,target)
    poll(page,'()=>!!navigator.serviceWorker.controller')

def updates(page):
    page.evaluate("async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update()}")
    poll(page,"async()=>!!(await navigator.serviceWorker.getRegistration())?.waiting")

def new_draft(page,name,note):
    page.locator('[data-dock-action="text"],[data-action="capture"][data-mode="text"]').first.click()
    editable(page,'name').fill(name)
    page.locator('[data-draft-field="note"]').fill(note)

def keep(page):
    page.locator('[data-action="back-draft"]').first.click()
    page.locator('.page-home').wait_for()
def names(page):
    return page.evaluate("async()=>{const s=await (await import('/src/store.js')).openStore();const b=await s.readBundle();return {drafts:b.state.drafts.map(d=>d.name),meals:b.state.meals.map(m=>m.name)}}")

def main():
    ap=argparse.ArgumentParser();ap.add_argument('--chrome',required=True);ap.add_argument('--old-dist',required=True);ap.add_argument('--port',type=int,default=4198);args=ap.parse_args()
    old=Path(args.old_dist).resolve();old_version=version(old);v2=version(ROOT/'dist')
    assert old_version!=v2
    with tempfile.TemporaryDirectory(prefix='eattrio-real-update-') as tmp:
        d=Path(tmp);served=d/'served';shutil.copytree(old,served)
        newer=d/'next-source';shutil.copytree(ROOT,newer,ignore=shutil.ignore_patterns('.git','dist','.qa'))
        with open(newer/'style.css','a') as f:f.write('\n/* Synthetic next version fixture */\n')
        cmd='import {build} from '+json.dumps((ROOT/'scripts/build.mjs').as_uri())+';await build({root:process.argv[1]})'
        subprocess.check_call(['node','--input-type=module','-e',cmd,str(newer)])
        v3=version(newer/'dist');assert len({old_version,v2,v3})==3
        def publish(src):
            past=d/'past';candidate=d/'candidate';shutil.copytree(src,candidate)
            served.rename(past);candidate.rename(served);shutil.rmtree(past)
        origin=f'http://127.0.0.1:{args.port}/'
        server=subprocess.Popen(['node',str(ROOT/'scripts/serve.mjs'),str(served)],env={**os.environ,'PORT':str(args.port)},stdout=subprocess.PIPE,stderr=subprocess.PIPE)
        try:
            for _ in range(100):
                try:
                    with urllib.request.urlopen(origin,timeout=.5):break
                except Exception:time.sleep(.1)
            else:raise RuntimeError('test HTTP server not ready')
            with sync_playwright() as p:
                browser=p.chromium.launch(executable_path=args.chrome,headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
                c=browser.new_context(service_workers='allow',viewport={'width':390,'height':844})
                # Browser display-mode emulation only, not an actual OS-installed PWA.
                c.add_init_script("""(() => {const original=window.matchMedia.bind(window);window.matchMedia=q=>{const m=original(q);if(q==='(display-mode: standalone)')return new Proxy(m,{get(t,k){if(k==='matches')return true;const v=Reflect.get(t,k,t);return typeof v==='function'?v.bind(t):v}});return m}})()""")
                errors=[];outside=[]
                c.on('request',lambda x:outside.append(x.url) if not x.url.startswith((origin,'data:','blob:')) or x.method!='GET' else None)
                def page():
                    x=c.new_page();x.on('pageerror',lambda e:errors.append(str(e)));x.on('dialog',lambda e:e.accept());x.goto(origin,wait_until='domcontentloaded');return x
                a=page();ready(a,old_version);a.close();a=page();controlled(a,old_version)
                print("legacy controlled",flush=True)
                assert status(a)['installed'] # standalone display-mode approximation only
                new_draft(a,'Confirmed fixture','synthetic')
                a.locator('[data-action="to-review"]').click()
                editable(a,'base.kcal').fill('123')
                a.locator('[data-action="save-meal"]').click();a.locator('.page-home').wait_for()
                new_draft(a,'Old draft','Keep across initial legacy migration');keep(a)
                b=page();controlled(b,old_version)
                publish(ROOT/'dist');updates(a);print("legacy waiting",flush=True)
                a.reload(wait_until='domcontentloaded');controlled(a,old_version)
                assert b.evaluate('!!navigator.serviceWorker.controller') and status(b)['cacheVersion']==old_version
                assert not a.locator('[data-pwa-update]').count(), 'legacy app cannot offer the new action before migration'
                assert 'Old draft' in names(a)['drafts'];a.close();b.close()
                # Natural SW activation after all legacy-controlled app windows close.
                time.sleep(.8);a=page()
                try:controlled(a,v2)
                except Exception:
                    a.close();time.sleep(1);a=page();controlled(a,v2)
                assert names(a)=={'drafts':['Old draft'],'meals':['Confirmed fixture']}
                print('legacy migration verified',flush=True)
                a.locator('.bottom-nav [data-view="settings"]').click()
                poll(a,"v=>document.querySelector('[data-pwa-build]')?.textContent.includes(v)",v2)
                a.locator('.bottom-nav [data-view="home"]').click()
                b=page();controlled(b,v2)
                new_draft(b,'Other tab draft','Unfinished other window')
                publish(newer/'dist');updates(a);print('modern waiting',flush=True)
                a.locator('[data-pwa-update]').wait_for();a.locator('[data-pwa-update]').click()
                poll(a,"()=>document.querySelector('[data-pwa-update-banner]')?.textContent.includes('Close other EatTrio')")
                assert status(a)['cacheVersion']==v2 and status(b)['cacheVersion']==v2
                assert b.locator('[data-draft-field="note"]').input_value()=='Unfinished other window'
                assert not a.evaluate("document.querySelector('#app').inert")
                keep(b);b.close();print('other window guard verified',flush=True)
                new_draft(a,'Active fixture','This edit must stop reload')
                a.locator('[data-pwa-update]').wait_for();a.locator('[data-pwa-update]').click()
                poll(a,"()=>document.querySelector('[data-pwa-update-banner]')?.textContent.includes('Keep or finish')")
                assert status(a)['cacheVersion']==v2 and a.locator('[data-draft-field="note"]').input_value()=='This edit must stop reload'
                keep(a);print('active editor guard verified',flush=True)
                c.set_offline(True);a.locator('[data-pwa-update]').wait_for();a.locator('[data-pwa-update]').click()
                poll(a,"()=>document.querySelector('[data-pwa-update-banner]')?.textContent.includes('Connect to the internet')")
                assert status(a)['cacheVersion']==v2
                c.set_offline(False);print('offline guard verified',flush=True)
                a.evaluate("window.__oldDocumentUpdateFixture='old-document-marker'")
                a.locator('[data-pwa-update]').wait_for()
                # Do not mistake a controllerchange/cache probe on the old
                # in-memory document for a successful user-requested reload.
                with a.expect_navigation(wait_until='domcontentloaded',timeout=30000) as nav:
                    a.locator('[data-pwa-update]').click()
                assert nav.value and nav.value.status==200 and nav.value.from_service_worker
                assert a.evaluate("window.__oldDocumentUpdateFixture === undefined")
                controlled(a,v3);print('explicit reload verified',flush=True)
                assert names(a)=={'drafts':['Old draft','Other tab draft','Active fixture'],'meals':['Confirmed fixture']}
                a.locator('.bottom-nav [data-view="settings"]').click()
                poll(a,"v=>document.querySelector('[data-pwa-build]')?.textContent.includes(v)",v3)
                a.locator('.bottom-nav [data-view="home"]').click()
                # Actual cold offline app navigation after explicit update.
                c.set_offline(True);a.close();server.terminate();server.wait(timeout=5)
                a=page();controlled(a,v3)
                assert names(a)=={'drafts':['Old draft','Other tab draft','Active fixture'],'meals':['Confirmed fixture']}
                assert status(a)['installed']
                assert not outside,outside
                assert not errors,errors
                browser.close()
            print(json.dumps({'status':'PASS','legacyShell':old_version,'updateShell':v2,'syntheticNextShell':v3,'physicalDevice':False,'standalone':'browser display-mode emulated','checks':['legacy two-tab waiting, reload stays old','natural activation after both legacy tabs close, existing diary retained','build indicator','explicit update refused with second tab active','other tab editable draft retained','active editor refused without data loss','offline update refused','explicit single-tab update reloads exact target','actual cold offline after server stopped, 3 drafts and 1 meal intact','zero provider or remote requests; zero JS exceptions']},indent=2))
        finally:
            if server.poll() is None:server.terminate()
            try:server.wait(timeout=5)
            except subprocess.TimeoutExpired:server.kill()
if __name__=='__main__':main()
