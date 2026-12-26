"""Synthetic local Chromium; all network intercepted. No real providers or app data."""
import argparse, asyncio, os, json
from pathlib import Path
from urllib.parse import urlsplit
from playwright.async_api import async_playwright, expect
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--root',type=Path,default=Path(__file__).resolve().parents[1],help='project directory with built dist')
parser.add_argument('--chrome',default=os.environ.get('CHROME_PATH'),help='optional Chromium executable; otherwise use Playwright Chromium')
parser.add_argument('--expect-red',action='store_true',help='demonstrate original race on intentionally old build; never used for acceptance')
args=parser.parse_args()
ROOT=args.root
O='http://127.0.0.1:9851'
FIXED=not args.expect_red
CHROME_PATH=args.chrome
async def run(b,kind):
    gate=asyncio.Event();started=asyncio.Event();calls=[];hold=False
    c=await b.new_context(permissions=['microphone'],service_workers='block')
    async def route(r):
        u=urlsplit(r.request.url);path=u.path.lstrip('/')
        if f'{u.scheme}://{u.netloc}'!=O:return await r.abort()
        if path=='api/capabilities':
            if kind=='revoke' and hold:
                started.set();await asyncio.wait_for(gate.wait(),8)
            try: return await r.fulfill(json={'textConfigured':True,'voiceConfigured':True,'voiceProvider':'cloudflare-whisper-v3-turbo'})
            except Exception: return # expected client abort
        if path=='api/analyze-text':
            calls.append(json.loads(r.request.post_data)['text'])
            return await r.fulfill(status=429,json={'code':'AI_PROVIDER_BUSY'})
        if path=='api/transcribe':
            started.set();await asyncio.wait_for(gate.wait(),8);return await r.fulfill(json={'text':'Synthetic eggs and rice'})
        f=ROOT/'dist'/(path or 'index.html')
        if f.is_file():return await r.fulfill(path=str(f),content_type='text/javascript' if f.suffix=='.js' else 'text/css' if f.suffix=='.css' else 'text/html' if f.suffix=='.html' else None)
        return await r.fulfill(status=404,body='')
    await c.route('**/*',route)
    p=await c.new_page();await p.goto(O)
    a=lambda x:p.locator('[data-action="'+x+'"]')
    if kind=='revoke':
        await p.locator('[data-dock-action="text"]').click()
        await p.locator('[data-draft-field="note"]').fill('Synthetic pending data')
        await a('enable-analyze-text').click();await expect(p.locator('[data-photo-ai-status]')).to_contain_text('provider is busy')
        q=await c.new_page();await q.goto(O)
        hold=True;await a('analyze-text').click()
        await asyncio.wait_for(started.wait(),8)
        await q.evaluate("localStorage.removeItem('eattrio:ai-consent:text')")
        await p.wait_for_timeout(200)
        assert not await p.evaluate("localStorage.getItem('eattrio:ai-consent:text')")
        before=len(calls);gate.set();await p.wait_for_timeout(1000)
        print('Revocation before capabilities response: POST count before/after',before,len(calls))
        assert len(calls)==before+(not FIXED)
    else:
        await p.locator('[data-dock-action="voice"]').click()
        await a('voice-record').click();await expect(a('voice-stop')).to_be_visible();await p.wait_for_timeout(700);await a('voice-stop').click()
        await expect(a('enable-voice-send')).to_be_visible();await a('enable-voice-send').click();await asyncio.wait_for(started.wait(),8)
        await a('discard-draft').click();await expect(p.locator('.confirm-dialog')).to_be_visible()
        gate.set()
        if FIXED: await expect(a('voice-use')).to_be_visible()
        else: await expect(p.locator('[data-voice-status]')).to_contain_text('Transcript added')
        await p.locator('[data-confirm-cancel]').click();await expect(p.locator('.confirm-dialog')).to_have_count(0)
        print('Discard cancel during transcribe result: description',repr(await p.locator('[data-draft-field="note"]').input_value()),'recovery button count',await a('voice-use').count())
        assert await p.locator('[data-draft-field="note"]').input_value()==''
        if FIXED:
            await a('voice-use').click()
            await expect(p.locator('[data-draft-field="note"]')).to_have_value('Synthetic eggs and rice')
        else: assert await a('voice-use').count()==0
    await c.close()

async def main():
    async with async_playwright() as pw:
        b=await pw.chromium.launch(executable_path=CHROME_PATH,args=['--no-sandbox','--disable-dev-shm-usage','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
        await run(b,'revoke');await run(b,'voice');await b.close()
asyncio.run(main())
