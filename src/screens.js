import {EMPTY_TARGETS,targetProgress} from './targets.js';
import {estimatedBudget,savedManualFor} from './adaptive.js';
import { daySummary,rolling,fmtDate,fmtNumber,fmtSigned,todayKey,dateShift,portionTotals,recentMeals } from './domain.js';

function esc(value=''){
  return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
}
const glyphs={
  camera:'<rect x="3" y="7" width="18" height="14" rx="2"/><path d="m8 7 2-4h4l2 4"/><circle cx="12" cy="14" r="3"/>',
  text:'<path d="M4 5h16M4 11h16M4 17h11"/>',
  gallery:'<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="16" cy="8" r="2"/><path d="m3 17 5-5 4 4 4-5 5 6"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  mic:'<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11v1a7 7 0 0 0 14 0v-1M12 19v3M8 22h8"/>',
  arrow:'<path d="m9 5 7 7-7 7"/>',
  back:'<path d="M20 12H4m7-7-7 7 7 7"/>',
  plus:'<path d="M12 4v16M4 12h16"/>',
  doc:'<path d="M6 3h12v18H6zM9 7h6M9 11h6M9 15h4"/>',
  check:'<path d="m5 12 5 5L20 7"/>',
  empty:'<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
  home:'<path d="m3 11 9-8 9 8v10h-6v-7H9v7H3z"/>',
  history:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-13 5h2m4 0h2"/>',
  settings:'<circle cx="12" cy="12" r="3"/><path d="M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2.1 2.1m8.6 8.6 2.1 2.1M5.6 18.4l2.1-2.1m8.6-8.6 2.1-2.1"/><circle cx="12" cy="12" r="8"/>'

};
const icon=name=>`<svg class="ui-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${glyphs[name]||glyphs.arrow}</svg>`;
const actionAttrs=(action,attrs={})=>`data-action="${esc(action)}" ${Object.entries(attrs).map(([k,v])=>`data-${k}="${esc(v)}"`).join(' ')}`;
const button=(label,action,attrs={},klass='btn-outline',extra='')=>`<button type="button" class="btn ${esc(klass)}" ${actionAttrs(action,attrs)} ${extra}>${esc(label)}</button>`;
const countOf=v=>Array.isArray(v)?v.length:(Number.isFinite(v)?v:0);
const number=(v,d=0)=>v===null||v===undefined?'—':fmtNumber(v,d);
const kcal=v=>v===null||v===undefined?'Unknown':`${number(v)} kcal`;
const dayTime=(stamp)=> {const d=new Date(stamp);return typeof stamp==='string'&&Number.isFinite(d.getTime())?`${fmtDate(localDate(d.getTime()))} · ${new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(d)}`:'Time not recorded';};
const localDate=(stamp)=>{const d=new Date(stamp);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
const localD=(s)=>{const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d,12);};
const titleDate=date=>new Intl.DateTimeFormat('en-US',{weekday:'short',month:'short',day:'numeric'}).format(localD(date));
const portionName=entry=>entry?.name?.trim()||'Untitled meal';
const nutrientLabel=(v,u)=>v===null||v===undefined?'Unknown':`${number(v,1)} ${u}`;
const heading=(index,label,sub='')=>`<div class="section-heading"><h2 class="eyebrow">${esc(label)}</h2>${sub?`<p class="muted">${esc(sub)}</p>`:''}</div>`;
const nav=(view)=>{const current=['target-settings','ai-settings','backup','install','about'].includes(view)?'settings':view;
 return `<nav class="bottom-nav" aria-label="Main navigation">${[['home','Today','home'],['history','History','history'],['settings','Settings','settings']].map(([v,t,g])=>`<button type="button" class="nav-tab" ${actionAttrs('nav',{view:v})} ${current===v?'aria-current="page"':''}>${icon(g)}<span>${t}</span></button>`).join('')}</nav>`;};
const header=(date,secondary=false,returnView='home',view='')=>`<header class="masthead ${secondary?'masthead-secondary':''}">${secondary?`<button type="button" class="btn btn-outline back" ${actionAttrs('nav',{view:returnView})} aria-label="Go back">${icon('back')}</button>`:''}<button type="button" class="brand brand-home" data-action="today" aria-label="EatTrio — go to Today"><img class="brand-lockup" src="./icons/brand-lockup.svg" alt="" decoding="async"></button>${view==='home'?'':`<time class="masthead-date" datetime="${esc(date)}">${esc(fmtDate(date))}</time>`}</header>`;
const title=(text,desc='')=>`<div class="screen-header"><h1>${esc(text)}</h1>${desc?`<p class="muted">${esc(desc)}</p>`:''}</div>`;
function notice(n){
  if(!n)return '';
  if(typeof n==='string')return `<div class="notice" role="status">${esc(n)}</div>`;
  let t=n.message??n.text;
  if(!t)return '';
  return `<div class="notice ${n.kind==='error'||n.type==='error'?'notice-error':''}" role="${n.kind==='error'||n.type==='error'?'alert':'status'}">${esc(t)}</div>`;
}
function footer(view){return nav(view);}
function wrap(ctx,body,options={}){
  const {date,view}=ctx;
  let secondary=options.secondary??!['home','history','settings'].includes(view);
  return `<main class="page page-${esc(view)}${view==='home'&&ctx.energyDetail?' detail-open':''}">${header(date,secondary,options.back||'home',view)}${notice(ctx.notice)}${body}${options.noNav?'':footer(view)}</main>`;
}
function dailyReason(s,date){
  if(s.count===0&&!s.complete)return 'No meals logged. A missing record is not zero intake.';
  if(s.unknown.kcal>0)return 'Some meals have unknown calories.';
  if(!s.expenditure)return 'Enter a comparable total expenditure.';
  if(s.expenditure.type==='active')return 'Active energy is not total expenditure.';
  if(date!==todayKey()&&s.expenditure.coverage!=='whole-day')return 'The saved expenditure covers only part of this day.';
  if(date!==todayKey()&&!s.complete)return 'Mark the historical food log complete to compare the full day.';
  return 'No comparable intake and expenditure pair.';
}
function balanceLabel(s,date){
  if(s.balance===null)return 'Recorded energy balance';
  if(date===todayKey()&&s.expenditure?.coverage==='so-far')return 'Energy balance so far';
  if(date===todayKey()&&s.expenditure?.coverage==='whole-day')return 'Balance vs. whole-day estimate';
  return 'Recorded energy balance';
}
function balanceAria(value){
  if(value===null||value===undefined)return 'Energy balance unavailable';
  const sign=value<0?'negative':value>0?'positive':'zero';
  return `Energy balance, ${sign} ${number(Math.abs(value))} kilocalories`;
}
function intakeLabel(s,metric){const u=s.unknown[metric]||0;return u>0?`Known subtotal · ${Math.max(0,s.count-u)} of ${s.count} entries`:s.count===0?'No meals logged':'Logged intake';}
function expenditureSource(e,date){
  if(!e)return {label:'Total unavailable',detail:`${fmtDate(date)} · No expenditure entered`};
  return {label:e.type==='active'?'Active only · Total unavailable':date===todayKey()&&e.coverage==='whole-day'?'Total expenditure · whole-day estimate':'Total expenditure',detail:`Manual · ${dayTime(e.updatedAt)} · ${e.coverage==='so-far'?'So far':date===todayKey()?'Whole-day estimate':'Whole day'}${e.type==='active'?' · '+kcal(e.kcal):''}`};
}
function knownValue(s,key){return (s.count===0&&!s.complete)||(s.count>0&&s.unknown[key]===s.count)?null:s.intake[key];}
export function targetProgressLabel(summary,targets,key){
 const p=targetProgress(summary,targets,key),unit=key==='kcal'?'kcal':'g';
 if(p.status==='unset')return 'No target set';
 if(p.status==='unknown')return 'Target '+fmtNumber(p.target,1)+' '+unit+' · Intake unknown';
 return (p.status==='partial'?'Known ':'')+fmtNumber(p.actual,1)+' / '+fmtNumber(p.target,1)+' '+unit+' · '+fmtNumber(p.ratio*100)+'%'+(p.status==='partial'?' (partial)':'');
}
// A target is a personal comparison, not an upper health limit. A clipped
// duplicate shares the exact layout of the original content. Its SVG clip
// keeps the actual ratio under strict CSP (no interpolated inline CSS).
function vesselQuantity(value){
 if(value===null)return '—';
 const n=fmtNumber(value,value>0&&value<.1?6:1);
 return value>0&&Number(n.replaceAll(',',''))===0?'<0.000001':n;
}
function vesselPercentage(ratio,partial=false){
 if(partial)return fmtNumber(Math.floor(ratio*100))+'%';
 const n=Math.round(ratio*100);
 if(ratio>0&&n===0)return '<1%';
 if(ratio<1&&n===100)return '<100%';
 if(ratio>1&&n===100)return '>100%';
 return fmtNumber(n)+'%';
}
function targetVessel(s,targets,key,label,budget=null){
 const p=targetProgress(s,targets,key),unit=key==='kcal'?'kcal':'g';
 const noMeals=s.count===0&&!s.complete;
 const actual=noMeals||s.count>0&&s.unknown[key]===s.count||!Number.isFinite(s.intake[key])?null:s.intake[key];
 const partial=actual!==null&&s.unknown[key]>0;
 const ratio=Number.isFinite(p.ratio)?Math.max(0,p.ratio):null;
 const progress=ratio===null?0:Math.min(1,ratio);
 const value=vesselQuantity(actual);
 const actualText=actual===null?'Intake unknown':value+' '+unit;
 const goalLabel=key==='kcal'&&budget?.estimated?'Estimated budget':'Target';
 const targetText=p.target===null?'':(ratio===null?goalLabel+' ':'/ ')+vesselQuantity(p.target)+' '+unit;
 const percent=ratio===null?'':(partial?'≥':'')+vesselPercentage(ratio,partial);
 const status=ratio===null?(actual===null?'Unknown':''):percent;
 const meta=partial?'Known subtotal · partial':noMeals?'No meals logged':'';
 const excess=ratio!==null&&ratio>1?(partial?'≥':'')+'+'+vesselQuantity(actual-p.target)+' '+unit+' over target':'';
 const readable=[label,actualText,p.target===null?'No target set':goalLabel+' '+vesselQuantity(p.target)+' '+unit,ratio===null?'':percent+' of target',meta,excess].filter(Boolean).join(', ');
 const actionable=key==='kcal',tag=actionable?'button':'div';
 const contents=`<span class="vessel-label">${esc(label)}${actionable?`<span class="vessel-chevron" aria-hidden="true">›</span>`:''}</span><strong class="vessel-value">${esc(value)}${actual===null?'':` <small>${unit}</small>`}</strong><span class="vessel-target">${esc(targetText)}</span><span class="vessel-status">${percent?`<span class="vessel-percent">${esc(percent)}</span>`:esc(status)}${partial?`<small>${esc(meta)}</small>`:''}${excess?`<small class="vessel-excess">${esc(excess)}</small>`:''}</span>`;
 return `<${tag}${actionable?' type="button"':''} class="target-vessel target-${key}"${actionable?'':' role="img"'} aria-label="${esc(readable)}"${actionable?' aria-haspopup="dialog" data-action="energy-detail" data-detail-trigger="calories"':''} data-progress-state="${p.status}">
  <svg class="vessel-clip" width="0" height="0" aria-hidden="true" focusable="false"><defs><clipPath id="target-${key}-fill" clipPathUnits="objectBoundingBox"><rect x="0" y="${1-progress}" width="1" height="${progress}"/></clipPath></defs></svg>
  <span class="vessel-copy vessel-copy-base" aria-hidden="true">${contents}</span>
  <span class="vessel-copy vessel-copy-fill" aria-hidden="true">${contents}</span>
 </${tag}>`;
}
function quickTile(entry,kind,compact=false){
  const cap=kind==='favorite'?'Favorite':'Recent';
  if(!entry)return `<div class="quick-card card empty-card"><span class="eyebrow">${cap}</span><p class="muted">${kind==='favorite'?(compact?'Save from History':'Save a favorite from History.'):(compact?'No recent meals':'Log a meal to repeat it here.')}</p></div>`;
  const totals=portionTotals(entry);
  return `<div class="quick-card card"><span class="eyebrow">${cap}</span><strong class="quick-name">${esc(portionName(entry))}</strong><span class="quick-kcal">${esc(kcal(totals.kcal))}</span><button type="button" class="btn ${compact?'btn-soft':'btn-primary'} quick-plus" ${actionAttrs('repeat',{id:entry.id,kind})} aria-label="Repeat ${esc(portionName(entry))} from ${cap.toLowerCase()}">${icon('plus')}</button></div>`;
}
function rollingTiles(state,date,detail=false,compact=false){
  return `<div class="rolling-grid">${[7,30].map(n=>{const r=rolling(state,date,n);const cover=`${r.covered}/${n} days covered`;return `<section class="rolling-card card" aria-label="${n} day balance"><h3 class="eyebrow">${n} days</h3><div class="rolling-amount">${r.total===null?'—':esc(fmtSigned(r.total))} ${r.total===null?'':'<small>kcal</small>'}</div><p class="muted">${esc(cover)} ${compact&&r.total===null?'':'· '+(r.covered<n?'Known subtotal':'Full-window recorded balance')}</p>${detail?`<details class="coverage"><summary>Coverage details</summary>${(r.days||[]).map(day=>`<div class="coverage-row"><button type="button" ${actionAttrs('date',{date:day.date})} class="link-button">${esc(fmtDate(day.date))}</button><span>${day.eligible?esc(fmtSigned(day.balance)+' kcal'):esc(reasonText(day.reason))}</span></div>`).join('')}</details>`:''}</section>`}).join('')}</div>`;
}
function reasonText(reason){if(typeof reason!=='string'||!reason)return 'Not covered';const map={'incomplete':'Food log incomplete','missing':'Missing data','active':'Active only','partial':'Partial expenditure','unknown':'Unknown calories','not-complete':'Food log incomplete','no-expenditure':'No total expenditure'};return map[reason]||reason.replaceAll('-',' ');}
function dateJump(date){
  return `<label class="date-jump">Diary date <span class="date-input-shell"><span aria-hidden="true">${esc(fmtDate(date))}</span><input id="selected-date" type="date" value="${esc(date)}" max="${todayKey()}" aria-label="Choose diary date"></span></label>`;
}
export function homeDateSelector(date,today=todayKey()){
 const prev=date>'1900-01-01'?dateShift(date,-1):date,next=date<today?dateShift(date,1):date;
 return `<div class="home-date-selector" aria-label="Diary date navigation">
  ${button('‹','home-date',{date:prev},'btn-outline','aria-label="Previous day" '+(prev===date?'disabled':''))}
  <label class="date-input-shell home-date-picker" aria-label="Choose diary date"><time class="masthead-date" datetime="${esc(date)}" aria-hidden="true">${esc(fmtDate(date))}</time><input id="selected-date" type="date" value="${esc(date)}" min="1900-01-01" max="${esc(today)}" aria-label="Choose diary date"></label>
  ${button('›','home-date',{date:next},'btn-outline','aria-label="Next day" '+(next===date?'disabled':''))}
  ${button('Today','today',{},'btn-soft','aria-label="Go to today" '+(date===today?'disabled':''))}
 </div>`;
}
function dailyBudget(ctx){return {...estimatedBudget({state:ctx.state,adaptive:ctx.adaptiveEnergy,targets:ctx.targets,date:ctx.date,nativeActive:ctx.nativeActive,today:todayKey()}),nativeCapable:ctx.nativeCapable===true};}
function budgetInfo(b,date){
 const amount=b.active===null?'Unknown':number(b.active)+' kcal';
 const statusLabels={'stale':'saved reading stale','permission-denied':'permission denied','error':'read failed','unavailable':'Health Connect unavailable','no-data':'no active data','disabled':'off','not-checked':'not checked'};
 const activeLabel=b.effective?.source==='manual'?'Manual':b.effective?.source==='health-connect'?'Health Connect':b.nativeCapable?'Auto · '+(statusLabels[b.autoStatus]??'no active data'):'Auto · no active data';
 const label=b.estimated?(date===todayKey()?'Estimated budget · Profile BMR ':'Estimated budget · Current profile BMR ')+number(b.bmr)+' + active '+number(b.active):b.reason==='no-profile'?(b.target===null?'No calorie target · No profile':'Fixed target · No profile'):b.target===null?'Budget unavailable · Active unknown':'Fixed target · Active unknown';
 const mode=b.savedManual?(b.manual?button(b.nativeCapable?'Use auto':'Ignore saved manual','active-auto',{date},'btn-soft'):button('Use saved manual','active-manual',{date},'btn-soft')):b.nativeCapable&&b.active===null?button('Use Health Connect active','active-auto',{date},'btn-soft'):'';
 return `<section class="budget-info" aria-label="Daily estimated calorie budget"><div class="budget-label"><span>${esc(label)}</span> ${b.estimated?'<small>Not total expenditure</small>':b.bmr===null?button('Set profile','nav',{view:'budget-profile'},'btn-soft'):`<small>Estimated BMR: ${esc(number(b.bmr))} kcal</small>`}</div><div class="budget-active"><span>Active: <strong>${esc(amount)}</strong> · ${esc(activeLabel)}${b.effective?.coverage==='so-far'?' · So far':''}</span>${button('Edit active','nav',{view:'expenditure','energy-type':'active'},'btn-soft')}</div>${mode}</section>`;
}
function energySummary(s,date,budget=null){
 const ex=s.expenditure,known=s.balance!==null;
 // If comparable expenditure is present, do not misleadingly ask for it
 // again when the real problem is incomplete intake or historical coverage.
 const add=(!ex||ex.type==='active'),caption=known?fmtSigned(s.balance)+' kcal':add?(ex||budget?.active!=null?'Add total expenditure':'Add expenditure'):'Balance unavailable';
 const attrs=add?'data-action="nav" data-view="expenditure" data-energy-type="total"': 'data-action="energy-detail" data-detail-trigger="balance" aria-haspopup="dialog"';
 const aria=known?balanceAria(s.balance)+', view details':add?caption:'Energy balance unavailable, view details';
 return `<button type="button" class="energy-summary" ${attrs} aria-label="${esc(aria)}"><span>Energy balance</span><strong>${esc(caption)}</strong>${icon('arrow')}</button>`;
}
function energyDetail(s,date,budget){
 const ex=s.expenditure,src=expenditureSource(ex,date),actual=s.count===0&&!s.complete?null:knownValue(s,'kcal');
 const known=s.balance!==null,label=known?(date===todayKey()&&ex?.coverage==='so-far'?'So far':balanceLabel(s,date)):'Balance unavailable';
 const editText=ex?.type==='total'?'Edit expenditure':ex?'Add total expenditure':'Add expenditure';
 return `<dialog class="energy-dialog" aria-labelledby="energy-dialog-title"><div class="energy-sheet">
 <div class="energy-sheet-heading"><div><time datetime="${esc(date)}">${esc(fmtDate(date))}</time><h2 id="energy-dialog-title">Energy balance</h2></div><button type="button" class="btn btn-soft" data-action="close-energy-detail" aria-label="Close energy details">${icon('close')}</button></div>
 <section class="energy-sheet-total"><h3>${esc(label)}</h3><div class="energy-sheet-value"><strong>${known?esc(fmtSigned(s.balance)):'—'}</strong>${known?'<span>kcal</span>':''}</div>${known?'':`<p class="balance-reason">${esc(dailyReason(s,date))}</p>`}</section>
 <dl class="energy-sheet-rows"><div><dt>${s.unknown.kcal>0?'Known subtotal':'Intake'}</dt><dd>${actual===null?'Unknown':esc(vesselQuantity(actual))+' kcal'}</dd>${s.unknown.kcal>0?`<small>${esc(intakeLabel(s,'kcal'))}</small>`:''}</div><div><dt>Total expenditure</dt><dd>${ex?.type==='total'?esc(number(ex.kcal))+' kcal':'Unavailable'}</dd></div></dl>
 <p class="energy-sheet-source">${esc(ex?.type==='active'?'Active only · Total unavailable':src.detail)}</p>
 ${budgetInfo(budget,date)}
 <p class="muted">Estimated calorie budget does not change recorded balance.</p>
 ${button(editText,'nav',{view:'expenditure','energy-type':'total'},'btn-primary','aria-label="'+esc(editText)+'"')}
 </div></dialog>`;
}
function actionDock(){
 return `<section class="action-dock" aria-label="Add food"><div class="action-dock-inner">${[['text','Text','text'],['voice','Voice','mic'],['gallery','Gallery','gallery'],['camera','Camera','camera']].map(([mode,label,glyph])=>`<button type="button" class="btn dock-${mode}" data-dock-action="${mode}" ${mode==='gallery'||mode==='camera'?actionAttrs('direct-photo',{source:mode}):actionAttrs('capture',{mode})}>${icon(glyph)}<span>${label}</span></button>`).join('')}</div></section>`;
}
function draftRow(d,date){return `<div class="draft-row"><div>${icon('doc')}<div><span class="eyebrow">Draft</span><strong>${esc((d.name||d.note||'Meal draft').slice(0,100))}</strong>${d.date!==date?`<small>Draft date: ${esc(fmtDate(d.date))}</small>`:''}</div></div>${button('Resume →','resume',{id:d.id},'btn-soft')}</div>`;}
function home(ctx){
  const {state,date,targets}=ctx;const b=dailyBudget(ctx),effectiveTargets={...targets,kcal:b.target};const s=daySummary(state,date),drafts=(state.drafts||[]).slice().sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt))),favorite=state.favorites?.[0],recent=recentMeals(state)?.[0];
  return wrap(ctx,`
    ${homeDateSelector(date)}
    <section class="intake-targets" aria-labelledby="intake-targets-title">
      <h1 class="sr-only" id="intake-targets-title">Intake targets</h1>
      <div class="vessel-grid">${[['kcal','Calories'],['protein','Protein'],['fiber','Fiber']].map(([key,label])=>targetVessel(s,effectiveTargets,key,label,b)).join('')}</div>
      ${s.count===0&&!s.complete?'<p class="home-empty-intake">No meals logged</p>':''}
      ${['kcal','protein','fiber'].some(key=>effectiveTargets[key]==null)?`<button class="set-goals" type="button" ${actionAttrs('nav',{view:'target-settings'})}>Set goals</button>`:''}
    </section>
     ${budgetInfo(b,date)}
    ${energySummary(s,date,b)}
    <section class="home-repeat" aria-label="Quick repeat"><div class="quick-grid">${quickTile(favorite,'favorite',true)}${quickTile(recent,'recent',true)}</div></section>
    ${(favorite||recent)?`<button type="button" class="link-button all-meals" ${actionAttrs('nav',{view:'repeat'})}>More meals ${icon('arrow')}</button>`:''}
    ${drafts.length?`<section class="saved-drafts" aria-label="Unfinished drafts">${drafts.length===1?draftRow(drafts[0],date):`<details data-disclosure="saved-drafts"><summary>${drafts.length} saved drafts</summary>${drafts.map(d=>draftRow(d,date)).join('')}</details>`}</section>`:''}
    <div class="home-rolling-heading"><h2>Rolling balance</h2><p class="muted">Completed days only</p></div>
    ${rollingTiles(state,date,false,true)}
    <button type="button" class="link-button rolling-detail" ${actionAttrs('nav',{view:'rolling'})}>Daily coverage ${icon('arrow')}</button>
    ${actionDock()}
    ${ctx.energyDetail?energyDetail(s,date,b):''}
  `);
}
const navigatorOnline=()=>typeof navigator==='undefined'||navigator.onLine!==false;
function monthOffset(date,delta){
  const d=localD(date);const target=new Date(d.getFullYear(),d.getMonth()+delta,1,12);let last=new Date(target.getFullYear(),target.getMonth()+1,0,12).getDate();target.setDate(Math.min(d.getDate(),last));return localDate(target.getTime());
}
function calendar(state,date){
 const d=localD(date),year=d.getFullYear(),month=d.getMonth(),first=new Date(year,month,1,12),days=new Date(year,month+1,0,12).getDate(),lead=(first.getDay()+6)%7,today=todayKey(),next=monthOffset(date,1);
 const monthLabel=new Intl.DateTimeFormat('en-US',{month:'long',year:'numeric'}).format(d);
 let cells=Array.from({length:lead},()=>'<span class="calendar-gap"></span>');
 for(let i=1;i<=days;i++){
   const key=localDate(new Date(year,month,i,12).getTime());const marked=state.meals.some(m=>m.date===key)||state.days.some(x=>x.date===key&&x.complete);
   cells.push(`<button type="button" class="calendar-day ${key===date?'is-selected':''} ${marked?'has-records':''}" ${actionAttrs('date',{date:key})} aria-label="${esc(fmtDate(key))}${marked?', has records':''}" ${key===date?'aria-current="date"':''} ${key>today?'disabled':''}>${i}</button>`);
 }
 return `<section class="calendar card" aria-label="Calendar for ${esc(monthLabel)}"><div class="calendar-top">${button('‹','date',{date:monthOffset(date,-1)},'btn-soft','aria-label="Previous month"')}<strong>${esc(monthLabel)}</strong>${button('›','date',{date:next>today?today:next},'btn-soft',`aria-label="Next month" ${date.slice(0,7)===today.slice(0,7)?'disabled':''}`)}</div><div class="calendar-grid">${['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(x=>`<span class="calendar-weekday" title="${x}">${x[0]}</span>`).join('')}${cells.join('')}</div>${dateJump(date)}</section>`;
}
function mealCard(m,state){
 const t=portionTotals(m),favorite=state.favorites.some(f=>f.id===('fav:'+m.id)||f.id===m.id);
 return `<article class="meal-card card"><div class="meal-main"><div><h3>${esc(portionName(m))}</h3><p class="muted">P ${esc(nutrientLabel(t.protein,'g'))} · F ${esc(nutrientLabel(t.fiber,'g'))}${m.time?' · '+esc(m.time):''}</p></div><strong class="meal-kcal">${esc(kcal(t.kcal))}</strong></div><div class="meal-actions">${button('Edit','edit-meal',{id:m.id},'btn-soft',`aria-label="Edit ${esc(portionName(m))}"`)}${button(favorite?'Unfavorite':'Favorite','toggle-favorite',{id:m.id},'btn-outline',`aria-label="${favorite?'Remove':'Add'} ${esc(portionName(m))} ${favorite?'from':'to'} favorites"`)}${button('Delete','delete-meal',{id:m.id},'btn-danger',`aria-label="Delete ${esc(portionName(m))}"`)}</div></article>`;
}
function history(ctx){
 const {state,date}=ctx,s=daySummary(state,date),meals=state.meals.filter(m=>m.date===date).slice().sort((a,b)=>String(a.time||'').localeCompare(String(b.time||''))||String(a.createdAt).localeCompare(String(b.createdAt)));
 return wrap(ctx,`
  ${title('History')}
  ${calendar(state,date)}
  <div class="section-heading"><h2 class="eyebrow">Meals</h2></div>
  <div class="stack">${meals.length?meals.map(m=>mealCard(m,state)).join(''):`<div class="card empty-state"><p>No meals logged for ${esc(fmtDate(date))}.</p>${button('Log a meal','capture',{mode:'text'},'btn-gold')}</div>`}</div>
  <section class="history-subtotal"><h2 class="eyebrow">${s.unknown.kcal>0?'Known subtotal':'Recorded subtotal'}</h2><strong>${number(knownValue(s,'kcal'))} kcal</strong><p>Protein ${number(knownValue(s,'protein'),1)} g · Fiber ${number(knownValue(s,'fiber'),1)} g</p>${['kcal','protein','fiber'].filter(k=>s.unknown[k]>0).length?`<p class="muted">Unknown values: ${['kcal','protein','fiber'].filter(k=>s.unknown[k]>0).map(k=>`${s.unknown[k]} ${k}`).join(' · ')}.</p>`:''}</section>
  <section class="card day-complete"><button type="button" class="complete-toggle" ${actionAttrs('toggle-day',{date})} role="checkbox" aria-checked="${Boolean(s.complete)}"><span class="check-square">${s.complete?icon('check'):''}</span><span><strong>${s.complete?'Day complete':'Mark day complete'}</strong><small>${s.complete?'Tap to reopen.':'Confirm intentional zero if empty.'}</small></span></button><p class="muted">Only complete days count.</p></section>
  <section class="card history-expenditure"><h2>Total expenditure</h2><p class="muted">${esc(s.expenditure?.type==='active'?'Total unavailable':expenditureSource(s.expenditure,date).detail)}</p>${button('Edit expenditure','nav',{view:'expenditure','energy-type':'total'},'btn-soft')}</section>${budgetInfo(dailyBudget(ctx),date)}
  ${heading('03','Rolling balance')}
  ${rollingTiles(state,date)}${button('View coverage','nav',{view:'rolling'},'btn-outline')}
 `,{secondary:false});
}
function expense(ctx){
 const {state,date}=ctx,e=daySummary(state,date).expenditure,saved=savedManualFor(state,ctx.adaptiveEnergy,date),active=ctx.expenseType==='active'||e?.type==='active'&&ctx.expenseType!=='total',total=e?.type==='total'?e:null,selected=active?saved:total;
 return wrap(ctx,`${title('Expenditure')}
 <section class="card form-card"><form id="expenditure-form" class="stack" data-total-kcal="${esc(total?.kcal??'')}" data-active-kcal="${esc(saved?.kcal??'')}" data-total-coverage="${esc(total?.coverage??(date===todayKey()?'so-far':'whole-day'))}" data-active-coverage="${esc(saved?.coverage??(date===todayKey()?'so-far':'whole-day'))}">
 <label class="field">Calories (kcal)<input name="kcal" type="number" min="0" max="100000" step="any" inputmode="decimal" required value="${selected?esc(selected.kcal):''}" placeholder="Enter a value"></label>
 <fieldset><legend>Type</legend><label class="choice"><input type="radio" name="type" value="total" ${!active?'checked':''}> Total (resting + active)</label><label class="choice"><input type="radio" name="type" value="active" ${active?'checked':''}> Active only</label><p class="muted">Only total energy counts toward balance. Active energy adjusts the estimated budget and never replaces a saved total.</p></fieldset>
 <fieldset><legend>Coverage</legend><label class="choice"><input type="radio" name="coverage" value="so-far" ${(selected?.coverage??(date===todayKey()?'so-far':'whole-day'))==='so-far'?'checked':''}> So far</label><label class="choice"><input type="radio" name="coverage" value="whole-day" ${(selected?.coverage??(date===todayKey()?'so-far':'whole-day'))==='whole-day'?'checked':''}> Whole day</label></fieldset>
 <p class="muted">Manual · Whole-day values are estimates unless measured.</p>
 <button type="submit" class="btn btn-gold">Save expenditure</button></form></section>
 ${total?`<section class="card"><p>Manual total: ${esc(kcal(total.kcal))} · ${esc(dayTime(total.updatedAt))}</p>${button('Clear total expenditure','clear-expenditure',{date},'btn-danger')}</section>`:''}
 ${saved?`<section class="card"><p>Saved manual active: ${esc(kcal(saved.kcal))} · ${saved.mode==='manual'?'In use':'Auto selected'}</p>${button(saved.mode==='manual'?(ctx.nativeCapable?'Use auto':'Ignore saved manual'):'Use saved manual',saved.mode==='manual'?'active-auto':'active-manual',{date},'btn-outline')}</section>`:''}
 ${button('Cancel','nav',{view:'home'},'btn-outline')}
 `,{back:'home'});
}
function rollingScreen(ctx){return wrap(ctx,`${title('Rolling balance','Days before the selected date.')}${dateJump(ctx.date)}${rollingTiles(ctx.state,ctx.date,true)}<details class="card detail-card"><summary>How coverage works</summary><p>Complete food log, known calories and whole-day total expenditure required. Missing or active-only days are not zero.</p></details>`,{back:'home'});}
function repeatScreen(ctx){
 const {state}=ctx;
 const items=(entries,kind)=>entries.length?entries.map(e=>kind==='favorite'?`<div class="library-item">${quickTile(e,kind)}${button('Remove favorite','remove-favorite',{id:e.id},'btn-danger',`aria-label="Remove ${esc(portionName(e))} from favorites"`)}</div>`:quickTile(e,kind)).join(''):`<div class="card"><p class="muted">${kind==='favorite'?'No favorites yet. Save a meal from History.':'No recent meals.'}</p></div>`;
 return wrap(ctx,`${title('Repeat meal')}${heading('01','Favorites')}<div class="quick-library">${items(state.favorites,'favorite')}</div>${heading('02','Recent meals')}<div class="quick-library">${items(recentMeals(state),'recent')}</div>`,{back:'home'});
}
function settingRow(label,description,action,attrs={},glyph='arrow'){
 return `<button type="button" class="setting-row card" ${actionAttrs(action,attrs)}><span><strong>${esc(label)}</strong><small>${esc(description)}</small></span>${icon(glyph)}</button>`;
}
function settings(ctx){
 const targets=ctx.targets||EMPTY_TARGETS(),count=Object.values(ctx.consents||{}).filter(Boolean).length;
 const summary=[['kcal','kcal'],['protein','g P'],['fiber','g F']].map(([key,unit])=>targets[key]==null?'—':fmtNumber(targets[key],1)+' '+unit).join(' · ');
 return wrap(ctx,`${title('Settings')}
 <div class="settings-menu" aria-label="Settings sections">
 ${settingRow('Targets',summary,'nav',{view:'target-settings'})}
 ${settingRow('AI & privacy',count?count+' permissions enabled':'Optional AI','nav',{view:'ai-settings'})}
 ${settingRow('Backup','Export or restore','nav',{view:'backup'})}
 ${settingRow('Install / update','App and offline access','nav',{view:'install'})}
 ${settingRow('About','Data, storage & version','nav',{view:'about'})}
 </div>
 <p class="settings-backup-note">Stored on this device. Export before clearing browser data or switching devices.</p>`,{secondary:false});
}
function targetSettings(ctx){
 const targets=ctx.targets||EMPTY_TARGETS();
 return wrap(ctx,`${title('Targets')}
 <section class="card form-card compact-form"><form id="targets-form" class="stack">${[['kcal','Calorie intake (kcal)',100000],['protein','Protein (g)',10000],['fiber','Fiber (g)',10000]].map(([k,label,max])=>`<label class="field">${label}<input type="number" min="0.000001" max="${max}" step="any" inputmode="decimal" name="${k}" value="${targets[k]===null?'':esc(targets[k])}" placeholder="Not set"></label>`).join('')}<button type="submit" class="btn btn-primary">Save targets</button></form>
 ${button('Use starter targets','use-starter-targets',{},'btn-outline',targets.kcal===2000&&targets.protein===75&&targets.fiber===25?'disabled':'')}
 ${button('Clear all targets','clear-targets',{},'btn-danger',Object.values(targets).every(v=>v===null)?'disabled':'')}</section>
 <section class="card form-card"><h2>Estimated calorie budget</h2><p>${ctx.adaptiveEnergy?.profile?'Personal profile saved.':'Set profile to calculate BMR + active kcal.'} The fixed calorie target is a fallback when the estimate is unavailable.</p>${button('Energy profile','nav',{view:'budget-profile'},'btn-outline')}</section>
 <p class="muted">Editable illustrative adult starting values, not personal advice. Intake ≠ expenditure.</p>
 <details class="card detail-card" data-disclosure="target-info"><summary>Starter values</summary><p>2,000 kcal example; 75 g protein is 15% of it; 25 g fiber. Edit or clear anytime. Current goals apply across dates. <a href="https://www.who.int/news-room/fact-sheets/detail/healthy-diet" target="_blank" rel="noopener noreferrer">WHO guidance</a>.</p></details>`,{back:'settings'});
}
function budgetProfile(ctx){
 const p=ctx.adaptiveEnergy?.profile;
 return wrap(ctx,`${title('Energy profile')}<section class="card form-card"><p class="muted">Mifflin–St Jeor estimates resting energy from age, sex used by the formula, weight and height. Based on the original study in adults aged 19–78 (1990, PMID 2305711). Kept on this device; included in a private backup. It is an estimate of resting energy, not a measured metabolic rate or dietary prescription.</p>
 <form id="energy-profile-form" class="stack"><label class="field">Sex used by formula<select name="sex" required><option value="" ${p?'':'selected'}>Choose</option><option value="female" ${p?.sex==='female'?'selected':''}>Female</option><option value="male" ${p?.sex==='male'?'selected':''}>Male</option></select></label>
 ${[['age','Age (years)',19,78,1],['weightKg','Weight (kg)',20,500,'any'],['heightCm','Height (cm)',100,250,'any']].map(([k,label,min,max,step])=>`<label class="field">${label}<input type="number" required name="${k}" min="${min}" max="${max}" step="${step}" inputmode="decimal" value="${p?esc(p[k]):''}"></label>`).join('')}
 <button type="submit" class="btn btn-primary">Save energy profile</button></form>${p?button('Remove profile','clear-profile',{},'btn-danger'):''}</section><p class="muted">Update profile when age, weight or height changes. The current profile applies to all viewed dates; unknown activity is not zero.</p>`,{back:'target-settings'});
}
function aiSettings(ctx){
 return wrap(ctx,`${title('AI & privacy')}
 <section class="card permission-card"><h2>AI permissions</h2><p class="muted">Optional. Only your explicit action sends the selected item.</p>
 ${[['photo','Photo + note · Gemma'],['text','Description · Gemma'],['voice','Recording · Whisper'],...([['groq-text','Description · Groq GPT-OSS'],['groq-voice','Recording · Groq Whisper'],['groq-photo','Photo + note · Groq Qwen preview']].filter(([k])=>ctx.consents?.[k]===true))].map(([kind,label])=>`<div class="permission-row"><span>${esc(label)}</span>${ctx.consents?.[kind]?button('Revoke','revoke-ai-consent',{kind},'btn-danger','aria-label="Revoke '+kind+' AI permission"'):'<span class="muted">Not enabled</span>'}</div>`).join('')}</section>
 <details class="card detail-card" data-disclosure="ai-availability"${ctx.aiAvailability?' open':''}><summary>AI availability</summary><p class="muted">Shared free limits. Availability varies.</p>${ctx.aiAvailability?['photo','text','voice'].map(kind=>{const q=ctx.aiAvailability[kind],label={photo:'Photo',text:'Text',voice:'Voice'}[kind],known=q&&Number.isSafeInteger(q.dailyRemaining)&&Number.isSafeInteger(q.lifetimeRemaining);return `<p class="muted"><strong>${label}:</strong> ${known?`${q.dailyRemaining} today / ${q.lifetimeRemaining} pilot${kind==='voice'?` · ${q.lifetimeSecondsRemaining}s remaining`:''}${q.state==='daily-exhausted'?' · daily limit reached':q.state==='lifetime-exhausted'?' · pilot limit reached':''}`:q?.state==='not-configured'?'Not configured':'Not verified'}</p>`}).join(''):''}${ctx.aiAvailability?.photo?.resetAtUtc?`<p class="muted">Daily reset: ${esc(new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(ctx.aiAvailability.photo.resetAtUtc)))} local time.</p>`:''}${button('Check AI availability','check-ai-availability',{},'btn-primary')}</details>
 <details class="card detail-card" data-disclosure="privacy-info"><summary>How AI uses your data</summary><p>Only the selected photo and optional note, description, or short recording goes to its named AI provider. If an optional Groq fallback is offered, sending again needs your separate permission and explicit action. No other diary records are sent. Manual use stays local. Recognition and estimates may be wrong; optional AI capacity is limited. Revoke permissions anytime.</p></details>
 `,{back:'settings'});
}
function about(ctx){
 const {state}=ctx;
 return wrap(ctx,`${title('About')}<section class="card"><h2>EatTrio</h2><p>Local food diary · Calories, protein, fiber.</p><p class="muted">No account or cloud diary. No automatic cross-device sync.</p><p class="muted">App shell: ${/^[a-f0-9]{20}$/.test(ctx.installStatus?.cacheVersion||'')?esc(ctx.installStatus.cacheVersion):'not verified yet'}</p></section>
 <section class="card"><h2>Local storage</h2><p>${state.meals.length} meals · ${state.drafts.length} drafts · ${state.assets.length} assets</p><p class="muted">Browser storage is not guaranteed permanent. Keep a private backup.</p>${button('Backup','nav',{view:'backup'},'btn-primary')}</section>`,{back:'settings'});
}
function install(ctx){
 let status=ctx.installStatus;
 const installed=status==='installed'||status?.installed===true||status?.state==='installed';const can=status==='available'||status==='ready'||status?.available===true||status?.promptAvailable===true||status?.canInstall===true||status?.state==='available';
 return wrap(ctx,`${title('Install / update')}<section class="card install-card"><img class="install-app-icon" src="./icons/icon.svg" alt="" width="88" height="88" decoding="async"><h2>EatTrio</h2>${installed?'<p class="pill">App or standalone mode detected</p>':can?button('Install','request-install',{},'btn-gold'):'<p class="muted">Install from your browser menu, if offered.</p>'}</section>
 ${typeof status==='object'&&status!==null?`<section class="card"><h3>Readiness</h3><p>Offline app shell: ${status.offlineReady?'Ready':'Not verified'}</p><p>Storage persistence: ${status.storagePersistent?'Granted':'Not confirmed'}</p>${status.message?`<p role="status" class="muted">${esc(status.message)}</p>`:''}</section>`: ''}<details class="card detail-card"><summary>Android / Chrome</summary><p>Browser menu → Install app or Add to Home screen, if offered. Open once online.</p></details>
 <details class="card detail-card"><summary>iPhone / Safari</summary><p>Share → Add to Home Screen, if offered. Open once online.</p></details><p class="muted">Installation does not grant native health-data access.</p>`,{back:'settings'});}
function backup(ctx){
 const b=ctx.backupPreview,n=b?countOf(b.added):0,dup=b?countOf(b.duplicates):0,conf=b?countOf(b.conflicts):0;
 return wrap(ctx,`${title('Backup & restore')}
  <section class="card form-card"><h2>Export diary</h2><p>Includes diary, targets, local energy profile, saved manual active values and supported draft assets. Keep it private.</p>${button('Export backup','export',{},b?'btn-outline':'btn-gold')}</section>
  <section class="card form-card"><h2>Restore diary</h2><p>Adds records without overwriting existing ones, configured targets or conflicting energy profile/active settings.</p><label class="field">Select backup file<input type="file" class="${b?'file-choice-secondary':'file-choice-primary'}" id="backup-file" accept=".json,application/json" data-action="import-file"></label></section>
  ${b?`<section class="card restore-preview"><h2>Import preview</h2><dl><div><dt>New records</dt><dd>${n}</dd></div><div><dt>Exact duplicates</dt><dd>${dup}</dd></div><div><dt>Conflicts</dt><dd>${conf}</dd></div>${b.adaptiveEnergy?`<div><dt>New energy settings</dt><dd>${b.adaptiveEnergy.added}</dd></div><div><dt>Energy setting conflicts</dt><dd>${b.adaptiveEnergy.conflicts}</dd></div>`:''}${b.targets?`<div><dt>New targets</dt><dd>${b.targets.added}</dd></div><div><dt>Matching targets</dt><dd>${b.targets.duplicates}</dd></div><div><dt>Target conflicts</dt><dd>${b.targets.conflicts}</dd></div>`:''}</dl><p class="muted">${conf?'A conflict blocks the import. Export your existing diary or choose another backup.':b.targets?.adoptsBackupSettings?'New records will be added; the backup’s target settings replace only untouched illustrative starter values.':'New records will be added. Exact duplicates will be skipped.'}</p>${button('Restore shown records','restore',{},'btn-gold',conf?'disabled':'')}${button('Cancel restore','cancel-restore',{},'btn-outline')}</section>`:''}
 `,{back:'settings'});
}
export function renderScreen(ctx){
 switch(ctx.view){
 case 'history':return history(ctx);
 case 'rolling':return rollingScreen(ctx);
 case 'repeat':return repeatScreen(ctx);
 case 'expenditure':return expense(ctx);
 case 'settings':return settings(ctx);
 case 'target-settings':return targetSettings(ctx);
 case 'budget-profile':return budgetProfile(ctx);
 case 'ai-settings':return aiSettings(ctx);
 case 'about':return about(ctx);
 case 'install':return install(ctx);
 case 'backup':return backup(ctx);
 default:return home(ctx);
 }
}
