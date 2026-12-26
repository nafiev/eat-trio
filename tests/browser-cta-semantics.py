"""Rendered visual CTA contract across every route and actionable state.
Synthetic fixtures, local asset routing only; no model or account access."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from urllib.parse import urlsplit
import json,os
ROOT=Path(__file__).resolve().parents[1];DIST=ROOT/'dist';OUT=ROOT/'.qa'/'cta';OUT.mkdir(parents=True,exist_ok=True)
CHROME=os.environ.get('CHROME_PATH') or os.environ.get('EATTRIO_CHROME') or str(ROOT.parent/'road-trip-v3/chrome-headless-shell-linux64/chrome-headless-shell')
ORIGIN='http://127.0.0.1:9859';Y='rgb(255, 230, 77)';INK='rgb(44, 22, 71)'
checks=[];errors=[];external=[]
def route(r):
 u=urlsplit(r.request.url)
 if f'{u.scheme}://{u.netloc}'!=ORIGIN:external.append(u.netloc);r.abort();return
 if u.path=='/qa':return r.fulfill(body='<!doctype html><html lang=en><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><link rel=stylesheet href=/style.css><link rel=stylesheet href=/src/interaction.css><link rel=stylesheet href=/src/pwa-update.css><div id=app class=app-shell></div></html>',content_type='text/html')
 f=DIST/(u.path.lstrip('/') or 'index.html')
 if f.is_file():r.fulfill(path=str(f),content_type='text/javascript' if f.suffix=='.js' else 'text/css' if f.suffix=='.css' else None)
 else:r.fulfill(status=404,body='')
fixture="""async ({kind,stateName,scale})=>{
 document.documentElement.style.fontSize=16*scale+'px';
 const {renderScreen}=await import('/src/screens.js'),{renderCapture}=await import('/src/capture.js');
 const date='2026-12-27',now='2026-12-27T00:00:00.000Z';
 const meal={id:'m1',name:'Synthetic rice',note:'Synthetic',date,time:'12:00',mode:'manual',assetId:null,portion:{amount:1,baseAmount:1,unit:'serving'},base:{kcal:650,protein:35,fiber:12},provenance:{kcal:'manual',protein:'manual',fiber:'manual'},revision:1,createdAt:now,updatedAt:now};
 const draft={...meal,id:'d1',mode:kind==='voice'?'voice':kind==='text'?'text':'photo',assetId:stateName==='photo-ready'?'a1':null,targetId:stateName==='edit'?'m1':null,generation:0};
 const assets=stateName==='photo-ready'?[{id:'a1',mime:'image/jpeg',data:'/9j/wAALCAABAAEBAREA/9oACAEBAAA/AAH/2Q=='}]:[];
 const state={version:1,meals:stateName==='empty'?[]:[meal],drafts:[draft],favorites:[{...meal,id:'fav:m1'}],expenditures:[],days:[],assets,receipts:[]};
 const ctx={state,date,view:kind,activeDraftId:'d1',targets:{kcal:2000,protein:75,fiber:25},consents:{photo:true,text:stateName!=='first',voice:stateName!=='first'},photoState:{busy:stateName==='busy'},voiceState:{status:stateName==='unapplied'?'review':stateName==='applied'?'review':stateName==='offline'?'recorded':stateName==='groq'?'recorded':stateName||'idle',supported:true,online:stateName!=='offline',transcript:'Synthetic speech',transcriptApplied:stateName==='applied',groqAvailable:stateName==='groq'},notice:'',installStatus:{promptAvailable:stateName==='available',offlineReady:true},energyDetail:stateName==='detail'};
 if(kind==='ai-settings')ctx.aiAvailability={photo:{state:'available',dailyRemaining:19,lifetimeRemaining:75},text:{state:'available',dailyRemaining:29,lifetimeRemaining:99},voice:{state:'available',dailyRemaining:29,lifetimeRemaining:99,lifetimeSecondsRemaining:2345}};
 if(kind==='backup'&&stateName!=='empty')ctx.backupPreview={added:1,duplicates:0,conflicts:stateName==='conflict'?1:0};
 if(['photo','text','voice','review','photo-source','draft-restore'].includes(kind)){
  ctx.view=['photo','text','voice'].includes(kind)?'capture':kind;
  if(stateName==='groq-text')ctx.photoState.groqAvailable=true;
  document.querySelector('#app').innerHTML=renderCapture(ctx);
 }else{
  document.querySelector('#app').innerHTML=renderScreen(ctx);
  if(ctx.energyDetail){const dlg=document.querySelector('.energy-dialog');if(dlg)dlg.showModal()}
  if(stateName==='update'){const {syncUpdateUi}=await import('/src/pwa.js');syncUpdateUi(document.querySelector('#app'),{updateReady:true,cacheVersion:'0123456789abcdefabcd'},()=>Promise.resolve({allowed:false}))}
 }
 await document.fonts.ready;
 const pg=document.querySelector('.page-home,.page-settings,.page-history');if(pg){const n=pg.querySelector('.bottom-nav'),d=pg.querySelector('.action-dock');if(n)pg.style.setProperty('--main-nav-height',Math.ceil(n.getBoundingClientRect().height)+'px');if(d)pg.style.setProperty('--action-dock-height',Math.ceil(d.getBoundingClientRect().height)+'px')}
 const cap=document.querySelector('.capture-screen'),ft=cap?.querySelector('.capture-primary');if(ft)cap.style.setProperty('--capture-footer-height',Math.ceil(ft.getBoundingClientRect().height)+'px');
}"""
cases=[
 ('home','normal','.dock-camera',['.nav-tab','.dock-text','.dock-voice','.dock-gallery','.quick-plus']),
 ('home','detail','[aria-label="Add expenditure"]',[]), # energy modal button actual name
 ('history','empty','[data-action=capture]', ['.nav-tab']),
 ('history','normal',None,['.nav-tab','[data-action=edit-meal]','[data-action=toggle-favorite]']),
 ('repeat','normal','.quick-plus',['[data-action=remove-favorite]']),
 ('rolling','normal',None,['.nav-tab']),
 ('settings','normal',None,['.setting-row','.nav-tab']),
 ('target-settings','normal','#targets-form button[type=submit]',['[data-action=use-starter-targets]','[data-action=clear-targets]']),
 ('ai-settings','normal','[data-action=check-ai-availability]',['[data-action=revoke-ai-consent]']),
 ('backup','empty','[data-action=export]',[]),
 ('backup','preview','[data-action=restore]',['[data-action=export]','[data-action=cancel-restore]']),
 ('backup','conflict',None,['[data-action=export]','[data-action=restore]']),
 ('install','available','[data-action=request-install]',[]),
 ('install','normal',None,[]),
 ('about','normal','.card [data-view=backup]',[]),
 ('home','update','[data-pwa-update]',['.nav-tab']),
 ('expenditure','normal','#expenditure-form button[type=submit]',['[data-view=home]']),
 ('photo-source','normal','.photo-choice-primary',['.photo-choice-secondary','.capture-primary button']),
 ('photo','photo-ready','.capture-primary button',['[data-action=replace-photo]','[data-action=to-review]']),
 ('photo','empty','[data-action=replace-photo]',['.capture-primary button']),
 ('text','first','.capture-primary button',['[data-action=to-review]']),
 ('text','groq-text','.capture-primary button',['[data-action=to-review]']),
 ('voice','idle','.capture-primary button',['[data-action=to-review]']),
 ('voice','recorded','.capture-primary button',['[data-action=voice-cancel]']),
 ('voice','groq','.capture-primary button',['[data-action=voice-cancel]']),
 ('voice','offline',None,['.capture-primary button']),
 ('voice','finalizing',None,['.capture-primary button']),
 ('voice','unapplied','[data-action=voice-use]',['.capture-primary button','[data-action=voice-replace]']),
 ('voice','applied','.capture-primary button',['[data-action=voice-record]','[data-action=voice-cancel]']),
 ('review','normal','.capture-primary button',['[data-action=discard-draft]','[data-action=portion-step]']),
 ('review','edit','.capture-primary button',['[data-action=delete-meal]']),
 ('draft-restore','normal','.capture-primary button',['[data-action=discard-draft]'])
]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=CHROME,args=['--no-sandbox','--disable-dev-shm-usage'])
 for width,height,scale in [(320,568,1),(390,844,1),(430,932,1),(844,390,1),(390,844,2)]:
  c=b.new_context(viewport={'width':width,'height':height},service_workers='block',device_scale_factor=1);c.route('**/*',route);p=c.new_page();p.on('pageerror',lambda e:errors.append(str(e)));p.goto(ORIGIN+'/qa')
  for kind,stateName,primary,quiet in cases:
   p.evaluate(fixture,dict(kind=kind,stateName=stateName,scale=scale))
   assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),(width,height,scale,kind,stateName,p.evaluate('[innerWidth,document.documentElement.scrollWidth]'))
   if primary:
    x=p.locator(primary).first
    # Energy summary navigation and modal Edit may share label; select actual sheet action.
    if kind=='home' and stateName=='detail':x=p.locator('.energy-sheet > .btn')
    assert x.is_visible(),(kind,stateName,primary)
    bg,fg=x.evaluate('x=>{const s=getComputedStyle(x);return [s.backgroundColor,s.color]}')
    assert bg==Y and fg==INK,(kind,stateName,primary,bg,fg)
    assert x.bounding_box()['height']>=44,(kind,stateName)
   for selector in quiet:
    for x in p.locator(selector).all():
     if not x.is_visible():continue
     assert x.evaluate('x=>getComputedStyle(x).backgroundColor')!=Y,(kind,stateName,selector)
   # All explicitly disabled affirmative buttons are discernibly neutral.
   for x in p.locator('button:is(.btn-primary,.btn-gold,.primary):disabled').all():
    if x.is_visible():assert x.evaluate('x=>getComputedStyle(x).backgroundColor')!=Y,(kind,stateName,'disabled still yellow')
   if kind=='backup':
    x=p.locator('#backup-file');bg=x.evaluate('x=>getComputedStyle(x,"::file-selector-button").backgroundColor')
    assert (bg==Y)==(stateName=='empty'),(kind,stateName,bg)
   if kind=='settings' and scale==1 and width in (320,390,430):
    assert p.evaluate('document.documentElement.scrollHeight<=innerHeight+1'),(width,height)
   if kind=='install' and stateName=='normal':assert p.locator('[data-action=request-install]').count()==0
   if kind=='home' and stateName=='update':
    assert p.locator('[data-pwa-update]').bounding_box()['width']>=p.locator('.pwa-update-banner').bounding_box()['width']-30
   if kind=='voice' and stateName=='unapplied':assert p.locator('.capture-primary button').is_disabled()
   if kind=='voice' and stateName=='finalizing':
    assert p.locator('.capture-primary button.danger').evaluate('x=>getComputedStyle(x).backgroundColor')=='rgb(132, 36, 80)'
   if width==390 and scale==1 and (kind,stateName) in [('photo-source','normal'),('photo','empty'),('target-settings','normal'),('ai-settings','normal'),('backup','empty'),('backup','preview'),('install','available'),('home','update'),('review','normal')]:
    p.evaluate('scrollTo(0,0)');p.screenshot(path=str(OUT/f'{kind}-{stateName}.png'))
   checks.append([width,height,scale,kind,stateName])
  # Local visual confirm dialog only; trigger Cancel (no diary operation).
  for label,destructive in [('Restore backup',False),('Mark complete',False),('Change unit',False),('Delete meal',True),('Discard draft',True),('Clear targets',True),('Replace values',True)]:
   p.evaluate("(label)=>{import('/src/interaction.js').then(x=>x.askConfirmation('Synthetic confirmation',label));}",label)
   x=p.locator('[data-confirm-ok]');x.wait_for();bg=x.evaluate('x=>getComputedStyle(x).backgroundColor')
   assert bg==('rgb(132, 36, 80)' if destructive else Y),(label,bg)
   assert p.locator('[data-confirm-cancel]').evaluate('x=>document.activeElement===x')
   assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
   p.locator('[data-confirm-cancel]').click();checks.append([width,height,scale,'confirm',label])
  c.close()
 b.close()
assert not errors and not external,(errors,external)
result={'status':'PASS','cases':len(checks),'renderedControlStates':checks,'providerCalls':0,'pageErrors':errors,'offOriginRequests':external}
(OUT/'results.json').write_text(json.dumps(result,indent=2));print(json.dumps({k:v for k,v in result.items() if k!='renderedControlStates'}))
