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
function bridge(fn){let receivers=new Set();return {addEventListener(_,f){receivers.add(f)},removeEventListener(_,f){receivers.delete(f)},postMessage(raw){const q=JSON.parse(raw);let r=fn(q);setTimeout(()=>receivers.forEach(f=>f({data:JSON.stringify(r)})),window.__qa.delay||15)}}}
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
window.EatTrioVoice=bridge(q=>{window.__qa.voice.push(q);return {version:1,id:q.id,method:q.method,status:q.method==='start'&&window.__qa.micDenied?'denied':'ready',...(q.method==='stop'?{mime:'audio/mp4',base64:window.__qaSyntheticAudio}:{})}});
window.__qa.ai=[];
window.EatTrioAi=bridge(q=>{
 window.__qa.ai.push(q);
 const quota={state:'ready',dailyRemaining:3,lifetimeRemaining:10,resetAtUtc:'2027-01-01T00:00:00.000Z'};
 const caps={textConfigured:true,photoConfigured:true,voiceConfigured:true,voiceProvider:'cloudflare-whisper-v3-turbo',quota:{text:quota,photo:quota,voice:{...quota,lifetimeSecondsRemaining:300}}};
 const estimate={name:'Synthetic meal',kcal:150,protein:10,fiber:3,portionLabel:'One serving',uncertainty:'Portion estimated'};
 const body=q.method==='GET'?caps:q.path==='/api/transcribe'?{text:'Synthetic recognized meal',detection:{language:'en',needsReview:false}}:estimate;
 return {version:1,id:q.id,method:'response',status:200,body:JSON.stringify(body)};
});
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
# One synthetic AAC tone models the Android bridge payload without personal data
# or a hardware microphone. Chrome actually decodes and converts it to WAV.
# Reproducible from ffmpeg sine=frequency=440:sample_rate=16000:duration=1.2,
# mono AAC 32kbps; fixture contains no speech or real user recording.
tone=Path(__file__).parent/'fixtures'/'synthetic-tone.m4a.b64'
audio64=base64.b64encode(base64.b64decode(tone.read_text())).decode('ascii')
init='window.__qaSyntheticAudio='+json.dumps(audio64)+';\n'+init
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
  home=page.locator('.page-home');budget=home.locator('.energy-dialog .budget-info');hc=home.locator('.energy-dialog .native-health-disclosure')
  expect(home).to_be_visible();assert home.locator('.energy-summary,.budget-info,#native-health-panel').count()==0
  expect(home.locator('.target-kcal')).to_contain_text('Remaining')
  assert not any(q['method']=='readSelectedDay' for q in page.evaluate('window.__qa.requests'))
  assert page.evaluate('window.__qa.voice.length')==0
  page.evaluate('document.fonts.ready')
  metrics=page.evaluate("""()=>{const box=s=>{const r=document.querySelector(s).getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,height:r.height,width:r.width}};return {viewport:{w:innerWidth,h:innerHeight},nav:box('.bottom-nav'),dock:box('.action-dock'),hc:box('.intake-targets'),vessels:[...document.querySelectorAll('.target-vessel')].map(x=>x.getBoundingClientRect().width),overflow:document.documentElement.scrollWidth>innerWidth}}""")
  assert not metrics['overflow'],metrics
  assert abs(metrics['dock']['bottom']-metrics['nav']['top'])<=2,metrics
  assert metrics['nav']['bottom']<=height+1 and metrics['hc']['bottom']<=metrics['dock']['top']+1,metrics
  assert max(metrics['vessels'])-min(metrics['vessels'])<=1,metrics
  dock=home.locator('.action-dock [data-dock-action]')
  assert dock.count()==4
  assert dock.evaluate_all("bs=>bs.every(b=>{const r=b.getBoundingClientRect();return r.width>=44&&r.height>=44})")
  assert dock.evaluate_all("bs=>new Set(bs.map(b=>Math.round(b.getBoundingClientRect().top))).size===1")
  page.screenshot(path=str(out/f'compact-home-{width}.png'))
  home.locator('.target-kcal').click();expect(budget.get_by_role('button',name='Edit active')).to_be_visible()
  expect(hc).to_be_visible();expect(home.get_by_role('button',name='Refresh')).to_be_visible()
  expect(home.locator('#native-calorie-form')).to_be_visible()
  page.screenshot(path=str(out/f'expanded-health-{width}.png'))
  home.get_by_role('button',name='Close energy details').click()
  assert home.locator('.energy-dialog,#native-health-panel').count()==0
  page.evaluate('window.scrollTo(0,document.documentElement.scrollHeight)')
  assert page.locator('.rolling-detail').evaluate("e=>e.getBoundingClientRect().bottom<=document.querySelector('.action-dock').getBoundingClientRect().top+2")
  page.evaluate('window.scrollTo(0,0)')
  def stored():
   return page.evaluate("async()=>{const {openStore}=await import('/assets/src/store.js'),s=await openStore();try{return await s.read()}finally{s.close()}}")
  def save_estimate():
   expect(page.locator('.capture-title h1')).to_have_text('Review meal')
   expect(page.locator('[data-draft-field="total.kcal"]')).to_have_value('150')
   page.locator('[data-action=save-meal]').click();expect(home).to_be_visible()
  def post_paths():return page.evaluate("window.__qa.ai.filter(q=>q.method==='POST').map(q=>q.path)")
  def system_back():page.evaluate("()=>window.dispatchEvent(new Event('eattrio:native-back'))")
  # Explicit typed estimation through original UI, no automatic request or save.
  home.locator('[data-dock-action=text]').click();note=page.locator('[data-draft-field=note]');note.fill('Synthetic typed meal')
  assert post_paths()==[]
  page.locator('[data-action=enable-analyze-text]').click()
  expect(page.locator('.capture-title h1')).to_have_text('Review meal');assert len(stored()['meals'])==0
  assert post_paths()==['/api/analyze-text'];save_estimate()
  # Native voice denial preserves typed note; explicit retry obtains synthetic AAC.
  home.locator('[data-dock-action=voice]').click();expect(page.locator('.voice-panel')).to_be_visible()
  assert page.evaluate('window.__qa.voice.length')==0
  note=page.locator('[data-draft-field=note]');note.fill('Synthetic typed voice note')
  page.evaluate('window.__qa.micDenied=true')
  page.get_by_role('button',name='Record audio',exact=True).click();expect(page.locator('[data-voice-status]')).to_contain_text('Microphone permission denied')
  expect(note).to_have_value('Synthetic typed voice note')
  page.evaluate('window.__qa.micDenied=false')
  page.get_by_role('button',name='Record audio',exact=True).click();expect(page.get_by_role('button',name='Stop recording')).to_be_visible()
  expect(page.get_by_role('button',name='Enter manually')).to_be_disabled()
  page.get_by_role('button',name='Stop recording').click();audio=page.locator('audio');expect(audio).to_be_visible()
  audio.evaluate('a=>a.play()');wait_audio(audio,'a=>a.currentTime>0','Synthetic AAC did not play');audio.evaluate('a=>a.pause()')
  assert post_paths()==['/api/analyze-text'];expect(note).to_have_value('Synthetic typed voice note')
  page.locator('[data-action=enable-voice-send]').click()
  expect(page.locator('[data-voice-transcript]')).to_have_value('Synthetic recognized meal')
  assert post_paths()==['/api/analyze-text','/api/transcribe']
  wav=base64.b64decode(page.evaluate("window.__qa.ai.find(q=>q.path==='/api/transcribe').body"));assert wav[:4]==b'RIFF' and wav[8:12]==b'WAVE' and len(wav)>3244
  page.get_by_role('button',name='Add transcript',exact=True).click();expect(note).to_have_value(re.compile('Synthetic typed voice note.*Synthetic recognized meal',re.S))
  page.locator('[data-action=analyze-text]').click();save_estimate()
  # Camera direct input; selected image is sent only on explicit estimate.
  with page.expect_file_chooser() as pending:home.locator('[data-dock-action=camera]').click()
  assert pending.value.element.get_attribute('capture')=='environment';pending.value.set_files({'name':'synthetic.png','mimeType':'image/png','buffer':png})
  expect(page.locator('[data-photo-preview] img')).to_be_visible();assert post_paths()==['/api/analyze-text','/api/transcribe','/api/analyze-text']
  page.locator('[data-draft-field=note]').fill('Synthetic camera');page.locator('[data-action=enable-analyze-photo]').click();save_estimate()
  # Separate gallery input: cancel creates no draft, then selected photo is analyzed.
  with page.expect_file_chooser() as pending:home.locator('[data-dock-action=gallery]').click()
  assert pending.value.element.get_attribute('capture') is None;pending.value.set_files([])
  assert len(stored()['drafts'])==0
  with page.expect_file_chooser() as pending:home.locator('[data-dock-action=gallery]').click()
  pending.value.set_files({'name':'synthetic.png','mimeType':'image/png','buffer':png});expect(page.locator('[data-photo-preview] img')).to_be_visible()
  page.locator('[data-action=analyze-photo]').click();save_estimate()
  assert post_paths()==['/api/analyze-text','/api/transcribe','/api/analyze-text','/api/analyze-photo','/api/analyze-photo']
  assert len(stored()['meals'])==4 and len(stored()['drafts'])==0
  # With four known synthetic 150-kcal meals and fixed 2,000 fallback,
  # actual displayed Remaining is 1,400; toggling display does not change progress.
  kcal=home.locator('.target-kcal .vessel-copy-base')
  expect(kcal.locator('.native-calorie-mode')).to_have_text('Remaining')
  expect(kcal.locator('.vessel-value')).to_contain_text('1,400')
  expect(kcal.locator('.vessel-target')).to_contain_text('600 / 2,000')
  home.locator('.target-kcal').click();pref=page.locator('#native-calorie-form')
  pref.locator('[name=display]').select_option('eaten');pref.locator('[name=mode]').select_option('deficit');pref.locator('[name=magnitude]').fill('300')
  pref.get_by_role('button',name='Save calorie preferences').click()
  expect(kcal.locator('.native-calorie-mode')).to_have_text('Eaten');expect(kcal.locator('.vessel-value')).to_contain_text('600')
  expect(kcal.locator('.vessel-target')).to_contain_text('600 / 2,000')
  expect(pref).to_contain_text('Adjustment paused')
  pref.locator('[name=display]').select_option('remaining');pref.locator('[name=mode]').select_option('none');pref.locator('[name=magnitude]').fill('0');pref.get_by_role('button',name='Save calorie preferences').click()
  system_back();expect(page.locator('.energy-dialog')).to_have_count(0)
  # App-side system Back event: close details, keep unsaved draft, and return from settings.
  home.locator('.target-kcal').click();expect(page.locator('.energy-dialog')).to_be_visible();system_back();expect(page.locator('.energy-dialog')).to_have_count(0);expect(home).to_be_visible()
  home.locator('[data-dock-action=text]').click();page.locator('[data-draft-field=note]').fill('Synthetic unconfirmed draft');system_back();expect(home).to_be_visible()
  assert len(stored()['meals'])==4 and len(stored()['drafts'])==1
  assert page.evaluate('window.__qa.updateCalls.length')==0
  page.locator('.bottom-nav [data-view="settings"]').click()
  page.get_by_role('button',name='Android package Private APK updates').click()
  page.get_by_role('button',name='Private APK updates',exact=True).click();assert page.evaluate('window.__qa.updateCalls')==['open']
  system_back();expect(page.locator('.page-settings')).to_be_visible();system_back();expect(home).to_be_visible();system_back();expect(home).to_be_visible()

  assert not errors and not unexpected and not missing,(errors,unexpected,missing)
  assert not page.evaluate("window.__qaCSP.filter(x=>x==='connect-src'||x==='media-src')"), page.evaluate('window.__qaCSP')
  reports.append({'width':width,'height':height,'status':'PASS','geometry':metrics,'mockNativeBridge':True,'syntheticNativeAudio':True,'mockAiExplicitTextVoiceCameraGallery':True,'cameraChooserMock':True,'nativeBackEventMock':True,'physicalDevice':False,'noNetwork':True,'noProviderCalls':True})
  c.close()
 browser.close()
(out/'browser-compact-native-result.json').write_text(json.dumps(reports,indent=2))
print(json.dumps(reports,indent=2))
