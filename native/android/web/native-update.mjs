// Installed Android shell only. No browser fetch, GitHub auth or diary access.
const ORIGIN='https://appassets.androidplatform.net';
const phases=new Set(['idle','checking','current','available','downloading','ready','permission-required','installer-opened','offline','error']);
const keys=['version','phase','message','installedName','installedCode','installedAt','lastCheckedAt','lastSuccessfulCheckAt','receivedName','receivedAt','availableName','availableCode'];
const busy=new Set(['checking','downloading']);
const text=(x,max=80)=>typeof x==='string'&&x.length>=1&&x.length<=max;
const time=x=>Number.isSafeInteger(x)&&x>=0;
const versionCode=x=>Number.isSafeInteger(x)&&x>=1&&x<=2147483647;
export function parseUpdateState(value){
 let x;try{x=typeof value==='string'&&value.length<=4096?JSON.parse(value):value;}catch{return null;}
 if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).length!==keys.length||!keys.every(k=>Object.hasOwn(x,k))||x.version!==1||!phases.has(x.phase)||
 typeof x.message!=='string'||x.message.length>400||!text(x.installedName)||!versionCode(x.installedCode)||!time(x.installedAt)||!time(x.lastCheckedAt)||!time(x.lastSuccessfulCheckAt)||!time(x.receivedAt)||
 !(x.receivedName===null||text(x.receivedName))||!(x.receivedName===null?x.receivedAt===0:x.receivedAt>0)||
 !(x.availableName===null?x.availableCode===null:text(x.availableName)&&versionCode(x.availableCode)&&x.availableCode>x.installedCode))return null;
 return Object.freeze({...x});
}
export function updateModel(state){
 if(!state)return {installed:'Loading…',lastCheck:'Never',lastSuccess:'Never',received:'None',available:null,busy:true,phase:'idle',message:'',action:'Update'};
 const fmt=x=>x?new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(x)).replaceAll('/','-'):'Never';
 return {installed:state.installedName,lastCheck:fmt(state.lastCheckedAt),lastSuccess:fmt(state.lastSuccessfulCheckAt),
 received:state.receivedName?state.receivedName+' · '+fmt(state.receivedAt):'None',
 installedAt:state.installedAt?fmt(state.installedAt):'Unknown',
 available:state.availableName,busy:busy.has(state.phase),phase:state.phase,message:state.message,action:'Update'};
}
export function attachNativeUpdates(env=globalThis){
 const bridge=env.EatTrioUpdater,doc=env.document;
 if(env.location?.origin!==ORIGIN||!doc)return null;
 const supported=typeof bridge?.postMessage==='function';
 const bakedVersion=doc.querySelector('meta[name=eattrio-android-version]')?.content||'Unknown';
 const root=doc.querySelector('#app');if(!root)return null;
 let state=null;
 const send=method=>{if(supported)try{bridge.postMessage(method);}catch{}};
 const el=(tag,content,cls)=>{const n=doc.createElement(tag);if(content!==undefined)n.textContent=content;if(cls)n.className=cls;return n;};
 const button=(label,method,disabled=false,primary=false)=>{const b=el('button',label,primary?'btn btn-primary':'btn btn-outline');b.type='button';b.dataset.updateMethod=method;b.disabled=disabled;b.addEventListener('click',()=>send(method));return b;};
 function paint(){
  const oldCard=root.querySelector('[data-native-update-ui="settings"]');
  const detailOpen=!!oldCard?.querySelector('details[open]');
  const focused=oldCard?.contains(doc.activeElement)?doc.activeElement?.dataset?.updateMethod:null;
  root.querySelectorAll('[data-native-update-ui]').forEach(n=>n.remove());
  const vm=updateModel(state);if(!state){vm.installed=bakedVersion;vm.message=supported?'Checking native update status…':'Update control is unavailable. Update Android System WebView or install the APK manually.';}
  const home=root.querySelector('.page-home'),settings=root.querySelector('.page-settings,.page-install');
  if(home&&vm.available){
   const box=el('section',undefined,'native-updates-banner');box.dataset.nativeUpdateUi='banner';box.setAttribute('aria-label','Android update available');
   const line=el('div',undefined,'native-updates-line');line.append(el('strong','Update '+vm.available),button('Update','update',vm.busy,true));box.append(line);
   if(['error','offline','downloading','permission-required'].includes(vm.phase))box.append(el('p',vm.message,'native-updates-note'));
   const masthead=home.querySelector('.masthead');masthead?masthead.after(box):home.prepend(box);
  }
  if(settings){
   const compact=settings.matches('.page-settings');
   const card=el('section',undefined,'card native-updates-card'+(compact?' native-updates-compact':''));card.dataset.nativeUpdateUi='settings';card.setAttribute('aria-label','Android updates');
   card.append(el('h2','Android updates'));
   const stats=el('dl',undefined,'native-updates-stats');
   for(const [k,v] of [['Installed version',vm.installed],['Last check attempt',vm.lastCheck],['Last received',vm.received]])stats.append(el('dt',k),el('dd',v));
   card.append(stats);
   const concise=vm.phase==='current'?'Up to date':vm.phase==='available'&&vm.available?'New version: '+vm.available:vm.phase==='ready'&&vm.available?'Verified update downloaded · '+vm.available:vm.message||'Check for a verified update.';
   const status=el('p',concise,'native-updates-note');status.setAttribute('role','status');card.append(status);
   const actions=el('div',undefined,'native-updates-actions');actions.append(button('Check now','check',vm.busy),...(vm.available?[button('Update','update',vm.busy,true)]:[]));card.append(actions);
   if(!compact){
    const details=el('details',undefined,'native-update-details');details.open=detailOpen;details.append(el('summary','Update history'));
    const more=el('dl',undefined,'native-updates-stats');for(const [k,v] of [['Installed at',vm.installedAt||'Unknown'],['Last successful check',vm.lastSuccess]])more.append(el('dt',k),el('dd',v));details.append(more);card.append(details);
   }
   const host=settings.querySelector('[data-native-update-host]'),masthead=settings.querySelector('.masthead');
   if(host)host.append(card);else if(masthead)masthead.after(card);else settings.prepend(card);
   if(focused)card.querySelector('[data-update-method="'+focused+'"]:not([disabled])')?.focus({preventScroll:true});
  }
 }
 const receive=e=>{const next=parseUpdateState(e?.data);if(next){state=next;paint();}};
 if(supported){if(typeof bridge.addEventListener==='function')bridge.addEventListener('message',receive);else bridge.onmessage=receive;}
 const observer=new env.MutationObserver(paint);observer.observe(root,{childList:true});paint();send('status');
 env.addEventListener?.('pagehide',()=>{observer.disconnect();if(supported){if(typeof bridge.removeEventListener==='function')bridge.removeEventListener('message',receive);else if(bridge.onmessage===receive)bridge.onmessage=null;}},{once:true});
 return {paint,state:()=>state};
}
if(typeof document!=='undefined')attachNativeUpdates();
