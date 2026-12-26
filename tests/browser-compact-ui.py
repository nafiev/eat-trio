"""Actual Chromium mobile viewport + IndexedDB tests. Synthetic data, all external requests blocked."""
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from urllib.parse import urlsplit
import json,os,math
ROOT=Path(__file__).resolve().parents[1];DIST=ROOT/'dist';OUT=ROOT/'.qa'/'compact-ui';OUT.mkdir(parents=True,exist_ok=True)
ORIGIN='http://127.0.0.1:9858'
CHROME=os.environ.get('EATTRIO_CHROME') or os.environ.get('CHROME_PATH') or str(ROOT.parent/'road-trip-v3/chrome-headless-shell-linux64/chrome-headless-shell')
checks=[];errors=[];external=[]
def route(r):
 u=urlsplit(r.request.url)
 if f'{u.scheme}://{u.netloc}'!=ORIGIN:external.append(u.netloc);r.abort();return
 f=DIST/(u.path.lstrip('/') or 'index.html')
 if f.is_file():r.fulfill(path=str(f),content_type='text/javascript' if f.suffix=='.js' else 'text/css' if f.suffix=='.css' else 'text/html' if f.suffix=='.html' else None)
 else:r.fulfill(status=404,body='')
def action(p,a):return p.locator('[data-action="'+a+'"]').first
def field(p,k):return p.locator('[data-draft-field="'+k+'"]')
def details(p,key):
 d=p.locator('details[data-disclosure="'+key+'"]')
 if d.get_attribute('open') is None:d.locator('summary').click()
 return d
def nav(p,v):p.locator('.bottom-nav [data-view="'+v+'"]').click()
def menu(p,v):p.locator('.settings-menu [data-view="'+v+'"]').click()
def db(p):
 return p.evaluate("""async()=>{const {openStore}=await import('/src/store.js');const s=await openStore();const x=await s.read();s.close();return x}""")
def wait_db(p,fn):
 for _ in range(70):
  s=db(p)
  if fn(s):return s
  p.wait_for_timeout(60)
 raise AssertionError('IndexedDB state did not reach expected synthetic values')
def draft(p):return wait_db(p,lambda s: len(s['drafts'])==1)['drafts'][0]
def review_manual(p,name):
 p.locator('[data-dock-action="text"]').click();expect(field(p,'note')).to_be_visible()
 field(p,'note').fill(name);action(p,'to-review').click();expect(field(p,'total.kcal')).to_be_visible()
def footer(p):
 f=p.locator('.capture-primary');expect(f).to_be_visible()
 b=f.bounding_box();h=p.evaluate('innerHeight')
 assert abs(b['y']+b['height']-h)<=2,(b,h)
 assert f.locator('button').count()==1
 a=f.locator('button').bounding_box();assert a['height']>=44
 assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
 return b
def no_overflow(p):
 assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),p.evaluate("[innerWidth,document.documentElement.scrollWidth,document.body.scrollWidth]")
def log(s):checks.append(s);print('PASS',s,flush=True)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=CHROME,args=['--no-sandbox','--disable-dev-shm-usage'])
 def start(width=390,height=844):
  c=b.new_context(viewport={'width':width,'height':height},is_mobile=True,has_touch=True,device_scale_factor=1,timezone_id='Asia/Bangkok',service_workers='block',accept_downloads=True)
  c.route('**/*',route);p=c.new_page();p.on('pageerror',lambda e:errors.append(str(e)));p.goto(ORIGIN+'/');expect(p.locator('.page-home')).to_be_visible();p.evaluate('document.fonts.ready');return c,p
 # Navigation, all settings subpages and normal mobile no-scroll landing.
 for width,height in [(320,740),(390,844),(430,932),(320,568)]:
  c,p=start(width,height);nav(p,'settings');expect(p.locator('.settings-menu')).to_be_visible();p.wait_for_timeout(120)
  no_overflow(p);h=p.evaluate('[innerHeight,document.documentElement.scrollHeight]')
  assert h[1]<=h[0]+1,(width,height,h)
  assert p.locator('.settings-menu .setting-row').count()==5
  assert p.locator('.bottom-nav [aria-current=page]').inner_text()=='Settings'
  nav_boxes=p.locator('.nav-tab').evaluate_all('xs=>xs.map(x=>x.getBoundingClientRect().toJSON())');assert min(x['width'] for x in nav_boxes)>=44 and max(x['width'] for x in nav_boxes)-min(x['width'] for x in nav_boxes)<1.1,(width,nav_boxes)
  for v in ['target-settings','ai-settings','backup','install','about']:
   menu(p,v);expect(p.locator('.page-'+v)).to_be_visible();no_overflow(p)
   p.get_by_role('button',name='Go back').click();expect(p.locator('.settings-menu')).to_be_visible()
  if width==390:p.screenshot(path=str(OUT/'settings-390.png'))
  nav(p,'home');expect(p.locator('.page-home')).to_be_visible()
  assert p.locator('.bottom-nav [aria-current=page]').inner_text()=='Today'
  assert p.locator('.action-dock').evaluate('x=>getComputedStyle(x).backgroundColor')==p.locator('.bottom-nav').evaluate('x=>getComputedStyle(x).backgroundColor')
  ad=p.locator('.action-dock').bounding_box();nb=p.locator('.bottom-nav').bounding_box();assert abs(ad['y']+ad['height']-nb['y'])<=2
  c.close()
 log('Settings compact no-scroll landing, five real subpages/back, and unified dock-nav at 320/390/430 incl 320x568')
 c,p=start()
 nav(p,'settings');menu(p,'target-settings');expect(p.locator('#targets-form [name=kcal]')).to_have_value('2000');expect(p.locator('#targets-form [name=protein]')).to_have_value('75');expect(p.locator('#targets-form [name=fiber]')).to_have_value('25')
 # Use real manual route, no provider request. Only optional consent action exists.
 nav(p,'home');p.locator('[data-dock-action="text"]').click();expect(field(p,'note')).to_be_visible()
 assert p.locator('.capture-primary [data-action="enable-analyze-text"]').count()==1
 assert 'Only this description' in p.locator('.capture-primary').inner_text() and 'Gemma' in p.locator('.capture-primary').inner_text()
 assert p.locator('[data-voice-transcript]').count()==0
 footer(p);field(p,'note').fill('Synthetic rice bowl')
 p.evaluate('document.activeElement.blur();scrollTo(0,0)');p.screenshot(path=str(OUT/'text-390.png'))
 p.evaluate('scrollTo(0,document.documentElement.scrollHeight)');footer(p)
 action(p,'to-review').click();expect(field(p,'total.kcal')).to_be_visible()
 expect(field(p,'name')).to_have_value('Synthetic rice bowl')
 field(p,'portion.amount').fill('2')
 for k,v in [('kcal','600'),('protein','30'),('fiber','10')]:field(p,'total.'+k).fill(v)
 d=wait_db(p,lambda s: len(s['drafts'])==1 and s['drafts'][0]['base']=={'kcal':300,'protein':15,'fiber':5})['drafts'][0]
 assert d['portion']['amount']==2
 assert d['provenance']=={'kcal':'manual','protein':'manual','fiber':'manual'}
 assert not db(p)['meals']
 details(p,'review-reference')
 for k in ['kcal','protein','fiber']:field(p,'provenance.'+k).select_option('estimate')
 wait_db(p,lambda s: s['drafts'][0]['provenance']=={'kcal':'estimate','protein':'estimate','fiber':'estimate'})
 p.locator('details[data-disclosure=review-reference] summary').click()
 field(p,'total.kcal').focus();p.locator('.capture-title h1').click();expect(field(p,'total.kcal')).to_have_value('600')
 assert draft(p)['provenance']['kcal']=='estimate'
 # Explicit edit converts the consumed number to base exactly; unknown/known zero differ.
 field(p,'total.kcal').fill('500');field(p,'total.protein').fill('0');field(p,'total.fiber').fill('')
 d=wait_db(p,lambda s: s['drafts'][0]['base']=={'kcal':250,'protein':0,'fiber':None})['drafts'][0]
 assert d['provenance']=={'kcal':'edited','protein':'edited','fiber':'unknown'},d
 field(p,'portion.amount').fill('1.5');expect(field(p,'total.kcal')).to_have_value('375');expect(field(p,'total.protein')).to_have_value('0');expect(field(p,'total.fiber')).to_have_value('')
 wait_db(p,lambda s: s['drafts'][0]['portion']['amount']==1.5)
 # Invalid ratio prevents consumed edits and final save, preserves last valid base.
 field(p,'portion.amount').fill('0');expect(field(p,'portion.amount')).to_have_attribute('aria-invalid','true')
 field(p,'total.kcal').fill('555');expect(field(p,'total.kcal')).to_have_attribute('aria-invalid','true')
 assert draft(p)['base']=={'kcal':250,'protein':0,'fiber':None}
 field(p,'portion.amount').fill('1.5');field(p,'total.kcal').fill('375');expect(field(p,'total.kcal')).not_to_have_attribute('aria-invalid','true')
 # Save button remains unique and sticky; contents can scroll over it safely.
 p.evaluate('document.activeElement.blur();scrollTo(0,0)');footer(p);p.screenshot(path=str(OUT/'review-390.png'))
 for width,height,scale in [(320,740,1),(390,844,1),(430,932,1),(844,390,1),(390,844,2),(320,568,2)]:
  p.set_viewport_size({'width':width,'height':height});p.evaluate('(s)=>document.documentElement.style.fontSize=(16*s)+"px"',scale);p.wait_for_timeout(100)
  footer(p)
  p.evaluate('scrollTo(0,document.documentElement.scrollHeight)');p.wait_for_timeout(60);f=footer(p)
  last=action(p,'discard-draft').bounding_box();assert last['y']+last['height']<=f['y']+2,(width,height,scale,last,f)
  if scale==1 and width==320:p.screenshot(path=str(OUT/'review-320.png'))
  p.evaluate('scrollTo(0,0)')
 # Native-browser viewport model: simulate visual-only keyboard inset; no physical claim.
 p.set_viewport_size({'width':390,'height':844});p.evaluate("document.documentElement.style.fontSize='16px'");field(p,'total.kcal').focus()
 p.evaluate("""()=>{Object.defineProperty(visualViewport,'height',{configurable:true,value:480});visualViewport.dispatchEvent(new Event('resize'));}""")
 p.wait_for_timeout(100);d=p.locator('.capture-primary').bounding_box();assert abs(d['y']+d['height']-480)<=2,d
 p.evaluate("""()=>{delete visualViewport.height;visualViewport.dispatchEvent(new Event('resize'));document.activeElement.blur();}""");footer(p)
 action(p,'save-meal').evaluate('b=>{b.click();b.click()}');expect(p.locator('.page-home')).to_be_visible()
 s=wait_db(p,lambda s:len(s['meals'])==1 and not s['drafts'])
 assert s['meals'][0]['base']=={'kcal':250,'protein':0,'fiber':None}
 assert len(s['receipts'])==1
 log('Consumed/reference inverse math 2→1.5, untouched estimate provenance, edited/zero/unknown, invalid pending ratio rejection, explicit save exactly once, sticky 320/390/430/landscape/200% plus synthetic visual viewport keyboard')
 # Grams and fractional raw precision; advanced fields remain usable.
 review_manual(p,'Synthetic grams')
 details(p,'review-reference');field(p,'portion.unit').select_option('g');field(p,'portion.baseAmount').fill('100');field(p,'portion.amount').fill('37.5')
 field(p,'total.kcal').fill('123.45');field(p,'total.protein').fill('2.5')
 d=wait_db(p,lambda s: len(s['drafts'])==1 and s['drafts'][0]['portion']['amount']==37.5 and s['drafts'][0]['base']['kcal'] is not None)['drafts'][0]
 assert math.isclose(d['base']['kcal'],329.2,rel_tol=1e-14),d
 expect(field(p,'total.kcal')).to_have_value('123.45')
 # Preserve by Back / grouped draft resume, then restore and show exact consumed value.
 action(p,'back-draft').click();expect(p.locator('.page-home')).to_be_visible();action(p,'resume').click();expect(field(p,'total.kcal')).to_have_value('123.45')
 action(p,'save-meal').click();expect(p.locator('.page-home')).to_be_visible()
 s=wait_db(p,lambda s:len(s['meals'])==2);assert math.isclose(s['meals'][1]['base']['kcal'],329.2,rel_tol=1e-14)
 review_manual(p,'Synthetic precision');details(p,'review-reference');field(p,'portion.amount').fill('3');field(p,'base.kcal').fill('0.1')
 expect(field(p,'total.kcal')).to_have_value('0.3');assert draft(p)['base']['kcal']==0.1
 field(p,'provenance.kcal').select_option('estimate');wait_db(p,lambda s:s['drafts'][0]['provenance']['kcal']=='estimate')
 field(p,'total.kcal').focus();p.locator('.capture-title h1').click();assert draft(p)['base']['kcal']==0.1 and draft(p)['provenance']['kcal']=='estimate'
 action(p,'back-draft').click();expect(p.locator('.page-home')).to_be_visible()
 p.locator('[data-dock-action="text"]').click();field(p,'note').fill('Second unlogged draft');action(p,'back-draft').click();expect(p.locator('.page-home')).to_be_visible()
 d=p.locator('.saved-drafts details');assert '2 saved drafts' in d.locator('summary').inner_text();d.locator('summary').click();assert d.locator('[data-action=resume]').count()==2
 assert len(db(p)['meals'])==2
 log('37.5g/100g inverse precision, IEEE display 0.3 without changing reference, back/resume and grouped multiple drafts')
 # Capture real native chooser, local-only photo, sticky consent, manual.
 with p.expect_file_chooser() as info:p.locator('[data-dock-action="gallery"]').click()
 from base64 import b64decode
 info.value.set_files({'name':'synthetic.png','mimeType':'image/png','buffer':b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aQe0AAAAASUVORK5CYII=')})
 expect(p.locator('.meal-photo')).to_be_visible();expect(action(p,'enable-analyze-photo')).to_be_enabled();footer(p)
 assert 'Only this photo + note' in p.locator('.capture-primary').inner_text()
 p.screenshot(path=str(OUT/'photo-390.png'));action(p,'back-draft').click();expect(p.locator('.page-home')).to_be_visible()
 nav(p,'history');expect(p.locator('.meal-card').first).to_be_visible();no_overflow(p)
 nav(p,'home');p.screenshot(path=str(OUT/'home-390.png'))
 log('Real native file chooser, local JPEG, explicit scoped consent beside sticky action; no provider calls')
 assert not errors and not external,(errors,external)
 c.close();b.close()
(OUT/'results.json').write_text(json.dumps({'status':'PASS','checks':checks,'providerCalls':0,'offOriginRequests':external,'pageErrors':errors},indent=2))
