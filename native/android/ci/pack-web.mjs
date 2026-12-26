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
export async function requestInstall(){return {outcome:'already-installed',message:help};}
export async function requestPersistentStorage(){return null;}
`.trimStart());
// Ensure settings wording identifies the Android wrapper, not the public PWA.
const screensFile=path.join(out,'src/screens.js');
let screens=await fs.readFile(screensFile,'utf8');
for(const [a,b] of [
 ["settingRow('Install EatTrio','Add a shortcut or install from your browser'","settingRow('Android candidate','Bundled app shell and local storage'"],
 ['This browser stores your entries.','This Android app stores your entries locally.'],
 ['stored in this browser profile.','stored in this Android app profile.'],
 ['Browser data is not guaranteed permanent. Storage quota, clearing site data, and eviction can affect your diary.','Local data is not guaranteed permanent. Clearing app data or uninstalling can remove your diary.'],
 ['Clearing browser data may remove your diary.','Clearing Android app data may remove your diary.']
])screens=once(screens,a,b);
const start=screens.indexOf('function install(ctx){'),end=screens.indexOf('function backup(ctx){',start);
if(start<0||end<=start)throw Error('Unexpected approved install screen');
screens=screens.slice(0,start)+`function install(ctx){
 return wrap(ctx,\`\${title('Android candidate','Native packaging preflight; physical device verification is still required.')}<section class="card install-card"><div class="app-icon" aria-hidden="true">E<span>3</span></div><h2>EatTrio</h2><p>3 key nutrition metrics for longevity</p><p class="pill">Bundled offline app shell</p><p class="muted">This Android version has its own private local storage. Keep an export before clearing app data or changing devices. Health Connect readings are separate previews, not part of the manual diary or rolling balance.</p></section>\`,{back:'settings'});
}
`+screens.slice(end);
await fs.writeFile(screensFile,screens);
// Native backup uses Android SAF, not a browser blob download. No local
// diary mutation or export of separate Health Connect preview snapshots.
const appFile=path.join(out,'src/app.js');
let app=await fs.readFile(appFile,'utf8');
app="import {saveNativeBackup} from '../native-backup.mjs';\n"+app;
const from=app.indexOf(" case 'export': {"),to=app.indexOf(" case 'restore': {",from);
if(from<0||to<=from)throw Error('Unexpected approved export handler');
app=app.slice(0,from)+`
 case 'export': {
  await flushPending();const s=await store.read(),bytes=exportBackup(s),result=await saveNativeBackup(bytes);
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
