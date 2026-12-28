"""Offline synthetic Android-bundle Home and History interactions, no real device."""
import argparse,json
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
p=argparse.ArgumentParser();p.add_argument('--assets',type=Path,required=True);p.add_argument('--chrome',required=True);p.add_argument('--out',type=Path,required=True);args=p.parse_args()
base=args.assets.resolve();args.out.mkdir(parents=True,exist_ok=True)
origin='https://appassets.androidplatform.net'
mime={'.html':'text/html','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.ttf':'font/ttf','.webmanifest':'application/manifest+json'}
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=args.chrome,args=['--no-sandbox','--disable-dev-shm-usage'])
 reports=[]
 for width,height in [(320,700),(390,844)]:
  ctx=browser.new_context(viewport={'width':width,'height':height},is_mobile=True,has_touch=True,timezone_id='Asia/Bangkok',service_workers='block')
  page=ctx.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.set_default_timeout(10000)
  def route(r):
   u=r.request.url
   if r.request.method!='GET' or not u.startswith(origin+'/assets/'):return r.abort()
   f=(base/u.split('/assets/',1)[1]).resolve()
   if base not in f.parents or not f.is_file():return r.fulfill(status=404,body='')
   r.fulfill(status=200,content_type=mime.get(f.suffix,'text/plain'),body=f.read_bytes())
  ctx.route('**/*',route)
  page.goto(origin+'/assets/index.html',wait_until='domcontentloaded');expect(page.locator('.page-home')).to_be_visible()
  prev=page.evaluate("""async()=>{const {openStore}=await import('/assets/src/store.js'),{todayKey,dateShift}=await import('/assets/src/domain.js'),{makeDraft,applyDraftPatch,commitDraft,toggleFavorite}=await import('/assets/src/journal.js');const s=await openStore(),date=dateShift(todayKey(),-1),now=new Date().toISOString();try{await s.update(state=>{for(let i=0;i<15;i++){let id='fixture-'+i;state.drafts.push(makeDraft({id,date,time:'12:00',mode:'manual',now}));applyDraftPatch(state,id,1,{name:'Meal '+i,'nutrition.label':{grams:100,totals:{kcal:100+i,protein:5,fiber:2,fat:2,carbs:10}}},now);commitDraft(state,id,now);toggleFavorite(state,id,now);}state.drafts.push(makeDraft({id:'unfinished',date,time:'12:00',mode:'manual',now}));});return date;}finally{s.close()}}""")
  page.reload(wait_until='domcontentloaded');home=page.locator('.page-home');expect(home).to_be_visible()
  tracks=home.locator('.native-lane-track');expect(tracks).to_have_count(2)
  for track in tracks.all():
   assert track.evaluate('e=>e.scrollWidth>e.clientWidth');track.evaluate('e=>e.scrollLeft=150');assert track.evaluate('e=>e.scrollLeft>0')
  assert not page.evaluate('document.documentElement.scrollWidth>innerWidth')
  assert home.locator('.quick-plus').evaluate_all('bs=>bs.every(b=>{const r=b.getBoundingClientRect();return r.width>=44&&r.height>=44})')
  page.screenshot(path=str(args.out/f'home-{width}.png'))
  # Selected date survives category navigation and all 15 favorite/recent cards are available.
  home.locator('#selected-date').fill(prev);expect(home.locator('#selected-date')).to_have_value(prev)
  page.get_by_role('button',name='Open all favorites').tap();expect(page.locator('.page-favorites .quick-plus')).to_have_count(15)
  page.locator('.masthead .back').tap();expect(home.locator('#selected-date')).to_have_value(prev)
  page.get_by_role('button',name='Open all recent').tap();expect(page.locator('.page-recent .quick-plus')).to_have_count(15)
  page.locator('.page-recent .quick-plus').first.tap();expect(page.locator('.capture-title h1')).to_have_text('Review meal')
  stored=lambda:page.evaluate("""async()=>{const {openStore}=await import('/assets/src/store.js'),s=await openStore();try{const x=await s.read();return {meals:x.meals.length,drafts:x.drafts.length}}finally{s.close()}}""")
  assert stored()=={'meals':15,'drafts':2}
  page.locator('[data-action="save-meal"]').tap();expect(home).to_be_visible();assert stored()=={'meals':16,'drafts':1}
  page.locator('.bottom-nav [data-view="history"]').tap();history=page.locator('.page-history');expect(history).to_be_visible()
  expect(history.locator('.calendar-grid')).to_have_count(0);history.locator('#selected-date').fill(prev)
  expect(history.locator('.meal-card')).to_have_count(16);expect(history.locator('[data-native-card-fat]')).to_have_count(16);expect(history.locator('[data-native-card-carbs]')).to_have_count(16);expect(history.locator('[data-action="toggle-day"]')).to_be_visible()
  page.screenshot(path=str(args.out/f'history-{width}.png'))
  assert not errors,errors
  reports.append({'width':width,'horizontal_lanes':2,'favorite_cards':15,'recent_cards':15,'repeat_review_and_save':'PASS','date_picker_and_history':'PASS','errors':errors})
  ctx.close()
 browser.close()
 print(json.dumps(reports,indent=2))
