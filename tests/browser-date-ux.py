from browser_ui_helpers import editable,open_settings
"""Actual selected civil-day flow, no external services or data."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json,os
root=Path(__file__).resolve().parents[1];dist=root/'dist';origin='http://127.0.0.1:9839'
chrome=os.environ.get('CHROME_PATH',str(root.parent/'road-trip-v3/chrome-headless-shell-linux64/chrome-headless-shell'))
report=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=chrome,args=['--no-sandbox','--disable-dev-shm-usage'])
 for width in (320,390):
  ctx=b.new_context(viewport={'width':width,'height':844},timezone_id='Asia/Bangkok',service_workers='block')
  page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
  def route(r):
   path=r.request.url.split(origin+'/',1)[-1].split('?')[0];f=dist/(path or 'index.html')
   if f.is_file():r.fulfill(status=200,path=str(f),content_type='text/javascript' if f.suffix=='.js' else 'text/css' if f.suffix=='.css' else 'text/html' if f.suffix=='.html' else None)
   else:r.fulfill(status=404,body='')
  page.route(origin+'/**',route);page.goto(origin+'/');page.locator('.page-home').wait_for()
  today=page.locator('#selected-date').input_value()
  assert page.get_by_role('button',name='Next day').is_disabled()
  assert page.get_by_role('button',name='Go to today',exact=True).is_disabled()
  page.get_by_role('button',name='Previous day').click();assert page.locator('#selected-date').input_value()!=today
  page.get_by_role('button',name='Next day').click();assert page.locator('#selected-date').input_value()==today
  page.locator('#selected-date').fill('2024-02-28');page.get_by_role('button',name='Next day').click()
  assert page.locator('#selected-date').input_value()=='2024-02-29'
  assert page.locator('.home-date-picker time').inner_text()=='29-02-2024'
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  datebox=page.locator('.home-date-picker').bounding_box();tbox=page.locator('.home-date-picker time').bounding_box();assert tbox['width']<=datebox['width'];assert page.locator('.home-dayline').count()==0
  page.locator('[data-mode="text"]').click();editable(page,'name').fill('Historical meal')
  page.get_by_role('button',name='Enter manually').click();assert page.locator('[data-draft-field="date"]').input_value()=='2024-02-29'
  for k,value in [('kcal',500),('protein',30),('fiber',10)]:editable(page,'base.'+k).fill(str(value))
  page.get_by_role('button',name='Save meal').click();page.locator('.page-home').wait_for();assert page.locator('#selected-date').input_value()=='2024-02-29'
  page.locator('.energy-summary').click();assert page.locator('.masthead-date').inner_text()=='29-02-2024';page.locator('[name="kcal"]').fill('600');page.locator('#expenditure-form button[type="submit"]').click();page.locator('.page-home').wait_for()
  page.locator('.bottom-nav [data-view="history"]').click();page.locator('.meal-card').wait_for();assert '500' in page.locator('.history-subtotal').inner_text()
  page.locator('[data-action="toggle-day"]').click();page.locator('[data-confirm-ok]').click();page.get_by_text('Day complete',exact=True).wait_for()
  page.locator('.bottom-nav [data-view="settings"]').click();assert page.locator('.masthead-date').inner_text()=='29-02-2024'
  page.locator('.bottom-nav [data-view="history"]').click();assert page.locator('#selected-date').input_value()=='2024-02-29'
  page.locator('.meal-card [data-action="edit-meal"]').click();assert page.locator('[data-draft-field="date"]').input_value()=='2024-02-29';editable(page,'base.kcal').fill('550');page.get_by_role('button',name='Save changes').click();page.locator('.page-home').wait_for();assert '550' in page.locator('.target-kcal .vessel-copy-base').inner_text();page.locator('.target-kcal').click();assert '600 kcal' in page.locator('dialog.energy-dialog').inner_text();page.get_by_role('button',name='Close energy details').click()
  page.screenshot(path=str(root/'.qa'/f'date-home-{width}.png'))
  page.locator('.bottom-nav [data-view="history"]').click();page.locator('.meal-card [data-action="delete-meal"]').click();page.locator('[data-confirm-ok]').click();page.get_by_text('No meals logged for',exact=False).wait_for();assert page.locator('#selected-date').input_value()=='2024-02-29'
  page.locator('.bottom-nav [data-view="home"]').click();assert page.locator('#selected-date').input_value()==today
  assert 'Add expenditure' in page.locator('.energy-summary').inner_text();page.locator('.target-kcal').click();assert '600 kcal' not in page.locator('dialog.energy-dialog').inner_text();page.get_by_role('button',name='Close energy details').click()
  data=page.evaluate("async()=>{const m=await import('/src/store.js'),s=await m.openStore();const data=await s.read();s.close();return data;}")
  assert len(data['meals'])==0 and len(data['expenditures'])==1 and data['expenditures'][0]['date']=='2024-02-29'
  assert not errors,errors
  report.append({'width':width,'selectedDate':'2024-02-29','historicalExpenditure':600,'todayUnmodified':True,'result':'PASS'})
  ctx.close()
 b.close()
(root/'.qa'/'date-ux-results.json').write_text(json.dumps(report,indent=2))
print('Date UX actual browser PASS',report)
