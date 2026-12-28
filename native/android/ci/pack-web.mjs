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
for(const entry of ['native-panel.mjs','native-panel.css','native-backup.mjs','native-voice.mjs']) await fs.copyFile(path.join(android,'web',entry),path.join(out,entry));
await fs.copyFile(path.join(repo,'native/contract/energy-policy.mjs'),path.join(out,'energy-policy.mjs'));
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
 return {supported:true,installed:true,promptAvailable:false,offlineReady:true,controlled:false,updateReady:false,registrationState:'bundled',online:false,storagePersistent:null,cacheVersion:null,installationHelp:help,message:help};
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
 ["settingRow('AI & privacy',count?count+' permissions enabled':'Optional AI'","settingRow('AI & privacy','Offline pilot'"],
 ['Stored on this device. Export before clearing browser data or switching devices.','Stored on this device. Export before clearing app data or switching devices.'],
 ['Browser storage is not guaranteed permanent. Keep a private backup.','Android app storage is not guaranteed permanent. Keep a private backup.'],
 ['Includes diary, targets, local energy profile, saved manual active values and supported draft assets. Keep it private.','Includes diary, targets, local energy profile, saved manual active values and supported draft assets; excludes Health Connect readings. Keep it private.'],
])screens=once(screens,a,b);
const aiStart=screens.indexOf('function aiSettings(ctx){'),aiEnd=screens.indexOf('function about(ctx){',aiStart);
if(aiStart<0||aiEnd<=aiStart)throw Error('Unexpected approved AI settings');
screens=screens.slice(0,aiStart)+`function aiSettings(ctx){
 return wrap(ctx,\`\${title('AI & privacy')}<section class="card"><h2>Offline Android pilot</h2><p>Voice records and plays locally, without automatic transcription. Camera and gallery attach photos locally. All food descriptions and nutrition values are entered manually. Remote AI is not enabled in this pilot. Health Connect reads only the selected date and remains on the device.</p></section>\`,{back:'settings'});
}
`+screens.slice(aiEnd);
// Home gives an at-a-glance budget/source line; the existing controls stay
// behind a native disclosure. The calorie tile opens the unchanged detail sheet.
screens=once(screens,'function budgetInfo(b,date){','function budgetInfo(b,date,compact=false){');
screens=once(screens,'return `<section class="budget-info" aria-label="Daily estimated calorie budget">','const body=`');
screens=once(screens,'${mode}</section>`;','${mode}`;\n const shortLabel=b.estimated?"Estimated budget · not total expenditure":b.target===null?"No calorie target":b.reason==="no-profile"?"Fixed target · no profile":"Fixed target · active unknown";\n return compact?`<details class="budget-info native-budget" data-disclosure="native-budget"><summary><span>Active: <strong>${esc(amount)}</strong> · ${esc(activeLabel)}</span><small>${esc(shortLabel)}</small></summary><div class="native-budget-body">${body}</div></details>`:`<section class="budget-info" aria-label="Daily estimated calorie budget">${body}</section>`;');
screens=once(screens,'${budgetInfo(b,date)}','${budgetInfo(b,date,true)}');
// Native source comparisons never silently replace a manual diary value.
const energyLabel=screens.includes('class="energy-summary-label">Energy balance')?'class="energy-summary-label">Energy balance':'<span>Energy balance</span>';
screens=once(screens,energyLabel,energyLabel.replace('Energy balance','Manual balance'));
screens=once(screens,'id="energy-dialog-title">Energy balance','id="energy-dialog-title">Manual balance');
screens=once(screens,"return 'Energy balance unavailable'","return 'Manual balance unavailable'");
screens=once(screens,'return `Energy balance,','return `Manual balance,');

const start=screens.indexOf('function install(ctx){'),end=screens.indexOf('function backup(ctx){',start);
if(start<0||end<=start)throw Error('Unexpected approved install screen');
screens=screens.slice(0,start)+`function install(ctx){
 return wrap(ctx,\`\${title('Android candidate','Native packaging preflight; physical device verification is still required.')}<section class="card install-card"><div class="app-icon" aria-hidden="true">E<span>3</span></div><h2>EatTrio</h2><p>3 key nutrition metrics for longevity</p><p class="pill">Bundled offline app shell</p><p class="muted">This Android version has its own private local storage. Keep an export before clearing app data or changing devices. After opt-in, current Health Connect active energy can adjust the estimated budget. Health Connect readings remain separate from the manual diary and recorded rolling balance.</p><button type="button" class="btn btn-primary" data-action="native-update-open">Private APK updates</button><p class="muted">Connect once to the owner-only GitHub release archive. When an update is verified, Android asks you to confirm installation.</p></section>\`,{back:'settings'});
}
`+screens.slice(end);
await fs.writeFile(screensFile,screens);
// Native capture is local only; the regular browser workflow remains unchanged.
const captureFile=path.join(out,'src/capture.js');
let capture=await fs.readFile(captureFile,'utf8');
const capStart=capture.indexOf('function voicePanel('),capEnd=capture.indexOf('function review',capStart);
if(capStart<0||capEnd<=capStart)throw Error('Unexpected approved capture body');
capture=capture.slice(0,capStart)+`function captureBody(d,state,v={}){
 const photo=d.mode==='photo',isVoice=d.mode==='voice',status=v.status||'idle';
 const voiceBusy=isVoice&&['requesting','recording','finalizing'].includes(status);
 let controls='';
 if(isVoice){
  const control=status==='recording'?action('Stop recording','voice-stop','primary'):status==='requesting'||status==='finalizing'?action('Cancel recording','voice-cancel','secondary'):status==='recorded'?action('Record again','voice-record','secondary')+action('Discard audio','voice-cancel','danger'):action('Record audio','voice-record','primary',v.supported?'':'disabled');
  controls=\`<section class="voice-panel native-local-voice" aria-label="Local voice recording">
  \${status==='recorded'&&typeof v.audioUrl==='string'&&v.audioUrl.startsWith('blob:')?'<audio controls preload="metadata" src="'+e(v.audioUrl)+'" aria-label="Play recorded audio locally"></audio>':''}
  \${status==='recording'||status==='recorded'?'<p data-voice-timer class="voice-timer">'+e(v.duration||0)+' / 45 sec</p>':''}
  \${v.message?'<p role="status" class="muted" data-voice-status>'+e(v.message)+'</p>':''}
  <div class="voice-controls">\${control}</div>
  <p class="muted">Local audio only (up to 45 sec). No transcription. Type the description below; leaving this screen discards audio.</p></section>\`;
 }
 const main=action('Enter manually','to-review',isVoice&&['idle','error'].includes(status)?'secondary':'primary',voiceBusy?'disabled':'');
 return \`<div class="capture-content">\${photo?\`<div class="capture-photo-frame"><div data-photo-preview>\${preview(d,state)||'<p class="muted">No photo selected.</p>'}</div>\${action(d.assetId?'Replace photo':'Choose a photo','replace-photo','secondary')}</div>\`:''}
 \${controls}\${textField(photo?'Note (optional)':isVoice?'Meal description (type or edit)':'What did you eat?','note',d.note)}
 \${disclosure('Meal name (optional)','capture-name',field('Meal name','name','text',d.name,'maxlength="160" autocomplete="off"'))}
 </div>\${pinned(main,'Nutrition is entered manually.')}\${footer(d)}\`;
}
`+capture.slice(capEnd);
capture=once(capture,'Local until you choose AI. JPEG, PNG or WebP, up to 12 MiB and 25 megapixels. If the camera fails, try Gallery.','Local photo attachment. JPEG, PNG or WebP, up to 12 MiB and 25 megapixels. If the camera fails, try Gallery. No remote AI.');
await fs.writeFile(captureFile,capture);

// Reuse the tested bounded real MediaRecorder lifecycle, but arm through the
// main-frame native bridge before requesting the microphone. No provider send.
const voiceFile=path.join(out,'src/voice.js');
let voice=await fs.readFile(voiceFile,'utf8');
voice="import {canArmNativeVoice,armNativeVoice} from '../native-voice.mjs';\n"+voice;
voice=once(voice,"if(!env.isSecureContext||", "if(!canArmNativeVoice(env)||!env.isSecureContext||");
voice=once(voice,"clearTimeout(s.deadline);s.abort?.abort();","clearTimeout(s.deadline);s.armAbort?.abort();s.abort?.abort();");
voice=once(voice,"['idle','error','review'].includes(status)","['idle','error','review','recorded'].includes(status)");
voice=once(voice,"stream=await env.navigator.mediaDevices.getUserMedia({audio:true,video:false});","s.armAbort=new AbortController();await armNativeVoice(env,{signal:s.armAbort.signal});\n   if(session!==s)return false;\n   if(env.document?.visibilityState==='hidden'){fail(s,'Recording stopped because the app is not visible.');return false;}\n   stream=await env.navigator.mediaDevices.getUserMedia({audio:true,video:false});");
voice=once(voice,"Recording ready. Audio stays in memory until you choose Transcribe.","Recording ready. Play locally or type the description.");
voice=once(voice,"Microphone permission denied. You can enable it in browser settings or type instead.","Microphone permission denied. Check Android app permissions or type instead.");
const sendStart=voice.indexOf(' async function send('),sendEnd=voice.indexOf(' function edit(',sendStart);
if(sendStart<0||sendEnd<=sendStart)throw Error('Unexpected approved voice send handler');
voice=voice.slice(0,sendStart)+' async function send(){return false;}\n'+voice.slice(sendEnd);
await fs.writeFile(voiceFile,voice);

// Native backup uses Android SAF, not a browser blob download. No local
// diary mutation or export of separate Health Connect preview snapshots.
const appFile=path.join(out,'src/app.js');
let app=await fs.readFile(appFile,'utf8');
const analysisStart=app.indexOf('async function requestAnalysis('),analysisEnd=app.indexOf('const confirmAction=',analysisStart);
if(analysisStart<0||analysisEnd<=analysisStart)throw Error('Unexpected approved analysis handler');
app=app.slice(0,analysisStart)+'async function requestAnalysis(){return;}\n'+app.slice(analysisEnd);
app=once(app," case 'check-ai-availability': {const abort=new AbortController(),timer=setTimeout(()=>abort.abort('timeout'),8000);try{aiAvailability=await readAiAvailability(globalThis.fetch,abort.signal);}finally{clearTimeout(timer);}render({preserve:true});break;}"," case 'check-ai-availability': break;");
app=once(app,"if(voice.state().status==='recording')voice.stop();run(()=>flushPending(false))","if(voice.state().status==='recording')voice.stop();else if(voice.state().status==='requesting')voice.cancel({notify:false});run(()=>flushPending(false))");
app="import {saveNativeBackup} from '../native-backup.mjs';\n"+app;
app=once(app," case 'check-ai-availability': break;"," case 'check-ai-availability': break;\n case 'native-update-open': {if(nativeOrigin()&&typeof window.EatTrioUpdater?.postMessage==='function')window.EatTrioUpdater.postMessage('open');else setNotice('Private updates unavailable in this environment.');break;}");
const from=app.indexOf(" case 'export': {"),to=app.indexOf(" case 'restore': {",from);
if(from<0||to<=from)throw Error('Unexpected approved export handler');
app=app.slice(0,from)+`
 case 'export': {
  await flushPending();const bundle=await store.readBundle(),result=await saveNativeBackup(exportBackupBundle(bundle.state,bundle.targets,bundle.targetsConfigured,bundle.adaptiveEnergy));
  notice=({'saved':'Backup saved using Android file picker.','cancelled':'Backup cancelled. No records changed.','too-large':'This backup exceeds the Android save limit (10 MiB). Existing records remain.','timeout':'No save confirmation received. Check the selected file before trying again.'})[result.status]||'Backup not confirmed. Existing records remain.';
  render({preserve:true});break;
 }
`+app.slice(to);
await fs.writeFile(appFile,app);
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
