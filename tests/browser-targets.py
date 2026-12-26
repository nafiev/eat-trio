"""Synthetic target settings/backup/browser integration, no provider or user data."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json,os,re
root=Path(__file__).resolve().parents[1];dist=root/'dist';origin='http://127.0.0.1:9840'
chrome=os.environ.get('CHROME_PATH',str(root.parent/'road-trip-v3/chrome-headless-shell-linux64/chrome-headless-shell'))
def route(r):
 path=r.request.url.split(origin+'/',1)[-1].split('?')[0];f=dist/(path or 'index.html')
 if f.is_file():r.fulfill(status=200,path=str(f),content_type='text/javascript' if f.suffix=='.js' else 'text/css' if f.suffix=='.css' else 'text/html' if f.suffix=='.html' else None)
 else:r.fulfill(status=404,body='')
def settings(page):page.locator('.bottom-nav [data-view="settings"]').click();page.locator('#targets-form').wait_for()
def save(page,kcal,protein,fiber):
 for key,v in [('kcal',kcal),('protein',protein),('fiber',fiber)]:page.locator(f'#targets-form [name="{key}"]').fill(str(v) if v is not None else '')
 page.locator('#targets-form button[type="submit"]').click();page.get_by_text('Personal targets saved.',exact=True).wait_for()
def backup(page,payload):
 page.locator('[data-action="nav"][data-view="backup"]').click();page.locator('#backup-file').set_input_files({'name':'synthetic-backup.json','mimeType':'application/json','buffer':payload});page.locator('.restore-preview').wait_for()
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=chrome,args=['--no-sandbox','--disable-dev-shm-usage'])
 ctx=b.new_context(viewport={'width':320,'height':844},service_workers='block',timezone_id='Asia/Bangkok',accept_downloads=True)
 page=ctx.new_page();page.route(origin+'/**',route);page.on('dialog',lambda d:d.accept());errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(origin+'/');page.locator('.page-home').wait_for();assert page.get_by_role('img',name=re.compile('No target set')).count()==2 and page.get_by_role('button',name=re.compile(r'^Calories, .*No target set')).count()==1
 settings(page);assert page.locator('#targets-form [name="kcal"]').input_value()=='';save(page,400,20,30)
 page.reload();settings(page);assert page.locator('#targets-form [name="kcal"]').input_value()=='400'
 page.locator('.bottom-nav [data-view="home"]').click();assert page.get_by_role('button',name='Calories, Intake unknown, Target 400 kcal, No meals logged').count()==1
 page.locator('[data-mode="text"]').click();page.locator('[data-draft-field="name"]').fill('Synthetic meal');page.get_by_role('button',name='Enter nutrition manually').click()
 for k,v in [('kcal',500),('protein',25),('fiber',8)]:page.locator(f'[data-draft-field="base.{k}"]').fill(str(v))
 page.get_by_role('button',name='Save meal once').click();page.locator('.page-home').wait_for();assert '125%' in page.locator('.target-kcal .vessel-copy-base').inner_text();assert '125%' in page.locator('.target-protein .vessel-copy-base').inner_text()
 assert 'Add expenditure' in page.locator('.energy-summary').inner_text()
 assert page.evaluate('document.documentElement.scrollWidth<=innerWidth');page.screenshot(path=str(root/'.qa'/'targets-home-320.png'))
 page.locator('#selected-date').fill('2024-02-29');page.get_by_role('button',name='Calories, Intake unknown, Target 400 kcal, No meals logged').wait_for()
 settings(page);page.set_viewport_size({'width':390,'height':844});page.screenshot(path=str(root/'.qa'/'targets-settings-390.png'),full_page=True)
 with page.expect_download() as info:page.locator('[data-action="export"]').click()
 payload=Path(info.value.path()).read_bytes();raw=json.loads(payload);assert raw['schemaVersion']==2 and raw['targets']=={'kcal':400,'protein':20,'fiber':30}
 # Clear and import v2; old v1 never overwrites existing values.
 page.locator('[data-action="clear-targets"]').click();page.get_by_text('Targets cleared.',exact=True).wait_for();assert page.locator('#targets-form [name="protein"]').input_value()==''
 backup(page,payload);page.locator('[data-action="restore"]').click();page.get_by_text('Backup imported without replacing existing records.',exact=True).wait_for()
 settings(page);assert page.locator('#targets-form [name="protein"]').input_value()=='20'
 old=dict(raw);old.pop('targets');old['schemaVersion']=1;backup(page,json.dumps(old).encode());page.locator('[data-action="restore"]').click();page.get_by_text('Backup imported without replacing existing records.',exact=True).wait_for()
 settings(page);assert page.locator('#targets-form [name="protein"]').input_value()=='20'
 save(page,410,20,30);backup(page,payload);assert page.locator('[data-action="restore"]').is_disabled()
 settings(page);assert page.locator('#targets-form [name="kcal"]').input_value()=='410'
 assert not errors,errors
 result={'status':'PASS','persistence':True,'v2Roundtrip':True,'v1PreservesTargets':True,'conflictBlocked':True,'todayVsHistorical':True,'noTargetBalanceConfusion':True,'pageErrors':errors}
 (root/'.qa'/'targets-results.json').write_text(json.dumps(result,indent=2));print(result);b.close()
