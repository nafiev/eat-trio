/**
 * Package only the already-built standalone web release into the candidate
 * Android app. The deployed PWA and its source files remain untouched.
 */
import {promises as fs} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const here=path.dirname(fileURLToPath(import.meta.url));
const android=path.resolve(here,'..');
const repo=path.resolve(android,'../..');
const [distArg,outArg]=process.argv.slice(2);
if(!distArg||!outArg) throw Error('Usage: pack-web.mjs BUILT_DIST EMPTY_OUTPUT_DIRECTORY');
const dist=path.resolve(distArg),out=path.resolve(outArg);
if(dist===out||out.startsWith(dist+path.sep)||dist.startsWith(out+path.sep))throw Error('Keep native assets separate from web dist');
await fs.mkdir(out,{recursive:true});
if((await fs.readdir(out)).length)throw Error('Output must be empty, not an existing deployment');
for(const entry of ['index.html','style.css','manifest.webmanifest','src','fonts','icons'])await fs.cp(path.join(dist,entry),path.join(out,entry),{recursive:true,errorOnExist:true,force:false,dereference:false});
for(const entry of ['native-panel.mjs','native-panel.css','native-backup.mjs','native-voice.mjs','native-ai.mjs']) await fs.copyFile(path.join(android,'web',entry),path.join(out,entry));
await fs.copyFile(path.join(repo,'native/contract/energy-policy.mjs'),path.join(out,'energy-policy.mjs'));
await fs.copyFile(path.join(android,'web','native-calories.mjs'),path.join(out,'src/native-calories.mjs'));
function once(text,before,after){if(text.split(before).length!==2)throw Error('Unexpected approved shell structure');return text.replace(before,after);}
const indexFile=path.join(out,'index.html');
let index=await fs.readFile(indexFile,'utf8');
index=once(index,'<meta charset="utf-8">','<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\'; style-src \'self\'; img-src \'self\' data: blob:; font-src \'self\'; media-src \'self\' blob: data:; connect-src \'none\'; worker-src \'none\'; frame-src \'none\'; object-src \'none\'; base-uri \'none\'; form-action \'none\'">');
index=once(index,'<link rel="manifest" href="./manifest.webmanifest">','<meta name="eattrio-packaging" content="android-candidate">');
index=once(index,'</head>','<link rel="stylesheet" href="./native-panel.css">\n</head>');
index=once(index,'</body>','<script type="module" src="./native-panel.mjs"></script>\n</body>');
await fs.writeFile(indexFile,index);
// A native bundle does not need a web service worker. Reflect bundled,
// offline app-shell status rather than pretending a browser installed it.
await fs.writeFile(path.join(out,'src/pwa.js'),`
const help='This candidate uses an installed Android application with a bundled local app shell. Keep a private backup; uninstalling can remove local records.';
export function installStatus(){
 return {supported:true,installed:true,promptAvailable:false,offlineReady:true,controlled:false,updateReady:false,registrationState:'bundled',online:globalThis.navigator?.onLine!==false,storagePersistent:null,cacheVersion:null,installationHelp:help,message:help};
}
export async function registerPWA(){return installStatus();}
export async function checkForUpdate(){return installStatus();}
export async function requestAppUpdate(){return {outcome:'unavailable',message:help};}
export function syncUpdateUi(){}
export async function requestInstall(){return {outcome:'already-installed',message:help};}
export async function requestPersistentStorage(){return null;}
`.trimStart());
// Ensure settings wording identifies the Android wrapper, not the public PWA.
const screensFile=path.join(out,'src/screens.js');
let screens=await fs.readFile(screensFile,'utf8');
for(const [a,b] of [
 ["settingRow('Install / update','App and offline access'","settingRow('Android package','Private APK updates'"],
 ['Stored on this device. Export before clearing browser data or switching devices.','Stored on this device. Export before clearing app data or switching devices.'],
 ['Browser storage is not guaranteed permanent. Keep a private backup.','Android app storage is not guaranteed permanent. Keep a private backup.'],
 ['Includes diary, targets, local energy profile, saved manual active values and supported draft assets. Keep it private.','Includes diary, targets, local energy profile, saved manual active values and supported draft assets; excludes Health Connect readings. Keep it private.'],
])screens=once(screens,a,b);
// All Home energy management is in the calorie vessel's existing detail dialog.
screens="import {readPreferences,adjustedBudget,caloriePresentation} from './native-calories.mjs';\n"+screens;
screens=once(screens,'return {...estimatedBudget({state:ctx.state,adaptive:ctx.adaptiveEnergy,targets:ctx.targets,date:ctx.date,nativeActive:ctx.nativeActive,today:todayKey()}),nativeCapable:ctx.nativeCapable===true};','return {...adjustedBudget(estimatedBudget({state:ctx.state,adaptive:ctx.adaptiveEnergy,targets:ctx.targets,date:ctx.date,nativeActive:ctx.nativeActive,today:todayKey()}),readPreferences()),nativeCapable:ctx.nativeCapable===true};');
screens=once(screens,'const contents=`<span class="vessel-label">','let contents=`<span class="vessel-label">');
screens=once(screens,' return `<${tag}${actionable?',` if(actionable){
 const presentation=caloriePresentation(actual,p.target,partial,budget?.display);
 const shown=presentation.value===null?'—':presentation.prefix+vesselQuantity(presentation.value);
 contents=\`<span class="vessel-label">Calories <span class="vessel-chevron" aria-hidden="true">›</span></span><span class="native-calorie-mode">\${esc(presentation.label)}</span><strong class="vessel-value">\${esc(shown)} <small>kcal</small></strong><span class="vessel-target">Eaten \${esc(actual===null?'—':(partial?'≥ ':'')+vesselQuantity(actual))} / \${esc(p.target===null?'—':vesselQuantity(p.target))}</span><span class="vessel-status">\${percent?'<span class="vessel-percent">'+esc(percent)+'</span>':esc(status)}\${partial?'<small>Partial intake</small>':''}</span>\`;
 }
 return \`<\${tag}\${actionable?`);
screens=once(screens,'const readable=[label,actualText','let readable=[label,actualText');
screens=once(screens,' const shown=presentation.value===null?',' readable+=\`, \${presentation.label} \${presentation.value===null?"unknown":presentation.prefix+vesselQuantity(presentation.value)+" kcal"}, open calorie management\`;\n const shown=presentation.value===null?');
screens=once(screens,'\n     ${budgetInfo(b,date)}\n    ${energySummary(s,date,b)}','');
// Native source comparisons never silently replace a manual diary value.
const energyLabel=screens.includes('class="energy-summary-label">Energy balance')?'class="energy-summary-label">Energy balance':'<span>Energy balance</span>';
screens=once(screens,energyLabel,energyLabel.replace('Energy balance','Manual balance'));
screens=once(screens,'id="energy-dialog-title">Energy balance','id="energy-dialog-title">Calories');
screens=once(screens,' <section class="energy-sheet-total">',` <section class="native-calorie-controls" aria-label="Calorie target">
 <h3>Daily calorie target</h3>
 <p><strong>\${esc(budget?.target===null?'Unavailable':vesselQuantity(budget.target)+' kcal')}</strong> · \${budget.estimated?'Estimated BMR + active ± adjustment':'Fixed target'}</p>
 <p class="muted">Estimated budget is not measured total daily energy expenditure. Current profile and adjustment apply to this selected day.</p>
 \${!budget.estimated?button("Edit fixed target","nav",{view:"target-settings"},"btn-soft"):""}
 \${budgetInfo(budget,date)}
 \${budget.bmr!==null?button("Edit profile","nav",{view:"budget-profile"},"btn-soft"):""}
 <div class="native-health-anchor"></div>
 <form id="native-calorie-form" class="native-calorie-form">
 <label>Card display<select name="display"><option value="remaining" \${budget.display==='remaining'?'selected':''}>Remaining</option><option value="eaten" \${budget.display==='eaten'?'selected':''}>Eaten</option></select></label>
 <label>Target adjustment<select name="mode"><option value="none" \${budget.adjustment===0?'selected':''}>None</option><option value="deficit" \${budget.adjustment<0?'selected':''}>Deficit (subtract)</option><option value="surplus" \${budget.adjustment>0?'selected':''}>Surplus (add)</option></select></label>
 <label>Adjustment (kcal) <input type="number" name="magnitude" min="0" max="1500" step="1" required value="\${Math.abs(budget.adjustment)}"></label>
 <p class="muted">\${budget.adjustmentInvalid?'Adjusted target outside the supported 500–20,000 kcal range. Change adjustment.':!budget.estimated&&budget.adjustment?'Adjustment paused until profile and active energy are known.':'Adjustment changes only the estimated target, not recorded energy balance.'} Preferences stay on this device and are not included in diary backups.</p>
 <button type="submit" class="btn btn-primary">Save calorie preferences</button></form>
 </section>
 <h3>Recorded energy balance</h3>
 <p class="muted">Comparable intake minus measured total expenditure: negative = deficit; positive = surplus. Partial and historical coverage remain separate.</p>
 <section class="energy-sheet-total">`);
screens=once(screens,' ${budgetInfo(budget,date)}\n <p class="muted">Estimated calorie budget',' <p class="muted">Estimated calorie budget');

screens=once(screens,"return 'Energy balance unavailable'","return 'Manual balance unavailable'");
screens=once(screens,'return `Energy balance,','return `Manual balance,');

const start=screens.indexOf('function install(ctx){'),end=screens.indexOf('function backup(ctx){',start);
if(start<0||end<=start)throw Error('Unexpected approved install screen');
screens=screens.slice(0,start)+`function install(ctx){
 return wrap(ctx,\`\${title('Android candidate','Native packaging preflight; physical device verification is still required.')}<section class="card install-card"><div class="app-icon" aria-hidden="true">E<span>3</span></div><h2>EatTrio</h2><p>3 key nutrition metrics for longevity</p><p class="pill">Bundled offline app shell</p><p class="muted">This Android version has its own private local storage. Keep an export before clearing app data or changing devices. After opt-in, current Health Connect active energy can adjust the estimated budget. Health Connect readings remain separate from the manual diary and recorded rolling balance.</p><button type="button" class="btn btn-primary" data-action="native-update-open">Private APK updates</button><p class="muted">Connect once to the owner-only GitHub release archive. When an update is verified, Android asks you to confirm installation.</p></section>\`,{back:'settings'});
}
`+screens.slice(end);
await fs.writeFile(screensFile,screens);
// Preserve the original consented capture UI; disable manual navigation only
// while the native recording/transcribing session is in flight.
const captureFile=path.join(out,'src/capture.js');
let capture=await fs.readFile(captureFile,'utf8');
capture=once(capture,"${canEstimate?action('Enter manually','to-review','secondary'):''}","${canEstimate?action('Enter manually','to-review','secondary',voiceBusy?'disabled':''):''}");
await fs.writeFile(captureFile,capture);

// Android MediaRecorder, permission and bounded transient audio through the native bridge.
// Original provider consent and WAV conversion remain in use.
const voiceFile=path.join(out,'src/voice.js');
let voice=await fs.readFile(voiceFile,'utf8');
voice="import {canArmNativeVoice,nativeVoice} from '../native-voice.mjs';\n"+voice;
voice=once(voice," if(!env.isSecureContext||typeof env.navigator?.mediaDevices?.getUserMedia!=='function'||typeof env.MediaRecorder!=='function')return false;\n return typeof env.MediaRecorder.isTypeSupported==='function'&&FORMATS.some(t=>env.MediaRecorder.isTypeSupported(t));"," return canArmNativeVoice(env);");
voice=once(voice,"clearTimeout(s.deadline);s.abort?.abort();","clearTimeout(s.deadline);s.nativeAbort?.abort();s.abort?.abort();if(s.nativeActive)void nativeVoice('cancel',env).catch(()=>{});");
const nativeStart=voice.indexOf(' function stop(){'),nativeEnd=voice.indexOf(' async function send(',nativeStart);
if(nativeStart<0||nativeEnd<=nativeStart)throw Error('Voice controller changed');
voice=voice.slice(0,nativeStart)+`
 async function stop(){const s=session;if(!s||status!=='recording')return;status='finalizing';clearInterval(s.tick);clearTimeout(s.limit);duration=Math.min(MAX_SECONDS,Math.max(1,Math.round((Date.now()-s.started)/1000)));emit();
  try{const blob=await nativeVoice('stop',env,{signal:s.nativeAbort.signal});if(session!==s)return;s.nativeActive=false;s.blob=blob;s.audioUrl=env.URL?.createObjectURL(blob);status='recorded';message='Recording ready. Play locally or choose Transcribe.';emit();}
  catch{fail(s,'Could not finish recording. Try again or type.');}}
 async function start(draftId){
  if(!['idle','error','review','recorded'].includes(status)||typeof draftId!=='string'||!draftId)return false;
  cancel({notify:false});if(!voiceSupport(env)){status='error';message='Android microphone unavailable.';emit();return false;}
  const s={token:++token,draftId,parts:[],bytes:0,nativeAbort:new AbortController(),nativeActive:true};session=s;status='requesting';message='Waiting for Android microphone permission…';emit();
  try{await nativeVoice('start',env,{signal:s.nativeAbort.signal});if(session!==s)return false;s.started=Date.now();status='recording';message='Recording…';s.limit=setTimeout(()=>void stop(),MAX_SECONDS*1000);s.tick=setInterval(()=>{if(session===s&&status==='recording'){duration=Math.min(MAX_SECONDS,Math.floor((Date.now()-s.started)/1000));emit();}},1000);emit();return true;}
  catch(e){fail(s,e?.message==='Microphone permission denied'?'Microphone permission denied. Check Android app permissions.':'Microphone unavailable. Try again or type instead.');return false;}
 }
`+voice.slice(nativeEnd);
voice="import {nativeAiFetch} from '../native-ai.mjs';\n"+voice;
voice=voice.replaceAll('env.fetch','nativeAiFetch');
await fs.writeFile(voiceFile,voice);

// Native backup uses Android SAF, not a browser blob download. No local
// diary mutation or export of separate Health Connect preview snapshots.
const appFile=path.join(out,'src/app.js');
let app=await fs.readFile(appFile,'utf8');
app="import {adjustmentFromForm,writePreferences} from './native-calories.mjs';\n"+app;
app=once(app,"app.addEventListener('submit',e=>{if(e.target.id==='energy-profile-form')","app.addEventListener('submit',e=>{if(e.target.id==='native-calorie-form'){e.preventDefault();const form=e.target,values=new FormData(form);try{writePreferences({display:String(values.get('display')),adjustment:adjustmentFromForm(values)});render();}catch(err){form.querySelector('[name=magnitude]').setCustomValidity(err.message||'Could not save preferences');form.reportValidity();}return;}if(e.target.id==='energy-profile-form')");
app=once(app,"app.addEventListener('input',e=>{const el=e.target;","app.addEventListener('input',e=>{const el=e.target;if(el.form?.id==='native-calorie-form')el.form.elements.magnitude.setCustomValidity('');");
app=once(app," const y=window.scrollY;"," const nativeCalorieForm=preserve?app.querySelector('#native-calorie-form'):null;const nativeCalorieDraft=nativeCalorieForm?Object.fromEntries(new FormData(nativeCalorieForm)):null;\n const y=window.scrollY;");
app=once(app," if(disclosures.length)"," if(nativeCalorieDraft){const f=app.querySelector('#native-calorie-form');if(f)for(const [k,v] of Object.entries(nativeCalorieDraft))if(f.elements[k])f.elements[k].value=v;}\n if(disclosures.length)");

app=once(app,"if(voice.state().status==='recording')voice.stop();run(()=>flushPending(false))","if(voice.state().status==='recording')voice.stop();run(()=>flushPending(false))");
app="import {saveNativeBackup} from '../native-backup.mjs';\nimport {nativeAiFetch} from '../native-ai.mjs';\n"+app;
app=app.replaceAll('globalThis.fetch','nativeAiFetch');
app=once(app," case 'check-ai-availability': {"," case 'native-update-open': {if(nativeOrigin()&&typeof window.EatTrioUpdater?.postMessage==='function')window.EatTrioUpdater.postMessage('open');else setNotice('Private updates unavailable in this environment.');break;}\n case 'check-ai-availability': {");
const from=app.indexOf(" case 'export': {"),to=app.indexOf(" case 'restore': {",from);
if(from<0||to<=from)throw Error('Unexpected approved export handler');
app=app.slice(0,from)+`
 case 'export': {
  await flushPending();const bundle=await store.readBundle(),result=await saveNativeBackup(exportBackupBundle(bundle.state,bundle.targets,bundle.targetsConfigured,bundle.adaptiveEnergy));
  notice=({'saved':'Backup saved using Android file picker.','cancelled':'Backup cancelled. No records changed.','too-large':'This backup exceeds the Android save limit (10 MiB). Existing records remain.','timeout':'No save confirmation received. Check the selected file before trying again.'})[result.status]||'Backup not confirmed. Existing records remain.';
  render({preserve:true});break;
 }
`+app.slice(to);
// Dispatch system Back through the exact same UI actions. Escape an open dialog first.
app+=`
window.addEventListener('eattrio:native-back',()=>{if(confirmationOpen()){cancelConfirmation();return;}if(energyDetail){closeEnergyDetail();return;}const back=app.querySelector('[data-action="back-draft"]:not([disabled]),.masthead .back:not([disabled])');if(back){back.click();return;}if(view!=='home')app.querySelector('.brand-home')?.click();});
`;
await fs.writeFile(appFile,app);
// Route only existing explicit optional AI functions through the native transport.
for(const file of ['photo-ai.js','ai-capabilities.js']){
 const target=path.join(out,'src',file);
 const code=await fs.readFile(target,'utf8');
 await fs.writeFile(target,"import {nativeAiFetch} from '../native-ai.mjs';\n"+code.replaceAll('globalThis.fetch','nativeAiFetch'));
}

async function files(dir,prefix=''){
 let result=[];
 for(const e of (await fs.readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){
  const relative=prefix+e.name,full=path.join(dir,e.name);
  if(e.isDirectory())result=result.concat(await files(full,relative+'/'));
  else if(e.isFile())result.push({path:relative,bytes:(await fs.stat(full)).size,sha256:createHash('sha256').update(await fs.readFile(full)).digest('hex')});
  else throw Error('Unexpected non-regular bundled asset');
 }
 return result;
}
const inventory=await files(out);
if(inventory.some(f=>f.path==='sw.js'||f.path==='_headers'||f.path.startsWith('.')))throw Error('Browser deployment configuration or hidden file in native bundle');
console.log(JSON.stringify({nativeAssets:inventory.length,totalBytes:inventory.reduce((s,x)=>s+x.bytes,0),files:inventory},null,2));
