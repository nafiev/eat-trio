"""Actual isolated Chromium; all network intercepted. Synthetic content only, no provider calls."""
import argparse, asyncio, json, os, struct, base64
from pathlib import Path
from urllib.parse import urlsplit
from playwright.async_api import async_playwright,expect
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--chrome',default=os.environ.get('CHROME_PATH'))
args=parser.parse_args()
ROOT=Path(__file__).resolve().parents[1]/'dist'
ORIGIN='http://127.0.0.1:9867'
QUOTA=dict(state='ready',dailyRemaining=4,lifetimeRemaining=10,resetAtUtc='2026-12-28T00:00:00.000Z',lifetimeSecondsRemaining=100)
MODELS={'text':'openai/gpt-oss-120b','voice':'whisper-large-v3','photo':'qwen/qwen3.8-27b'}
ESTIMATE={'name':'Synthetic meal','kcal':150,'protein':10,'fiber':3,'portionLabel':'One serving','uncertainty':'Portion estimated'}
async def run(browser,case):
    gate=asyncio.Event();started=asyncio.Event();posts=[];errors=[];offorigin=[]
    key_enabled=case!='disabled';hold=False;error_code='AI_QUOTA_DAILY' if case=='cap' else None if case=='untyped' else 'AI_PROVIDER_BUSY'
    pctx=await browser.new_context(permissions=['microphone'],viewport={'width':390,'height':844},service_workers='block')
    async def route(r):
        u=urlsplit(r.request.url)
        if f'{u.scheme}://{u.netloc}'!=ORIGIN:
            offorigin.append(u.netloc);return await r.abort()
        path=u.path.lstrip('/')
        if path=='api/capabilities':
            if hold:
                started.set();await asyncio.wait_for(gate.wait(),8)
            q={k:dict(QUOTA) for k in MODELS}
            if case=='cap' and posts:q['text'].update(state='daily-exhausted',dailyRemaining=0)
            payload={'voiceConfigured':True,'voiceProvider':'cloudflare-whisper-v3-turbo','textConfigured':True,'photoConfigured':True,'quota':q,'fallback':{k:{'configured':key_enabled,'model':v if key_enabled else None,**({'preview':True} if k=='photo' else {})} for k,v in MODELS.items()}}
            try: await r.fulfill(json=payload)
            except Exception: pass # cancellation after cross-tab revocation is expected
            return
        if path in ('api/analyze-text','api/analyze-photo','api/transcribe'):
            posts.append(path)
            return await r.fulfill(json={'code':error_code} if error_code else {},status=429)
        if path in ('api/fallback-analyze-text','api/fallback-analyze-photo','api/fallback-transcribe'):
            kind='voice' if path.endswith('transcribe') else path.rsplit('-',1)[-1]
            assert r.request.headers['x-eattrio-consent']=='groq-'+kind
            assert r.request.headers['x-eattrio-fallback-model']==MODELS[kind]
            posts.append(path)
            if kind=='voice':
                data=r.request.post_data_buffer;assert data[:4]==b'RIFF' and struct.unpack_from('<I',data,24)[0]==16000
                return await r.fulfill(json={'text':'Synthetic eggs'})
            body=json.loads(r.request.post_data)
            assert sorted(body)==(['consent','text'] if kind=='text' else ['consent','image','note'])
            return await r.fulfill(json=ESTIMATE)
        f=ROOT/(path or 'index.html')
        if f.is_file():return await r.fulfill(path=str(f),content_type='text/javascript' if f.suffix=='.js' else 'text/css' if f.suffix=='.css' else 'text/html' if f.suffix=='.html' else None)
        return await r.fulfill(status=404,body='')
    await pctx.route('**/*',route)
    p=await pctx.new_page();p.on('pageerror',lambda e:errors.append(str(e)));await p.goto(ORIGIN)
    a=lambda x:p.locator('[data-action="'+x+'"]')
    if case=='voice':
        await p.locator('[data-dock-action="voice"]').click()
        await a('voice-record').click();await expect(a('voice-stop')).to_be_visible();await p.wait_for_timeout(700);await a('voice-stop').click()
        await a('enable-voice-send').click();await expect(a('enable-groq-voice-send')).to_be_visible()
        assert posts==['api/transcribe'];await expect(p.locator('audio')).to_be_visible()
        await a('enable-groq-voice-send').click();await expect(p.locator('[data-draft-field="note"]')).to_have_value('Synthetic eggs')
        assert posts==['api/transcribe','api/fallback-transcribe'];await expect(a('voice-use')).to_have_count(0)
    elif case=='photo':
        async with p.expect_file_chooser() as chooser: await p.locator('[data-dock-action="gallery"]').click()
        await (await chooser.value).set_files({'name':'synthetic.png','mimeType':'image/png','buffer':base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aQe0AAAAASUVORK5CYII=')})
        await expect(p.locator('[data-photo-preview] img')).to_be_visible()
        await a('enable-analyze-photo').click();await expect(a('enable-groq-analyze-photo')).to_be_visible()
        assert posts==['api/analyze-photo'];assert 'preview' in await p.locator('.capture-scope').inner_text()
        await a('enable-groq-analyze-photo').click();await expect(p.locator('[data-draft-field="total.kcal"]')).to_have_value('150')
        assert posts==['api/analyze-photo','api/fallback-analyze-photo']
    else:
        await p.locator('[data-dock-action="text"]').click();await p.locator('[data-draft-field="note"]').fill('Synthetic two eggs')
        await a('enable-analyze-text').click()
        await expect(p.locator('[data-photo-ai-status]')).to_contain_text('No values changed')
        assert posts==['api/analyze-text']
        if case in ('disabled','cap','untyped'):
            await expect(p.locator('[data-action*="groq-analyze"]')).to_have_count(0)
        else:
            await expect(a('enable-groq-analyze-text')).to_be_visible()
            if case=='revoke':
                q=await pctx.new_page();await q.goto(ORIGIN);hold=True
                await a('enable-groq-analyze-text').click();await asyncio.wait_for(started.wait(),8)
                await q.evaluate("localStorage.removeItem('eattrio:ai-consent:groq-text')")
                await p.wait_for_timeout(150);gate.set()
                await expect(p.locator('[data-photo-ai-status]')).to_contain_text('permission is missing')
                assert posts==['api/analyze-text'];await expect(p.locator('[data-draft-field="note"]')).to_have_value('Synthetic two eggs')
            else:
                await a('enable-groq-analyze-text').click();await expect(p.locator('[data-draft-field="total.kcal"]')).to_have_value('150')
                await expect(p.locator('[data-draft-field="note"]')).to_contain_text('Groq AI estimate')
                assert posts==['api/analyze-text','api/fallback-analyze-text']
                await a('save-meal').click();await expect(p.locator('.page-home')).to_be_visible()
                items=await p.evaluate("async()=>{const b=await (await (await import('/src/store.js')).openStore()).readBundle();return b.state.meals.length}")
                assert items==1
                # A second explicit attempt with previously granted Groq text permission.
                await p.locator('[data-dock-action="text"]').click();await p.locator('[data-draft-field="note"]').fill('Synthetic rice')
                await a('analyze-text').click();await expect(a('groq-analyze-text')).to_be_visible()
                assert posts[-1]=='api/analyze-text'
    assert not errors and not offorigin,(errors,offorigin)
    print(case,'PASS',posts)
    await pctx.close()
async def main():
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path=args.chrome,args=['--no-sandbox','--disable-dev-shm-usage','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
        for case in ('disabled','cap','untyped','revoke','text','voice','photo'):await run(b,case)
        await b.close()
asyncio.run(main())
