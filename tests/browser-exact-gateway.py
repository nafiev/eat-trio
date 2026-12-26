"""Actual Chromium -> exact gateway + real SQLite SQL + fully mocked AI providers.
Run after npm run build. Node >=24 and Playwright. No real network/credentials."""
import argparse,json,os,subprocess,time,urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--chrome',default=os.environ.get('CHROME_PATH'))
p.add_argument('--port',type=int,default=9873)
args=p.parse_args()
def run(browser,mode,port):
    origin=f'http://127.0.0.1:{port}'
    server=subprocess.Popen(['node',str(ROOT/'tests/browser-exact-gateway-server.mjs'),mode,str(port)],cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
    def evidence():
        with urllib.request.urlopen(origin+'/__evidence',timeout=2) as r:return json.load(r)
    def advance(ms):
        with urllib.request.urlopen(urllib.request.Request(origin+'/__advance?ms='+str(ms),method='POST'),timeout=2) as r:assert r.status==204
    try:
        for _ in range(80):
            try:evidence();break
            except OSError:time.sleep(.1)
        else:raise RuntimeError('Local fixture did not start')
        ctx=browser.new_context(viewport={'width':390,'height':844},permissions=['microphone'],service_workers='block')
        bad=[]
        def route(r):
            if r.request.url.startswith(origin+'/'):r.continue_()
            else:bad.append('off-origin');r.abort()
        ctx.route('**/*',route)
        page=ctx.new_page();page.on('pageerror',lambda e:bad.append('pageerror'))
        page.goto(origin);a=lambda k:page.locator('[data-action="'+k+'"]')
        page.locator('[data-dock-action="text"]').click();page.locator('[data-draft-field="note"]').fill('Synthetic two eggs')
        a('enable-analyze-text').click();expect(page.locator('[data-photo-ai-status]')).to_contain_text('No values changed')
        E=evidence();assert E['primary']==['text'] and E['groq']==[] and E['aggregate']['text']['lifetime_calls']==(30 if mode=='cap' else 1) and E['groqLedger']['lifetime_calls']==0
        if mode!='enabled':
            expect(page.locator('[data-action*="groq-analyze"]')).to_have_count(0)
            assert len(E['clientPosts'])==1 and not E['errors'] and not bad
            print(mode,'PASS',json.dumps(E,sort_keys=True))
            ctx.close();return
        expect(a('enable-groq-analyze-text')).to_be_visible();assert len(E['clientPosts'])==1
        a('enable-groq-analyze-text').click();expect(page.locator('[data-draft-field="total.kcal"]')).to_have_value('150')
        E=evidence();assert E['groq']==['text'] and E['aggregate']['text']['lifetime_calls']==2 and E['groqLedger']['lifetime_calls']==1
        assert E['clientPosts'][-1]==dict(path='/api/fallback-analyze-text',consent='groq-text',model='openai/gpt-oss-120b')
        first_ms=E['groqLedger']['last_ms']
        page.locator('[data-draft-field="total.kcal"]').fill('140')
        a('save-meal').click();expect(page.locator('.page-home')).to_be_visible()
        meals=page.evaluate("async()=>{const b=await (await (await import('/src/store.js')).openStore()).readBundle();return b.state.meals.map(m=>[m.base.kcal,m.provenance.kcal])}")
        assert meals==[[140,'edited']]
        # Actual MediaRecorder produces bounded canonical WAV. Same gateway
        # ledger must refuse a cross-model Groq attempt until >=65 seconds.
        page.locator('[data-dock-action="voice"]').click();a('voice-record').click();expect(a('voice-stop')).to_be_visible();page.wait_for_timeout(700);a('voice-stop').click()
        a('enable-voice-send').click();expect(a('enable-groq-voice-send')).to_be_visible();expect(page.locator('audio')).to_be_visible()
        advance(64999)
        a('enable-groq-voice-send').click();expect(page.locator('[data-voice-status]')).to_contain_text('provider is busy')
        E=evidence();assert E['groq']==['text'] and E['groqLedger']['lifetime_calls']==1 and E['aggregate']['voice']['lifetime_calls']==1
        # Exactly one denied alternate POST reached gateway, not Groq. Same
        # recording remains available; 1ms further = exact 65s. Explicitly
        # retry primary then choose already-consented Groq, never auto resend.
        expect(a('voice-send')).to_be_visible();expect(page.locator('audio')).to_be_visible()
        advance(1);a('voice-send').click();expect(a('groq-voice-send')).to_be_visible()
        a('groq-voice-send').click();expect(page.locator('[data-draft-field="note"]')).to_have_value('Synthetic eggs')
        expect(page.locator('[data-action="voice-use"]')).to_have_count(0)
        E=evidence();assert E['primary']==['text','voice','voice'] and E['groq']==['text','voice'] and E['groqLedger']['lifetime_calls']==2
        assert E['groqLedger']['last_ms']-first_ms==65000 and E['aggregate']['voice']['lifetime_calls']==3
        assert E['groqLedger']['day_audio_seconds']==10
        assert E['clientPosts'][-1]==dict(path='/api/fallback-transcribe',consent='groq-voice',model='whisper-large-v3')
        assert not E['errors'] and not bad
        print(mode,'PASS',json.dumps(E,sort_keys=True))
        ctx.close()
    finally:
        server.terminate()
        try:server.wait(timeout=5)
        except subprocess.TimeoutExpired:server.kill();server.wait()
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=args.chrome,args=['--no-sandbox','--disable-dev-shm-usage','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
    for i,mode in enumerate(('disabled','cap','enabled')):run(browser,mode,args.port+i)
    browser.close()
print('PASS: actual browser, exact gateway, real SQLite ledger, mocked CF/Groq, zero external provider calls')
