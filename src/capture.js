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
const options = (obj, value) => Object.entries(obj).map(([k,label]) => `<option value="${k}"${k===value?' selected':''}>${e(label)}</option>`).join('');
const action = (label,key,style='secondary',attrs='') => `<button class="${style}" type="button" data-action="${key}" ${attrs}>${e(label)}</button>`;
const navBack = () => action('Back','back-draft');
const field = (label,k,type,value,attrs='') => `<label class="field"><span>${e(label)}</span><input type="${type}" data-draft-field="${k}" value="${e(value)}" ${attrs}></label>`;
const dateTimeField = (label,k,value) => `<label class="field"><span>${e(label)}</span><span class="date-input-shell ${k==='time'?'time-input-shell':''}"><span aria-hidden="true" data-draft-display="${k}">${e(k==='date'?String(value).split('-').reverse().join('-'):value)}</span><input aria-label="${e(label)}" type="${k}" data-draft-field="${k}" value="${e(value)}"></span></label>`;
const textField = (label,key,value) => `<label class="field"><span>${e(label)}</span><textarea data-draft-field="${key}" rows="4" maxlength="2000" placeholder="e.g. Chickpea salad with olive oil">${e(value)}</textarea></label>`;
const dayTime = (d,date) => `<p class="muted">Selected day: ${e((d?.date||date||'').split('-').reverse().join('-'))}${d?.time?` · ${e(d.time)}`:''}</p>`;
const footer = d => `<div class="button-row">${action('Keep draft and close','back-draft')}${d?action('Discard draft','discard-draft','secondary',`data-id="${e(d.id)}"`):''}</div>`;
const fmt = n => new Intl.NumberFormat('en',{maximumFractionDigits:2}).format(n);
const displayMode = d => ({photo:'Photo + note', voice:'Voice recording', text:'Text meal', manual:'Manual meal',repeat:'Repeat meal'})[d?.mode] || 'Meal';

function preview(d, state) {
  const asset = (state.assets ?? []).find(x => x && x.id===d?.assetId);
  if (!asset || !VALID.includes(asset.mime) || typeof asset.data!=='string' ||
      asset.data.length>Math.ceil(MAX_OUTPUT/3)*4 || asset.data.length%4 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(asset.data)) return '';
  const prefix={ 'image/jpeg':'/9j/', 'image/png':'iVBORw0KGgo', 'image/webp':'UklGR' };
  if (!asset.data.startsWith(prefix[asset.mime])) return '';
  return `<img class="meal-photo" src="data:${asset.mime};base64,${asset.data}" alt="Local draft meal photo" loading="lazy" decoding="async">`;
}

function sourceScreen(d, state) {
  return `<div class="card"><p class="eyebrow">01 / Photo source</p><h2>Add a meal photo</h2>
    <p>Choose a source. Photos stay on this device unless you explicitly choose AI analysis.</p>${preview(d,state)}
    <div class="photo-source-grid">
    <label class="photo-choice" for="camera-file"><input id="camera-file" type="file" accept="${INPUT_TYPES}" capture="environment"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="6" width="18" height="15" rx="2"/><path d="M8 6l2-3h4l2 3"/><circle cx="12" cy="13.5" r="3.5"/></svg><strong>Take a photo</strong><small>Camera</small></label>
    <label class="photo-choice" for="photo-file"><input id="photo-file" type="file" accept="${INPUT_TYPES}"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m3 17 5-5 4 4 4-5 5 6"/></svg><strong>Choose a photo</strong><small>Gallery or files</small></label>
    </div>
    <p class="muted">JPEG, PNG or WebP, up to 12 MiB and 25 megapixels. If your camera does not open, try the gallery.</p></div>
    ${action('Continue without a photo','to-review','primary')}${footer(d)}`;
}
function voicePanel(v={}) {
  const status=v.status||'idle',working=['requesting','recording','finalizing','transcribing'].includes(status);
  const available=v.supported===true;
  let detected='';if(typeof v.detection?.language==='string'&&/^[a-z]{2,3}(?:-[A-Za-z]{2,8}){0,2}$/.test(v.detection.language)){try{detected=new Intl.DisplayNames(['en'],{type:'language'}).of(v.detection.language)||v.detection.language;}catch{detected=v.detection.language;}}
  return `<section class="voice-panel" aria-label="Voice recording">
    <p class="eyebrow">Record your meal description</p>
    <p class="muted">Up to 45 seconds. Audio is held temporarily on this device. Choose Transcribe to send it to Whisper large-v3-turbo hosted by Cloudflare Workers AI, subject to availability. Language is detected automatically and may be wrong. Review the transcript, then choose Analyze description or enter nutrition manually. Nothing is logged until you save.</p>
    <div class="voice-controls">${['idle','error'].includes(status)?action('Record audio','voice-record','primary',available?'':'disabled'):''}
    ${status==='requesting'?action('Cancel','voice-cancel'):''}
    ${status==='recording'?action('Stop recording','voice-stop','primary'):''}
    ${status==='finalizing'?action('Discard recording','voice-cancel'):''}
    ${status==='recorded'?action('Transcribe','voice-send','primary',v.online===false?'disabled':'')+action('Discard recording','voice-cancel'):''}
    ${status==='transcribing'?action('Cancel transcription','voice-cancel'):''}
    ${status==='review'?action('Add transcript to description','voice-use','primary')+action('Record again','voice-record','secondary',available?'':'disabled')+action('Discard transcript','voice-cancel'):''}</div>
    ${['recorded','review'].includes(status)&&typeof v.audioUrl==='string'&&v.audioUrl.startsWith('blob:')?'<audio controls preload="none" src="'+e(v.audioUrl)+'" aria-label="Play recorded audio locally"></audio>':''}
    ${status==='recording'||status==='recorded'?'<p data-voice-timer class="voice-timer">'+e(v.duration||0)+' / 45 sec</p>':''}
    <p role="status" class="muted" data-voice-status>${e(v.message||(!available?'Microphone recording is unavailable. You can type below.':v.online===false?'Offline: recording is possible; transcription requires internet.':''))}</p>
    ${status==='review'&&detected?'<p class="muted">Detected language: '+e(detected)+' (automatic; may be incorrect).</p>':''}
    ${status==='review'?'<label class="field"><span>Review transcript</span><textarea data-voice-transcript rows="4" maxlength="2000">'+e(v.transcript)+'</textarea></label>':''}
    <p class="muted">You can always type or edit your meal description below.</p>
    </section>`;
}
function captureBody(d,state,voiceState,photoState={}) {
  const photo=d.mode==='photo',voice=d.mode==='voice',textAI=voice||d.mode==='text';
  return `<div class="card">${photo?`<div><div data-photo-preview>${preview(d,state)||'<p class="muted">No photo selected. You can continue manually.</p>'}</div>${action(d.assetId?'Replace photo':'Choose a photo','replace-photo')}</div>`:''}
    ${voice?voicePanel(voiceState):''}
    ${field('Meal name (optional)','name','text',d.name,'maxlength="160" autocomplete="off"')}
    ${textField(photo?'Optional note':'Meal description','note',d.note)}
    ${photo||textAI?`<div class="photo-ai-panel"><p class="muted">${photo?'Analyze sends only your selected photo and optional note to':'Analyze sends only your meal description to'} Gemma hosted by Cloudflare Workers AI. Nutrition values are approximate. Review assumptions and edit all values before saving.</p><div class="voice-controls">${photoState.busy?action('Cancel analysis','cancel-photo-analysis','secondary'):action(photo?'Analyze photo':'Analyze description',photo?'analyze-photo':'analyze-text','primary',photo&&!d.assetId?'disabled':'')}</div><p role="status" class="muted" data-photo-ai-status>${e(photoState.busy?'Estimating nutrition…':photoState.message||'Optional; available only online and while the free service has capacity.')}</p></div>`:''}
    </div>
    ${action('Enter nutrition manually','to-review','secondary')}${footer(d)}`;
}
function review(d,state) {
  const p=d.portion??{}, amount=p.amount, basis=p.baseAmount, ratio=isValid(amount)&&amount>0&&isValid(basis)&&basis>0?amount/basis:null;
  const values=Object.keys(mm).map(k=>{
    const [label,unit]=mm[k], n=d.base?.[k], total=ratio!==null&&isValid(n)&&Number.isFinite(ratio*n)?ratio*n:null;
    return `<div class="field"><label><span>${label} per reference portion (${unit})</span>
    <input type="number" min="0" step="any" inputmode="decimal" placeholder="Unknown" data-draft-field="base.${k}" value="${isValid(n)?n:''}"></label>
    <label><span>${label} source</span><select data-draft-field="provenance.${k}">${options(sources,d.provenance?.[k]??'unknown')}</select></label>
    <div aria-live="polite" class="muted">Portion total: <strong data-capture-total="${k}">${total===null?'Unknown':fmt(total)+' '+unit}</strong></div></div>`;
  }).join('');
  return `<div class="card">
    <div data-photo-preview>${preview(d,state)}</div>${field('Meal name','name','text',d.name,'maxlength="160" autocomplete="off"')}
    <div class="grid">${dateTimeField('Date','date',d.date)}${dateTimeField('Time','time',d.time)}</div>
    ${textField('Optional note','note',d.note)}</div>
    <div class="card"><p class="eyebrow">01 / Portion</p>
    <div class="portion-stepper">${action('−','portion-step','secondary','data-step="-1" aria-label="Decrease portion"')}
    ${field('Amount eaten','portion.amount','number',amount,'min="0.001" step="any" inputmode="decimal"')}
    ${action('+','portion-step','secondary','data-step="1" aria-label="Increase portion"')}</div>
    <label class="field"><span>Portion unit</span><select data-draft-field="portion.unit">${options({serving:'Servings',g:'Grams'},p.unit??'serving')}</select></label>
    ${field('Reference amount','portion.baseAmount','number',basis,'min="0.001" step="any" inputmode="decimal"')}
    <p class="muted" aria-live="polite">Multiplier: <strong data-capture-ratio>${ratio===null?'Unknown':fmt(ratio)+'×'}</strong> (amount eaten ÷ reference amount)</p></div>
    <div class="card"><p class="eyebrow">02 / Nutrition per reference portion</p><p class="muted">Enter only what you know. Clear any value to make it unknown; an explicit zero is kept.</p>${values}</div>
    <p class="muted">${d.targetId?'Changes affect this entry only when saved.':'Not logged yet. Your totals are unchanged until you save.'}</p>
    ${action(d.targetId?'Save changes':'Save meal once','save-meal','primary')}
    ${d.targetId?action('Delete logged meal…','delete-meal','secondary',`data-id="${e(d.targetId)}"`):''}${footer(d)}`;
}
function restored(d,state) {
  const raw = d.updatedAt ?? d.createdAt; const t=raw==null?null:new Date(raw);
  const stamp=t&&Number.isFinite(t.getTime())?new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(t).replaceAll('/','-'):'Unavailable';
  return `<div class="notice"><strong>Not logged</strong><p>Local draft recovered. Your totals have not changed.</p></div>
    <div class="card"><p class="eyebrow">Last saved content</p>${preview(d,state)}
    <h2>${e(d.name||displayMode(d))}</h2>${d.note?`<p>${e(d.note)}</p>`:''}
    <p class="muted">Last updated: ${e(stamp)}</p></div>
    ${action('Resume draft','resume','primary',`data-id="${e(d.id)}"`)}
    <div class="card"><h2>Discard this draft?</h2><p>Discarding removes this unfinished draft and its unshared photo. Logged meals are not changed.</p>${action('Discard draft…','discard-draft','secondary',`data-id="${e(d.id)}"`)}</div>
    ${action('Keep draft and close','back-draft')}`;
}
export function renderCapture(ctx={}) {
  const {state={},date,view='capture',activeDraftId,notice}=ctx;
  const drafts=Array.isArray(state.drafts)?state.drafts:[];
  const draft = activeDraftId!=null ? drafts.find(d=>d.id===activeDraftId) : (view==='draft-restore'?drafts.find(d=>d.date===date)??drafts[0]:undefined);
  const heading = view==='photo-source'?'Photo + note':view==='review'?(draft?.targetId?'Edit logged meal':'Review nutrition'):view==='draft-restore'?'Draft recovered':displayMode(draft);
  let body;
  if(view==='photo-source') body=sourceScreen(draft,state);
  else if(!draft) body=`<div class="card"><p>No draft to show.</p>${action('Go to today','nav','primary','data-view="home"')}</div>`;
  else if(view==='review') body=review(draft,state);
  else if(view==='draft-restore') body=restored(draft,state);
  else body=captureBody(draft,state,ctx.voiceState,ctx.photoState);
  return `<section class="screen capture-screen" aria-label="${e(heading)}"><div class="row">${navBack()}<button type="button" class="eyebrow brand-home" data-action="today" aria-label="EatTrio — go to Today"><img class="brand-lockup" src="./icons/brand-lockup.svg" alt="" decoding="async"></button></div><h1>${e(heading)}</h1>${dayTime(draft,date)}
    ${safeString(notice)?`<p class="notice" role="status" data-capture-notice>${e(notice)}</p>`:''}${draft?`<p class="muted" role="status" data-draft-status>Draft saved on this device.</p>`:''}${safeString(notice).startsWith('Draft not saved')?action('Retry saving draft','retry-draft-save'):''}${body}</section>`;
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
