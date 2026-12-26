import {stripJpegMetadata,jpegBase64} from './jpeg.js';
const MiB = 1024 * 1024;
const MAX_INPUT = 12 * MiB;
const MAX_OUTPUT = 1.5 * MiB;
const MAX_EDGE = 1280;
const VALID = ['image/jpeg', 'image/png', 'image/webp'];
export const PHOTO_INPUT_TYPES = VALID.join(',');
const INPUT_TYPES = PHOTO_INPUT_TYPES;
const e = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const mm = {kcal:['Calories','kcal'], protein:['Protein','g'], fiber:['Fiber','g']};
const sources = {unknown:'Unknown', manual:'Manual', label:'Nutrition label', estimate:'Estimate', edited:'Edited'};
const safeString = x => typeof x === 'string' ? x : '';
const isValid = n => typeof n === 'number' && Number.isFinite(n) && n >= 0;
// Presentation only; never round stored reference values and never turn a
// positive microscopic amount into zero. Raw reference values remain editable.
export function consumedInputValue(value){
 if(value===null||!Number.isFinite(value))return '';
 if(value===0)return '0';
 return value>=0.001?String(Math.round(value*1000)/1000):String(Number(value.toPrecision(6)));
}
const options = (obj, value) => Object.entries(obj).map(([k,label]) => `<option value="${k}"${k===value?' selected':''}>${e(label)}</option>`).join('');
const action = (label,key,style='secondary',attrs='') => `<button class="${style}" type="button" data-action="${key}" ${attrs}>${e(label)}</button>`;
const navBack = () => action('Back','back-draft');
const field = (label,k,type,value,attrs='') => `<label class="field"><span>${e(label)}</span><input type="${type}" data-draft-field="${k}" value="${e(value)}" ${attrs}></label>`;
const dateTimeField = (label,k,value) => `<label class="field"><span>${e(label)}</span><span class="date-input-shell ${k==='time'?'time-input-shell':''}"><span aria-hidden="true" data-draft-display="${k}">${e(k==='date'?String(value).split('-').reverse().join('-'):value)}</span><input aria-label="${e(label)}" type="${k}" data-draft-field="${k}" value="${e(value)}"></span></label>`;
const textField = (label,key,value) => `<label class="field"><span>${e(label)}</span><textarea data-draft-field="${key}" rows="${key==='note'&&label==='Note (optional)'?2:4}" maxlength="2000" placeholder="e.g. Chickpea salad with olive oil">${e(value)}</textarea></label>`;
const dayTime = (d,date) => `<p class="muted">Selected day: ${e((d?.date||date||'').split('-').reverse().join('-'))}${d?.time?` · ${e(d.time)}`:''}</p>`;
const footer = d => d?action('Discard draft','discard-draft','capture-discard',`data-id="${e(d.id)}"`):'';
const fmt = n => new Intl.NumberFormat('en',{maximumFractionDigits:2}).format(n);
const displayMode = d => ({photo:'Photo', voice:'Voice', text:'Text', manual:'Manual meal',repeat:'Repeat meal'})[d?.mode] || 'Meal';

function preview(d, state) {
  const asset = (state.assets ?? []).find(x => x && x.id===d?.assetId);
  if (!asset || !VALID.includes(asset.mime) || typeof asset.data!=='string' ||
      asset.data.length>Math.ceil(MAX_OUTPUT/3)*4 || asset.data.length%4 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(asset.data)) return '';
  const prefix={ 'image/jpeg':'/9j/', 'image/png':'iVBORw0KGgo', 'image/webp':'UklGR' };
  if (!asset.data.startsWith(prefix[asset.mime])) return '';
  return `<img class="meal-photo" src="data:${asset.mime};base64,${asset.data}" alt="Local draft meal photo" loading="lazy" decoding="async">`;
}

const disclosure=(title,key,content,extra='')=>`<details class="capture-details" data-disclosure="${e(key)}" ${extra}><summary>${title}<span aria-hidden="true">⌄</span></summary><div class="capture-details-body">${content}</div></details>`;
const pinned=(button,scope='',status='')=>`<footer class="capture-primary" aria-label="Meal action">${status}${scope?`<p class="capture-scope">${scope}</p>`:''}${button}</footer>`;
const captureStatus=(msg)=>`<p role="status" class="capture-feedback" data-photo-ai-status>${e(msg)}</p>`;
function sourceScreen(d,state){
 return `<div class="card photo-source-card">${preview(d,state)}
 <div class="photo-source-grid">
 <label class="photo-choice photo-choice-primary" for="camera-file"><input id="camera-file" type="file" accept="${INPUT_TYPES}" capture="environment"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="6" width="18" height="15" rx="2"/><path d="M8 6l2-3h4l2 3"/><circle cx="12" cy="13.5" r="3.5"/></svg><strong>Camera</strong></label>
 <label class="photo-choice photo-choice-secondary" for="photo-file"><input id="photo-file" type="file" accept="${INPUT_TYPES}"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m3 17 5-5 4 4 4-5 5 6"/></svg><strong>Gallery</strong></label></div>
 ${disclosure('Photo requirements','photo-info','<p>Local until you choose AI. JPEG, PNG or WebP, up to 12 MiB and 25 megapixels. If the camera fails, try Gallery.</p>')}
 </div>${pinned(action('Continue manually','to-review','secondary'))}${footer(d)}`;
}
function voicePanel(v={},consents={}){
 const status=v.status||'idle',available=v.supported===true;
 let detected='';if(typeof v.detection?.language==='string'&&/^[a-z]{2,3}(?:-[A-Za-z]{2,8}){0,2}$/.test(v.detection.language)){try{detected=new Intl.DisplayNames(['en'],{type:'language'}).of(v.detection.language)||v.detection.language;}catch{detected=v.detection.language;}}
 let main='',scope='',secondary='';
 if(['idle','error'].includes(status)){main=action('Record audio','voice-record','primary',available?'':'disabled');secondary='<p class="muted">Up to 45 sec</p>';}
 if(status==='requesting')main=action('Cancel','voice-cancel','primary');
 if(status==='recording')main=action('Stop recording','voice-stop','primary');
 if(status==='finalizing')main=action('Discard recording','voice-cancel','danger');
 if(status==='recorded'){main=action(consents.voice?'Transcribe':'Enable & transcribe',consents.voice?'voice-send':'enable-voice-send','primary',v.online===false?'disabled':'');scope='Only this recording → Whisper (Cloudflare). Check transcript.'+(!consents.voice?' Revoke in Settings.':'');secondary=action('Discard recording','voice-cancel','danger');
  if(v.groqAvailable===true&&v.online!==false){
   const allowed=consents['groq-voice']===true;
   main=action(allowed?'Try Groq transcription':'Enable & try Groq',allowed?'groq-voice-send':'enable-groq-voice-send','primary');
   scope='Only this recording → Groq Whisper large v3.'+(!allowed?' Separate permission; revoke in Settings.':'')+' Check transcript.';
  }
 }
 if(status==='transcribing')main=action('Cancel transcription','voice-cancel','primary');
 if(status==='review'){
   secondary=`${!v.transcriptApplied?action('Add transcript','voice-use','primary')+action('Replace description','voice-replace','danger'):''}${action('Record again','voice-record','secondary',available?'':'disabled')}${action('Discard recording','voice-cancel','danger')}`;
 }
 const message=v.message==='Recording ready. Audio stays in memory until you choose Transcribe.'?'Recording ready':v.message==='Transcript added to the description. Check or edit it.'?'Transcript ready':v.message||(!available?'Microphone unavailable. Type below.':v.online===false?'Offline: transcription requires internet.':'');
 const body=`<section class="voice-panel compact-voice" aria-label="Voice recording">
 ${['recorded','review'].includes(status)&&typeof v.audioUrl==='string'&&v.audioUrl.startsWith('blob:')?'<audio controls preload="none" src="'+e(v.audioUrl)+'" aria-label="Play recorded audio locally"></audio>':''}
 ${status==='recording'||status==='recorded'?'<p data-voice-timer class="voice-timer">'+e(v.duration||0)+' / 45 sec</p>':''}
 ${message?`<p role="status" class="muted" data-voice-status>${e(message)}</p>`:''}
 ${status==='review'&&detected?`<p class="muted">Detected language: ${e(detected)} · check description.</p>`:''}
 ${status==='review'&&!v.transcriptApplied?`<label class="field"><span>Review transcript</span><textarea data-voice-transcript rows="4" maxlength="2000">${e(v.transcript)}</textarea></label>`:''}
 ${secondary?`<div class="voice-controls">${secondary}</div>`:''}
 </section>`;
 return {body,main,scope,status};
}
function captureBody(d,state,voiceState,photoState={},consents={}){
 const photo=d.mode==='photo',voice=d.mode==='voice',textAI=voice||d.mode==='text',kind=photo?'photo':'text',enabled=consents[kind]===true;
 const vp=voice?voicePanel(voiceState,consents):null;
 const groq=photoState.groqAvailable===true,groqConsent=consents['groq-'+kind]===true;
 const aiKey=groq?(groqConsent?'groq-analyze-':'enable-groq-analyze-')+kind:enabled?'analyze-'+kind:'enable-analyze-'+kind;
 const aiText=groq?(groqConsent?'Try Groq estimate':'Enable & try Groq'):enabled?(photo?'Estimate photo':'Estimate description'):'Enable & estimate';
 const aiScope=groq?(photo?'Only this photo + note → Groq Qwen preview.':'Only this description → Groq GPT-OSS 120B.'):(photo?'Only this photo + note → Gemma (Cloudflare).':'Only this description → Gemma (Cloudflare).');
 const aiInfo=aiScope+(groq&&!groqConsent?' Separate permission; revoke in Settings.':!groq&&!enabled?' Revoke in Settings.':'')+' Estimates may be wrong.';
 const canEstimate=photo||textAI, voicePrimary=Boolean(vp?.main)&&!photoState.busy&&!(voiceState?.supported===false&&['idle','error'].includes(vp?.status));
 const voiceBusy=voice&&['requesting','recording','finalizing','transcribing'].includes(vp.status);
 const failedTranscript=voice&&vp.status==='review'&&!voiceState?.transcriptApplied;
 const estimateAllowed=!voiceBusy&&!failedTranscript;
 const aiButton=(style)=>photoState.busy?action('Cancel analysis','cancel-photo-analysis',style):action(aiText,aiKey,style,photo&&!d.assetId||!estimateAllowed?'disabled':'');
 const noteLabel=photo?'Note (optional)':voice?'Meal description':'What did you eat?';
 let main=voicePrimary?vp.main:canEstimate?aiButton('primary'):action('Enter manually','to-review','primary'), scope=voicePrimary?vp.scope:canEstimate?aiInfo:'';
 // Voice still provides typed AI estimate if recording is unavailable/idle;
 // an explicit separate opt-in remains required. During recording/transcribing
 // only the voice action is available; no implicit request or lost draft.
 const secondaryAI=voicePrimary&&['idle','error','recorded'].includes(vp.status)?`<div class="capture-alt-ai"><p class="muted">${aiInfo}</p>${aiButton('secondary')}</div>`:'';
 return `<div class="capture-content">
 ${photo?`<div class="capture-photo-frame"><div data-photo-preview>${preview(d,state)||'<p class="muted">No photo selected.</p>'}</div>${action(d.assetId?'Replace photo':'Choose a photo','replace-photo','secondary')}</div>`:''}
 ${vp?.body||''}
 ${textField(noteLabel,'note',d.note)}
 ${disclosure('Meal name (optional)','capture-name',field('Meal name','name','text',d.name,'maxlength="160" autocomplete="off"'))}
 ${secondaryAI}
 ${canEstimate?action('Enter manually','to-review','secondary'):''}
 ${footer(d)}
 </div>${pinned(main,scope,canEstimate?captureStatus(photoState.busy?'Estimating nutrition…':photoState.message||''):'')}`;
}
function review(d,state,assumptions='',estimateProvider=''){
 const p=d.portion??{}, amount=p.amount,basis=p.baseAmount,ratio=isValid(amount)&&amount>0&&isValid(basis)&&basis>0?amount/basis:null;
 const consumed=(key)=>{const raw=d.base?.[key],v=ratio!==null&&isValid(raw)?ratio*raw:null;return Number.isFinite(v)?v:null;};
 const metrics=Object.keys(mm).map(k=>{
   const [label,unit]=mm[k],v=consumed(k),max=k==='kcal'?100000:10000;
   return `<label class="review-metric"><span>${label}</span><span class="review-metric-field"><input aria-label="${label} consumed (${unit})" aria-describedby="review-null-note" type="number" min="0" max="${max}" step="any" inputmode="decimal" placeholder="—" data-draft-field="total.${k}" value="${e(consumedInputValue(v))}"><span class="metric-pencil" aria-hidden="true">✎</span></span><small>${unit}</small></label>`;
 }).join('');
 const values=Object.keys(mm).map(k=>{const [label,unit]=mm[k],n=d.base?.[k],total=consumed(k);return `<div class="field"><label><span>${label} per reference (${unit})</span><input type="number" min="0" step="any" inputmode="decimal" placeholder="Unknown" data-draft-field="base.${k}" value="${isValid(n)?e(n):''}"></label><label><span>Source</span><select aria-label="${label} source" data-draft-field="provenance.${k}">${options(sources,d.provenance?.[k]??'unknown')}</select></label><p class="muted">Portion total: <strong data-capture-total="${k}">${total===null?'Unknown':fmt(total)+' '+unit}</strong></p></div>`;}).join('');
 const estimated=Object.values(d.provenance||{}).some(v=>v==='estimate'||v==='edited');
 const qualifier=estimated?(estimateProvider||'AI')+' estimate · check values':'';
 const savedAssumptions=estimated?String(d.note||'').split('AI estimate assumptions: ').at(-1):'';
 const actualAssumptions=assumptions||((estimated&&d.note?.includes('AI estimate assumptions: '))?savedAssumptions:'');
 const excerpt=actualAssumptions?actualAssumptions.length>110?actualAssumptions.slice(0,107)+'…':actualAssumptions:'';
 const dateLabel=`<span data-review-date>${e(d.date.split('-').reverse().join('-'))} · ${e(d.time)}</span>`;
 return `<div class="capture-content">
 ${field('Meal name','name','text',d.name,'maxlength="240" autocomplete="off"')}
 ${disclosure(dateLabel,'review-date',`<div class="grid">${dateTimeField('Date','date',d.date)}${dateTimeField('Time','time',d.time)}</div>`)}
 <section class="card review-card"><div class="review-portion-heading"><h2>Portion eaten</h2><span class="review-estimate">${e(qualifier)}</span></div>
 <div class="portion-stepper review-stepper">${action('−','portion-step','secondary','data-step="-1" aria-label="Decrease portion"')}
 <label class="review-portion-field"><span class="sr-only">Amount eaten</span><input type="number" min="0.001" step="any" inputmode="decimal" data-draft-field="portion.amount" value="${e(amount)}"><span data-portion-unit>${p.unit==='g'?'g':'serving'+(amount===1?'':'s')}</span></label>${action('+','portion-step','secondary','data-step="1" aria-label="Increase portion"')}</div>
 <div class="review-nutrition">${metrics}</div>
 ${excerpt?`<p class="muted review-assumptions">${e(excerpt)}</p>`:''}
 <p class="muted review-null" id="review-null-note">Blank = unknown, 0 = zero.</p><p class="muted review-warning" role="status" data-review-warning hidden></p>
 ${disclosure('Reference &amp; sources','review-reference',`${actualAssumptions?`<p class="muted">AI estimate assumptions: ${e(actualAssumptions)}</p>`:''}<label class="field"><span>Portion unit</span><select data-draft-field="portion.unit">${options({serving:'Servings',g:'Grams'},p.unit??'serving')}</select></label>
 ${field('Reference amount','portion.baseAmount','number',basis,'min="0.001" step="any" inputmode="decimal"')}<p class="muted" aria-live="polite">Multiplier: <strong data-capture-ratio>${ratio===null?'Unknown':fmt(ratio)+'×'}</strong></p>${values}`)}
 ${disclosure('Photo &amp; note','review-note',`<div data-photo-preview>${preview(d,state)}</div>${textField('Note (optional)','note',d.note)}`)}
 </section>
 ${d.targetId?action('Delete logged meal…','delete-meal','capture-discard',`data-id="${e(d.targetId)}"`):''}
 ${footer(d)}
 </div>${pinned(action(d.targetId?'Save changes':'Save meal','save-meal','primary'))}`;
}
function restored(d,state){
 const raw=d.updatedAt??d.createdAt,t=raw==null?null:new Date(raw);
 const stamp=t&&Number.isFinite(t.getTime())?new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(t).replaceAll('/','-'):'Unavailable';
 return `<div class="card"><strong>Not logged</strong>${preview(d,state)}<h2>${e(d.name||displayMode(d))}</h2>${d.note?`<p>${e(d.note)}</p>`:''}<p class="muted">${e(stamp)}</p></div>
 ${footer(d)}${pinned(action('Resume draft','resume','primary',`data-id="${e(d.id)}"`))}`;
}
export function renderCapture(ctx={}){
 const {state={},date,view='capture',activeDraftId,notice}=ctx;
 const drafts=Array.isArray(state.drafts)?state.drafts:[];
 const draft=activeDraftId!=null?drafts.find(d=>d.id===activeDraftId):(view==='draft-restore'?drafts.find(d=>d.date===date)??drafts[0]:undefined);
 const heading=view==='photo-source'?'Photo':view==='review'?(draft?.targetId?'Edit meal':'Review meal'):view==='draft-restore'?'Draft recovered':displayMode(draft);
 const rawNotice=safeString(notice),estimateNotice=view==='review'?/^(?:(Groq(?: preview)?) )?AI estimate assumptions: ([\s\S]*)$/.exec(rawNotice):null;
 const aiAssumptions=estimateNotice?estimateNotice[2].replace(/ Confirm or edit all values before saving\.$/,''):'';
 const visibleNotice=aiAssumptions||rawNotice==='Photo saved on this device.'||rawNotice==='Draft saved on this device.'?'':rawNotice;
 let body;
 if(view==='photo-source')body=sourceScreen(draft,state);
 else if(!draft)body=`<div class="card"><p>No draft to show.</p>${action('Go to today','nav','primary','data-view="home"')}</div>`;
 else if(view==='review')body=review(draft,state,aiAssumptions,estimateNotice?.[1]||'');
 else if(view==='draft-restore')body=restored(draft,state);
 else body=captureBody(draft,state,ctx.voiceState,ctx.photoState,ctx.consents);
 const stamp=draft?e((draft.date||date||'').split('-').reverse().join('-')):e(String(date||'').split('-').reverse().join('-'));
 return `<section class="screen capture-screen ${view==='review'?'compact-review':''}" aria-label="${e(heading)}"><div class="row capture-masthead">${navBack()}<button type="button" class="eyebrow brand-home" data-action="today" aria-label="EatTrio — go to Today"><img class="brand-lockup" src="./icons/brand-lockup.svg" alt="" decoding="async"></button></div><div class="capture-title"><h1>${e(heading)}</h1><div class="capture-meta">${view==='review'?'':stamp+' · '}${draft?`<span class="muted" role="status" data-draft-status>Draft saved</span>`:''}</div></div>
 ${visibleNotice?`<p class="notice" role="status" data-capture-notice>${e(visibleNotice)}</p>`:''}${rawNotice.startsWith('Draft not saved')?action('Retry saving draft','retry-draft-save','primary'):''}${body}</section>`;
}

function checked(mime,w,h,declared) {
  if(declared && declared.toLowerCase()!==mime) throw Error('The file format does not match its contents. Choose a JPEG, PNG or WebP image.');
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w*h>25e6) throw Error('Image dimensions exceed the 25 megapixel limit or are invalid.');
  return {mime,width:w,height:h};
}
export function inspectImage(data,declared='') {
  const b=data instanceof Uint8Array?data:new Uint8Array(data);
  const dv=new DataView(b.buffer,b.byteOffset,b.byteLength);
  const starts=(p,a)=>a.every((v,i)=>b[p+i]===v);
  const tag=(o,s)=>[...s].every((v,i)=>b[o+i]===v.charCodeAt(0));
  if(starts(0,[137,80,78,71,13,10,26,10])) {
    if(b.length<33||dv.getUint32(8)!==13||!tag(12,'IHDR')) throw Error('The PNG image is corrupt.');
    return checked('image/png',dv.getUint32(16),dv.getUint32(20),declared);
  }
  if(starts(0,[255,216])) {
    let p=2;
    while(p+1<b.length&&b[p]===255) {
      while (b[p]===255) p++;
      const marker=b[p++];
      if(marker===0xd9||marker===0xda||p+1>=b.length)break;
      if(marker===1||(marker>=0xd0&&marker<=0xd7))continue;
      const len=dv.getUint16(p);
      if(len<2||p+len>b.length)break;
      if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)&&len>=8) return checked('image/jpeg',dv.getUint16(p+5),dv.getUint16(p+3),declared);
      p+=len;
    }
    throw Error('The JPEG image is corrupt.');
  }
  if(tag(0,'RIFF')&&tag(8,'WEBP')&&b.length>=20) {
    const end=dv.getUint32(4,true)+8;
    if(end!==b.length)throw Error('The WebP image is corrupt.');
    let p=12,extended=null,frame=null;
    const u24=(i)=>b[i]+256*b[i+1]+65536*b[i+2];
    while(p+8<=end) {
      const n=dv.getUint32(p+4,true), x=p+8;
      if(x+n+(n%2)>end)break;
      if(tag(p,'VP8X')&&n===10) {
        if(b[x]&2)throw Error('Animated WebP images are not supported.');
        extended=checked('image/webp',u24(x+4)+1,u24(x+7)+1,declared);
      } else if(tag(p,'VP8L')&&n>=5&&b[x]===47) {
        const bits=dv.getUint32(x+1,true);
        frame=checked('image/webp',(bits&16383)+1,((bits>>>14)&16383)+1,declared);
      } else if(tag(p,'VP8 ')&&n>=10&&starts(x+3,[157,1,42])) {
        frame=checked('image/webp',dv.getUint16(x+6,true)&16383,dv.getUint16(x+8,true)&16383,declared);
      }
      p=x+n+(n%2);
    }
    if(frame&&p===end&&(!extended||(extended.width===frame.width&&extended.height===frame.height)))return frame;
    throw Error('The WebP image is corrupt.');
  }
  throw Error('Unsupported file format. Choose a JPEG, PNG or WebP image.');
}
async function decode(blob) {
  if(typeof createImageBitmap==='function') {
    try { return await createImageBitmap(blob,{imageOrientation:'from-image'}); } catch {}
  }
  if(typeof Image!=='function') throw Error('This browser cannot decode the selected photo.');
  const url=URL.createObjectURL(blob);
  try { return await new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>reject(Error('The photo is corrupt or unsupported.'));im.src=url;}); }
  finally { URL.revokeObjectURL(url); }
}
export async function prepareImage(file) {
  if(!file || typeof file.arrayBuffer!=='function'||!Number.isSafeInteger(file.size)||file.size<1)throw Error('Choose a valid photo file.');
  if(file.size>MAX_INPUT)throw Error('The photo exceeds 12 MiB. Choose a smaller image.');
  const raw=await file.arrayBuffer();
  if(raw.byteLength!==file.size||raw.byteLength>MAX_INPUT)throw Error('The photo file is invalid.');
  const {mime}=inspectImage(raw,file.type);
  const im=await decode(new Blob([raw],{type:mime}));
  try {
    const iw=im.naturalWidth??im.width, ih=im.naturalHeight??im.height;
    checked(mime,iw,ih,mime);
    let factor=Math.min(1,MAX_EDGE/Math.max(iw,ih));
    if(!globalThis.document?.createElement)throw Error('This browser cannot prepare photos.');
    const canvas=document.createElement('canvas');
    for(let attempt=0;attempt<10;attempt++){
      canvas.width=Math.max(1,Math.floor(iw*factor));canvas.height=Math.max(1,Math.floor(ih*factor));
      const c=canvas.getContext('2d',{alpha:false});
      if(!c)throw Error('This browser cannot prepare photos.');
      c.fillStyle='#ffffff';c.fillRect(0,0,canvas.width,canvas.height);c.drawImage(im,0,0,canvas.width,canvas.height);
      const out=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',[0.88,0.78,0.68][attempt%3]));
      if(out&&out.type==='image/jpeg'&&out.size<=MAX_OUTPUT){
        const b=stripJpegMetadata(new Uint8Array(await out.arrayBuffer()));
        return {mime:'image/jpeg',data:jpegBase64(b)};
      }
      if(attempt%3===2)factor*=0.8;
    }
    throw Error('The photo could not be compressed below 1.5 MiB.');
  } finally {im.close?.();}
}
