"""Offline browser QA for the owner-approved A2.2 vessels. No user/profile data."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image
from io import BytesIO
import json, os, re, math
root=Path(__file__).resolve().parents[1];dist=root/'dist';out=root/'.qa'/'lemon';out.mkdir(exist_ok=True,parents=True)
origin='http://127.0.0.1:9845'
chrome=os.environ.get('CHROME_PATH',str(root.parent/'road-trip-v3/chrome-headless-shell-linux64/chrome-headless-shell'))
csp="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; media-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'"
def route(r):
 url=r.request.url
 if not url.startswith(origin+'/'):r.abort();return
 path=url[len(origin)+1:].split('?')[0]
 if path=='proof.html':
  r.fulfill(status=200,body='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><main id="app"></main></html>',content_type='text/html',headers={'Content-Security-Policy':csp});return
 f=dist/(path or 'index.html')
 if f.is_file():r.fulfill(status=200,path=str(f),content_type='text/javascript' if f.suffix=='.js' else 'text/css' if f.suffix=='.css' else None,headers={'Content-Security-Policy':csp})
 else:r.fulfill(status=404,body='')
render="""async ({values,goals,partial=false,empty=false,complete=false,demo=false})=>{
 const {renderScreen}=await import('/src/screens.js'),{todayKey}=await import('/src/domain.js');
 const date=todayKey(),stamp='2026-12-26T08:15:00.000Z';
 const row=(id,[kcal,protein,fiber])=>({id,date,time:'12:30',name:'Demo rice bowl',note:'Synthetic fixture',mode:'manual',assetId:null,portion:{amount:1,unit:'serving',baseAmount:1},base:{kcal,protein,fiber},provenance:{kcal:kcal===null?'unknown':'manual',protein:protein===null?'unknown':'manual',fiber:fiber===null?'unknown':'manual'},revision:1,createdAt:stamp,updatedAt:stamp});
 const s={version:1,meals:empty?[]:[row('m1',values),...(partial?[row('m2',[null,null,null])]:[])],drafts:[],favorites:[],expenditures:demo?[{id:'e1',date,kcal:2000,type:'total',coverage:'so-far',source:'manual',updatedAt:stamp,revision:1}]:[],days:complete?[{id:'day-'+date,date,complete:true,intentionalZero:empty,revision:1,updatedAt:stamp}]:[],assets:[],receipts:[]};
 document.querySelector('#app').innerHTML=renderScreen({state:s,date,view:'home',targets:{kcal:goals[0],protein:goals[1],fiber:goals[2]}});
 await document.fonts.ready;
 const pg=document.querySelector('.page-home'),nav=pg.querySelector('.bottom-nav'),dock=pg.querySelector('.action-dock');pg.style.setProperty('--main-nav-height',Math.ceil(nav.getBoundingClientRect().height)+'px');pg.style.setProperty('--action-dock-height',Math.ceil(dock.getBoundingClientRect().height)+'px');
}"""
geometry="""()=>Array.from(document.querySelectorAll('.target-vessel')).map(v=>{
 const a=v.querySelector('.vessel-copy-base'),b=v.querySelector('.vessel-copy-fill'),r=v.getBoundingClientRect(),ra=a.getBoundingClientRect(),rb=b.getBoundingClientRect();
 const rect=e=>[e.x,e.y,e.width,e.height];
 return {box:rect(r),base:rect(ra),fill:rect(rb),same:a.textContent===b.textContent,clip:getComputedStyle(b).clipPath,baseColor:getComputedStyle(a).color,baseValueColor:getComputedStyle(a.querySelector('.vessel-value')).color,fillColor:getComputedStyle(b).color,fillValueColor:getComputedStyle(b.querySelector('.vessel-value')).color,emptyColor:getComputedStyle(v).backgroundColor,filledColor:getComputedStyle(b).backgroundColor,overflows:[...a.querySelectorAll('*')].filter(e=>e.scrollWidth>e.clientWidth+1&&e.clientWidth>0).map(e=>[e.className,e.scrollWidth,e.clientWidth]),label:v.getAttribute('aria-label'),state:v.dataset.progressState}
})"""
def rgb(x):return tuple(map(int,re.findall(r'\d+',x)[:3]))
def lum(a):
 a=[v/255 for v in a];return sum(w*(c/12.92 if c<=.04045 else ((c+.055)/1.055)**2.4) for w,c in zip((.2126,.7152,.0722),a))
def contrast(a,b):
 a,b=sorted((lum(a),lum(b)));return (b+.05)/(a+.05)
def test_pixel(v,ratio,g):
 # Fixed bottom navigation is deliberately persistent. Scroll the vessel into
 # the *unoccluded* viewport before measuring pixels (especially landscape).
 v.evaluate("(e)=>e.scrollIntoView({block:'start',inline:'nearest',behavior:'instant'})")
 position=v.evaluate("(e)=>{const r=e.getBoundingClientRect(),n=document.querySelector('.action-dock').getBoundingClientRect();return {top:r.top,bottom:r.bottom,limit:n.top}}")
 assert position['top']>=-1 and position['bottom']<=position['limit']+1,('Vessel not reachable above fixed navigation',position,g)
 im=Image.open(BytesIO(v.screenshot(animations='disabled'))).convert('RGB');w,h=im.size
 # At least a quarter of central columns are untouched background even when
 # text crosses the boundary. Border radius cannot influence these samples.
 pixels=im.load();filled=[]
 for y in range(2,h-2):
  # A 1% fill spans ~2 physical pixels. At fractional CSS positions its
  # entire boundary row may be antialiased rather than exactly #FFE64D.
  # Distinguish this blend from the violet/border and require it at bottom.
  def yellow(pixel):
   return pixel==(255,230,77) or ratio==.01 and y>=h-8 and pixel[0]>145 and pixel[1]>110 and pixel[2]<145
  filled.append((y,sum(yellow(pixels[x,y]) for x in range(w//4,3*w//4))>max(1,w//12)))
 rows=[y for y,yes in filled if yes]
 target=(1-ratio)*(h-4)+2
 if ratio==0:assert not rows, (ratio,rows[:5],g)
 else:
  assert rows,('No yellow pixels',ratio,g)
  assert abs(min(rows)-target)<=4,('Clip position wrong',ratio,min(rows),target,g)
  assert abs(max(rows)-(h-3))<=4,('Not filled to bottom',ratio,max(rows),h,g)
 return im
checks=[];errors=[];externals=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=chrome,args=['--no-sandbox','--disable-dev-shm-usage'])
 ctx=b.new_context(viewport={'width':390,'height':844},device_scale_factor=2,timezone_id='Asia/Bangkok',service_workers='block')
 page=ctx.new_page();page.route('**/*',route);page.on('pageerror',lambda e:errors.append(str(e)));page.on('console',lambda m:errors.append(m.text) if 'Content Security Policy' in m.text else None);page.on('request',lambda r:externals.append(r.url) if not r.url.startswith(origin+'/') and not r.url.startswith('data:') else None)
 page.goto(origin+'/proof.html')
 for width,height,scale in [(320,844,1),(390,844,1),(430,932,1),(844,390,1),(320,844,2),(390,844,2)]:
  page.set_viewport_size({'width':width,'height':height});page.evaluate('(s)=>document.documentElement.style.fontSize=(16*s)+"px"',scale)
  for pct in (0,1,25,50,75,99,100,125):
   goals=[2000,100,40];values=[g*pct/100 for g in goals]
   page.evaluate(render,dict(values=values,goals=goals))
   g=page.evaluate(geometry);assert len(g)==3
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
   for i,v in enumerate(g):
    assert all(abs(x-y)<.1 for x,y in zip(v['base'],v['fill'])),v
    assert v['same'] and not v['overflows'] and 'target-' in v['clip'],v
    assert min(contrast(rgb(v[k]),rgb(v['emptyColor'])) for k in ['baseColor','baseValueColor'])>=4.5
    assert min(contrast(rgb(v[k]),rgb(v['filledColor'])) for k in ['fillColor','fillValueColor'])>=4.5
    assert str(pct)+'% of target' in v['label']
    assert ('over target' in v['label'])==(pct>100)
    test_pixel(page.locator('.target-vessel').nth(i),min(1,pct/100),v)
   assert page.get_by_role('img',name=re.compile(r'^(Protein|Fiber),')).count()==2 and page.get_by_role('button',name=re.compile(r'^Calories,')).count()==1
   checks.append([width,height,scale,pct])
   if pct==75 and width==390 and scale==1:
    v=page.locator('.target-kcal');v.screenshot(path=str(out/'crossing-75.png'))
    bi=v.bounding_box();glyph=v.locator('.vessel-copy-base .vessel-value').bounding_box();im=Image.open(BytesIO(v.screenshot())).convert('RGB')
    a=im.crop(tuple(round(z*2) for z in (glyph['x']-bi['x'],glyph['y']-bi['y'],glyph['x']-bi['x']+glyph['width'],glyph['y']-bi['y']+glyph['height'])))
    colors=set(a.get_flattened_data()) if hasattr(a,'get_flattened_data') else set(a.getdata())
    assert (44,22,71) in colors and (255,214,80) in colors,('Both actual glyph colors not observed',len(colors))
  # unknown, partial, unset, explicit zero and large values at every viewport
  for args in [dict(values=[0,0,0],goals=[2000,100,30],empty=True),dict(values=[0,0,0],goals=[2000,100,30],empty=True,complete=True),dict(values=[800,20,None],goals=[1000,None,30],partial=True),dict(values=[1500,20,5],goals=[1000,100,30],partial=True),dict(values=[100000,10000,10000],goals=[.000001,.000001,.000001])]:
   page.evaluate(render,args)
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
   for v in page.evaluate(geometry):
    assert not v['overflows'] and v['same'],v
   if args.get('complete'):
    assert all(v['state']=='known' and '0% of target' in v['label'] for v in page.evaluate(geometry))
    assert 'Add expenditure' in page.locator('.energy-summary').inner_text()
   elif args.get('empty'):
    assert all(v['state']=='unknown' and 'No meals logged' in v['label'] for v in page.evaluate(geometry))
  page.evaluate(render,dict(values=[950,52.5,17.5],goals=[2000,110,30],demo=True))
  assert '−1,050' in page.locator('.energy-summary').inner_text()
  assert page.locator('.bottom-nav [aria-current=page]').inner_text()=='Today'
  # keyboard navigation and primary capture remain visible/operable
  page.evaluate('window.scrollTo(0,0)');page.keyboard.press('Tab');assert page.evaluate("document.activeElement.tagName==='BUTTON'&&getComputedStyle(document.activeElement).outlineStyle!=='none'")
  if (width,scale) in [(320,1),(390,1),(430,1),(320,2)]:
   page.screenshot(path=str(out/f'demo-{width}-scale{scale}.png'),full_page=True)
  if width==390 and scale==1:
   page.evaluate("document.activeElement.blur();window.scrollTo(0,0)")
   page.screenshot(path=str(out/'demo-390-viewport.png'))
   page.locator('.intake-targets').screenshot(path=str(out/'hero-390.png'))
 # forced-colors keeps factual values, not an empty/illegible overlay.
 page.emulate_media(forced_colors='active');assert page.locator('.vessel-copy-fill').first.evaluate("(e)=>getComputedStyle(e).visibility")=='hidden'
 assert not errors,errors;assert not externals,externals
 print(json.dumps(dict(status='PASS',cases=len(checks),pixelChecks=len(checks)*3,viewportPercentCases=checks,unknownPartialUnsetAndLimits=30,exactGlyphCrossing=True,forcedColors=True,providerCalls=0,pageErrors=errors),indent=2));b.close()
