import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const here=path.dirname(fileURLToPath(import.meta.url));
const dist=process.env.EATTRIO_APPROVED_DIST;
if(!dist)throw Error('Supply EATTRIO_APPROVED_DIST');
test('exact approved current release packages native assets including imported CSS and app module exports',async()=>{
 const out=await mkdtemp(path.join(tmpdir(),'eattrio-native-'));
 try{
  const p=spawnSync(process.execPath,[path.join(here,'pack-web.mjs'),dist,out],{encoding:'utf8'});
  assert.equal(p.status,0,p.stderr);
  const inv=JSON.parse(p.stdout),names=inv.files.map(x=>x.path);
  for(const name of ['src/interaction.css','src/pwa-update.css','native-panel.mjs','native-panel.css','native-backup.mjs','native-voice.mjs','native-ai.mjs','native-update.mjs','native-update.css','src/native-calories.mjs','src/nutrition-v2.js','src/nutrition-ui.mjs','src/ingredient-estimate.js','energy-policy.mjs'])assert.ok(names.includes(name),'Missing '+name);
  assert.ok(!names.includes('sw.js'));
  const api=await import(pathToFileURL(path.join(out,'src/pwa.js')));
  for(const fn of ['registerPWA','installStatus','requestInstall','syncUpdateUi','checkForUpdate','requestAppUpdate','requestPersistentStorage'])assert.equal(typeof api[fn],'function',fn);
  assert.equal(api.installStatus().offlineReady,true);
  assert.match(await readFile(path.join(out,'src/app.js'),'utf8'),/saveNativeBackup\(exportBackupBundle\(/);
  assert.match(await readFile(path.join(out,'src/screens.js'),'utf8'),/Health Connect/);
  assert.match(await readFile(path.join(out,'index.html'),'utf8'),/connect-src 'none'/);
  assert.match(await readFile(path.join(out,'index.html'),'utf8'),/media-src 'self' blob: data:/);
 } finally{await rm(out,{recursive:true,force:true})}
});
