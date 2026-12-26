from browser_ui_helpers import editable,open_settings
"""Actual browser, synthetic inputs; route-intercepted fake gateway responses only, no provider or real personal data."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json, os, shutil, base64, struct
ROOT=Path(__file__).resolve().parents[1]; origin='http://127.0.0.1:9849';base=ROOT/'dist';out=ROOT/'.qa';out.mkdir(exist_ok=True)
chrome=os.environ.get('CHROME_PATH') or shutil.which('chromium') or shutil.which('google-chrome')
calls=[]; errors=[]; checks=[]; ready=True; fail=False
photo_result={'name':'Fruit and eggs','kcal':240,'protein':13,'fiber':4,'portionLabel':'Two large eggs and one medium apple','uncertainty':'Apple size and added oil uncertain.'}
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=chrome,args=['--no-sandbox','--disable-dev-shm-usage','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
 ctx=b.new_context(viewport={'width':390,'height':844},permissions=['microphone'],service_workers='block')
 page=ctx.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
 def api(r):
  path=r.request.url.split(origin+'/',1)[-1].split('?')[0]
  if path=='api/capabilities':r.fulfill(json={'voiceConfigured':ready,'voiceProvider':'cloudflare-whisper-v3-turbo','photoConfigured':ready,'textConfigured':ready});return
  if path=='api/transcribe':
   body=r.request.post_data_buffer;assert body[:4]==b'RIFF';assert struct.unpack_from('<I',body,24)[0]==16000
   calls.append(('voice',len(body),r.request.headers.get('x-eattrio-consent')));r.fulfill(json={'text':'I ate two eggs and one apple.'});return
  if path in ('api/analyze-text','api/analyze-photo'):
   body=json.loads(r.request.post_data);assert body['consent'] is True
   mode='text' if path.endswith('text') else 'photo'
   assert r.request.headers.get('x-eattrio-consent')==mode
   assert sorted(body)==(['consent','text'] if mode=='text' else ['consent','image','note'])
   calls.append((mode,body.get('text',body.get('note'))))
   if fail:r.fulfill(status=429,json={'error':'free capacity unavailable'});return
   r.fulfill(json=photo_result);return
  f=base/(path or 'index.html')
  if f.is_file():r.fulfill(status=200,path=str(f),content_type='text/javascript' if f.suffix in ('.js','.mjs') else 'text/css' if f.suffix=='.css' else 'text/html' if f.suffix=='.html' else None)
  else:r.fulfill(status=404,body='')
 page.route(origin+'/**',api);page.goto(origin+'/');page.locator('.page-home').wait_for()
 def capture(mode):
  page.locator('[data-mode="'+mode+'"]').click()
 def desc(text):
  page.locator('[data-draft-field="note"]').fill(text)
 def wait_review():
  page.locator('[data-draft-field="total.kcal"]').wait_for();assert page.locator('[data-draft-field="base.kcal"]').input_value()=='240'
  assert page.locator('[data-draft-field="provenance.kcal"]').input_value()=='estimate'
  assert 'AI estimate assumptions:' in page.locator('[data-draft-field="note"]').input_value()
 def discard():page.get_by_role('button',name='Discard draft',exact=True).click();page.locator('[data-confirm-ok]').click();page.locator('.page-home').wait_for()
 capture('text');desc('Я съел два яйца и яблоко')
 page.locator('[data-action="enable-analyze-text"]').click();wait_review()
 # Explicit confirmation only: go back, then read home before save.
 assert len(calls)==1 and calls[0]==('text','Я съел два яйца и яблоко')
 page.screenshot(path=str(out/'ai-text-review-390.png'),full_page=True)
 page.locator('[data-action="back-draft"]').first.click();page.locator('.page-home').wait_for()
 page.locator('.bottom-nav [data-view="history"]').click();page.locator('.page-history').wait_for();assert page.locator('.meal-card').count()==0
 page.locator('.bottom-nav [data-view="home"]').click();page.locator('[data-action="resume"]').click();wait_review()
 editable(page,'base.kcal').fill('235');page.get_by_role('button',name='Save meal').click();page.locator('.page-home').wait_for()
 page.locator('.bottom-nav [data-view="history"]').click();page.locator('.meal-card').wait_for();assert page.locator('.meal-card').count()==1
 assert '235' in page.locator('.meal-card').inner_text()
 page.locator('.bottom-nav [data-view="home"]').click();checks.append('RU text request; draft recovery; edited one explicit save')
 capture('text');desc('Two eggs and an apple');ready=False
 page.get_by_role('button',name='Estimate description').click();page.get_by_text('This AI feature is not configured',exact=False).wait_for();assert len(calls)==1
 ready=True;fail=True;page.get_by_role('button',name='Estimate description').click();page.get_by_text('The free AI provider is busy',exact=False).wait_for();assert len(calls)==2 and calls[-1]==('text','Two eggs and an apple')
 assert page.locator('[data-draft-field="note"]').input_value()=='Two eggs and an apple';fail=False;discard();checks.append('unconfigured and 429 preserve draft; no retry')
 capture('voice');page.get_by_role('button',name='Record audio').click();page.get_by_role('button',name='Stop recording').wait_for(timeout=15000);page.wait_for_timeout(1100);page.get_by_role('button',name='Stop recording').click();page.locator('[data-action="enable-voice-send"]').wait_for();assert len(calls)==2
 page.locator('[data-action="enable-voice-send"]').click();page.wait_for_function("document.querySelector('[data-draft-field=note]').value==='I ate two eggs and one apple.'");assert len(calls)==3;assert page.locator('[data-voice-transcript]').count()==0
 page.locator('[data-draft-field="note"]').fill('I ate two eggs and one apple.')
 page.get_by_role('button',name='Estimate description').click();wait_review();assert len(calls)==4 and calls[-1]==('text','I ate two eggs and one apple.')
 discard();checks.append('actual MediaRecorder→canonical WAV→mocked transcript→editable description→shared estimate')
 with page.expect_file_chooser(timeout=7000) as selected:page.locator('[data-dock-action="gallery"]').click()
 selected.value.set_files({'name':'synthetic.png','mimeType':'image/png','buffer':base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aQe0AAAAASUVORK5CYII=')})
 page.locator('[data-photo-preview] img').wait_for();desc('Two eggs and an apple')
 page.locator('[data-action="enable-analyze-photo"]').click();wait_review();assert len(calls)==5 and calls[-1]==('photo','Two eggs and an apple');discard()
 checks.append('real synthetic image picker/decode/re-encode to JPEG; mock estimate')
 assert not errors,errors
 result={'status':'PASS','real_provider_calls':0,'mock_gateway_attempts':len(calls),'checks':checks,'page_errors':errors}
 (out/'ai-flow-results.json').write_text(json.dumps(result,indent=2));print(json.dumps(result));b.close()
