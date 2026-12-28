import {openStore,exportBackupBundle,parseBackupBundle,previewRestoreBundle} from './store.js';
import {EMPTY_TARGETS,STARTER_TARGETS,targetsFromForm} from './targets.js';
import {EMPTY_ADAPTIVE,profileFromForm,normalizeNativeActive} from './adaptive.js';
import {todayKey,timeNow,nowISO,newId,validDate,validateMeal,portionTotals,fmtNumber} from './domain.js';
import {makeDraft,repeatAsDraft,applyDraftPatch,commitDraft,removeMeal,markDay,clearExpenditure,toggleFavorite,pruneAssets,mealSignature} from './journal.js';
import {renderScreen} from './screens.js';
import {renderCapture,prepareImage,PHOTO_INPUT_TYPES,consumedInputValue} from './capture.js';
import {createVoiceController} from './voice.js';
import {analyzePhoto,analyzeText} from './photo-ai.js';
import {aiFailureMessage,readAiAvailability,mayOfferGroq,groqAvailable} from './ai-capabilities.js';
import {createConsentStore,AI_CONSENT_PREFIX} from './consent.js';
import {askConfirmation,cancelConfirmation,confirmationOpen} from './interaction.js';
import {registerPWA,installStatus,requestInstall,syncUpdateUi} from './pwa.js';

const app=document.getElementById('app');
const captureViews=new Set(['photo-source','capture','review','draft-restore']);
const regularViews=new Set(['home','history','rolling','repeat','expenditure','settings','target-settings','budget-profile','ai-settings','about','install','backup']);
let targets=EMPTY_TARGETS(),targetsConfigured=false,adaptiveEnergy=EMPTY_ADAPTIVE(),nativeActive=null,expenseType=null;
const nativeOrigin=()=>window.location.origin==='https://appassets.androidplatform.net'&&typeof window.EatTrioNative?.postMessage==='function';
function applyBundle(bundle){state=bundle.state;targets=bundle.targets;targetsConfigured=bundle.targetsConfigured===true;adaptiveEnergy=bundle.adaptiveEnergy??EMPTY_ADAPTIVE();}
let energyDetail=false,energyOrigin=null,directPickerContext=null,keyboardBaseline=null;
let store,state,date=todayKey(),view='home',activeDraftId=null,notice='',backupIncoming=null,backupPreview=null;
let pending={},pendingFor=null,pendingRevision=null,inFlightPatch=null,invalidFields=new Set(),timer=null;
let busy=false,serial=Promise.resolve(),photoSeq=0;
let latestToday=todayKey(),install=installStatus(),lastDraftView='capture';
const age=new Map(); // generation tokens for requests in this tab; never persisted or sent.
const own=(obj,k)=>Object.prototype.hasOwnProperty.call(obj,k);
const currentDraft=()=>state?.drafts.find(d=>d.id===activeDraftId)||null;
let voiceDraftId=null,voiceLastStatus='',voiceAttachment=null,voicePermit=null;
const aiConsents=createConsentStore();let aiAvailability=null;
function applyVoiceDescription(text,id,{replace=false,automatic=false}={}){
 if(busy||confirmationOpen()||view!=='capture'||id!==activeDraftId||currentDraft()?.mode!=='voice')return false;
 const field=app.querySelector('[data-draft-field="note"]');if(!field)return false;
 const existing=field.value.trim();let base=replace?'':existing;
 if(automatic&&existing){if(voiceAttachment?.id!==id||existing!==voiceAttachment.combined)return false;base=voiceAttachment.base;}
 const combined=base?base+'\n'+text:text;if(combined.length>2000)return false;
 field.value=combined;void draftInput(field);if(!(pendingFor===id&&pending.note===combined||inFlightPatch?.id===id&&inFlightPatch.patch.note===combined||currentDraft()?.note===combined)){field.value=existing;return false;}voiceAttachment={id,base,combined};return true;
}
const voice=createVoiceController({onChange:v=>{
 if(view!=='capture'||voiceDraftId!==activeDraftId||currentDraft()?.mode!=='voice')return;
 if(v.status==='recording'&&voiceLastStatus==='recording'){
  const t=app.querySelector('[data-voice-timer]');if(t)t.textContent=v.duration+' / 45 sec';return;
 }
 voiceLastStatus=v.status;render({preserve:true});
},onTranscriptReady:(text,id)=>applyVoiceDescription(text,id,{automatic:true}),onTranscript:(text,id,options)=>applyVoiceDescription(text,id,options)});
function cancelVoice(){voice.cancel({notify:false});voiceDraftId=null;voiceLastStatus='';voiceAttachment=null;}
let photoRequest=null,photoMessage='',photoGroqOffer=null;
function cancelPhotoAnalysis(){if(photoRequest){photoRequest.abort.abort();photoRequest=null;}photoMessage='';photoGroqOffer=null;}
async function requestAnalysis(kind,enable=false,route='primary'){
 const active=currentDraft();
 if(photoRequest||busy||view!=='capture'||!active||kind==='photo'&&active.mode!=='photo'||kind==='text'&&!['text','voice'].includes(active.mode))return;
 if(!['primary','groq'].includes(route)||route==='groq'&&(photoGroqOffer?.id!==active.id||photoGroqOffer?.kind!==kind))return;
 if(navigator.onLine===false){photoMessage='Offline. Enter nutrition manually or reconnect.';render({preserve:true});return;}
 const note=(app.querySelector('[data-draft-field="note"]')?.value||'');
 const name=(app.querySelector('[data-draft-field="name"]')?.value||'');
 const description=note.trim()||name.trim();
 if(kind==='photo'&&note.length>1200){photoMessage='Photo analysis accepts a note of up to 1,200 characters. Shorten it or enter nutrition manually.';render({preserve:true});return;}
 if(kind==='text'&&!description){photoMessage='Describe what you ate, including quantities if you know them.';render({preserve:true});return;}
 const voiceStatus=voice.state().status;
 if(active.mode==='voice'&&(['requesting','recording','finalizing','transcribing'].includes(voiceStatus)||voiceStatus==='review'&&!voice.state().transcriptApplied)){photoMessage='Finish or review the recording first.';render({preserve:true});return;}
 const consentKind=route==='groq'?'groq-'+kind:kind;
 if(!aiConsents.has(consentKind)&&!enable){photoMessage='Enable this optional AI action first, or enter manually.';render({preserve:true});return;}
 const once=enable&&!aiConsents.enable(consentKind); // exactly this explicit action if storage is unavailable
 const request={id:activeDraftId,abort:new AbortController(),kind,consentKind};photoRequest=request;photoMessage='';photoGroqOffer=null;
 const authorize=()=>photoRequest===request&&!request.abort.signal.aborted&&(once||aiConsents.has(consentKind));
 render({preserve:true});
 const timer=setTimeout(()=>request.abort.abort('timeout'),100000);
 try{
  const snapshot=await run(async()=>{await flushPending();const d=currentDraft();if(photoRequest!==request||d?.id!==request.id||view!=='capture')return null;
   const a=kind==='photo'?state.assets.find(x=>x.id===d.assetId):null;
   if(kind==='photo'&&!a)throw Error('No prepared photo');
   return {draft:structuredClone(d),asset:a?structuredClone(a):null};
  });
  if(!snapshot||photoRequest!==request)return;
  const result=kind==='photo'?await analyzePhoto({asset:snapshot.asset,note:snapshot.draft.note,consent:true,authorize,route,signal:request.abort.signal}):
   await analyzeText({text:snapshot.draft.note.trim()||snapshot.draft.name.trim(),consent:true,authorize,route,signal:request.abort.signal});
  await run(async()=>{
   if(photoRequest!==request||activeDraftId!==request.id||view!=='capture')return;
   await flushPending();const d=currentDraft();
   if(d?.revision!==snapshot.draft.revision||d?.assetId!==snapshot.draft.assetId){photoMessage='Draft changed while estimating. No estimate was applied. Analyze again or enter manually.';return;}
   if(Object.values(d.base).some(x=>x!==null)&&!await confirmAction('Replace the current draft nutrition numbers with this estimate? Saved meals will not change.','Replace values')){photoMessage='Existing nutrition values unchanged.';return;}
   if(photoRequest!==request||currentDraft()?.id!==request.id||currentDraft()?.revision!==snapshot.draft.revision)return;
   const assumptions=(route==='groq'?'Groq '+(kind==='photo'?'preview ':'')+'AI estimate assumptions: ':'AI estimate assumptions: ')+result.portionLabel+'. '+result.uncertainty;
   const combined=d.note.trim()?d.note.trim()+'\n\n'+assumptions:assumptions;
   // Do not truncate user-provided text. The result notice always displays the assumptions;
   // if the 2,000-character note is already full, preserve the original unchanged.
   const patch={name:d.name.trim()?d.name:result.name.trim(),...(combined.length<=2000?{note:combined}:{}),'portion.amount':1,'portion.baseAmount':1,'portion.unit':'serving','base.kcal':result.kcal,'base.protein':result.protein,'base.fiber':result.fiber,'provenance.kcal':result.kcal===null?'unknown':'estimate','provenance.protein':result.protein===null?'unknown':'estimate','provenance.fiber':result.fiber===null?'unknown':'estimate'};
   request.applying=true;await mutate(s=>{if(photoRequest!==request)throw Error('Cancelled');return applyDraftPatch(s,d.id,d.revision,patch,nowISO());});
   if(photoRequest!==request||activeDraftId!==request.id||view!=='capture')return;
   photoRequest=null;lastDraftView='review';notice=assumptions+' Confirm or edit all values before saving.';navigate('review',{keepNotice:true});
  });
 }catch(error){
  if(photoRequest===request){
   // Provider capacity alone, explicitly typed by the primary POST, allows
   // an outbound-free capability check for a separate optional route.
   if(route==='primary'&&authorize()&&mayOfferGroq(error,kind)&&await groqAvailable(kind,globalThis.fetch,request.abort.signal)&&authorize()&&currentDraft()?.id===request.id&&view==='capture')photoGroqOffer={id:request.id,kind};
   photoMessage=aiFailureMessage(error,kind);
  }
 }
 finally{clearTimeout(timer);if(photoRequest===request){photoRequest=null;if(view==='capture'&&activeDraftId===request.id)render({preserve:true});}}
}


const confirmAction=askConfirmation;
const errorMessage=e=>{
 const text=String(e?.message||'');
 if(text==='INVALID_TARGETS')return 'Enter positive numeric targets or leave a field blank.';
 if(text==='INVALID_ADAPTIVE_ENERGY')return 'Enter a valid adult profile (age 19–78, weight kg, height cm), or a nonnegative active calorie value.';
 if(text==='ADAPTIVE_CHANGED')return 'Energy settings changed elsewhere. Reopen the day before saving.';
 if(text==='TARGETS_CHANGED')return 'Targets changed in another tab. Reopen Settings before saving.';
 if(text==='QuotaExceededError'||e?.name==='QuotaExceededError'||/ASSET_TOTAL_TOO_LARGE|BACKUP_TOO_LARGE/.test(text))return 'Storage is full or the backup is too large. Existing saved records remain. Export first or free space; retry.';
 if(text==='BACKUP_CONFLICT')return 'Backup conflicts with existing records. Nothing was imported.';
 if(/^(?:INVALID_|UNSUPPORTED_|DUPLICATE_|MISSING_ASSET|ASSET_|INDEXEDDB_|STORE_)/.test(text)) return 'The data could not be saved or validated. Existing records remain. Check the fields or try a verified backup.';
 return text||'The action could not be completed. Existing saved records remain.';
};
function shadow(){
  if(!state||!pendingFor||(!Object.keys(pending).length&&!inFlightPatch))return state;
  const s=structuredClone(state),d=s.drafts.find(x=>x.id===pendingFor);if(!d)return s;
  for(const [k,v] of Object.entries({...inFlightPatch?.patch,...pending})){
    if(k.includes('.')){let [a,b]=k.split('.');d[a][b]=v;}else d[k]=v;
    if(k.startsWith('base.')){const m=k.split('.')[1];if(v===null)d.provenance[m]='unknown';else if(d.provenance[m]==='unknown')d.provenance[m]='manual';else if(['estimate','edited'].includes(d.provenance[m]))d.provenance[m]='edited';}
  }
  for(const m of ['kcal','protein','fiber']){if(d.base[m]===null)d.provenance[m]='unknown';else if(d.provenance[m]==='unknown')d.provenance[m]='manual';}
  return s;
}
let mainNavResize=null,captureFooterResize=null;
function syncKeyboardDock(){
 const page=app.querySelector('.page-home'),capture=app.querySelector('.capture-screen'),vv=window.visualViewport;
 const field=document.activeElement,editing=!!field?.matches?.('input:not([type=file]),textarea,[contenteditable=true]');
 const height=vv?.height??window.innerHeight,width=vv?.width??window.innerWidth;
 const sameWidth=keyboardBaseline&&Math.abs(width-keyboardBaseline.width)<40;
 const keyboard=editing&&((window.innerHeight-height>100)||(sameWidth&&keyboardBaseline.height-height>100));
 page?.classList.toggle('keyboard-open',Boolean(keyboard));
 // Android commonly resizes only the visual viewport. Keep the explicit
 // action above its lower edge; if the layout itself resized, inset is zero.
 if(capture){const inset=keyboard?Math.max(0,window.innerHeight-height-(vv?.offsetTop||0)):0;capture.style.setProperty('--capture-keyboard-inset',Math.ceil(inset)+'px');}
}
function measureCaptureFooter(){
 captureFooterResize?.disconnect();captureFooterResize=null;
 const screen=app.querySelector('.capture-screen'),footer=screen?.querySelector('.capture-primary');
 if(!footer)return;
 const measure=()=>{if(footer.isConnected){screen.style.setProperty('--capture-footer-height',Math.ceil(footer.getBoundingClientRect().height)+'px');syncKeyboardDock();}};
 measure();
 if(typeof ResizeObserver==='function'){captureFooterResize=new ResizeObserver(measure);captureFooterResize.observe(footer);}
}
function measureMainNavigation(){
 mainNavResize?.disconnect();mainNavResize=null;
 const page=app.querySelector('.page-home,.page-history,.page-settings'),nav=page?.querySelector(':scope > .bottom-nav'),dock=page?.querySelector(':scope > .action-dock');
 if(!nav)return;
 const measure=()=>{
  if(!nav.isConnected)return;
  page.style.setProperty('--main-nav-height',Math.ceil(nav.getBoundingClientRect().height)+'px');
  if(dock)page.style.setProperty('--action-dock-height',Math.ceil(dock.getBoundingClientRect().height)+'px');
 };
 syncKeyboardDock();measure();
 if(typeof ResizeObserver==='function'){mainNavResize=new ResizeObserver(measure);mainNavResize.observe(nav);if(dock)mainNavResize.observe(dock);}
}
function openEnergyDetail(origin){
 if(view!=='home'||busy||energyDetail)return;
 energyDetail=true;energyOrigin=origin;render({preserve:true});
}
function closeEnergyDetail(){
 if(!energyDetail)return;
 const origin=energyOrigin;
 energyDetail=false;energyOrigin=null;render({preserve:true});
 const trigger=[...app.querySelectorAll('[data-detail-trigger]')].find(e=>e.dataset.detailTrigger===origin);
 trigger?.focus({preventScroll:true});
}
function render({preserve=false}={}){
 if(!state)return;
 if(nativeActive?.date!==date)nativeActive=null;
 const previous=document.activeElement, field=preserve?previous?.dataset?.draftField:null;
 let selection=null;try{if(field&&typeof previous.selectionStart==='number')selection=[previous.selectionStart,previous.selectionEnd];}catch{}
 const y=window.scrollY;
 const disclosures=preserve?[...app.querySelectorAll('details[data-disclosure][open]')].map(x=>x.dataset.disclosure):[];
 const invalidInputs=preserve?new Map([...app.querySelectorAll('[data-draft-field][aria-invalid=true]')].map(x=>[x.dataset.draftField,x.value])):new Map();
 const ctx={state:shadow(),targets,targetsConfigured,adaptiveEnergy,nativeActive,nativeCapable:nativeOrigin(),expenseType,date,view,energyDetail,activeDraftId,notice,installStatus:install,backupPreview,selectedMealId:null,repeatTab:null,voiceState:voice.state(),consents:aiConsents.snapshot(),aiAvailability,photoState:{busy:!!photoRequest,message:photoMessage,groqAvailable:navigator.onLine!==false&&photoGroqOffer?.id===activeDraftId&&photoGroqOffer?.kind===(currentDraft()?.mode==='photo'?'photo':'text')}};
 try{app.innerHTML=captureViews.has(view)?renderCapture(ctx):renderScreen(ctx);}
 catch(e){app.replaceChildren();const section=document.createElement('main');section.className='page';const h=document.createElement('h1');h.textContent='Review your local diary';const p=document.createElement('p');p.textContent='A display issue occurred. Saved records remain. Reopen EatTrio or export from a supported browser.';section.append(h,p);app.append(section);console.error('EatTrio render failed.');}
 if(disclosures.length)for(const el of app.querySelectorAll('details[data-disclosure]'))if(disclosures.includes(el.dataset.disclosure))el.open=true;
 for(const el of app.querySelectorAll('[data-draft-field]'))if(invalidFields.has(el.dataset.draftField)){el.setAttribute('aria-invalid','true');if(invalidInputs.has(el.dataset.draftField))el.value=invalidInputs.get(el.dataset.draftField);}
 measureMainNavigation();measureCaptureFooter();
 const dialog=app.querySelector('.energy-dialog');
 if(energyDetail&&dialog){
  if(typeof dialog.showModal==='function'){dialog.showModal();dialog.querySelector('[data-action="close-energy-detail"]')?.focus({preventScroll:true});}
  else{dialog.open=true;dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');for(const e of dialog.parentElement.children)if(e!==dialog)e.inert=true;dialog.querySelector('[data-action="close-energy-detail"]')?.focus({preventScroll:true});}
 }
 if(preserve){window.scrollTo(0,y);if(field){const el=[...app.querySelectorAll('[data-draft-field]')].find(x=>x.dataset.draftField===field);if(el){el.focus({preventScroll:true});if(selection)try{el.setSelectionRange(...selection)}catch{}}}}
 else window.scrollTo(0,0);
 updateBusy();updateSaveStatus();syncUpdateUi(app,install,prepareAppUpdate);syncKeyboardDock();updatePreview();
}
// Only an idle diary view can explicitly activate a verified app update.
// Flush and freeze the active page before the waiting worker checks sole-window ownership.
function appUpdateSafe(){return ['home','history'].includes(view)&&!activeDraftId&&!photoRequest&&voice.state().status==='idle'&&!age.size&&!directPickerContext&&!energyDetail&&!invalidFields.size&&!confirmationOpen();}
async function prepareAppUpdate(){
 if(busy||!appUpdateSafe())return {allowed:false};
 busy=true;app.inert=true;updateBusy();
 const release=()=>{app.inert=false;busy=false;updateBusy();};
 try{
  await run(()=>flushPending());
  if(!appUpdateSafe()||pendingFor||inFlightPatch){release();return {allowed:false};}
  return {allowed:true,release};
 }catch{release();return {allowed:false};}
}
function updateSaveStatus(failure=false){
 const out=app.querySelector('[data-draft-status]');if(!out)return;
 out.textContent=failure?'Draft changes not saved. Retry before leaving.':invalidFields.size?'Correct invalid fields.':pendingFor||inFlightPatch?'Saving draft…':'Draft saved';
}
function updateBusy(){
 for(const el of app.querySelectorAll('[data-action="save-meal"],[data-draft-field],#expenditure-form input,#expenditure-form button[type="submit"],#energy-profile-form input,#energy-profile-form select,#energy-profile-form button[type="submit"],.action-dock button'))el.disabled=busy;
 app.setAttribute('aria-busy',busy?'true':'false');
}
function setNotice(text){notice=text;render({preserve:captureViews.has(view)});}
function showCaptureNotice(text){
 notice=text;
 if(!captureViews.has(view)){render({preserve:true});return;}
 let out=app.querySelector('[data-capture-notice]');
 if(!out){out=document.createElement('p');out.className='notice';out.setAttribute('role','status');out.dataset.captureNotice='';const marker=app.querySelector('.capture-title');if(marker)marker.after(out);else app.querySelector('h1')?.after(out);}
 if(out)out.textContent=text;
}
function updatePhotoPreview(prepared){
 const wrap=app.querySelector('[data-photo-preview]');
 if(!wrap)return;
 const img=document.createElement('img');img.className='meal-photo';img.src='data:'+prepared.mime+';base64,'+prepared.data;img.alt='Local draft meal photo';img.decoding='async';wrap.replaceChildren(img);
 const replace=app.querySelector('[data-action="replace-photo"]');if(replace)replace.textContent='Replace photo';
 const analyze=app.querySelector('[data-action="analyze-photo"],[data-action="enable-analyze-photo"]');if(analyze)analyze.disabled=false;
}

function navigate(next,{push=true,keepNotice=false}={}){
 if(!regularViews.has(next)&&!captureViews.has(next))return;
 energyDetail=false;energyOrigin=null;
 if(next!=='home')directPickerContext=null;
 if(next!=='capture'||voiceDraftId!==activeDraftId)cancelVoice();
 if(next!=='capture'||photoRequest&&photoRequest.id!==activeDraftId)cancelPhotoAnalysis();
 if(!keepNotice)notice='';
 if(view!==next&&push)history.pushState({view:next},'');
 view=next;if(next!=='expenditure')expenseType=null;render();
}
function run(task){
 const result=serial.then(task);
 serial=result.catch(()=>{});
 return result;
}
async function mutate(mutator){state=await store.update(mutator);return state;}
function scheduleFlush(){updateSaveStatus();clearTimeout(timer);timer=setTimeout(()=>run(async()=>{try{await flushPending(false);}catch(e){setNotice('Draft not saved: '+errorMessage(e));updateSaveStatus(true);}}),0);}
async function flushPending(requireValid=true){
 clearTimeout(timer);timer=null;
 if(requireValid&&invalidFields.size)throw new Error('Correct the highlighted invalid field before leaving or saving.');
 if(!pendingFor||Object.keys(pending).length===0)return;
 const id=pendingFor, rev=pendingRevision, patch={...pending};
 // Remove only the captured patch. Later edits remain and pick up the new revision.
 pending={};inFlightPatch={id,patch};updateSaveStatus();
 try{
  await mutate(s=>{applyDraftPatch(s,id,rev,patch,nowISO());});
  if(pendingFor===id){
   const d=state.drafts.find(x=>x.id===id);pendingRevision=d?.revision??null;
   if(!Object.keys(pending).length){pendingFor=null;pendingRevision=null;}
  }
  inFlightPatch=null;updateSaveStatus();updatePreview();
 }catch(e){
  if(pendingFor===id||pendingFor===null){pendingFor=id;pendingRevision=rev;pending={...patch,...pending};}
  inFlightPatch=null;updateSaveStatus(true);throw e;
 }
}
function markInvalid(el,invalid){
 const k=el.dataset.draftField;
 if(invalid){invalidFields.add(k);el.setAttribute('aria-invalid','true');}
 else{invalidFields.delete(k);el.removeAttribute('aria-invalid');}updateSaveStatus();if(invalid)updatePreview();
}
function updatePreview(){
 const d=shadow()?.drafts.find(x=>x.id===activeDraftId);if(!d)return;
 const ratioNumber=d.portion.amount/d.portion.baseAmount;
 let totals,warning='';try{totals=portionTotals(d);}catch{totals=null;warning='Check the amount and reference values.';}
 if(invalidFields.has('portion.amount')||invalidFields.has('portion.baseAmount'))warning='Correct the amount or reference. Values shown are last valid totals.';
 const warningEl=app.querySelector('[data-review-warning]');if(warningEl){warningEl.hidden=!warning;warningEl.textContent=warning;}
 for(const metric of ['kcal','protein','fiber']){
  const base=d.base[metric],value=totals?totals[metric]:null;
  const reference=app.querySelector('[data-draft-field="base.'+metric+'"]');
  const totalInput=app.querySelector('[data-draft-field="total.'+metric+'"]');
  const source=app.querySelector('[data-draft-field="provenance.'+metric+'"]');
  const out=app.querySelector('[data-capture-total="'+metric+'"]');
  if(out)out.textContent=value===null?'Unknown':fmtNumber(value,2)+' '+(metric==='kcal'?'kcal':'g');
  if(reference&&reference!==document.activeElement&&!invalidFields.has('base.'+metric))reference.value=base===null?'':String(base);
  if(totalInput&&totals&&totalInput!==document.activeElement&&!invalidFields.has('total.'+metric))totalInput.value=consumedInputValue(value);
  if(source&&source!==document.activeElement)source.value=d.provenance[metric];
 }
 const qualifier=app.querySelector('.review-estimate');if(qualifier)qualifier.textContent=Object.values(d.provenance).some(v=>v==='estimate'||v==='edited')?'AI estimate · check values':'';
 const ratio=app.querySelector('[data-capture-ratio]');if(ratio)ratio.textContent=Number.isFinite(ratioNumber)&&ratioNumber>0?fmtNumber(ratioNumber,2)+'×':'Unknown';
 const unit=app.querySelector('[data-portion-unit]');if(unit)unit.textContent=d.portion.unit==='g'?'g':'serving'+(d.portion.amount===1?'':'s');
 const dateOut=app.querySelector('[data-review-date]');if(dateOut)dateOut.textContent=d.date.split('-').reverse().join('-')+' · '+d.time;
}
async function draftInput(el){
 let key=el.dataset.draftField;const d=currentDraft();if(!d||!key||busy)return;
 const effective=shadow().drafts.find(x=>x.id===d.id);let value=el.value,valid=true;
 let consumed=key.startsWith('total.');
 if(consumed){
   const m=key.split('.')[1],limit=m==='kcal'?100000:10000;
   const r=effective.portion.amount/effective.portion.baseAmount;
   // Reject malformed, invalid ratio, invalid pending portion and technical
   // bounds; never silently change units or interpret an invalid empty number
   // field as unknown. Exact zero is known, blank is unknown.
   if(!['kcal','protein','fiber'].includes(m)||!Number.isFinite(r)||r<=0||invalidFields.has('portion.amount')||invalidFields.has('portion.baseAmount')||el.validity.badInput||!el.validity.valid){markInvalid(el,true);return;}
   if(value==='')value=null;
   else{const total=Number(value),raw=total/r;
    if(!Number.isFinite(total)||total<0||total>limit||!Number.isFinite(raw)||raw<0||raw>limit||(total>0&&raw===0)||raw*r>limit){markInvalid(el,true);return;}
    // An untouched computed measurement must never change its provenance
    // or precision simply because it was focused or re-rendered.
    const prior=effective.base[m]===null?null:effective.base[m]*r,shown=consumedInputValue(prior);
    if(prior!==null&&(total===prior||shown!==''&&total===Number(shown))){markInvalid(el,false);return;}
    value=raw;
   }
   key='base.'+m;
   if(value===effective.base[m]){markInvalid(el,false);return;}
 }else if(key.startsWith('base.')||key==='portion.amount'||key==='portion.baseAmount'){
  if(value===''&&key.startsWith('base.')&&!el.validity.badInput)value=null;
  else{value=Number(value);valid=el.validity.valid&&!el.validity.badInput&&Number.isFinite(value)&&value>=0&&value<=(key==='base.kcal'||key.startsWith('portion.')?100000:10000)&&(!key.startsWith('portion.')||value>0);}
 }else if(key==='date')valid=validDate(value)&&value<=todayKey();
 else if(key==='time')valid=/^([01]\d|2[0-3]):[0-5]\d$/.test(value);
 if(!valid){markInvalid(el,true);return;}
 if(key==='portion.unit'&&value!==d.portion.unit){
   if(Object.values(effective.base).some(x=>x!==null)){const before=effective.portion.unit;el.value=before;if(!await confirmAction('Changing the unit does not convert values. Continue only if the numbers use this reference unit.','Change unit'))return;
    if(currentDraft()?.id!==d.id||busy||!el.isConnected)return;el.value=value;}
 }
 markInvalid(el,false);
 if(pendingFor!==d.id){pendingFor=d.id;pendingRevision=currentDraft()?.revision??d.revision;pending={};}
 if(key.startsWith('provenance.')&&value==='unknown'){
   const metric=key.split('.')[1];pending['base.'+metric]=null;const field=app.querySelector('[data-draft-field="base.'+metric+'"]');if(field)field.value='';
 }
 if(key.startsWith('provenance.')&&value!=='unknown'){
   const metric=key.split('.')[1],current=own(pending,'base.'+metric)?pending['base.'+metric]:effective.base[metric];
   if(current===null){el.value='unknown';return;}
 }
 if(key.startsWith('base.')){
   const metric=key.split('.')[1],source=app.querySelector('[data-draft-field="provenance.'+metric+'"]');
   if(value===null){pending['provenance.'+metric]='unknown';if(source)source.value='unknown';}
   else if(effective.provenance[metric]==='unknown'){pending['provenance.'+metric]='manual';if(source)source.value='manual';}
   else if(['estimate','edited'].includes(effective.provenance[metric])){pending['provenance.'+metric]='edited';if(source)source.value='edited';}
   // Two UI inputs represent the same stored reference. A valid correction
   // through either one clears only the peer validation error for that metric.
   const peer=app.querySelector('[data-draft-field="'+(consumed?'base.':'total.')+metric+'"]');
   if(peer)markInvalid(peer,false);
 }
 pending[key]=value;if(key==='date'||key==='time'){const visible=app.querySelector('[data-draft-display="'+key+'"]');if(visible)visible.textContent=key==='date'?value.split('-').reverse().join('-'):value;}notice='';scheduleFlush();updatePreview();
}
function recoverDraft(d,showRecovery=true){
 activeDraftId=d.id;date=d.date;invalidFields.clear();
 const next=d.targetId||d.mode==='repeat'||Object.values(d.base).some(x=>x!==null)?'review':'capture';
 lastDraftView=next;navigate(showRecovery?'draft-restore':next);
}
async function newDraft(mode,source=null,target=null,{directPhoto=false}={}){
 await flushPending();
 const id=newId(),now=nowISO();const args={id,date,time:timeNow(),mode,now,target};
 const d=source?repeatAsDraft(source,args):makeDraft(args);
 await mutate(s=>s.drafts.push(d));
 activeDraftId=id;date=d.date;invalidFields.clear();lastDraftView=source||target?'review':'capture';
 navigate(source||target?'review':mode==='photo'&&!directPhoto?'photo-source':'capture');
 return d.id;
}
async function onPhoto(file,expectedDraftId=currentDraft()?.id){
 if(!file||!expectedDraftId)return;
 let ident,gen,seq;
 try{await run(async()=>{
  await flushPending();
  const d=currentDraft();if(!d||d.id!==expectedDraftId)return;
  ident=d.id;seq=++photoSeq;age.set(ident,seq);
  await mutate(s=>{const x=s.drafts.find(q=>q.id===ident);if(!x||x.revision!==d.revision)throw new Error('Draft changed elsewhere.');x.generation++;x.revision++;x.updatedAt=nowISO();gen=x.generation;});
  lastDraftView='capture';notice='Preparing photo locally… You can type the meal details now. Keep this tab open until it is saved.';navigate('capture',{keepNotice:true});
 });}catch(e){setNotice(errorMessage(e));return;}
 if(!ident)return;
 try{
  const prepared=await prepareImage(file);
  await run(async()=>{
   if(age.get(ident)!==seq)return;
   // Save any pending input first if this draft is displayed.
   if(activeDraftId===ident)await flushPending(false);
   const assetId=newId(),when=nowISO();let accepted=false,beforeRevision=null;
   await mutate(s=>{const d=s.drafts.find(x=>x.id===ident);if(!d||d.generation!==gen)return;beforeRevision=d.revision;
     s.assets.push({id:assetId,...prepared,createdAt:when});d.assetId=assetId;d.revision++;d.updatedAt=when;pruneAssets(s);accepted=true;});
   if(accepted&&pendingFor===ident&&pendingRevision===beforeRevision){pendingRevision=state.drafts.find(x=>x.id===ident)?.revision??null;scheduleFlush();}
   age.delete(ident);
   if(accepted&&activeDraftId===ident){updatePhotoPreview(prepared);notice='';if(app.querySelector('[data-capture-notice]')?.textContent.startsWith('Preparing photo'))app.querySelector('[data-capture-notice]')?.remove();updateSaveStatus();}
  });
 }catch(e){if(age.get(ident)===seq){age.delete(ident);if(activeDraftId===ident)showCaptureNotice('Photo not saved: '+errorMessage(e)+' Enter nutrition manually or choose another photo.');}}
}
// The two persistent native file controls outlive home re-renders caused by
// visibility changes while the OS camera/file chooser is open. A draft is
// created only after a real file selection, never on a cancelled chooser.
const directPickers=new Map();
for(const source of ['gallery','camera']){
 const input=document.createElement('input');input.type='file';input.id='direct-'+source+'-file';
 input.accept=PHOTO_INPUT_TYPES;input.hidden=true;if(source==='camera')input.setAttribute('capture','environment');
 input.addEventListener('cancel',()=>{
  if(directPickerContext?.source!==source)return;
  directPickerContext=null;input.value='';app.querySelector('[data-dock-action="'+source+'"]')?.focus({preventScroll:true});
 });
 input.addEventListener('change',()=>{
  const file=input.files?.[0],context=directPickerContext;input.value='';
  if(context?.source!==source)return;
  directPickerContext=null;
  if(!file||view!=='home'||date!==context.date||energyDetail||busy)return;
  busy=true;updateBusy();
  run(async()=>{if(view!=='home'||date!==context.date)return null;return newDraft('photo',null,null,{directPhoto:true});})
   .catch(e=>{setNotice(errorMessage(e));return null;})
   .then(id=>{busy=false;updateBusy();if(id&&currentDraft()?.id===id&&view==='capture')void onPhoto(file,id);});
 });
 document.body.append(input);directPickers.set(source,input);
}
function openDirectPicker(source){
 const input=directPickers.get(source);
 if(busy||view!=='home'||energyDetail||!input)return;
 directPickerContext={source,date};input.value='';
 // Keep the native chooser call on the actual user activation stack.
 try{input.click();}catch(e){directPickerContext=null;setNotice('Photo chooser unavailable. Try again or use text entry.');}
}
async function perform(action,el){
 switch(action){
 case 'nav': await flushPending();if(el.dataset.view==='expenditure')expenseType=['active','total'].includes(el.dataset.energyType)?el.dataset.energyType:null;if(el.dataset.view==='home'&&!captureViews.has(view)&&view!=='expenditure')date=todayKey();navigate(el.dataset.view);break;
 case 'today': await flushPending();activeDraftId=null;invalidFields.clear();date=todayKey();navigate('home');break;
 case 'home-date': await flushPending();if(view==='home'&&validDate(el.dataset.date)&&el.dataset.date<=todayKey()){date=el.dataset.date;render();}break;
 case 'date': await flushPending();if(validDate(el.dataset.date)&&el.dataset.date<=todayKey()){date=el.dataset.date;navigate('history');}break;
 case 'capture': await newDraft(el.dataset.mode);break;
 case 'resume': {await flushPending();const d=state.drafts.find(x=>x.id===el.dataset.id)||currentDraft();if(d)recoverDraft(d,false);break;}
 case 'back-draft': await flushPending();activeDraftId=null;invalidFields.clear();navigate('home');break;
 case 'replace-photo': await flushPending();if(currentDraft()){age.delete(activeDraftId);navigate('photo-source');}break;
 case 'to-review': {await flushPending();const d=currentDraft();if(d&&!d.name.trim()&&d.note.trim()){await mutate(s=>{applyDraftPatch(s,d.id,d.revision,{name:d.note.trim().slice(0,160)},nowISO());});}lastDraftView='review';navigate('review');break;}
 case 'portion-step': {await flushPending();const d=currentDraft();if(!d)break;const step=d.portion.unit==='g'?10:.5;const val=Math.max(d.portion.unit==='g'?1:.25,d.portion.amount+Number(el.dataset.step)*step);await mutate(s=>applyDraftPatch(s,d.id,d.revision,{'portion.amount':val},nowISO()));render({preserve:true});break;}
 case 'discard-draft': {
  const id=el.dataset.id||activeDraftId; if(!id||!await confirmAction('Discard this unfinished draft? Logged meals will not change.','Discard draft'))break;
  if(pendingFor===id){pending={};pendingFor=null;pendingRevision=null;invalidFields.clear();clearTimeout(timer);}
  age.delete(id);await mutate(s=>{s.drafts=s.drafts.filter(d=>d.id!==id);pruneAssets(s);});activeDraftId=null;notice='Draft discarded. Logged food is unchanged.';navigate('home',{keepNotice:true});break;
 }
 case 'save-meal': {
  await flushPending();const d=currentDraft();if(!d)break;validateMeal(d);
  const id=d.id;if(age.has(id)){notice='Photo still preparing. Wait before saving.';render({preserve:true});break;}age.delete(id);
  await mutate(s=>{const latest=s.drafts.find(x=>x.id===id);if(latest)validateMeal(latest);commitDraft(s,id,nowISO(),d.revision);});
  date=d.date;activeDraftId=null;invalidFields.clear();notice=d.targetId?'Meal updated once.':'Meal saved once.';navigate('home',{keepNotice:true});break;
 }
 case 'edit-meal': {await flushPending();const m=state.meals.find(x=>x.id===el.dataset.id);if(m)await newDraft('edit',null,m);break;}
 case 'delete-meal': {
  const id=el.dataset.id,observed=state.meals.find(x=>x.id===id);
  if(!observed||!await confirmAction('Delete this logged meal and its unsaved edit drafts? Other entries and favorites stay unchanged.','Delete meal'))break;
  const editing=currentDraft()?.targetId===id;
  // Do not clear pending changes before the revision-protected delete actually succeeds.
  if(!editing)await flushPending();
  await mutate(s=>{removeMeal(s,id,nowISO(),observed.revision);s.drafts=s.drafts.filter(d=>d.targetId!==id);pruneAssets(s);});
  if(editing){age.delete(activeDraftId);if(pendingFor===activeDraftId){pending={};pendingFor=null;pendingRevision=null;invalidFields.clear();clearTimeout(timer);}}
  activeDraftId=null;notice='Meal deleted. Totals updated.';navigate('history',{keepNotice:true});break;
 }
 case 'retry-draft-save': {await flushPending();notice='Draft saved on this device.';render({preserve:true});break;}
 case 'remove-favorite': {await flushPending();const id=el.dataset.id;if(!await confirmAction('Remove this favorite template? Logged meals stay unchanged.','Remove favorite'))break;await mutate(s=>{s.favorites=s.favorites.filter(f=>f.id!==id);pruneAssets(s);});notice='Favorite removed.';render({preserve:true});break;}
 case 'toggle-favorite': {await flushPending();let added=false;const expected=state.favorites.some(f=>f.id==='fav:'+el.dataset.id||f.id===el.dataset.id);await mutate(s=>{added=toggleFavorite(s,el.dataset.id,nowISO(),expected);});notice=added?'Added to favorites.':'Favorite removed.';render({preserve:true});break;}
 case 'repeat': {await flushPending();const source=(el.dataset.kind==='favorite'?state.favorites:state.meals).find(e=>e.id===el.dataset.id);if(source)await newDraft('repeat',source);break;}
 case 'toggle-day': {
  await flushPending();const key=el.dataset.date||date;if(key!==date||key>todayKey())break;
  const day=state.days.find(d=>d.date===key),complete=!day?.complete,expected={revision:day?.revision??null,mealSignature:mealSignature(state,key)};
  if(complete){const meals=state.meals.filter(m=>m.date===key);if(!await confirmAction(meals.length?'Mark this date as completely logged? Only a whole-day total can cover it in rolling balance.':'Confirm intentionally zero food intake for this date? A missing log is not zero.','Mark complete'))break;}
  await mutate(s=>markDay(s,key,complete,nowISO(),newId(),expected));render({preserve:true});break;
 }
 case 'use-starter-targets': {const bundle=await store.updateTargets(STARTER_TARGETS(),targets);applyBundle(bundle);notice='Starter targets saved. Edit or clear anytime.';render({preserve:true});break;}
 case 'clear-targets': {if(!await confirmAction('Clear all personal nutrition targets? Logged food and expenditure remain unchanged.','Clear targets'))break;const bundle=await store.updateTargets(EMPTY_TARGETS(),targets);applyBundle(bundle);notice='Targets cleared.';render({preserve:true});break;}
 case 'clear-profile': {if(!await confirmAction('Remove the local energy profile? Fixed intake targets and manual records remain.','Remove profile'))break;applyBundle(await store.updateProfile(null,adaptiveEnergy.profile));notice='Energy profile removed.';render({preserve:true});break;}
 case 'active-auto':
 case 'active-manual': {const key=date;if(el.dataset.date!==key)break;const mode=action==='active-auto'?'auto':'manual';await flushPending();const expected=adaptiveEnergy.activeOverrides.find(e=>e.date===key)??null,legacy=state.expenditures.find(e=>e.date===key&&e.type==='active')??null;if(expected||legacy)applyBundle(await store.setActiveMode(key,mode,expected,legacy));else if(mode!=='auto'||!nativeOrigin())break;nativeActive=null;notice=mode==='auto'?(nativeOrigin()?'Automatic active energy selected. Any manual value is retained.':'Saved manual active value excluded from the estimate; it is retained.'):'Saved manual active energy selected.';if(view==='expenditure')navigate('home',{keepNotice:true});else render({preserve:true});if(mode==='auto'&&nativeOrigin())window.dispatchEvent(new CustomEvent('eattrio:active-auto-request',{detail:{date:key}}));break;}
 case 'clear-expenditure': {const expected=state.expenditures.find(e=>e.date===date&&e.type==='total')??null;if(!expected)break;if(!await confirmAction('Clear the manually recorded expenditure for this date? Balance will become unavailable.','Clear expenditure'))break;await mutate(s=>clearExpenditure(s,date,expected));notice='Expenditure cleared.';navigate('home',{keepNotice:true});break;}
 case 'export': {
  await flushPending();const bundle=await store.readBundle();const bytes=exportBackupBundle(bundle.state,bundle.targets,bundle.targetsConfigured,bundle.adaptiveEnergy),url=URL.createObjectURL(new Blob([bytes],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='eattrio-backup-'+todayKey()+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
  notice='Backup download requested. Check your browser’s Downloads and keep the file private.';render({preserve:true});break;
 }
 case 'restore': {
  if(!backupIncoming||!backupPreview||backupPreview.conflicts)break;
  if(!await confirmAction('Add '+backupPreview.added+' new records. '+(backupPreview.targets.adoptsBackupSettings?'Use the backup target settings in place of the illustrative starter values.':backupPreview.targets.added+' target values will be added.')+' '+(backupPreview.adaptiveEnergy?.added??0)+' energy settings will be added. Exact duplicates are skipped. Existing records will not be overwritten.','Restore backup'))break;
  await flushPending();const bundle=await store.restoreBundle(backupIncoming);applyBundle(bundle);backupIncoming=null;backupPreview=null;notice='Backup imported without replacing existing records.';render({preserve:true});break;
 }
 case 'cancel-restore': backupIncoming=null;backupPreview=null;notice='Restore cancelled. No records changed.';render({preserve:true});break;
 case 'check-ai-availability': {const abort=new AbortController(),timer=setTimeout(()=>abort.abort('timeout'),8000);try{aiAvailability=await readAiAvailability(globalThis.fetch,abort.signal);}finally{clearTimeout(timer);}render({preserve:true});break;}
 case 'revoke-ai-consent': {const kind=el.dataset.kind;notice=aiConsents.revoke(kind)?'AI permission revoked. No diary data changed.':'Could not change saved permission. Check browser storage.';render({preserve:true});break;}
 case 'request-install': {const result=await requestInstall();install=installStatus();notice=result.message||'Check your browser installation controls.';render({preserve:true});break;}
 case 'import-file': break; // actual File selection handled by change event
 default:break;
 }
}
async function submitExpense(f){
 const raw=String(f.get('kcal')??'').trim(),key=date,expected=state.expenditures.find(e=>e.date===date)??null;
 if(!raw)throw new Error('Enter a total or active energy value, or use Clear.');
 const kcal=Number(raw),type=String(f.get('type')),coverage=String(f.get('coverage'));
 if(!validDate(key)||key>todayKey())throw new Error('Choose a valid diary date.');
 await flushPending();const expectedOverride=adaptiveEnergy.activeOverrides.find(e=>e.date===key)??null;applyBundle(await store.updateManualEnergy({id:newId(),date:key,kcal,type,coverage,now:nowISO(),expected},expectedOverride));
 notice=type==='active'?'Manual active energy saved for the selected date.':'Total expenditure saved for the selected date.';navigate('home',{keepNotice:true});
}
async function importFile(file){
 if(!file)return;
 if(file.size>36*1024*1024){setNotice('Backup is too large. No records changed.');return;}
 try{const incoming=parseBackupBundle(await file.text());await run(async()=>{await flushPending();const current=await store.readBundle();backupPreview=previewRestoreBundle(current,incoming);backupIncoming=incoming;notice=backupPreview.conflicts?'Conflicts found. No records changed.':'Backup validated. Review the import before confirming.';render({preserve:true});});}
 catch(e){backupIncoming=null;backupPreview=null;setNotice('Backup rejected. '+errorMessage(e)+' No records changed.');}
}
function onAction(el){
 if(el.tagName==='INPUT'||el.tagName==='SELECT')return;
 const action=el.dataset.action;if(!action)return;
 if(action==='direct-photo'){openDirectPicker(el.dataset.source);return;}
 if(action==='energy-detail'){openEnergyDetail(el.dataset.detailTrigger);return;}
 if(action==='close-energy-detail'){closeEnergyDetail();return;}
 if(['analyze-photo','analyze-text','enable-analyze-photo','enable-analyze-text','groq-analyze-text','enable-groq-analyze-text','groq-analyze-photo','enable-groq-analyze-photo'].includes(action)){void requestAnalysis(action.endsWith('photo')?'photo':'text',action.startsWith('enable-'),action.includes('groq')?'groq':'primary');return;}
 if(action==='cancel-photo-analysis'){if(photoRequest?.applying)return;cancelPhotoAnalysis();photoMessage='Analysis cancelled. No values changed.';render({preserve:true});return;}
 if(action.startsWith('voice-')||['enable-voice-send','enable-groq-voice-send','groq-voice-send'].includes(action)){
  if(busy||view!=='capture'||currentDraft()?.mode!=='voice')return;
  if(action==='voice-record'){voiceDraftId=activeDraftId;void voice.start(activeDraftId);}
  else if(action==='voice-stop')voice.stop();
  else if(['voice-send','enable-voice-send','groq-voice-send','enable-groq-voice-send'].includes(action)){
   const route=action.includes('groq')?'groq':'primary',kind=route==='groq'?'groq-voice':'voice';
   if(voice.state().status!=='recorded'||route==='groq'&&!voice.state().groqAvailable)return;
   const enable=action.startsWith('enable-');if(!enable&&!aiConsents.has(kind)){render({preserve:true});return;}
   const permit={kind,once:enable&&!aiConsents.enable(kind)};voicePermit=permit;
   void voice.send(activeDraftId,()=>voicePermit===permit&&!permit.revoked&&(permit.once||aiConsents.has(kind)),route).finally(()=>{if(voicePermit===permit)voicePermit=null;});}
  else if(action==='voice-cancel')voice.cancel();
  else if(action==='voice-use'||action==='voice-replace')voice.use(activeDraftId,{replace:action==='voice-replace'});
  return;
 }
 if(busy)return;busy=true;updateBusy();
 run(()=>perform(action,el)).catch(e=>setNotice(errorMessage(e))).finally(()=>{busy=false;updateBusy();});
}
app.addEventListener('cancel',e=>{if(e.target.matches?.('.energy-dialog')){e.preventDefault();closeEnergyDetail();}},true);
app.addEventListener('click',e=>{
 const dialog=e.target.closest?.('.energy-dialog');
 if(dialog&&e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom){closeEnergyDetail();return;}}
 const el=e.target.closest('[data-action]');if(!el||el.disabled)return;if(el.tagName==='BUTTON')e.preventDefault();onAction(el);});
app.addEventListener('input',e=>{const el=e.target;if(el.matches('[data-voice-transcript]')){voice.edit(el.value);return;}if(el.dataset?.draftField&&el.tagName!=='SELECT')draftInput(el);});
app.addEventListener('change',e=>{
 const el=e.target;
 if(el.dataset?.draftField&&el.tagName==='SELECT')draftInput(el);
 if(el.id==='photo-file'||el.id==='camera-file'){onPhoto(el.files?.[0]);return;}
 if(el.id==='backup-file'){importFile(el.files?.[0]);return;}
 if(el.name==='type'&&el.form?.id==='expenditure-form'){const form=el.form,active=el.value==='active';expenseType=active?'active':'total';form.elements.kcal.value=active?form.dataset.activeKcal:form.dataset.totalKcal;form.elements.coverage.value=active?form.dataset.activeCoverage:form.dataset.totalCoverage;}
 if(el.id==='selected-date'){const val=el.value;if(validDate(val)&&val<=todayKey()){run(async()=>{await flushPending();date=val;render();}).catch(e=>setNotice(errorMessage(e)));}}
});
app.addEventListener('submit',e=>{if(e.target.id==='energy-profile-form'){e.preventDefault();if(busy)return;const values=new FormData(e.target),expected=adaptiveEnergy.profile;busy=true;updateBusy();run(async()=>{applyBundle(await store.updateProfile(profileFromForm(values),expected));notice='Energy profile saved.';render({preserve:true});}).catch(err=>setNotice(errorMessage(err))).finally(()=>{busy=false;updateBusy();});return;}if(e.target.id==='targets-form'){e.preventDefault();if(busy)return;const values=new FormData(e.target),expected={...targets};busy=true;updateBusy();run(async()=>{const bundle=await store.updateTargets(targetsFromForm(values),expected);applyBundle(bundle);notice='Personal targets saved.';render({preserve:true});}).catch(e=>setNotice(errorMessage(e))).finally(()=>{busy=false;updateBusy();});return;}if(e.target.id==='expenditure-form'){e.preventDefault();if(busy)return;const values=new FormData(e.target);busy=true;updateBusy();run(()=>submitExpense(values)).catch(err=>setNotice(errorMessage(err))).finally(()=>{busy=false;updateBusy();});}});
window.addEventListener('popstate',e=>{cancelConfirmation();if(energyDetail){energyDetail=false;energyOrigin=null;}run(async()=>{await flushPending();const next=e.state?.view;if(captureViews.has(next)&&currentDraft())navigate(next,{push:false});else navigate(regularViews.has(next)?next:'home',{push:false});}).catch(e=>setNotice(errorMessage(e)));});
document.addEventListener('visibilitychange',()=>{if(document.hidden)nativeActive=null;if(document.visibilityState==='hidden'){if(voice.state().status==='recording')voice.stop();run(()=>flushPending(false)).catch(()=>{});}else{
 if(view==='capture'&&['voice','photo','text'].includes(currentDraft()?.mode))render({preserve:true});
 const newToday=todayKey();if(date===latestToday&&view==='home'&&!activeDraftId&&!directPickerContext&&!energyDetail)date=newToday;latestToday=newToday;
 run(async()=>{if(!pendingFor&&store){const bundle=await store.readBundle();applyBundle(bundle);if(!captureViews.has(view))render({preserve:true});}}).catch(()=>{});
}});
window.addEventListener('eattrio:native-active',e=>{if(!nativeOrigin()||!state)return;const v=normalizeNativeActive(e.detail,date);if(!v)return;if(JSON.stringify(v)===JSON.stringify(nativeActive))return;nativeActive=v;if((view==='home'||view==='history')&&!confirmationOpen())render({preserve:true});});
window.addEventListener('pagehide',()=>{nativeActive=null;cancelConfirmation();cancelVoice();cancelPhotoAnalysis();run(()=>flushPending(false)).catch(()=>{});});
window.addEventListener('storage',e=>{
 if(e.key!==null&&!e.key?.startsWith(AI_CONSENT_PREFIX))return;
 if(photoRequest&&(e.key===null||e.key===AI_CONSENT_PREFIX+photoRequest.consentKind)&&!aiConsents.has(photoRequest.consentKind))photoRequest.abort.abort('consent-revoked');
 if(voicePermit&&(e.key===null||e.key===AI_CONSENT_PREFIX+voicePermit.kind)&&!aiConsents.has(voicePermit.kind)){voicePermit.revoked=true;voice.abortSend();}
 if(view==='capture'||view==='settings'||view==='ai-settings')render({preserve:true});
});
window.addEventListener('online',()=>{install=installStatus();if(!captureViews.has(view)||view==='capture'&&['voice','photo','text'].includes(currentDraft()?.mode))render({preserve:true});});
window.addEventListener('offline',()=>{install=installStatus();if(!captureViews.has(view)||view==='capture'&&['voice','photo','text'].includes(currentDraft()?.mode))render({preserve:true});});
document.addEventListener('focusin',e=>{
 if((view==='home'||captureViews.has(view))&&e.target.matches?.('input:not([type=file]),textarea,[contenteditable=true]'))keyboardBaseline={width:window.visualViewport?.width??window.innerWidth,height:window.visualViewport?.height??window.innerHeight};
 syncKeyboardDock();
});
document.addEventListener('focusout',()=>queueMicrotask(()=>{if(!document.activeElement?.matches?.('input:not([type=file]),textarea,[contenteditable=true]'))keyboardBaseline=null;syncKeyboardDock();updatePreview();}));
window.visualViewport?.addEventListener('resize',syncKeyboardDock);
window.visualViewport?.addEventListener('scroll',syncKeyboardDock);
window.addEventListener('resize',syncKeyboardDock);
window.addEventListener('eattrio:pwa-status',e=>{install=e.detail||installStatus();if(view==='install')render({preserve:true});else syncUpdateUi(app,install,prepareAppUpdate);});
try{
 store=await openStore();const bundle=await store.readBundle();applyBundle(bundle);history.replaceState({view:'home'},'');render();
 registerPWA().then(s=>{install=s||installStatus();if(view==='install')render({preserve:true});else syncUpdateUi(app,install,prepareAppUpdate);}).catch(()=>{});
}catch(e){app.innerHTML='<main class="page"><h1>EatTrio</h1><p>Local diary storage is unavailable in this browser. No record has been written. Open in a supported browser with site storage enabled.</p></main>';console.error('EatTrio storage initialization failed.');}
