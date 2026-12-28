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
for(const entry of ['native-panel.mjs','native-panel.css','native-backup.mjs']) await fs.copyFile(path.join(android,'web',entry),path.join(out,entry));
await fs.copyFile(path.join(repo,'native/contract/energy-policy.mjs'),path.join(out,'energy-policy.mjs'));
function once(text,before,after){if(text.split(before).length!==2)throw Error('Unexpected approved shell structure');return text.replace(before,after);}
const indexFile=path.join(out,'index.html');
let index=await fs.readFile(indexFile,'utf8');
index=once(index,'<meta charset="utf-8">','<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\'; style-src \'self\'; img-src \'self\' data: blob:; font-src \'self\'; connect-src \'none\'; worker-src \'none\'; object-src \'none\'; base-uri \'none\'; form-action \'none\'">');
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
 ["settingRow('Install / update','App and offline access'","settingRow('Android package','Bundled offline shell'"],
 ["settingRow('AI & privacy',count?count+' permissions enabled':'Optional AI'","settingRow('AI & privacy','Offline pilot'"],
 ['Stored on this device. Export before clearing browser data or switching devices.','Stored on this device. Export before clearing app data or switching devices.'],
 ['Browser storage is not guaranteed permanent. Keep a private backup.','Android app storage is not guaranteed permanent. Keep a private backup.'],
 ['Includes diary, targets, local energy profile, saved manual active values and supported draft assets. Keep it private.','Includes diary, targets, local energy profile, saved manual active values and supported draft assets; excludes Health Connect readings. Keep it private.'],
])screens=once(screens,a,b);
const aiStart=screens.indexOf('function aiSettings(ctx){'),aiEnd=screens.indexOf('function about(ctx){',aiStart);
if(aiStart<0||aiEnd<=aiStart)throw Error('Unexpected approved AI settings');
screens=screens.slice(0,aiStart)+`function aiSettings(ctx){
 return wrap(ctx,\`\${title('AI & privacy')}<section class="card"><h2>Offline Android pilot</h2><p>Remote AI and microphone recording are not enabled in this pilot. Text/manual nutrition and local gallery attachment remain available. Health Connect reads only the selected date and remains on the device.</p></section>\`,{back:'settings'});
}
`+screens.slice(aiEnd);
// This minimal pilot opens the Android document chooser, not a camera capture.
// Existing voice-mode drafts remain editable through a typed description.
screens=once(screens,"['text','Text','text'],['voice','Voice','mic'],['gallery','Gallery','gallery'],['camera','Camera','camera']","['text','Text','text'],['gallery','Gallery','gallery']");
// Native source comparisons never silently replace a manual diary value.
const energyLabel=screens.includes('class="energy-summary-label">Energy balance')?'class="energy-summary-label">Energy balance':'<span>Energy balance</span>';
screens=once(screens,energyLabel,energyLabel.replace('Energy balance','Manual balance'));
screens=once(screens,'id="energy-dialog-title">Energy balance','id="energy-dialog-title">Manual balance');
screens=once(screens,"return 'Energy balance unavailable'","return 'Manual balance unavailable'");
screens=once(screens,'return `Energy balance,','return `Manual balance,');

const start=screens.indexOf('function install(ctx){'),end=screens.indexOf('function backup(ctx){',start);
if(start<0||end<=start)throw Error('Unexpected approved install screen');
screens=screens.slice(0,start)+`function install(ctx){
 return wrap(ctx,\`\${title('Android candidate','Native packaging preflight; physical device verification is still required.')}<section class="card install-card"><div class="app-icon" aria-hidden="true">E<span>3</span></div><h2>EatTrio</h2><p>3 key nutrition metrics for longevity</p><p class="pill">Bundled offline app shell</p><p class="muted">This Android version has its own private local storage. Keep an export before clearing app data or changing devices. After opt-in, current Health Connect active energy can adjust the estimated budget. Health Connect readings remain separate from the manual diary and recorded rolling balance.</p></section>\`,{back:'settings'});
}
`+screens.slice(end);
await fs.writeFile(screensFile,screens);
// Native offline capture: retain local photo/note, name and manual review.
// The deliberate absence of Internet and microphone permission must be visible.
const captureFile=path.join(out,'src/capture.js');
let capture=await fs.readFile(captureFile,'utf8');
const capStart=capture.indexOf('function captureBody('),capEnd=capture.indexOf('function review',capStart);
if(capStart<0||capEnd<=capStart)throw Error('Unexpected approved capture body');
const original=capture.slice(capStart,capEnd);
const boundary=original.indexOf('\nfunction ');
const capStop=boundary<0?capEnd:capStart+boundary;
capture=capture.slice(0,capStart)+`function captureBody(d,state){
 const photo=d.mode==='photo';
 return \`<div class="capture-content">\${photo?\`<div class="capture-photo-frame"><div data-photo-preview>\${preview(d,state)||'<p class="muted">No photo selected.</p>'}</div>\${action(d.assetId?'Replace photo':'Choose a photo','replace-photo','secondary')}</div>\`:''}
 \${textField(photo?'Note (optional)':'What did you eat?','note',d.note)}
 \${disclosure('Meal name (optional)','capture-name',field('Meal name','name','text',d.name,'maxlength="160" autocomplete="off"'))}
 <p class="muted">Offline Android pilot · Enter nutrition manually.</p></div>\${pinned(action('Enter manually','to-review','primary'))}\${footer(d)}\`;
}
`+capture.slice(capStop);
capture=once(capture,'<strong>Camera</strong>','<strong>Choose image</strong>');
capture=once(capture,'Local until you choose AI. JPEG, PNG or WebP, up to 12 MiB and 25 megapixels. If the camera fails, try Gallery.','Local photo attachment. JPEG, PNG or WebP, up to 12 MiB and 25 megapixels. No camera capture or remote AI in this pilot.');
await fs.writeFile(captureFile,capture);

// Native backup uses Android SAF, not a browser blob download. No local
// diary mutation or export of separate Health Connect preview snapshots.
const appFile=path.join(out,'src/app.js');
let app=await fs.readFile(appFile,'utf8');
app="import {saveNativeBackup} from '../native-backup.mjs';\n"+app;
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
