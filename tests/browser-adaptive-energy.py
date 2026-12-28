"""Actual Chromium + IndexedDB, synthetic profile & activity only; no provider/network calls."""
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright,expect
import os,json
ROOT=Path(__file__).resolve().parents[1]; DIST=ROOT/'dist'
CHROME=os.environ.get('CHROME_PATH','/usr/bin/chromium')
ORIGIN='https://appassets.androidplatform.net'; errors=[]; external=[]; checks=[]
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=CHROME,args=['--no-sandbox','--disable-dev-shm-usage'])
 ctx=browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,service_workers='block',timezone_id='Asia/Bangkok')
 def route(r):
  u=urlsplit(r.request.url)
  if f'{u.scheme}://{u.netloc}'!=ORIGIN:external.append(r.request.url);r.abort();return
  f=DIST/(u.path.lstrip('/') or 'index.html')
  if f.is_file():r.fulfill(path=str(f),content_type={'.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.html':'text/html'}.get(f.suffix))
  else:r.fulfill(status=404,body='')
 ctx.route('**/*',route)
 ctx.add_init_script("window.EatTrioNative={postMessage(){}};window.autoRequests=[];window.addEventListener('eattrio:active-auto-request',e=>autoRequests.push(e.detail.date));")
 page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.goto(ORIGIN+'/')
 def bundle():
  return page.evaluate("async()=>{const {openStore}=await import('/src/store.js');const db=await openStore();const v=await db.readBundle();db.close();return v;}")
 def home():expect(page.locator('.page-home')).to_be_visible()
 def active_amount(text):expect(page.locator('.budget-active').first).to_contain_text(text)
 def event(kcal,status='ready',other=False):
  page.evaluate("""([kcal,status,other])=>{let date=document.querySelector('.masthead-date').getAttribute('datetime');if(other)date='2020-01-01';window.dispatchEvent(new CustomEvent('eattrio:native-active',{detail:{date,zoneId:status==='ready'?'Asia/Bangkok':null,status,kcal,readAt:status==='ready'?new Date().toISOString():null,source:'health-connect'}}));}""",[kcal,status,other])
 def total(amount):
  page.locator('.energy-summary').click()
  if page.locator('dialog.energy-dialog').is_visible():page.locator('dialog [data-action=nav][data-energy-type=total]').click()
  page.locator('#expenditure-form [name=kcal]').fill(str(amount));page.locator('#expenditure-form button[type=submit]').click();home()
 def active(amount):
  page.locator('.budget-info [data-energy-type=active]').first.click()
  expect(page.locator('#expenditure-form [name=type][value=active]')).to_be_checked()
  page.locator('#expenditure-form [name=kcal]').fill(str(amount));page.locator('#expenditure-form button[type=submit]').click();home()
 home();expect(page.locator('.budget-info').first).to_contain_text('Fixed target');active_amount('Unknown');assert page.evaluate('autoRequests.length')==0
 page.locator('.budget-info [data-view=budget-profile]').first.click()
 form=page.locator('#energy-profile-form');form.locator('[name=sex]').select_option('male')
 for k,v in [('age','40'),('weightKg','70'),('heightCm','176')]:form.locator('[name='+k+']').fill(v)
 form.locator('button[type=submit]').click();page.get_by_text('Energy profile saved.',exact=True).wait_for();page.locator('[data-action=today]').first.click();home()
 assert bundle()['adaptiveEnergy']['profile']['weightKg']==70;checks.append('profile saved and unknown active remains fallback')
 total(2100);active(400);expect(page.locator('.target-kcal')).to_have_attribute('aria-label',__import__('re').compile('Estimated budget 2,005 kcal'));active_amount('400 kcal');assert bundle()['state']['expenditures'][0]['kcal']==2100
 checks.append('manual active and total isolated; scale = personal estimate plus activity')
 active(0);expect(page.locator('.target-kcal')).to_have_attribute('aria-label',__import__('re').compile('Estimated budget 1,605 kcal'));active_amount('0 kcal');event(800);active_amount('0 kcal')
 checks.append('explicit zero manual beats synthetic HC event')
 page.locator('.budget-info [data-action=active-auto]').first.click();expect(page.locator('.budget-info').first).to_contain_text('Active unknown');assert page.evaluate('autoRequests.length')==1
 event(800);active_amount('800 kcal');expect(page.locator('.target-kcal')).to_have_attribute('aria-label',__import__('re').compile('Estimated budget 2,405 kcal'));event(999,other=True);active_amount('800 kcal');event(None,'stale');active_amount('Unknown')
 assert bundle()['adaptiveEnergy']['activeOverrides'][0]['kcal']==0;assert bundle()['adaptiveEnergy']['activeOverrides'][0]['mode']=='auto'
 checks.append('explicit Auto only event; matching-date synthetic HC; stale unavailable; saved manual survives')
 page.locator('.budget-info [data-action=active-manual]').first.click();active_amount('0 kcal');page.reload();home();active_amount('0 kcal');assert page.evaluate('autoRequests.length')==0
 page.locator('[data-action=home-date]').first.click();active_amount('Unknown');expect(page.locator('.budget-info').first).to_contain_text('Fixed target');page.locator('[data-action=today]').first.click();active_amount('0 kcal')
 checks.append('explicit saved Manual restored after reload and isolated by selected date')
 result=page.evaluate("""async()=>{const {openStore,exportBackupBundle,parseBackupBundle}=await import('/src/store.js');const old=await openStore(),v=await old.readBundle();old.close();const raw=exportBackupBundle(v.state,v.targets,v.targetsConfigured,v.adaptiveEnergy),rest=await openStore('adaptive-restore-synthetic');await rest.restoreBundle(parseBackupBundle(raw));const a=await rest.readBundle();await rest.restoreBundle(parseBackupBundle(raw));const b=await rest.readBundle();rest.close();return {schema:JSON.parse(raw).schemaVersion,exact:JSON.stringify(a)===JSON.stringify(b),data:b.adaptiveEnergy,tot:b.state.expenditures[0].kcal,hasNative:raw.includes('health-connect')};}""")
 assert result['schema']==3 and result['exact'] and result['tot']==2100 and result['data']['activeOverrides'][0]['kcal']==0 and not result['hasNative']
 checks.append('actual IndexedDB v3 roundtrip and idempotent reimport excludes native event')
 for width in (320,390):
  page.set_viewport_size({'width':width,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
 checks.append('320 and 390px no horizontal overflow')
 assert not errors,errors;assert not external,external
 browser.close()
 print(json.dumps({'passed':len(checks),'checks':checks,'external':external,'errors':errors},ensure_ascii=False))
