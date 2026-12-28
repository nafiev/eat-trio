"""Synthetic browser QA for adaptive budget and native active-source coordination. No physical Health Connect or external network."""
import argparse, json, mimetypes, re
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
p=argparse.ArgumentParser()
p.add_argument('--assets',type=Path,required=True)
p.add_argument('--chrome',required=True)
p.add_argument('--out',type=Path,required=True)
args=p.parse_args()
base=args.assets.resolve();out=args.out;out.mkdir(parents=True,exist_ok=True)
origin='https://appassets.androidplatform.net'
mime={'.html':'text/html','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.ttf':'font/ttf','.webmanifest':'application/manifest+json'}
init="""
window.__qa={requests:[],scenario:'active',granted:true,totalGrant:false,backup:null,delay:0};
function bridge(fn){let recv;return {addEventListener(_,f){recv=f},removeEventListener(){recv=null},postMessage(raw){const q=JSON.parse(raw);let r=fn(q);setTimeout(()=>recv?.({data:JSON.stringify(r)}),window.__qa.delay||15)}}}
window.EatTrioNative=bridge(q=>{
 const x=window.__qa;x.requests.push(q);const r={version:1,id:q.id,method:q.method,status:'available'},zoneId='Asia/Bangkok';
 if(q.method==='status'||q.method==='requestConsent')return {...r,grantedTotal:x.granted&&x.totalGrant,grantedActive:x.granted,zoneId};
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:zoneId,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const wholeDay=q.date!==today;
 const start=new Date(q.date+'T00:00:00+07:00'),end=wholeDay?new Date(start.valueOf()+86400000):new Date(Date.now()-1000),readAt=new Date().toISOString(),date=q.date;
 const base={...r,date,zoneId,readAt,method:'readSelectedDay'};
 if(x.scenario==='error'||!x.granted)return {...base,status:'error',windowStart:null,windowEnd:null,wholeDay:false,totalKcal:null,activeKcal:null,totalOriginCount:0,coverageProof:false,through:null};
 const active=x.scenario==='active',zero=x.scenario==='zero',gap=x.scenario==='gap';
 return {...base,status:'ready',windowStart:start.toISOString(),windowEnd:end.toISOString(),wholeDay,totalKcal:active?null:zero?0:2000.123,activeKcal:zero?0:441.1947,totalOriginCount:active?0:gap?2:1,coverageProof:!active&&!gap,through:active||gap?null:end.toISOString()};
});
window.EatTrioBackup=bridge(q=>{window.__qa.backup=JSON.parse(q.text);return {version:1,id:q.id,method:'saveBackup',status:'saved'}});
"""
reports=[]
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=args.chrome,args=['--no-sandbox','--disable-dev-shm-usage'])
 for width in [320,390]:
  c=browser.new_context(viewport={'width':width,'height':844},is_mobile=True,has_touch=True,device_scale_factor=1,timezone_id='Asia/Bangkok',service_workers='block')
  errors=[];unexpected=[];missing=[]
  c.add_init_script(init)
  page=c.new_page();page.set_default_timeout(18000)
  page.on('pageerror',lambda ex:errors.append(str(ex)))
  def route(r):
   u=r.request.url
   if r.request.method!='GET' or not u.startswith(origin+'/assets/'):
    unexpected.append(u);return r.abort()
   rel=u.split('/assets/',1)[1];file=(base/rel).resolve()
   if base not in file.parents or not file.is_file():
    missing.append(rel);return r.fulfill(status=404,body='')
   r.fulfill(status=200,content_type=mime.get(file.suffix,'text/plain'),body=file.read_bytes())
  c.route('**/*',route)
  page.goto(origin+'/assets/index.html',wait_until='domcontentloaded')
  budget=page.locator('.energy-dialog .budget-info')
  vessel=page.locator('.page-home .target-kcal')
  panel=page.locator('#native-health-panel')
  expect(page.locator('.page-home')).to_be_visible()
  assert not any(x['method']=='readSelectedDay' for x in page.evaluate('window.__qa.requests')), 'health read without opt-in'
  def open_budget():
   if not page.locator('.energy-dialog').count():vessel.click()
   expect(budget).to_be_visible()
  def close_budget():
   if page.locator('.energy-dialog').count():page.get_by_role('button',name='Close energy details').click()
  def open_target():
   open_budget()
   details=page.locator('[data-disclosure=calorie-target]')
   if not details.evaluate('d=>d.open'):details.locator(':scope > summary').click()
  def open_balance():
   open_budget()
   details=page.locator('[data-disclosure=calorie-balance]')
   if not details.evaluate('d=>d.open'):details.locator(':scope > summary').click()
  def open_health():
   open_budget()
   details=panel.locator('.native-health-disclosure')
   if not details.evaluate('d=>d.open'):details.locator(':scope > summary').click()
  open_budget();expect(budget).to_contain_text('Active: Unknown')
  expect(page.locator('[data-calorie-remaining]')).to_contain_text('—')
  expect(page.locator('[data-calorie-target]')).to_contain_text('2,000')
  assert not page.locator('[data-disclosure=calorie-target]').evaluate('d=>d.open')
  assert not page.locator('[data-disclosure=calorie-balance]').evaluate('d=>d.open')
  assert not page.locator('[data-disclosure=calorie-other]').evaluate('d=>d.open')
  expect(panel.get_by_role('button',name='Refresh',exact=True)).to_be_visible()
  today=page.locator('#selected-date').input_value()
  # Synthetic user profile: 10*70 + 6.25*170 - 5*40 +5 = 1567.5 kcal.
  open_target()
  page.get_by_role('button',name='Set profile',exact=True).click()
  form=page.locator('#energy-profile-form')
  expect(form).to_be_visible()
  form.locator('[name=sex]').select_option('male')
  for key,value in [('age','40'),('weightKg','70'),('heightCm','170')]:form.locator('[name='+key+']').fill(value)
  form.locator('button[type=submit]').click()
  expect(page.get_by_text('Energy profile saved.',exact=True)).to_be_visible()
  page.locator('.bottom-nav [data-view=home]').click()
  open_budget();expect(budget).to_contain_text('Active: Unknown')
  expect(budget).to_contain_text('Fixed target')
  # Manual zero is an actual active value and wins over native.
  open_budget()
  budget.get_by_role('button',name='Edit active',exact=True).click()
  exp=page.locator('#expenditure-form')
  expect(exp.locator('[name=type][value=active]')).to_be_checked()
  exp.locator('[name=kcal]').fill('0')
  exp.locator('button[type=submit]').click()
  open_budget();expect(budget).to_contain_text('Active: 0 kcal')
  expect(budget).to_contain_text('Manual')
  expect(budget).to_contain_text('Not total expenditure')
  expect(vessel).to_have_attribute('aria-label',re.compile(r'1,567\.5'))
  # Save a total independently; it must not change estimated budget or remove the active zero.
  open_balance();page.get_by_role('button',name=re.compile(r'^Add (total )?expenditure$')).click()
  expect(exp.locator('[name=type][value=total]')).to_be_checked()
  exp.locator('[name=kcal]').fill('2345')
  exp.locator('button[type=submit]').click()
  open_budget();expect(budget).to_contain_text('Active: 0 kcal')
  expect(vessel).to_have_attribute('aria-label',re.compile(r'1,567\.5'))
  # Shared explicit Auto must enable native opt-in even on first use; active-only permission.
  open_budget()
  budget.get_by_role('button',name='Use auto',exact=True).click()
  expect(budget).to_contain_text('Health Connect')
  open_budget();expect(budget).to_contain_text('Active: 441 kcal')
  expect(vessel).to_have_attribute('aria-label',re.compile(r'2,008\.7'))
  assert any(x['method']=='requestConsent' for x in page.evaluate('window.__qa.requests'))
  assert any(x['method']=='readSelectedDay' and x['date']==today for x in page.evaluate('window.__qa.requests'))
  open_budget()
  budget.get_by_role('button',name='Use saved manual',exact=True).click()
  open_budget();expect(budget).to_contain_text('Active: 0 kcal')
  expect(vessel).to_have_attribute('aria-label',re.compile(r'1,567\.5'))
  open_budget()
  budget.get_by_role('button',name='Edit active',exact=True).click()
  exp.locator('[name=kcal]').fill('300')
  exp.locator('button[type=submit]').click()
  open_budget();expect(budget).to_contain_text('Active: 300 kcal')
  expect(vessel).to_have_attribute('aria-label',re.compile(r'1,867\.5'))
  open_budget()
  budget.get_by_role('button',name='Use auto',exact=True).click()
  open_budget();expect(budget).to_contain_text('Active: 441 kcal')
  expect(vessel).to_have_attribute('aria-label',re.compile(r'2,008\.7'))
  # Changing selected day does not carry a manual value over; auto reading is keyed by day.
  close_budget();page.get_by_role('button',name='Previous day',exact=True).click()
  other=page.locator('#selected-date').input_value()
  assert other!=today
  open_budget();expect(budget).to_contain_text('Active: 441 kcal')
  assert any(x['method']=='readSelectedDay' and x['date']==other for x in page.evaluate('window.__qa.requests'))
  close_budget();page.get_by_role('button',name='Go to today',exact=True).click()
  open_budget();expect(budget).to_contain_text('Active: 441 kcal')
  # Revocation fails closed; explicitly selected Auto doesn't silently fall back to saved manual.
  page.evaluate("window.__qa.granted=false")
  open_health()
  panel.get_by_role('button',name='Refresh',exact=True).click()
  open_budget();expect(budget).to_contain_text('Active: Unknown')
  expect(budget).to_contain_text('Fixed target')
  open_budget()
  budget.get_by_role('button',name='Use saved manual',exact=True).click()
  open_budget();expect(budget).to_contain_text('Active: 300 kcal')
  expect(vessel).to_have_attribute('aria-label',re.compile(r'1,867\.5'))
  # Native-only target adjustment and display modes, measured expenditure remains separate.
  open_target()
  pref=page.locator('#native-calorie-form')
  pref.locator('[name=display]').select_option('eaten')
  pref.locator('[name=mode]').select_option('deficit');pref.locator('[name=magnitude]').fill('200')
  pref.get_by_role('button',name='Save calorie preferences').click()
  expect(vessel).to_have_attribute('aria-label',re.compile(r'1,667\.5'))
  expect(vessel.locator('.vessel-copy-base .native-calorie-mode')).to_have_text('Eaten')
  close_budget();page.reload(wait_until='domcontentloaded')
  expect(vessel.locator('.vessel-copy-base .native-calorie-mode')).to_have_text('Eaten')
  open_target();pref.locator('[name=display]').select_option('remaining')
  pref.locator('[name=mode]').select_option('surplus');pref.locator('[name=magnitude]').fill('100')
  pref.get_by_role('button',name='Save calorie preferences').click()
  expect(vessel).to_have_attribute('aria-label',re.compile(r'1,967\.5'))
  expect(vessel.locator('.vessel-copy-base .native-calorie-mode')).to_have_text('Remaining')
  # Reset for original data/backup assertions.
  pref.locator('[name=mode]').select_option('none');pref.locator('[name=magnitude]').fill('0')
  pref.get_by_role('button',name='Save calorie preferences').click()
  # Actual local data + backup; saved manual remains separate from measured total.
  bundle=page.evaluate("async()=>{const {openStore}=await import('/assets/src/store.js'),s=await openStore();try{return await s.readBundle()}finally{s.close()}}")
  assert bundle['state']['expenditures'][0]['kcal']==2345 and bundle['state']['expenditures'][0]['type']=='total'
  records=bundle['adaptiveEnergy']['activeOverrides']
  assert len(records)==1 and records[0]['date']==today and records[0]['kcal']==300 and records[0]['mode']=='manual'
  close_budget();page.locator('.bottom-nav [data-view=settings]').click()
  page.get_by_role('button',name='Backup Export or restore').click()
  page.get_by_role('button',name='Export backup',exact=True).click()
  expect(page.get_by_text('Backup saved using Android file picker.',exact=True)).to_be_visible()
  backup=page.evaluate('window.__qa.backup')
  assert backup['schemaVersion']==3
  assert backup['adaptiveEnergy']['profile']=={'sex':'male','age':40,'weightKg':70,'heightCm':170}
  assert backup['adaptiveEnergy']['activeOverrides'][0]['kcal']==300
  assert backup['data']['expenditures'][0]['kcal']==2345
  assert not re.search('Health Connect|2000.123|441.1947',json.dumps(backup))
  page.locator('.bottom-nav [data-view=home]').click()
  open_budget();expect(budget).to_contain_text('Active: 300 kcal')
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  assert not errors and not unexpected and not missing,(errors,unexpected,missing)
  reports.append({'width':width,'status':'PASS','nativeBridge':'synthetic','unknownVsZero':True,'formulaScale':True,'manualOverrides':True,'returnToAuto':True,'activeOnlyPermission':True,'selectedDate':True,'revocation':True,'backupV3':True,'measuredTotalSeparate':True,'noNetwork':True})
  c.close()
 browser.close()
(out/'browser-adaptive-result.json').write_text(json.dumps(reports,indent=2))
print(json.dumps(reports,indent=2))
