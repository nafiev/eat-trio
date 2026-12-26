from browser_ui_helpers import editable,open_settings
"""Approved priority dock: actual Chromium, isolated synthetic diary, native
file chooser events and local photo preparation. No real device/provider."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json,os,base64,re
root=Path(__file__).resolve().parents[1];dist=root/'dist';out=root/'.qa'/'priority-dock';out.mkdir(parents=True,exist_ok=True)
origin='http://127.0.0.1:9863'
chrome=os.environ.get('CHROME_PATH',str(root.parent/'road-trip-v3/chrome-headless-shell-linux64/chrome-headless-shell'))
csp="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; media-src 'self' blob:; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'"
photo=dict(name='synthetic.png',mimeType='image/png',buffer=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aQe0AAAAASUVORK5CYII='))
def route(r):
 u=r.request.url
 if not u.startswith(origin+'/'):r.abort();return
 path=u[len(origin)+1:].split('?')[0];f=dist/(path or 'index.html')
 if f.is_file():r.fulfill(status=200,path=str(f),content_type='text/javascript' if f.suffix=='.js' else 'text/css' if f.suffix=='.css' else 'text/html' if f.suffix=='.html' else None,headers={'Content-Security-Policy':csp})
 else:r.fulfill(status=404,body='')
def read(page):return page.evaluate("async()=>{const m=await import('/src/store.js'),s=await m.openStore();const r=await s.read();s.close();return r;}")
def home(page):page.locator('.page-home').wait_for();page.locator('.action-dock').wait_for(state='visible')
def wait_count(page,n):
 for _ in range(50):
  if len(read(page)['drafts'])==n:return
  page.wait_for_timeout(80)
 raise AssertionError('Unexpected draft count')
def chooser(page,source):
 with page.expect_file_chooser(timeout=8000) as event:page.locator(f'[data-dock-action="{source}"]').click()
 c=event.value;assert c.element.get_attribute('id')==f'direct-{source}-file'
 assert c.element.get_attribute('capture')==('environment' if source=='camera' else None)
 assert c.element.get_attribute('accept')=='image/jpeg,image/png,image/webp'
 return c
def open_detail(page,trigger='.target-kcal'):
 page.locator(trigger).click();d=page.locator('dialog.energy-dialog[open]');d.wait_for()
 assert page.locator('.action-dock').is_hidden()
 assert page.evaluate("document.activeElement?.dataset.action==='close-energy-detail'")
 return d
def close_detail(page,trigger='.target-kcal'):
 page.keyboard.press('Escape');page.locator('dialog.energy-dialog').wait_for(state='detached');home(page)
 assert page.locator(trigger).evaluate("(e)=>document.activeElement===e")
checks=[];errors=[];external=[];posts=[];viewport_cases=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=chrome,args=['--no-sandbox','--disable-dev-shm-usage'])
 ctx=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,timezone_id='Asia/Bangkok',service_workers='block')
 page=ctx.new_page();page.route('**/*',route);page.on('pageerror',lambda e:errors.append(str(e)));page.on('console',lambda m:errors.append(m.text) if 'Content Security Policy' in m.text else None)
 page.on('request',lambda r:external.append(r.url) if not r.url.startswith(origin+'/') and not r.url.startswith('data:') and not r.url.startswith('blob:') else posts.append(r.url) if r.method=='POST' else None)
 page.on('dialog',lambda d:d.accept())
 page.goto(origin+'/');home(page);today=page.locator('#selected-date').input_value()
 assert page.locator('.action-dock button').all_inner_texts()==['Text','Voice','Gallery','Camera']
 assert 'Add expenditure' in page.locator('.energy-summary').inner_text()
 before=read(page)
 # Clicking and cancelling creates no draft or asset, including across date changes.
 c=chooser(page,'gallery');assert read(page)==before;c.set_files([]);c.element.dispatch_event('cancel');home(page);assert read(page)==before
 checks.append('gallery chooser/cancel: no draft, asset or diary mutation')
 page.locator('#selected-date').fill('2024-02-29')
 c=chooser(page,'camera');assert read(page)==before;c.set_files(photo)
 page.locator('.capture-screen').wait_for();page.locator('[data-photo-preview] img').wait_for(timeout=12000)
 assert page.locator('.action-dock').count()==0;assert page.locator('[data-draft-field="note"]').count()==1
 s=read(page);assert len(s['drafts'])==1 and s['drafts'][0]['date']=='2024-02-29' and len(s['assets'])==1 and not s['meals']
 page.locator('[data-draft-field="note"]').fill('Synthetic local note')
 page.locator('[data-action="back-draft"]').first.click();home(page)
 assert page.locator('#selected-date').input_value()=='2024-02-29'
 saved=read(page);c=chooser(page,'gallery');c.set_files([]);c.element.dispatch_event('cancel');assert read(page)==saved
 checks.append('camera direct source, selected-date durable photo draft, optional note, no log; cancel preserves existing draft')
 page.locator('[data-action="resume"]').click()
 page.get_by_role('button',name='Discard draft',exact=True).click();page.locator('[data-confirm-ok]').click();home(page);wait_count(page,0);assert not read(page)['assets']
 c=chooser(page,'gallery');c.set_files(photo);page.locator('[data-photo-preview] img').wait_for(timeout=12000)
 assert read(page)['drafts'][0]['date']=='2024-02-29';page.get_by_role('button',name='Replace photo').click();page.locator('#photo-file').wait_for(state='attached')
 with page.expect_file_chooser(timeout=8000) as event:page.locator('label[for="photo-file"]').click()
 event.value.set_files(photo);page.locator('[data-photo-preview] img').wait_for()
 assert len(read(page)['drafts'])==1
 page.get_by_role('button',name='Discard draft',exact=True).click();page.locator('[data-confirm-ok]').click();home(page);wait_count(page,0)
 checks.append('gallery direct selection and legacy replacement chooser keep one draft, discard cleans asset')
 d=open_detail(page);assert 'Balance unavailable' in d.inner_text()
 d.get_by_role('button',name='Add expenditure').click();assert page.locator('.page-expenditure').count()==1
 assert page.locator('.masthead-date').inner_text()=='29-02-2024';assert page.locator('.action-dock').count()==0
 page.get_by_role('button',name='Go back').click();home(page);assert page.locator('#selected-date').input_value()=='2024-02-29'
 checks.append('historical Calories detail, unavailable balance, edit/cancel returns selected date')
 page.get_by_role('button',name='Go to today',exact=True).click();home(page)
 open_settings(page,'target-settings')
 for k,val in [('kcal','2000'),('protein','110'),('fiber','30')]:page.locator(f'#targets-form [name="{k}"]').fill(val)
 page.locator('#targets-form button[type="submit"]').click();page.get_by_text('Personal targets saved.',exact=True).wait_for()
 page.locator('.bottom-nav [data-view="home"]').click();home(page)
 page.locator('[data-dock-action="text"]').click();page.locator('.capture-screen').wait_for();assert page.locator('.action-dock').count()==0
 editable(page,'name').fill('Demo rice bowl');page.get_by_role('button',name='Enter manually').click()
 for k,val in [('kcal','950'),('protein','52.5'),('fiber','17.5')]:editable(page,'base.'+k).fill(val)
 page.get_by_role('button',name='Save meal').click();home(page)
 page.locator('.energy-summary').click();page.locator('#expenditure-form [name="kcal"]').fill('2000');page.locator('#expenditure-form button[type="submit"]').click();home(page)
 assert '−1,050 kcal' in page.locator('.energy-summary').inner_text()
 assert '950' in page.locator('.target-kcal .vessel-copy-base').inner_text()
 d=open_detail(page,'.energy-summary');t=d.inner_text();assert all(x in t for x in ['−1,050','950 kcal','2,000 kcal','So far','Manual','Total expenditure'])
 for _ in range(5):page.keyboard.press('Tab');assert page.evaluate("!!document.activeElement.closest('dialog.energy-dialog') || document.activeElement===document.body")
 close_detail(page,'.energy-summary')
 d=open_detail(page,'.target-kcal');d.get_by_role('button',name='Close energy details').click();home(page);assert page.locator('.target-kcal').evaluate("(e)=>e===document.activeElement")
 checks.append('known recorded balance and exact separate values, Escape and close restore focus, native modal hides dock')
 page.get_by_role('button',name='EatTrio — go to Today').click();home(page)
 for width,height,scale in [(320,844,1),(390,844,1),(430,932,1),(844,390,1),(320,844,2),(390,844,2)]:
  page.set_viewport_size({'width':width,'height':height});page.evaluate('(s)=>document.documentElement.style.fontSize=(16*s)+"px"',scale);page.wait_for_timeout(150)
  pos=page.evaluate("""()=>{const d=document.querySelector('.action-dock'),n=document.querySelector('.bottom-nav'),a=d.getBoundingClientRect(),b=n.getBoundingClientRect();return {dock:[a.x,a.y,a.width,a.height,a.bottom],nav:[b.x,b.y,b.width,b.height,b.top],pageWidth:document.documentElement.scrollWidth,buttons:[...d.querySelectorAll('button')].map(z=>{let r=z.getBoundingClientRect();return [r.x,r.y,r.width,r.height,r.right,r.bottom]})}}""")
  assert pos['pageWidth']<=width+1,pos
  assert abs(pos['dock'][4]-pos['nav'][4])<=1.2,pos
  for x,y,w,h,right,bottom in pos['buttons']:assert w>=44-.1 and h>=58-.1 and x>=-1 and right<=width+1 and y>=-1 and bottom<=pos['nav'][4]+1,pos
  page.evaluate('scrollTo(0,document.documentElement.scrollHeight)');page.wait_for_timeout(80)
  assert page.locator('.rolling-detail').bounding_box()['y']+page.locator('.rolling-detail').bounding_box()['height']<=page.locator('.action-dock').bounding_box()['y']+1
  page.evaluate('scrollTo(0,0)')
  d=open_detail(page);assert page.evaluate("document.querySelector('dialog.energy-dialog').scrollWidth<=document.querySelector('dialog.energy-dialog').clientWidth+1")
  edit=d.get_by_role('button',name='Edit expenditure');edit.scroll_into_view_if_needed();assert edit.is_visible()
  close_detail(page)
  viewport_cases.append({'width':width,'height':height,'fontScale':scale,'dockHeight':pos['dock'][3],'navHeight':pos['nav'][3]})
  if scale==1 and width==390:
   page.evaluate('document.activeElement.blur();scrollTo(0,0)');page.screenshot(path=str(out/'home-390.png'))
   d=open_detail(page);page.screenshot(path=str(out/'detail-390.png'));close_detail(page)
 # Simulate a visual/layout viewport shrinking with date input focused; actual
 # physical keyboard behavior is not asserted by this desktop test.
 page.set_viewport_size({'width':390,'height':844});page.evaluate("document.documentElement.style.fontSize='16px'");page.locator('#selected-date').focus()
 page.set_viewport_size({'width':390,'height':500});page.locator('.action-dock').wait_for(state='hidden')
 page.set_viewport_size({'width':390,'height':844});page.evaluate('document.activeElement.blur()');home(page)
 checks.append('viewport resize with focused date field hides and restores dock')
 page.locator('[data-dock-action="voice"]').click();page.get_by_role('button',name='Record audio').wait_for();assert page.locator('.action-dock').count()==0
 page.get_by_role('button',name='Discard draft',exact=True).click();page.locator('[data-confirm-ok]').click();home(page)
 checks.append('Voice route and discard return to fixed dock without changing records')
 assert not errors,errors;assert not external,external;assert not posts,posts
 result=dict(status='PASS',checks=checks,viewports=viewport_cases,providerCalls=0,pageErrors=errors,physicalDevice=False)
 (out/'results.json').write_text(json.dumps(result,indent=2));print(json.dumps(result,indent=2));b.close()
