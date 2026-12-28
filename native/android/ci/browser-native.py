"""Synthetic exact packaged WebView browser test. No Android/real HC data or network."""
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
window.__qa={requests:[],scenario:'complete',granted:true,backup:null,delay:0};
function bridge(fn){let recv;return {addEventListener(_,f){recv=f},removeEventListener(){recv=null},postMessage(raw){const q=JSON.parse(raw);let r=fn(q);setTimeout(()=>recv?.({data:JSON.stringify(r)}),window.__qa.delay||15)}}}
window.EatTrioNative=bridge(q=>{
 const x=window.__qa;x.requests.push(q);const r={version:1,id:q.id,method:q.method,status:'available'},zoneId='Asia/Bangkok';
 if(q.method==='status'||q.method==='requestConsent')return {...r,grantedTotal:x.granted,grantedActive:x.granted,zoneId};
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
  page=c.new_page();page.set_default_timeout(15000)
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
  panel=page.locator('#native-health-panel')
  expect(page.locator('.page-home')).to_be_visible()
  expect(panel).to_be_visible()
  def open_health():
   details=panel.locator('.native-health-disclosure')
   if not details.evaluate('d=>d.open'):details.locator(':scope > summary').click()
  open_health()
  expect(page.get_by_role('button',name='Refresh',exact=True)).to_be_enabled()
  # No background/automatic health read.
  assert not any(x['method']=='readSelectedDay' for x in page.evaluate('window.__qa.requests'))
  open_health()
  page.get_by_role('button',name='Refresh',exact=True).click()
  expect(panel).to_contain_text('Health Connect read complete.')
  expect(panel).to_contain_text('2,000 kcal');expect(panel).to_contain_text('441 kcal')
  page.locator('#native-health-panel .native-provenance summary').click()
  expect(panel).to_contain_text('Do not add active again.')
  page.locator('#native-health-panel .native-provenance summary').click()
  expect(page.get_by_role('button',name='Compare with Health Connect total')).to_be_enabled()
  page.get_by_role('button',name='Compare with Health Connect total').click()
  expect(panel).to_contain_text('Comparable complete calorie intake is unavailable.')
  # Add manual total. HC reading never replaces actual journal record.
  page.locator('.energy-summary').click()
  expect(page.locator('.page-expenditure')).to_be_visible()
  expect(panel).to_be_visible()
  page.locator('#expenditure-form input[name=kcal]').fill('2345')
  page.locator('#expenditure-form button[type=submit]').click()
  expect(page.locator('.page-home')).to_be_visible()
  expect(panel).to_contain_text('Health Connect')
  state=page.evaluate("async()=>{const {openStore}=await import('/assets/src/store.js'),s=await openStore();try{return await s.read()}finally{s.close()}}")
  assert state['expenditures'][0]['kcal']==2345 and state['expenditures'][0]['source']=='manual'
  # Real manual meal creation through the native-specific capture UI; no AI controls.
  page.locator('[data-dock-action="text"]').click()
  expect(page.locator('[data-draft-field="note"]')).to_be_visible()
  page.locator('[data-draft-field="note"]').fill('Synthetic oat bowl')
  assert page.locator('[data-action="enable-analyze-text"]').count()==0
  page.get_by_role('button',name='Enter manually',exact=True).click()
  expect(page.locator('[data-draft-field="total.kcal"]')).to_be_visible()
  for k,v in [('kcal','500'),('protein','30'),('fiber','10')]:page.locator('[data-draft-field="total.'+k+'"]').fill(v)
  page.locator('[data-action="save-meal"]').evaluate('b=>{b.click();b.click()}')
  expect(page.locator('.page-home')).to_be_visible()
  expect(page.locator('.energy-summary')).to_contain_text('−1,845')
  expect(page.locator('.energy-summary')).to_contain_text('Manual balance')
  expect(panel).to_contain_text('Health Connect comparison so far: −1,500 kcal')
  expect(page.locator('[data-dock-action="voice"]')).to_be_visible()
  expect(page.locator('[data-dock-action="camera"]')).to_be_visible()
  page.screenshot(path=str(out/f'home-{width}.png'))
  # Gallery still uses browser chooser semantics; Android chooser/hardware not claimed.
  import base64
  with page.expect_file_chooser() as pending:page.locator('[data-dock-action="gallery"]').click()
  pending.value.set_files({'name':'synthetic.png','mimeType':'image/png','buffer':base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aQe0AAAAASUVORK5CYII=')})
  expect(page.locator('[data-photo-preview] img')).to_be_visible()
  page.locator('[data-draft-field="note"]').fill('Synthetic local attachment')
  page.get_by_role('button',name='Enter manually',exact=True).click()
  expect(page.locator('[data-draft-field="total.kcal"]')).to_be_visible()
  page.locator('[data-draft-field="total.kcal"]').fill('100')
  page.locator('[data-action="save-meal"]').click()
  expect(page.locator('.page-home')).to_be_visible()
  expect(page.locator('.energy-summary')).to_contain_text('−1,745')
  # exact native values persist after reopen but are explicitly stale until refresh.
  page.reload(wait_until='domcontentloaded');expect(panel).to_contain_text('Saved result; current access unverified')
  expect(panel).to_contain_text('2,000 kcal')
  page.evaluate("window.__qa.scenario='error'")
  open_health()
  page.get_by_role('button',name='Refresh',exact=True).click()
  expect(panel).to_contain_text('Health Connect could not be read')
  expect(panel).to_contain_text('2,000 kcal')
  expect(panel).to_contain_text('Saved result; current access unverified')
  # History and selected day. Active-only never treated as total.
  page.locator('.bottom-nav [data-view="history"]').click()
  expect(page.locator('.page-history')).to_be_visible();expect(panel).to_be_visible()
  from datetime import date, timedelta
  previous=(date.fromisoformat(page.evaluate("new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())"))-timedelta(days=1))
  page.locator("#selected-date").fill(previous.isoformat())
  expect(panel).to_contain_text(previous.strftime('%d-%m-%Y'))
  page.evaluate("window.__qa.scenario='active'")
  open_health()
  page.get_by_role('button',name='Refresh',exact=True).click()
  expect(panel).to_contain_text('441 kcal');expect(panel).to_contain_text('Health Connect read complete.')
  expect(panel).to_contain_text('Unavailable')
  expect(page.get_by_role('button',name='Compare with Health Connect total')).to_be_disabled()
  # Actual known zero distinct from no-data/unavailable. Whole-day synthetic fixture.
  page.evaluate("window.__qa.scenario='zero'")
  open_health()
  page.get_by_role('button',name='Refresh',exact=True).click()
  expect(panel).to_contain_text('0 kcal')
  expect(page.get_by_role('button',name='Compare with Health Connect total')).to_be_enabled()
  page.evaluate("window.__qa.scenario='gap'")
  open_health()
  page.get_by_role('button',name='Refresh',exact=True).click()
  expect(panel).to_contain_text('Total coverage unverified')
  expect(page.get_by_role('button',name='Compare with Health Connect total')).to_be_disabled()
  # Revoke upstream; status rechecked on explicit refresh. No extra reads.
  before=len([q for q in page.evaluate('window.__qa.requests') if q['method']=='readSelectedDay'])
  page.evaluate("window.__qa.granted=false")
  open_health()
  page.get_by_role('button',name='Refresh',exact=True).click()
  expect(panel).to_contain_text('Energy access unavailable.')
  after=len([q for q in page.evaluate('window.__qa.requests') if q['method']=='readSelectedDay'])
  assert before==after
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  page.screenshot(path=str(out/f'history-{width}.png'),full_page=True)
  # Native backup is portable core only; use actual existing export action.
  page.locator('.bottom-nav [data-view="settings"]').click()
  expect(page.locator('.page-settings')).to_be_visible()
  page.get_by_role('button',name='Backup Export or restore').click()
  page.get_by_role('button',name='Export backup').click()
  expect(page.get_by_text('Backup saved using Android file picker.',exact=True)).to_be_visible()
  backup=page.evaluate('window.__qa.backup')
  assert backup['data']['expenditures'][0]['kcal']==2345 and backup['data']['expenditures'][0]['source']=='manual'
  assert len(backup['data']['meals'])==2 and len(backup['data']['assets'])==1
  assert not re.search('Health Connect|2000.123|441.1947',json.dumps(backup))
  page.get_by_role('button',name='Go back').click()
  page.get_by_role('button',name='Android package · app details').click()
  expect(page.locator('.page-install .native-updates-card')).to_contain_text('Installed version')
  page.locator('[data-disclosure="native-app-storage"] summary').click()
  expect(page.locator('[data-disclosure="native-app-storage"]')).to_contain_text('Bundled offline app shell')
  assert not errors and not unexpected and not missing,(errors,unexpected,missing)
  reports.append({'width':width,'status':'PASS','nativeBridge':'synthetic','noNetwork':True,'manualJournalPreserved':True,'selectedDate':True,'knownZero':True,'permissionRevocation':True,'savedStale':True,'backupExcludedNativeData':True,'manualMealAndGallery':True,'separateNativeBalance':True})
  c.close()
 browser.close()
(out/'browser-result.json').write_text(json.dumps(reports,indent=2))
print(json.dumps(reports,indent=2))
