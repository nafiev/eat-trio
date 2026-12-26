"""Actual Chromium/IndexedDB and initial settings migration. Synthetic only; no external traffic."""
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from urllib.parse import urlsplit
import hashlib,json,os,shutil
ROOT=Path(__file__).resolve().parents[1];DIST=ROOT/'dist';QA=ROOT/'.qa';QA.mkdir(exist_ok=True)
ORIGIN='http://127.0.0.1:9852'
CHROME=os.environ.get('CHROME_PATH') or str(ROOT.parent/'road-trip-v3/chrome-headless-shell-linux64/chrome-headless-shell')
STARTER={'kcal':2000,'protein':75,'fiber':25};EMPTY=dict.fromkeys(STARTER,None)
checks=[];external=[];errors=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=CHROME,args=['--no-sandbox','--disable-dev-shm-usage'])
 ctx=b.new_context(viewport={'width':320,'height':844},is_mobile=True,has_touch=True,service_workers='block')
 def route(r):
  u=urlsplit(r.request.url)
  if f'{u.scheme}://{u.netloc}'!=ORIGIN:external.append(r.request.url);r.abort();return
  if u.path=='/qa':r.fulfill(body='<!doctype html><title>Isolated synthetic storage QA</title>',content_type='text/html');return
  f=DIST/(u.path.lstrip('/') or 'index.html')
  if f.is_file():r.fulfill(path=str(f),content_type='text/javascript' if f.suffix=='.js' else 'text/css' if f.suffix=='.css' else 'text/html' if f.suffix=='.html' else None)
  else:r.fulfill(status=404,body='')
 ctx.route('**/*',route);page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.goto(ORIGIN+'/qa')
 result=page.evaluate("""async()=>{
 const {openStore,parseBackupBundle,exportBackupBundle,previewRestoreBundle}=await import('/src/store.js');
 const {STARTER_TARGETS,EMPTY_TARGETS}=await import('/src/targets.js');
 const check=(v,m)=>{if(!v)throw Error(m)},eq=(a,b,m)=>check(JSON.stringify(a)===JSON.stringify(b),m);
 const empty={version:1,meals:[],drafts:[],favorites:[],expenditures:[],days:[],assets:[],receipts:[]};
 const names=['new','old-root','ambiguous-null','backup-custom','backup-clear','backup-old','two-tab'].map(x=>'starter-synthetic-'+x);
 const raw=async name=>{const db=await new Promise((yes,no)=>{const q=indexedDB.open(name,1);q.onsuccess=()=>yes(q.result);q.onerror=no});
  const value=await new Promise((yes,no)=>{const t=db.transaction('state','readonly'),q=t.objectStore('state').get('targets');q.onsuccess=()=>yes(q.result);q.onerror=no});db.close();return value};
 const checks=[];
 let s=await openStore(names[0]),r=await s.readBundle();
 eq(r.targets,STARTER_TARGETS(),'fresh defaults');check(!r.targetsConfigured,'fresh not configured');check(await raw(names[0])===undefined,'read did not materialize key');
 s.close();checks.push('Fresh missing key -> implicit starter, no writes on read');
 s=await openStore(names[1]);await s.update(()=>{});r=await s.readBundle();eq(r.targets,STARTER_TARGETS(),'old diary without targets key');check(await raw(names[1])===undefined,'old root only');s.close();checks.push('Existing root-only diary -> starter without writing targets');
 s=await openStore(names[2]);await s.updateTargets(EMPTY_TARGETS(),STARTER_TARGETS());s.close();s=await openStore(names[2]);r=await s.readBundle();eq(r.targets,EMPTY_TARGETS(),'explicit all-null remains');check(r.targetsConfigured,'clear key saved');eq(await raw(names[2]),EMPTY_TARGETS(),'clear stored all null');
 const clearBackup=exportBackupBundle(r.state,r.targets,r.targetsConfigured);check(JSON.parse(clearBackup).schemaVersion===2,'explicit clear exports v2');eq(parseBackupBundle(clearBackup).targets,EMPTY_TARGETS(),'clear v2 parse');s.close();checks.push('Old ambiguous/explicit all-null key preserved and explicit cleared export v2');
 s=await openStore(names[3]);r=await s.readBundle();const custom={state:empty,targets:{kcal:1777,protein:null,fiber:33}};
 const plan=previewRestoreBundle(r,custom);check(plan.conflicts===0&&plan.targets.adoptsBackupSettings,'no false starter conflict');const adopted=await s.restoreBundle(custom);eq(adopted.targets,custom.targets,'first v2 adopts exact settings');check(adopted.targetsConfigured,'v2 persisted');eq(await raw(names[3]),custom.targets,'v2 raw');
 let failed=false;try{await s.restoreBundle({state:empty,targets:{kcal:1778,protein:70,fiber:33}})}catch(e){failed=e.message==='BACKUP_CONFLICT'}check(failed,'explicit conflicting restore blocked');eq((await s.readBundle()).targets,custom.targets,'conflict retains custom');s.close();checks.push('Fresh v2 adopts custom partial null atomically; explicit conflict blocked');
 s=await openStore(names[4]);await s.restoreBundle(parseBackupBundle(clearBackup));r=await s.readBundle();eq(r.targets,EMPTY_TARGETS(),'portable cleared optout restored');check(r.targetsConfigured,'clear restored configured');s.close();checks.push('Fresh v2 all-null import preserves deliberate opt-out');
 s=await openStore(names[5]);r=await s.readBundle();const v1=exportBackupBundle(r.state,r.targets,r.targetsConfigured);check(JSON.parse(v1).schemaVersion===1,'implicit exports v1');await s.restoreBundle(parseBackupBundle(v1));r=await s.readBundle();eq(r.targets,STARTER_TARGETS(),'v1 preserves implicit');check(!r.targetsConfigured&&await raw(names[5])===undefined,'v1 leaves missing key');
 await s.updateTargets({kcal:1555,protein:55,fiber:null},STARTER_TARGETS());await s.restoreBundle(parseBackupBundle(v1));eq((await s.readBundle()).targets,{kcal:1555,protein:55,fiber:null},'v1 preserves explicit');s.close();checks.push('v1 restore leaves implicit key absent and preserves explicitly edited targets');
 s=await openStore(names[6]);const t=await openStore(names[6]);const old=(await t.readBundle()).targets;
 await s.updateTargets({kcal:1888,protein:88,fiber:28},STARTER_TARGETS());failed=false;try{await t.updateTargets(EMPTY_TARGETS(),old)}catch(e){failed=e.message==='TARGETS_CHANGED'}check(failed,'stale editor conflict');eq((await t.readBundle()).targets,{kcal:1888,protein:88,fiber:28},'saved values remain');s.close();t.close();checks.push('Two concurrent handles reject stale starter overwrite');
 return checks;
 }""")
 checks.extend(result)
 page.goto(ORIGIN+'/');expect(page.locator('.page-home')).to_be_visible()
 # Exact app UI demonstrates starter values and editable form at narrow viewport.
 page.locator('.bottom-nav [data-view="settings"]').click();page.locator('.settings-menu [data-view="target-settings"]').click();expect(page.locator('#targets-form')).to_be_visible()
 for k,v in STARTER.items():expect(page.locator(f'#targets-form input[name="{k}"]')).to_have_value(str(v))
 assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
 page.screenshot(path=str(QA/'starter-targets-settings-320.png'),full_page=True)
 page.set_viewport_size({'width':390,'height':844})
 page.locator('#targets-form input[name="kcal"]').fill('1800');page.locator('#targets-form input[name="protein"]').fill('80')
 page.locator('#targets-form button[type="submit"]').click()
 expect(page.get_by_text('Personal targets saved.',exact=True)).to_be_visible()
 page.reload();expect(page.locator('.page-home')).to_be_visible();page.locator('.bottom-nav [data-view="settings"]').click();page.locator('.settings-menu [data-view="target-settings"]').click()
 for k,v in {'kcal':1800,'protein':80,'fiber':25}.items():expect(page.locator(f'#targets-form input[name="{k}"]')).to_have_value(str(v))
 page.locator('[data-action="clear-targets"]').click();page.locator('[data-confirm-ok]').click()
 expect(page.get_by_text('Targets cleared.',exact=True)).to_be_visible()
 page.reload();expect(page.locator('.page-home')).to_be_visible();page.locator('.bottom-nav [data-view="settings"]').click();page.locator('.settings-menu [data-view="target-settings"]').click()
 for k in STARTER:expect(page.locator(f'#targets-form input[name="{k}"]')).to_have_value('')
 assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
 checks.append('Actual app Settings 320/390: starter on first opening, edit and reload, clear and reload stays blank')
 page.locator('[data-action="use-starter-targets"]').click();expect(page.get_by_text('Starter targets saved. Edit or clear anytime.',exact=True)).to_be_visible()
 for k,v in STARTER.items():expect(page.locator(f'#targets-form input[name="{k}"]')).to_have_value(str(v))
 page.reload();expect(page.locator('.page-home')).to_be_visible();page.locator('.bottom-nav [data-view="settings"]').click();page.locator('.settings-menu [data-view="target-settings"]').click()
 for k,v in STARTER.items():expect(page.locator(f'#targets-form input[name="{k}"]')).to_have_value(str(v))
 expect(page.locator('[data-action="use-starter-targets"]')).to_be_disabled()
 checks.append('Explicit Use starter targets after intentional clear persists chosen defaults across reload')
 assert not external and not errors,(external,errors)
 data={'status':'PASS','browser':'Actual Chromium/IndexedDB synthetic','checks':checks,'pageErrors':errors,'offOriginRequests':external,'providerCalls':0,'sha256':{f:hashlib.sha256((ROOT/f).read_bytes()).hexdigest() for f in ['src/targets.js','src/store.js','dist/sw.js']}}
 (QA/'starter-targets-results.json').write_text(json.dumps(data,indent=2,ensure_ascii=False));print(json.dumps(data,ensure_ascii=False));b.close()
