"""Synthetic browser QA, actual MediaRecorder and mocked same-origin gateway; no external data."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json,base64,struct,os,shutil
ROOT=Path(__file__).resolve().parents[1];base=ROOT/'dist';origin='http://127.0.0.1:9837';captured=[];errors=[];qa=[]
out=ROOT/'.qa';out.mkdir(exist_ok=True)
chrome=os.environ.get('CHROME_PATH') or shutil.which('chromium') or shutil.which('google-chrome')
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=chrome,args=['--no-sandbox','--disable-dev-shm-usage','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
 ctx=b.new_context(viewport={'width':320,'height':800},service_workers='block',permissions=['microphone'])
 page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
 cap=True
 def route(r):
  path=r.request.url.split(origin+'/',1)[-1].split('?')[0]
  if path=='api/capabilities':r.fulfill(json={'voiceConfigured':cap,'voiceProvider':'cloudflare-whisper-v3-turbo','photoConfigured':cap});return
  if path=='api/transcribe':
   body=r.request.post_data_buffer;captured.append(('voice',len(body),r.request.headers.get('x-eattrio-consent')));assert body[:4]==b'RIFF' and body[8:12]==b'WAVE';assert struct.unpack_from('<I',body,24)[0]==16000;assert len(body)<=1440044;r.fulfill(json={'text':'Synthetic spoken oats'});return
  if path=='api/analyze-photo':
   m=json.loads(r.request.post_data);captured.append(('photo',sorted(m),r.request.headers.get('x-eattrio-consent')));assert m['consent'] and m['image'].startswith('data:image/jpeg;base64,') and m['note']=='Synthetic photo note';r.fulfill(json={'name':'Synthetic meal','kcal':220,'protein':None,'fiber':3,'portionLabel':'pictured serving','uncertainty':'Approximate photo estimate.'});return
  f=base/(path or 'index.html')
  if f.is_file():r.fulfill(status=200,path=str(f),content_type='text/javascript' if f.suffix in ('.js','.mjs') else 'text/css' if f.suffix=='.css' else 'text/html' if f.suffix=='.html' else None)
  else:r.fulfill(status=404,body='')
 page.route(origin+'/**',route)
 page.goto(origin+'/');page.locator('[data-mode="voice"]').click();page.get_by_role('button',name='Record audio').click();page.get_by_role('button',name='Stop recording').wait_for(timeout=15000);page.wait_for_timeout(1100);page.get_by_role('button',name='Stop recording').click();page.get_by_role('button',name='Transcribe',exact=True).wait_for(timeout=15000);assert not captured;assert page.locator('audio').count()==1
 cap=False;page.get_by_role('button',name='Transcribe',exact=True).click();page.get_by_text('Transcription is not configured',exact=False).wait_for();assert not captured;assert page.locator('audio').count()==1
 cap=True;page.get_by_role('button',name='Transcribe',exact=True).click();page.locator('[data-voice-transcript]').wait_for(timeout=15000)
 assert page.locator('[data-voice-transcript]').input_value()=='Synthetic spoken oats'
 page.screenshot(path=str(out/'voice-review-320.png'),full_page=True)
 page.locator('[data-voice-transcript]').fill('Edited synthetic oats');page.get_by_role('button',name='Add transcript to description').click();assert page.locator('[data-draft-field="note"]').input_value()=='Edited synthetic oats'
 page.get_by_role('button',name='Discard draft',exact=True).click()
 with page.expect_file_chooser(timeout=7000) as direct:page.locator('[data-dock-action="gallery"]').click()
 direct.value.set_files({'name':'synthetic.png','mimeType':'image/png','buffer':base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aQe0AAAAASUVORK5CYII=')})
 page.locator('[data-photo-preview] img').wait_for(timeout=10000);page.get_by_role('button',name='Replace photo').click()
 for width in (320,390,430):
  page.set_viewport_size({'width':width,'height':800});a,bbox=page.locator('.photo-choice').nth(0).bounding_box(),page.locator('.photo-choice').nth(1).bounding_box();assert abs(a['width']-bbox['width'])<1 and abs(a['height']-bbox['height'])<1;assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  if width==390:page.screenshot(path=str(out/'photo-chooser-390.png'),full_page=True)
 with page.expect_file_chooser(timeout=7000) as info:page.locator('#camera-file').click()
 info.value.set_files({'name':'synthetic.png','mimeType':'image/png','buffer':base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aQe0AAAAASUVORK5CYII=')})
 page.locator('[data-photo-preview] img').wait_for(timeout=10000);page.locator('[data-draft-field="note"]').fill('Synthetic photo note')
 page.get_by_role('button',name='Analyze photo').click();page.locator('[data-draft-field="base.kcal"]').wait_for(timeout=15000)
 assert page.locator('[data-draft-field="base.kcal"]').input_value()=='220';assert page.locator('[data-draft-field="base.protein"]').input_value()=='';assert page.locator('[data-draft-field="provenance.kcal"]').input_value()=='estimate';assert page.locator('[data-draft-field="provenance.protein"]').input_value()=='unknown'
 assert page.get_by_text('AI estimate assumptions: pictured serving.',exact=False).count()>=1
 page.locator('.brand-lockup').evaluate('(img)=>img.decode()');page.screenshot(path=str(out/'photo-review-430.png'),full_page=True)
 page.get_by_role('button',name='Discard draft',exact=True).click()
 for width,height,scale in [(320,800,1),(390,844,1),(430,932,1),(844,390,1),(320,800,2)]:
  page.set_viewport_size({'width':width,'height':height});page.evaluate('(s)=>document.documentElement.style.fontSize=(16*s)+"px"',scale)
  for view in ['home','history','settings']:
   page.locator(f'.bottom-nav [data-view="{view}"]').click();nav=page.locator('.bottom-nav');nav.wait_for()
   page.wait_for_timeout(80)
   box=nav.bounding_box();assert abs(box['y']+box['height']-height)<2,(view,width,scale,box)
   page.evaluate('window.scrollTo(0,document.documentElement.scrollHeight)');page.wait_for_timeout(70)
   after=nav.bounding_box();assert abs(after['y']-box['y'])<2
   last=page.locator(f'.page-{view} > :not(.bottom-nav):not(.action-dock)').last.bounding_box()
   limit=page.locator('.action-dock').bounding_box()['y'] if view=='home' else after['y']
   assert last['y']+last['height']<=limit+1,(view,width,scale,last,after)
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
   brand=page.locator('.brand-home');logo=brand.locator('img');logo.evaluate('(img)=>img.decode()')
   bb=brand.bounding_box();ib=logo.bounding_box();datebox=page.locator('.masthead-date').bounding_box()
   assert bb['height']>=44 and ib['width']>0 and ib['height']>0
   assert ib['x']>=0 and ib['x']+ib['width']<=width+1
   assert ib['x']+ib['width']<=datebox['x']+1 or ib['y']+ib['height']<=datebox['y']+1 or datebox['y']+datebox['height']<=ib['y']+1
   qa.append({'viewport':[width,height],'scale':scale,'view':view,'nav_height':round(after['height']),'last_control_clearance':round(after['y']-last['y'])})
   if width==390:
    page.evaluate('window.scrollTo(0,0)');page.screenshot(path=str(out/f'brand-{view}-390.png'))
 page.set_viewport_size({'width':390,'height':844});page.evaluate('document.documentElement.style.fontSize="16px"')
 for view in ['home','history','settings']:
  page.locator(f'.bottom-nav [data-view="{view}"]').click();page.evaluate('window.scrollTo(0,document.documentElement.scrollHeight)')
  page.get_by_role('button',name='EatTrio — go to Today').click();page.locator('.page-home').wait_for();page.wait_for_timeout(100);assert page.evaluate('scrollY<2')
 page.locator('[data-mode="text"]').click();page.locator('[data-draft-field="name"]').fill('Brand test draft');page.locator('[data-draft-field="note"]').fill('Recoverable note')
 page.get_by_role('button',name='EatTrio — go to Today').click();page.locator('.page-home').wait_for();assert page.get_by_text('Brand test draft',exact=True).count()==1
 page.locator('[data-action="resume"]').click();page.get_by_role('button',name='Resume draft',exact=True).click();assert page.locator('[data-draft-field="note"]').input_value()=='Recoverable note'
 page.get_by_role('button',name='Enter nutrition manually').click();page.locator('[data-draft-field="base.kcal"]').fill('123')
 page.get_by_role('button',name='EatTrio — go to Today').click();page.locator('.page-home').wait_for();assert page.get_by_text('Brand test draft',exact=True).count()==1
 page.locator('[data-action="resume"]').click();page.get_by_role('button',name='Resume draft',exact=True).click();assert page.locator('[data-draft-field="base.kcal"]').input_value()=='123'
 page.get_by_role('button',name='Discard draft',exact=True).click();page.locator('.page-home').wait_for()
 for name,kcal,protein,fiber in [('Demo oat bowl',500,30,10),('Demo rice bowl',450,22.5,7.5)]:
  page.locator('[data-mode="text"]').click();page.locator('[data-draft-field="name"]').fill(name);page.locator('[data-draft-field="note"]').fill('Synthetic meal for demonstration')
  page.get_by_role('button',name='Enter nutrition manually').click()
  for k,v in [('kcal',kcal),('protein',protein),('fiber',fiber)]:page.locator(f'[data-draft-field="base.{k}"]').fill(str(v/1.5 if kcal==450 else v))
  if kcal==450:
   page.locator('[data-draft-field="portion.amount"]').fill('1.5')
   page.locator('h1').click();page.wait_for_timeout(150)
   assert '450' in page.locator('[data-capture-total="kcal"]').inner_text()
   page.screenshot(path=str(out/'brand-review-390.png'),full_page=True)
  page.get_by_role('button',name='Save meal once').click();page.locator('.page-home').wait_for()
 page.locator('.energy-summary').click();page.locator('#expenditure-form [name="kcal"]').fill('2000');page.locator('#expenditure-form button[type="submit"]').click();page.locator('.page-home').wait_for()
 assert '950' in page.locator('.target-kcal .vessel-copy-base').inner_text();assert '1,050' in page.locator('.energy-summary').inner_text()
 page.locator('.bottom-nav [data-view="history"]').click();page.locator('.meal-card').first.wait_for();page.locator('.meal-card').first.locator('[data-action="toggle-favorite"]').click();page.get_by_text('Unfavorite',exact=True).first.wait_for()
 page.evaluate('scrollTo(0,0)');page.screenshot(path=str(out/'brand-history-populated-390.png'),full_page=True)
 page.get_by_role('button',name='EatTrio — go to Today').click();page.locator('.page-home').wait_for();page.screenshot(path=str(out/'brand-home-populated-390.png'));page.screenshot(path=str(out/'brand-home-populated-full-390.png'),full_page=True)
 assert len(captured)==2;assert not errors,errors
 (out/'media-nav-results.json').write_text(json.dumps({'status':'PASS','requests':captured,'navigation':qa,'page_errors':errors,'brand_navigation_cases':5,'draft_recovery':'PASS'},indent=2))
 print('Browser integration PASS: actual synthetic MediaRecorder / local playback / fail-closed static GET / WAV / nullable photo / fixed nav',len(qa),'cases')
 b.close()
