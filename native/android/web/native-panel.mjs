// Android packaged asset only. No calls are made from the public PWA.
export const NATIVE_ORIGIN='https://appassets.androidplatform.net';
const METHODS=['status','requestConsent','readSelectedDay'];
const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&x>='1900-01-01'&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
export function parseStatus(raw,request){
 if(typeof raw!=='string'||raw.length>1024)throw Error('Invalid status size');
 const x=JSON.parse(raw), keys=['version','id','method','status','grantedTotal','grantedActive','zoneId'];
 if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).length!==keys.length||!keys.every(k=>Object.hasOwn(x,k))||x.version!==1||x.id!==request.id||x.method!==request.method||!['status','requestConsent'].includes(x.method)||!['available','unavailable','update-required','error'].includes(x.status)||typeof x.grantedTotal!=='boolean'||typeof x.grantedActive!=='boolean'||typeof x.zoneId!=='string'||x.zoneId.length>80)throw Error('Invalid native status');
 new Intl.DateTimeFormat('en',{timeZone:x.zoneId});
 if(x.status!=='available'&&(x.grantedActive||x.grantedTotal))throw Error('Unavailable permissions');
 return x;
}
// Native selected-day reads have a 45s deadline; allow reply delivery before JS times out.
export function bridgeTimeout(method,override){
 return method==='requestConsent'?120000:(override??(method==='readSelectedDay'?55000:20000));
}
export function connectBridge(origin,bridge,{timeout,idFactory=()=>crypto.randomUUID()}={}){
 if(origin!==NATIVE_ORIGIN||typeof bridge?.postMessage!=='function')return null;
 let pending=null;
 const receive=event=>{
  const raw=event?.data;
  if(typeof raw!=='string'||raw.length>4096||!pending)return;
  let envelope;try{envelope=JSON.parse(raw)}catch{return;}
  if(envelope?.id!==pending.request.id||envelope?.method!==pending.request.method)return;
  const p=pending;pending=null;clearTimeout(p.timer);
  try{p.resolve(p.parse(raw,p.request));}catch(e){p.reject(e);}
 };
 if(typeof bridge.addEventListener==='function')bridge.addEventListener('message',receive);
 else bridge.onmessage=receive;
 function cancel(){
  if(!pending)return;
  const p=pending;pending=null;clearTimeout(p.timer);p.reject(Error('Cancelled'));
 }
 return {
  cancel,
  request(method,date,parse){
   if(!METHODS.includes(method)||method==='readSelectedDay'&&!validDate(date)||typeof parse!=='function')return Promise.reject(Error('Invalid bridge request'));
   cancel();const id=idFactory(),request={version:1,id,method};if(method==='readSelectedDay')request.date=date;
   return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{if(pending?.request.id===id){pending=null;reject(Error('Native request timed out'));}},bridgeTimeout(method,timeout));
    pending={request,parse,resolve,reject,timer};
    try{bridge.postMessage(JSON.stringify(request));}catch(e){cancel();}
   });
  },
  dispose(){cancel();if(typeof bridge.removeEventListener==='function')bridge.removeEventListener('message',receive);else if(bridge.onmessage===receive)bridge.onmessage=null;}
 };
}
export function computePreview({summary,effective,date,today}){
 if(effective?.source!=='health-connect'||effective.record?.type!=='total'||!summary||summary.unknown?.kcal!==0||!Number.isFinite(summary.intake?.kcal)||!(summary.count>0||summary.complete&&summary.intake.kcal===0)||date<today&&(!summary.complete||effective.record.coverage!=='whole-day')||date>today)return null;
 return summary.intake.kcal-effective.record.kcal;
}
async function snapshotDb(){
 const db=await new Promise((resolve,reject)=>{
  const req=indexedDB.open('eattrio-health-connect-v1',1);
  req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('days'))req.result.createObjectStore('days');};
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(Error('Native snapshot storage unavailable'));req.onblocked=()=>reject(Error('Native snapshot storage blocked'));
 });
 db.onversionchange=()=>db.close();
 function run(key,fn){
  return new Promise((resolve,reject)=>{
   let tx;try{tx=db.transaction('days',fn?'readwrite':'readonly');}catch(e){reject(e);return;}
   const os=tx.objectStore('days'),r=os.get(key);let value,error;
   tx.oncomplete=()=>resolve(value);tx.onabort=()=>reject(error||Error('Native snapshot transaction failed'));
   r.onsuccess=()=>{try{value=r.result??{useNative:false,record:null};if(fn){value=fn(value);os.put(value,key);}}catch(e){error=e;tx.abort();}};
  });
 }
 return {read:key=>run(key),update:(key,fn)=>run(key,fn)};
}
const humanDate=date=>date.split('-').reverse().join('-');
const metric=x=>x===null||x===undefined?'Unavailable':new Intl.NumberFormat('en-US',{maximumFractionDigits:0}).format(x)+' kcal';
const statuses={'no-data':'No visible energy data. Permissions or data availability may be the cause.','permission-denied':'Energy permission is not available.','history-restricted':'This date is outside the permitted history.','no-window':'No elapsed time for this day.','unavailable':'Health Connect is unavailable.','error':'Health Connect could not be read.'};
export function selectedNativeDay(app){
 for(const [view,selector] of [['home','.target-kcal'],['history','.history-expenditure'],['expenditure','.form-card']]){
  const page=app?.querySelector('.page-'+view);
  if(!page)continue;
  const date=page.querySelector('.masthead-date[datetime]')?.getAttribute('datetime');
  const anchor=page.querySelector(selector);
  if(validDate(date)&&anchor)return {date,anchor,view};
 }
 return null;
}
// Native-only active feed; cached numbers never become effective without a fresh permission/read proof.
export function activeFeed({date,zoneId,status,record,validated,enabled,now=Date.now(),failure='unavailable'}){
 const snap=record?.snapshot;
 const result=(state,kcal=null,readAt=null)=>({date,zoneId:zoneId??null,status:state,kcal,readAt,source:'health-connect'});
 if(!enabled)return result('disabled');
 if(status?.status==='available'&&!status.grantedActive)return result('permission-denied');
 if(failure==='permission-denied'||failure==='error'||failure==='unavailable'||failure==='no-data')return result(failure);
 if(status?.status!=='available')return result(status?.status==='error'?'error':'unavailable');
 if(failure==='stale')return result('stale');
 if(!validated||record?.stale||snap?.date!==date||snap?.zoneId!==zoneId)return result(failure==='no-data'?'no-data':'stale');
 if(snap?.activeKcal==null)return result('no-data');
 if(typeof snap.activeKcal!=='number'||!Number.isFinite(snap.activeKcal)||snap.activeKcal<0||snap.activeKcal>100000)return result('error');
 const age=now-Date.parse(snap.readAt);
 if(!Number.isFinite(age)||age<0||age>15*60000)return result('stale');
 return result('ready',snap.activeKcal,snap.readAt);
}
// Drain an existing native operation before dispatching the latest queued one.
// Cancellation invalidates its generation; it does not start a parallel native call.
export function latestNativeTask(run,isCurrent){
 let running=false,pending=null;
 async function pump(){
  if(running)return;running=true;
  try{while(pending){const job=pending;pending=null;if(isCurrent(job))await run(job);}}
  finally{running=false;if(pending)void pump();}
 }
 return {schedule(job){pending=job;return pump();},clear(){pending=null;}};
}
// This route is called only by the shared user's explicit Auto control.
export function explicitAutoMethod({requestedDate,selectedDate,hidden,enabled,permissionActive}){
 if(hidden||!validDate(selectedDate)||requestedDate!==selectedDate)return null;
 return enabled&&permissionActive?'autoRead':'requestConsent';
}
export async function mountNativePanel(win=window,doc=document){
 const bridge=connectBridge(win.location.origin,win.EatTrioNative);
 if(!bridge)return false;
 const [{parseEnergyResult,applyReadResult,chooseEffective},{daySummary,todayKey,fmtSigned},{openStore}]=await Promise.all([import('./energy-policy.mjs'),import('./src/domain.js'),import('./src/store.js')]);
 let db,diary;try{db=await snapshotDb();diary=await openStore();}catch{}
 let selected=null, generation=0, status=null, saved=null, summary=null, busy=false,note='',currentPermission=false,readValidated=false;
 const optKey='eattrio.native.active.optin.v1';
 let auto=false;try{auto=win.localStorage.getItem(optKey)==='yes';}catch{}
 let activeFailure='unavailable', lastEvent='', panelExpanded=false,homePanelExpanded=false,provenanceExpanded=false;
 function publish(){
  if(!selected)return;
  const detail=activeFeed({date:selected,zoneId:status?.zoneId,status,record:saved?.record,validated:readValidated&&currentPermission,enabled:auto, failure:activeFailure});
  const canonical=JSON.stringify(detail);if(canonical===lastEvent)return;lastEvent=canonical;
  win.dispatchEvent(new win.CustomEvent('eattrio:native-active',{detail}));
 }
 function invalidate(reason='stale'){currentPermission=false;readValidated=false;activeFailure=reason;publish();}
 function persistOpt(value){try{win.localStorage.setItem(optKey,value?'yes':'no');auto=value;return true;}catch{note='Cannot save Health Connect preference.';return false;}}
 function toggleAuto(){
  if(auto){if(persistOpt(false)){tasks.clear();generation++;busy=false;invalidate('unavailable');note='Automatic active import disabled.';paint();}return;}
  if(persistOpt(true)) {note='Checking permissions for automatic active energy…';schedule('requestConsent');} else paint();
 }
 // A previous successful read in this foreground session may be re-displayed
 // after navigating to a meal and back, but only after a fresh permission check.
 // This in-memory proof is not persisted, is cleared on background/revocation,
 // and automatic refresh is available only after explicit opt-in.
 const observedReads=new Map();
 const app=doc.getElementById('app');if(!app){bridge.dispose();return false;}
 const selectedScreen=()=>selectedNativeDay(app);
 const dateOnHome=()=>selectedScreen()?.date??null;
 const current=(gen,date)=>gen===generation&&date===dateOnHome()&&!doc.hidden;
 const el=(tag,txt,cls)=>{const node=doc.createElement(tag);if(txt!=null)node.textContent=txt;if(cls)node.className=cls;return node;};
 function action(label,fn,disabled=false,primary=false){const b=el('button',label,primary?'btn btn-primary':'btn btn-outline');b.type='button';b.disabled=disabled;b.dataset.nativeAction=label;b.addEventListener('click',fn);return b;}
 function key(){return selected+'|'+status?.zoneId;}
 function effective(){
  return chooseEffective({manual:summary?.expenditure,snapshot:saved?.record?.snapshot,useNative:saved?.useNative===true,date:selected,zoneId:status?.zoneId,permissionCurrent:readValidated&&currentPermission&&status?.status==='available'&&status.grantedTotal,snapshotStale:saved?.record?.stale===true,now:new Date().toISOString()});
 }
 function paint(){
  const screen=selectedScreen(),home=screen?.view==='home',target=home?app.querySelector('.native-health-anchor'):screen?.anchor;if(home&&!target)homePanelExpanded=false;if(!target||!selected||dateOnHome()!==selected)return;
  let p=app.querySelector('#native-health-panel');if(!p){p=el('section',null,'card native-health-panel');p.id='native-health-panel';p.setAttribute('aria-label','Health Connect selected-day energy');target.after(p);}
  const oldPanel=p.querySelector('.native-health-disclosure'),oldProvenance=p.querySelector('.native-provenance');
  if(oldPanel){if(home)homePanelExpanded=oldPanel.open;else panelExpanded=oldPanel.open;}if(oldProvenance)provenanceExpanded=oldProvenance.open;
  const focused=p.contains(doc.activeElement)?doc.activeElement?.dataset?.nativeAction:null,summaryFocused=oldPanel?.firstElementChild===doc.activeElement;
  p.replaceChildren();p.classList.toggle('native-health-compact',home);p.setAttribute('aria-busy',String(busy));
  const disclosure=el('details',null,'native-health-disclosure'),heading=el('summary',null,'native-health-summary');
  disclosure.open=home?homePanelExpanded:panelExpanded;disclosure.addEventListener('toggle',()=>{if(disclosure.isConnected){if(home)homePanelExpanded=disclosure.open;else panelExpanded=disclosure.open;}});
  const active=activeFeed({date:selected,zoneId:status?.zoneId,status,record:saved?.record,validated:readValidated&&currentPermission,enabled:auto,failure:activeFailure});
  const concise=busy?'Checking…':active.status==='ready'?metric(active.kcal)+' active':!auto?'Auto off':active.status==='stale'?'Reading stale':active.status==='permission-denied'?'Permission needed':active.status==='no-data'?'No data':active.status==='error'?'Read failed':active.status==='unavailable'?'Unavailable':'Not checked';
  const refreshAction=()=>action('Refresh',()=>{if(home&&!auto){if(persistOpt(true))schedule('requestConsent');else paint();}else schedule('readSelectedDay');},busy||status?.status==='unavailable'||status?.status==='update-required',status?.grantedTotal===true||status?.grantedActive===true);
  if(home){const inline=el('div',null,'native-health-inline'),label=el('div',null,'native-health-inline-label');label.append(el('strong','Health Connect'),el('small',concise,'native-health-status'));inline.append(label,refreshAction());p.append(inline);heading.append(el('strong','Sources & permissions'));}
  else heading.append(el('strong','Health Connect'),el('span',concise,'native-health-status'));
  disclosure.append(heading);const body=el('div',null,'native-health-body');disclosure.append(body);p.append(disclosure);
  if(summaryFocused)heading.focus({preventScroll:true});
  body.append(el('p',humanDate(selected)+(status?.zoneId?' · '+status.zoneId:''),'native-muted'));
  const record=saved?.record, snap=record?.snapshot;
  const choice=saved?.useNative===true,verified=effective(),available=chooseEffective({manual:summary?.expenditure,snapshot:snap,useNative:true,date:selected,zoneId:status?.zoneId,permissionCurrent:readValidated&&currentPermission&&status?.status==='available'&&status.grantedTotal,snapshotStale:record?.stale===true,now:new Date().toISOString()}).source==='health-connect';
  const value=computePreview({summary,effective:verified,date:selected,today:todayKey()});
  if(snap){
    const grid=el('div',null,'native-energy-grid');
    for(const [label,v] of [['Total energy',snap.totalKcal],['Active energy',snap.activeKcal]]){const cell=el('div');cell.append(el('span',label,'native-muted'),el('strong',metric(v)));grid.append(cell);}
    body.append(grid);
  if(choice&&verified.source==='health-connect'){
   if(value!==null)body.append(el('p','Health Connect comparison'+(verified.record.coverage==='so-far'?' so far':'')+': '+fmtSigned(value)+' kcal','native-preview'));
   else body.append(el('p','Health Connect total selected. Comparable complete calorie intake is unavailable.','native-muted'));
  }else if(choice)body.append(el('p','Health Connect comparison unavailable; manual diary unchanged.','native-muted'));

    const read=new Date(snap.readAt).toLocaleString('en-GB',{timeZone:snap.zoneId,hour12:false});
    const expired=!snap.wholeDay&&(Date.now()-Date.parse(snap.readAt)>15*60000||dateOnHome()!==todayKey());
    body.append(el('p','Read '+read+' · '+(snap.wholeDay?'Whole-day window':'So far')+' · '+(snap.coverageProof?'Contiguous total intervals verified':'Total coverage unverified')+(expired||record.stale||!readValidated||!currentPermission||snap.totalKcal!==null&&!status?.grantedTotal||snap.activeKcal!==null&&!status?.grantedActive?' · Saved result; current access unverified':''),'native-muted'));
    if(snap.totalKcal!==null){const details=el('details',null,'native-provenance');details.open=provenanceExpanded;details.addEventListener('toggle',()=>{if(details.isConnected)provenanceExpanded=details.open;});details.append(el('summary','Source and coverage'),el('p','Contributing aggregate sources: '+snap.totalOriginCount+' · Total includes active and basal. Do not add active again.','native-muted'));body.append(details);}
    if(record.latestStatus!=='ready')body.append(el('p',statuses[record.latestStatus]||'Latest refresh failed.','native-muted'));
  }
  const msg=el('p',note||(status?.status==='update-required'?'Update Health Connect to continue.':status?.status==='unavailable'?'Health Connect is unavailable on this device.':status?.status==='error'?'Health Connect status unavailable.':status&&!status.grantedTotal&&!status.grantedActive?'No energy access granted.':snap?'':'Read the selected day to see available energy.'),'native-muted');msg.setAttribute('role','status');body.append(msg);
  const controls=el('div',null,'native-actions');controls.append(action('Permissions',()=>schedule('requestConsent'),busy||status?.status==='unavailable'||status?.status==='update-required',status?.status==='available'&&!status.grantedTotal&&!status.grantedActive));if(!home)controls.append(refreshAction());body.append(controls);
  if(saved&&db){
   const selector=el('div',null,'native-actions');const a=action('Use manual',()=>setChoice(false),busy||!choice);a.setAttribute('aria-pressed',String(!choice));const b=action('Compare with Health Connect total',()=>setChoice(true),busy||choice||!available);b.setAttribute('aria-pressed',String(choice));selector.append(a,b);body.append(selector);
  }
  const autoControls=el('div',null,'native-actions');
  autoControls.append(action(auto?'Disable automatic active energy':'Enable automatic active energy',toggleAuto,false,!auto));body.append(autoControls);
  body.append(el('p',auto?'Observed active energy (as of last read; may be partial) can feed the estimated budget after a fresh check. Manual active overrides take precedence. Measured total and rolling measured balance remain separate.':'Automatic active import is off. Enable only if you want selected-date Health Connect readings on foreground and date changes.', 'native-muted'));
  if(focused){[...p.querySelectorAll('button[data-native-action]')].find(b=>b.dataset.nativeAction===focused&&!b.disabled)?.focus({preventScroll:true});}
 }
 async function loadSaved(gen,date){
  if(!db||!status||!current(gen,date))return;
  const k=key();try{const result=await db.read(k);if(current(gen,date)&&k===key())saved=result;}catch{note='Native snapshot storage unavailable.';}
 }
 async function loadDiary(gen,date){
  if(!diary)return;try{const state=await diary.read();if(current(gen,date))summary=daySummary(state,date);}catch{if(current(gen,date))summary=null;}
 }
 const tasks=latestNativeTask(job=>operate(job.method),job=>current(job.gen,job.date));
 function schedule(method){
  if(!selected||doc.hidden)return;
  void tasks.schedule({method,gen:generation,date:selected});
 }
 async function operate(method){
  const gen=generation,date=selected;if(!date||doc.hidden)return;
  if(method!=='status'&&status?.zoneId)observedReads.delete(key());
  busy=true;note='Checking Health Connect…';invalidate('stale');paint();
  try{
   const next=await bridge.request(method==='requestConsent'?'requestConsent':'status',null,parseStatus);
   if(!current(gen,date))return;
   const oldZone=status?.zoneId;status=next;currentPermission=next.status==='available';if(oldZone!==next.zoneId){saved=null;await loadSaved(gen,date);}
   if(!current(gen,date))return;
   if(next.status!=='available'||!next.grantedTotal||!next.grantedActive)observedReads.clear();
   activeFailure=next.status==='available'?(next.grantedActive?'stale':'permission-denied'):(next.status==='error'?'error':'unavailable');
   const explicitRead=method==='readSelectedDay';
   const automatic=auto&&(method==='status'||method==='requestConsent'||method==='autoRead');
   if((explicitRead||automatic)&&next.status==='available'&&(explicitRead?(next.grantedTotal||next.grantedActive):next.grantedActive)){
    note='Reading selected date…';paint();
    const r=await bridge.request('readSelectedDay',date,parseEnergyResult);
    if(!current(gen,date))return;
    if(r.zoneId!==next.zoneId)throw Error('Zone changed');
    if((r.totalKcal!==null&&!next.grantedTotal)||(r.activeKcal!==null&&!next.grantedActive))throw Error('Permission changed');
    // Native already checks after read; confirm current permission again before publishing.
    const verifiedStatus=await bridge.request('status',null,parseStatus);
    if(!current(gen,date))return;
    status=verifiedStatus;
    currentPermission=verifiedStatus.status==='available';
    if(verifiedStatus.status!=='available'||verifiedStatus.zoneId!==r.zoneId||
      (r.totalKcal!==null&&!verifiedStatus.grantedTotal)||(r.activeKcal!==null&&!verifiedStatus.grantedActive)){
      currentPermission=false;
      activeFailure=verifiedStatus.status==='available'&&!verifiedStatus.grantedActive?'permission-denied':'stale';
      note='Permission or time zone changed. Refresh to verify current access.';return;
    }
    if(!db)throw Error('Storage unavailable');
    const k=key(), result=await db.update(k,prior=>({...prior,record:applyReadResult(prior.record,r)}));
    if(!current(gen,date)||k!==key())return;saved=result;
    readValidated=r.status==='ready'&&!result.record.stale&&result.record.snapshot?.readAt===r.readAt;
    if(readValidated){observedReads.delete(k);observedReads.set(k,r.readAt);while(observedReads.size>32)observedReads.delete(observedReads.keys().next().value);}else observedReads.delete(k);
    if(r.status==='permission-denied')currentPermission=false;
    activeFailure=r.status==='ready'?(r.activeKcal===null?'no-data':'ready'):r.status==='permission-denied'?'permission-denied':r.status==='error'?'error':r.status==='unavailable'?'unavailable':'no-data';
    note=r.status==='ready'?'Health Connect read complete.':statuses[r.status]||'Health Connect data unavailable.';
   }else if(method==='status'){
    const cached=saved?.record?.snapshot;
    readValidated=next.status==='available'&&next.grantedTotal&&!!cached&&observedReads.get(key())===cached.readAt&&!saved.record.stale&&(cached.wholeDay||Date.now()-Date.parse(cached.readAt)<=15*60000&&date===todayKey());
    note='';
   }
   else if(method==='requestConsent')note=auto?'Active energy permission not granted. You can retry.':'Permissions checked. Refresh to read this day.';
   else note='Energy access unavailable. Check permissions.';
   await loadDiary(gen,date);
  }catch{
   if(current(gen,date)){currentPermission=false;readValidated=false;activeFailure='error';observedReads.clear();note='Health Connect could not be read. Saved data is unchanged.';}
  }finally{if(current(gen,date)){busy=false;publish();paint();}}
 }
 async function setChoice(useNative){
  const gen=generation,date=selected,k=key();if(!db||busy||!current(gen,date))return;
  try{const result=await db.update(k,prior=>({...prior,useNative}));if(current(gen,date)&&k===key()){saved=result;paint();}}catch{if(current(gen,date)){note='Could not save source preference.';paint();}}
 }
 function reconcile(){
  const d=dateOnHome();
  if(d!==selected){generation++;tasks.clear();selected=d;status=null;saved=null;summary=null;busy=false;note='';currentPermission=false;readValidated=false;activeFailure='unavailable';lastEvent='';if(!d)return;publish();paint();schedule('status');}
  else if(d){paint();void loadDiary(generation,d).then(paint);}
 }
 new MutationObserver(reconcile).observe(app,{childList:true});reconcile();
 win.setInterval(()=>{const snap=saved?.record?.snapshot;if(selected&&!doc.hidden&&!busy&&readValidated&&snap&&Date.now()-Date.parse(snap.readAt)>15*60000&&activeFailure==='ready'){activeFailure='stale';publish();if(!snap.wholeDay){readValidated=false;observedReads.delete(key());}note='Active reading expired. Refresh for a current estimate.';paint();}},60000);
 win.addEventListener('eattrio:active-auto-request',event=>{
  const method=explicitAutoMethod({requestedDate:event.detail?.date,selectedDate:selected,hidden:doc.hidden,enabled:auto,permissionActive:status?.status==='available'&&status.grantedActive===true});
  if(!method)return;
  // Never enable on startup or render; only a deliberate shared control or the native enable button.
  if(!auto&&!persistOpt(true)){publish();paint();return;}
  generation++;tasks.clear();busy=false;invalidate('stale');schedule(method);
 });
 // Saved data is not current after returning from background; recheck permission and optionally refresh on foreground.
 doc.addEventListener('visibilitychange',()=>{if(doc.hidden){observedReads.clear();generation++;tasks.clear();busy=false;invalidate('stale');note='Refresh to verify current access.';paint();}else if(selected){schedule('status');}});
 return true;
}
if(typeof window!=='undefined'&&window.location.origin===NATIVE_ORIGIN&&window.EatTrioNative)void mountNativePanel().catch(()=>{});
