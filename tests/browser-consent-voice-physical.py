"""Actual Chromium mobile-width behavior; isolated synthetic data, mocked same-origin gateway.
Run after npm run build: python tests/browser-consent-voice-physical.py
No app/network mutations or real provider requests."""
import asyncio, base64, hashlib, json, os, shutil, struct
from pathlib import Path
from urllib.parse import urlsplit
from playwright.async_api import async_playwright, expect

ROOT=Path(__file__).resolve().parents[1]
DIST=ROOT/'dist'; QA=ROOT/'.qa'; QA.mkdir(exist_ok=True)
ORIGIN='http://127.0.0.1:9851'
CHROME=os.environ.get('CHROME_PATH') or shutil.which('chromium') or shutil.which('google-chrome')
FIXTURE_PNG=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aQe0AAAAASUVORK5CYII=')
RESULT={'name':'Synthetic fruit and eggs','kcal':240,'protein':13,'fiber':4,'portionLabel':'2 eggs; 1 apple','uncertainty':'Unknown apple size'}
RESET='2026-12-27T00:00:00.000Z'
TEXT='Synthetic text meal — two eggs and one apple'
PHOTO='Synthetic photo note — eggs on plate'
T1='Synthetic voice: two eggs'
T2='Synthetic voice: rice and apple'
T3='Synthetic voice: yogurt'
T4='Synthetic voice: tofu'
EDITED='My edited synthetic meal description'
CONSENTS=['photo','text','voice']

async def run(width,browser):
    calls=[]; errors=[]; external=[]; native_dialogs=[]; checks=[]
    state={'textMode':'busy','voiceQuota':'ready','voiceNext':0}
    text_started=asyncio.Event(); text_release=asyncio.Event()
    transcripts=[T1,T2,T3,T4]
    context=await browser.new_context(viewport={'width':width,'height':844},is_mobile=True,has_touch=True,device_scale_factor=1,permissions=['microphone'],service_workers='block')
    page=await context.new_page()
    page.set_default_timeout(12000)
    page.on('pageerror',lambda e:errors.append(str(e)))
    async def native(d):
        native_dialogs.append({'type':d.type,'message':d.message})
        await d.dismiss()
    page.on('dialog',native)
    await page.add_init_script("window.__nativeConfirmCalls=0; window.confirm=()=>{window.__nativeConfirmCalls++;return false;};")
    def quota_response():
        def q(kind):
            daily=state['voiceQuota'] if kind=='voice' else 'ready'
            return {'state':daily,'dailyRemaining':0 if daily=='daily-exhausted' else 5,'lifetimeRemaining':40,'resetAtUtc':RESET,**({'lifetimeSecondsRemaining':900} if kind=='voice' else {})}
        return {'voiceConfigured':True,'voiceProvider':'cloudflare-whisper-v3-turbo','photoConfigured':True,'textConfigured':True,'quota':{k:q(k) for k in CONSENTS}}
    async def route(r):
        url=r.request.url; u=urlsplit(url)
        if u.scheme in ('data','blob'):return await r.continue_()
        if f'{u.scheme}://{u.netloc}'!=ORIGIN:
            external.append(url);return await r.abort()
        path=u.path.lstrip('/')
        if path=='api/capabilities':
            assert r.request.method=='GET'
            calls.append(('GET','capabilities',None))
            return await r.fulfill(json=quota_response())
        if path.startswith('api/fallback-'):
            calls.append(('POST','unexpected-fallback',None))
            return await r.fulfill(status=503,json={'code':'AI_CONFIG_UNAVAILABLE'})
        if path=='api/transcribe':
            assert r.request.method=='POST'
            assert r.request.headers['x-eattrio-consent']=='voice'
            assert r.request.headers['x-eattrio-voice-provider']=='cloudflare-whisper-v3-turbo'
            raw=r.request.post_data_buffer; assert raw[:4]==b'RIFF' and raw[8:12]==b'WAVE'
            assert struct.unpack_from('<I',raw,24)[0]==16000 and struct.unpack_from('<H',raw,22)[0]==1
            assert 3244<=len(raw)<=1440044
            n=state['voiceNext'];state['voiceNext']+=1
            calls.append(('POST','voice',len(raw)))
            return await r.fulfill(json={'text':transcripts[n],'detection':{'language':'en','needsReview':True}})
        if path in ('api/analyze-text','api/analyze-photo'):
            assert r.request.method=='POST'
            mode='text' if path.endswith('text') else 'photo'; body=json.loads(r.request.post_data)
            assert body['consent'] is True and r.request.headers['x-eattrio-consent']==mode
            assert sorted(body)==(['consent','text'] if mode=='text' else ['consent','image','note'])
            if mode=='photo':
                assert body['image'].startswith('data:image/jpeg;base64,')
                raw=base64.b64decode(body['image'].split(',',1)[1],validate=True)
                assert raw[:2]==b'\xff\xd8' and raw[-2:]==b'\xff\xd9' and len(raw)<=1572864
            calls.append(('POST',mode,body.get('text',body.get('note'))))
            if mode=='text' and state['textMode']=='busy':
                return await r.fulfill(status=429,json={'code':'AI_PROVIDER_BUSY','error':'PRIVATE_MARKER must never be displayed'})
            if mode=='text' and state['textMode']=='hold':
                text_started.set(); await asyncio.wait_for(text_release.wait(),8)
            return await r.fulfill(json=RESULT)
        f=DIST/(path or 'index.html')
        if f.is_file():
            return await r.fulfill(status=200,path=str(f),content_type='text/javascript' if f.suffix in ('.js','.mjs') else 'text/css' if f.suffix=='.css' else 'text/html' if f.suffix=='.html' else None)
        return await r.fulfill(status=404,body='')
    await context.route('**/*',route)
    def action(name):return page.locator(f'[data-action="{name}"]')
    def post_count(kind=None):return sum(x[0]=='POST' and (kind is None or x[1]==kind) for x in calls)
    async def home():await expect(page.locator('.page-home')).to_be_visible()
    async def capture(mode):
        await page.locator(f'[data-dock-action="{mode}"]').click()
        await expect(page.locator('.capture-screen')).to_be_visible()
    async def desc(s):await page.locator('[data-draft-field="note"]').fill(s)
    async def note(s):await expect(page.locator('[data-draft-field="note"]')).to_have_value(s)
    async def keep():
        await action('back-draft').last.click()
        await home()
    async def resume(did):
        button=page.locator(f'[data-action="resume"][data-id="{did}"]')
        if not await button.is_visible():
            await page.locator('.saved-drafts details summary').click()
        await button.click()
        await expect(page.locator('.capture-screen')).to_be_visible()
    async def ready_review():
        await expect(page.locator('[data-draft-field="base.kcal"]')).to_have_value('240')
        await expect(page.locator('[data-draft-field="provenance.kcal"]')).to_have_value('estimate')
    async def permission_state():
        return await page.evaluate("()=>Object.fromEntries(['photo','text','voice'].map(k=>[k,localStorage.getItem('eattrio:ai-consent:'+k)!==null]))")
    async def geometry(label):
        overflow=await page.evaluate('()=>document.documentElement.scrollWidth-innerWidth')
        assert overflow<=1,(label,width,overflow);checks.append(label+' layout no overflow')
    async def record():
        before=post_count()
        await action('voice-record').click()
        await expect(action('voice-stop')).to_be_visible(timeout=15000)
        await page.wait_for_timeout(700)
        await action('voice-stop').click()
        await expect(page.locator('audio[aria-label="Play recorded audio locally"]')).to_be_visible()
        assert post_count()==before,'Recording itself uploaded data'
    async def voice_send(first=False):
        before=post_count('voice')
        await action('enable-voice-send' if first else 'voice-send').click()
        await expect(action('voice-record')).to_be_visible(timeout=15000)
        assert post_count('voice')==before+1
    async def close_confirmation(confirm):
        dialog=page.locator('.confirm-dialog')
        await expect(dialog).to_be_visible()
        await dialog.locator('[data-confirm-ok]' if confirm else '[data-confirm-cancel]').click()
        await expect(dialog).to_have_count(0)
    try:
        await page.goto(ORIGIN+'/'); await home()
        await geometry('Home')
        assert await permission_state()==dict.fromkeys(CONSENTS,False)
        await capture('text');await desc(TEXT)
        await expect(action('enable-analyze-text')).to_be_visible()
        await expect(page.locator('.capture-primary .capture-scope')).to_contain_text('this description')
        assert await permission_state()==dict.fromkeys(CONSENTS,False) and post_count()==0
        await geometry('First-use text capture')
        await action('enable-analyze-text').click()
        await expect(page.locator('[data-photo-ai-status]')).to_contain_text('provider is busy')
        assert 'PRIVATE_MARKER' not in await page.locator('body').inner_text()
        assert [c for c in calls if c[0]=='POST']==[('POST','text',TEXT)]
        assert [c[:2] for c in calls]==[('GET','capabilities'),('POST','text'),('GET','capabilities')]
        await expect(action('enable-groq-analyze-text')).to_have_count(0)
        await expect(action('groq-analyze-text')).to_have_count(0)
        await note(TEXT); assert (await permission_state())=={'photo':False,'text':True,'voice':False}
        await keep();text_id=await action('resume').get_attribute('data-id')
        assert await page.evaluate('window.__nativeConfirmCalls')==0
        await page.reload();await home();await resume(text_id);await note(TEXT)
        await expect(action('analyze-text')).to_be_visible();await expect(action('enable-analyze-text')).to_have_count(0)
        assert post_count()==1
        state['textMode']='hold';await action('analyze-text').click()
        await asyncio.wait_for(text_started.wait(),7)
        # Simulate transient background visibility while actual fetch awaits response.
        await page.evaluate("""()=>{Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'hidden'});document.dispatchEvent(new Event('visibilitychange'));}""")
        await page.wait_for_timeout(100)
        await page.evaluate("""()=>{Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'visible'});document.dispatchEvent(new Event('visibilitychange'));delete document.visibilityState;}""")
        text_release.set();await ready_review();assert post_count('text')==2
        checks.append('Text: first-use scoped opt-in; actionable provider 429; preserved draft; same permission after reload; one held request survived hidden/visible event')
        await keep()

        # Independent photo scope; own first-use opt-in is still required.
        async with page.expect_file_chooser() as fc:
            await page.locator('[data-dock-action="gallery"]').click()
        await (await fc.value).set_files({'name':'synthetic.png','mimeType':'image/png','buffer':FIXTURE_PNG})
        await expect(page.locator('[data-photo-preview] img')).to_be_visible()
        await desc(PHOTO);await expect(action('enable-analyze-photo')).to_be_visible()
        await expect(page.locator('.capture-primary .capture-scope')).to_contain_text('this photo + note')
        assert post_count('photo')==0 and not (await permission_state())['photo']
        await geometry('First-use photo capture')
        await action('enable-analyze-photo').click();await ready_review()
        assert post_count('photo')==1 and calls[-1]==('POST','photo',PHOTO)
        assert (await permission_state())=={'photo':True,'text':True,'voice':False}
        await keep();photo_id=next(x for x in await action('resume').evaluate_all('(xs)=>xs.map(x=>x.dataset.id)') if x!=text_id)
        checks.append('Photo: direct native gallery picker, actual pixel decode/reencode; separate consent scope; one JPEG+note-only mocked call; editable draft')

        # Actual Chromium MediaRecorder, only selected WAV sent after explicit consent.
        await capture('voice');await record();await expect(action('enable-voice-send')).to_be_visible()
        await expect(page.locator('.capture-primary .capture-scope').first).to_contain_text('this recording')
        assert post_count('voice')==0
        await geometry('First-use voice capture')
        await voice_send(True);await note(T1)
        await expect(action('voice-use')).to_have_count(0);await expect(action('voice-replace')).to_have_count(0)
        assert (await permission_state())==dict.fromkeys(CONSENTS,True)
        await expect(page.locator('audio')).to_be_visible()
        await record();await voice_send();await note(T2)
        assert post_count('voice')==2 and T1 not in await page.locator('[data-draft-field="note"]').input_value()
        await expect(action('voice-use')).to_have_count(0)
        checks.append('Voice: actual MediaRecorder→canonical WAV; scoped opt-in; direct editable note exactly once, no Use tap; re-record replaces unchanged automatic transcript')
        await desc(EDITED);await record();await voice_send();await note(EDITED)
        await expect(page.locator('[data-voice-transcript]')).to_have_value(T3)
        await expect(action('voice-use')).to_be_visible();await expect(action('voice-replace')).to_be_visible()
        await action('voice-use').click();await note(EDITED+'\n'+T3)
        assert post_count('voice')==3
        await desc(EDITED+' edited again');await record();await voice_send();await note(EDITED+' edited again')
        await expect(page.locator('[data-voice-transcript]')).to_have_value(T4)
        await action('voice-replace').click();await note(T4)
        assert post_count('voice')==4
        checks.append('Voice manually edited description preserved; explicit Add and Replace paths each applied one new transcript without duplicate')

        await record();state['voiceQuota']='daily-exhausted';before=post_count('voice')
        await action('voice-send').click()
        await expect(page.locator('[data-voice-status]')).to_contain_text('00:00 UTC')
        assert post_count('voice')==before
        await expect(page.locator('audio')).to_be_visible();await note(T4)
        await action('to-review').click()
        await expect(page.locator('[data-draft-field="total.kcal"]')).to_be_visible()
        await note(T4);await keep()
        ids=await action('resume').evaluate_all('(xs)=>xs.map(x=>x.dataset.id)')
        voice_id=next(x for x in ids if x not in (text_id,photo_id))
        assert len(ids)==3 and len(set(ids))==3
        checks.append('Voice quota preflight: no audio POST; UTC reset shown; playback/local recording and manual review retained')

        # Verify all three consent grants survive reload through actual Settings UI, revoke only text.
        assert await page.evaluate('window.__nativeConfirmCalls')==0
        await page.reload();await home()
        assert (await permission_state())==dict.fromkeys(CONSENTS,True)
        await page.locator('.bottom-nav [data-view="settings"]').click()
        await expect(page.locator('.page-settings')).to_be_visible()
        await page.locator('.settings-menu [data-view="ai-settings"]').click();await expect(page.locator('.page-ai-settings')).to_be_visible()
        for k in CONSENTS:await expect(page.locator(f'[data-action="revoke-ai-consent"][data-kind="{k}"]')).to_be_visible()
        await page.locator('[data-action="revoke-ai-consent"][data-kind="text"]').click()
        assert (await permission_state())=={'photo':True,'text':False,'voice':True}
        await page.locator('.bottom-nav [data-view="home"]').click();await home()
        await capture('text');await desc('Synthetic revocation check')
        await expect(action('enable-analyze-text')).to_be_visible()
        assert post_count()==7
        await action('discard-draft').click();await close_confirmation(False)
        await note('Synthetic revocation check');await expect(page.locator('.capture-screen')).to_be_visible()
        await action('discard-draft').click();await close_confirmation(True);await home()
        assert set(await action('resume').evaluate_all('(xs)=>xs.map(x=>x.dataset.id)'))==set(ids)
        checks.append('Settings: independent persisted local grants; text revoked, no upload without new enable; custom discard Cancel keeps draft; Confirm removes only selected draft')

        # Each draft remains separately resumable, including photos/voice and historical local content.
        for did,expected in [(text_id,TEXT),(photo_id,PHOTO),(voice_id,T4)]:
            await resume(did);val=await page.locator('[data-draft-field="note"]').input_value();assert expected in val,(did,expected,val)
            await keep()
        assert len(await action('resume').evaluate_all('(xs)=>xs.map(x=>x.dataset.id)'))==3
        await page.locator('.bottom-nav [data-view="history"]').click()
        await expect(page.locator('.page-history')).to_be_visible();assert await page.locator('.meal-card').count()==0
        checks.append('Three independent persisted unfinished drafts individually resumed; zero logged meals/metric changes')
        assert not errors,errors;assert not external,external;assert not native_dialogs,native_dialogs
        assert await page.evaluate('window.__nativeConfirmCalls')==0
        checks.append('No native confirmation popup, page error, off-origin request or actual provider')
        await page.screenshot(path=str(QA/f'consent-voice-history-{width}.png'),full_page=False)
        return {'status':'PASS','viewport':width,'checks':checks,'mockPosts':post_count(),'mockGets':len(calls)-post_count(),'calls':calls,'errors':errors,'external':external,'nativeDialogs':native_dialogs}
    except BaseException:
        await page.screenshot(path=str(QA/f'consent-voice-failure-{width}.png'),full_page=True)
        (QA/f'consent-voice-failure-{width}.json').write_text(json.dumps({'checks':checks,'calls':calls,'errors':errors,'external':external,'nativeDialogs':native_dialogs},ensure_ascii=False,indent=2))
        raise
    finally:
        text_release.set()
        await context.close()

async def main():
    async with async_playwright() as p:
        browser=await p.chromium.launch(executable_path=CHROME,args=['--no-sandbox','--disable-dev-shm-usage','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
        try:
            results=[await run(width,browser) for width in (320,390)]
        finally:
            await browser.close()
    sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
    result={'status':'PASS','actualProviderCalls':0,'browser':'Chromium actual synthetic mobile emulation','sourceSha256':{str(p.relative_to(ROOT)):sha(p) for p in sorted((ROOT/'src').glob('*.js'))},'styleSha256':sha(ROOT/'style.css'),'serviceWorkerSha256':sha(DIST/'sw.js'),'results':results}
    (QA/'consent-voice-physical-results.json').write_text(json.dumps(result,ensure_ascii=False,indent=2))
    print(json.dumps({'status':'PASS','widths':[r['viewport'] for r in results],'checks':[len(r['checks']) for r in results],'mockPosts':[r['mockPosts'] for r in results],'mockGets':[r['mockGets'] for r in results],'actualProviderCalls':0},ensure_ascii=False))

if __name__=='__main__':asyncio.run(main())
