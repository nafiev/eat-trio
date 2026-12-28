"""Synthetic packaged Android UX QA: no physical Android hardware or providers."""
import argparse, json, mimetypes, re, base64, time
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
window.__qa.voice=[];
window.__qa.micDenied=false;
window.__qa.updateCalls=[];window.EatTrioUpdater={postMessage(v){window.__qa.updateCalls.push(v)}};
window.EatTrioVoice=bridge(q=>{window.__qa.voice.push(q);return {version:1,id:q.id,method:q.method,status:window.__qa.micDenied?'denied':'ready'}});
window.EatTrioBackup=bridge(q=>{window.__qa.backup=JSON.parse(q.text);return {version:1,id:q.id,method:'saveBackup',status:'saved'}});
"""
def wait_audio(audio, predicate, description, timeout=10):
 # Playwright wait_for_function uses dynamic eval in a CSP-restricted page.
 # Locator.evaluate passes a function directly via the browser protocol.
 end=time.monotonic()+timeout
 while time.monotonic()<end:
  if audio.evaluate(predicate):return
  time.sleep(.1)
 raise AssertionError(description)
reports=[]
png=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aQe0AAAAASUVORK5CYII=')
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=args.chrome,args=['--no-sandbox','--disable-dev-shm-usage','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required'])
 for width,height in [(320,700),(390,844)]:
  c=browser.new_context(viewport={'width':width,'height':height},is_mobile=True,has_touch=True,device_scale_factor=1,timezone_id='Asia/Bangkok',service_workers='block')
  errors=[];unexpected=[];missing=[]
  c.add_init_script(init)
  c.add_init_script("window.__qaCSP=[];document.addEventListener('securitypolicyviolation',e=>window.__qaCSP.push(e.violatedDirective))")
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
  home=page.locator('.page-home');budget=home.locator('.native-budget');hc=home.locator('.native-health-disclosure')
  expect(home).to_be_visible();expect(hc).to_be_visible()
  assert not budget.evaluate('d=>d.open') and not hc.evaluate('d=>d.open')
  expect(budget.locator('summary')).to_contain_text('Active: Unknown')
  expect(budget.get_by_role('button',name='Set profile')).to_be_hidden()
  expect(home.get_by_role('button',name='Refresh')).to_be_hidden()
  assert not any(q['method']=='readSelectedDay' for q in page.evaluate('window.__qa.requests'))
  assert page.evaluate('window.__qa.voice.length')==0
  page.evaluate('document.fonts.ready')
  metrics=page.evaluate("""()=>{const box=s=>{const r=document.querySelector(s).getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,height:r.height,width:r.width}};return {viewport:{w:innerWidth,h:innerHeight},nav:box('.bottom-nav'),dock:box('.action-dock'),hc:box('.native-health-disclosure'),vessels:[...document.querySelectorAll('.target-vessel')].map(x=>x.getBoundingClientRect().width),overflow:document.documentElement.scrollWidth>innerWidth}}""")
  assert not metrics['overflow'],metrics
  assert abs(metrics['dock']['bottom']-metrics['nav']['top'])<=2,metrics
  assert metrics['nav']['bottom']<=height+1 and metrics['hc']['bottom']<=metrics['dock']['top']+1,metrics
  assert max(metrics['vessels'])-min(metrics['vessels'])<=1,metrics
  dock=home.locator('.action-dock [data-dock-action]')
  assert dock.count()==4
  assert dock.evaluate_all("bs=>bs.every(b=>{const r=b.getBoundingClientRect();return r.width>=44&&r.height>=44})")
  assert dock.evaluate_all("bs=>new Set(bs.map(b=>Math.round(b.getBoundingClientRect().top))).size===1")
  page.screenshot(path=str(out/f'compact-home-{width}.png'))
  budget.locator('summary').click();expect(budget.get_by_role('button',name='Edit active')).to_be_visible()
  budget.locator('summary').click()
  hc.locator(':scope > summary').click();expect(home.get_by_role('button',name='Refresh')).to_be_visible()
  page.screenshot(path=str(out/f'expanded-health-{width}.png'))
  hc.locator(':scope > summary').click()
  page.evaluate('window.scrollTo(0,document.documentElement.scrollHeight)')
  assert page.locator('.rolling-detail').evaluate("e=>e.getBoundingClientRect().bottom<=document.querySelector('.action-dock').getBoundingClientRect().top+2")
  page.evaluate('window.scrollTo(0,0)')
  # Voice does not open a mic on home/tap; explicitly record after typed note.
  home.locator('[data-dock-action=voice]').click()
  expect(page.locator('.native-local-voice')).to_be_visible()
  assert page.evaluate('window.__qa.voice.length')==0
  note=page.locator('[data-draft-field=note]');note.fill('Synthetic typed meal')
  page.evaluate('window.__qa.micDenied=true')
  page.get_by_role('button',name='Record audio',exact=True).click()
  expect(page.locator('[data-voice-status]')).to_contain_text('Microphone unavailable')
  expect(note).to_have_value('Synthetic typed meal')
  page.evaluate('window.__qa.micDenied=false')
  page.get_by_role('button',name='Record audio',exact=True).click()
  expect(page.get_by_role('button',name='Stop recording')).to_be_visible()
  expect(page.get_by_role('button',name='Enter manually')).to_be_disabled()
  page.wait_for_timeout(1000) # let the actual browser MediaRecorder receive synthetic samples
  page.get_by_role('button',name='Stop recording').click()
  audio=page.locator('audio');expect(audio).to_be_visible()
  wait_audio(audio, "a=>a.readyState>=1", "Recorded audio not ready")
  audio.evaluate('a=>a.play()')
  wait_audio(audio, "a=>a.currentTime>0", "Recorded audio did not play")
  audio.evaluate('a=>a.pause()')
  expect(note).to_have_value('Synthetic typed meal')
  assert not page.locator('[data-action=voice-send],[data-action=enable-voice-send],[data-voice-transcript]').count()
  page.screenshot(path=str(out/f'local-voice-{width}.png'))
  page.get_by_role('button',name='Enter manually').click()
  expect(page.locator('audio')).to_have_count(0)
  page.locator('[data-draft-field="total.kcal"]').fill('123')
  page.locator('[data-action=save-meal]').click();expect(home).to_be_visible()
  # Camera opens a direct capture-enabled input; chooser results stay local.
  with page.expect_file_chooser() as pending:home.locator('[data-dock-action=camera]').click()
  assert pending.value.element.get_attribute('capture')=='environment'
  pending.value.set_files({'name':'synthetic.png','mimeType':'image/png','buffer':png})
  expect(page.locator('[data-photo-preview] img')).to_be_visible()
  page.screenshot(path=str(out/f'local-camera-{width}.png'))
  page.locator('[data-draft-field=note]').fill('Synthetic camera')
  page.get_by_role('button',name='Enter manually').click()
  page.locator('[data-draft-field="total.kcal"]').fill('77')
  page.locator('[data-action=save-meal]').click();expect(home).to_be_visible()
  # Gallery remains separate and a cancelled chooser creates no draft.
  with page.expect_file_chooser() as pending:home.locator('[data-dock-action=gallery]').click()
  assert pending.value.element.get_attribute('capture') is None
  pending.value.set_files([])
  state=page.evaluate("async()=>{const {openStore}=await import('/assets/src/store.js'),s=await openStore();try{return await s.read()}finally{s.close()}}")
  assert len(state['meals'])==2 and len(state['drafts'])==0 and len(state['assets'])==1
  assert len(page.evaluate('window.__qa.voice'))==2
  assert page.evaluate('window.__qa.updateCalls.length')==0
  page.locator('.bottom-nav [data-view="settings"]').click()
  page.get_by_role('button',name='Android package Private APK updates').click()
  page.get_by_role('button',name='Private APK updates',exact=True).click()
  assert page.evaluate('window.__qa.updateCalls')==['open']

  assert not errors and not unexpected and not missing,(errors,unexpected,missing)
  assert not page.evaluate("window.__qaCSP.filter(x=>x==='connect-src'||x==='media-src')"), page.evaluate('window.__qaCSP')
  reports.append({'width':width,'height':height,'status':'PASS','geometry':metrics,'mockNativeBridge':True,'syntheticBrowserAudio':True,'cameraChooserMock':True,'physicalDevice':False,'noNetwork':True,'manualDiary':True})
  c.close()
 browser.close()
(out/'browser-compact-native-result.json').write_text(json.dumps(reports,indent=2))
print(json.dumps(reports,indent=2))
