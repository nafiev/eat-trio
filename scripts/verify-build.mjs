/** Verify the generated static shell without executing it or contacting a provider. */
import {readFile,readdir,lstat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const root=fileURLToPath(new URL('..',import.meta.url)),dist=path.join(root,'dist');
const sum=b=>createHash('sha256').update(b).digest('hex');
const check=(ok,message)=>{if(!ok)throw Error(message);};
const worker=await readFile(path.join(dist,'sw.js'),'utf8');
const m=worker.match(/^\/\* Generated EatTrio static app-shell service worker\. \*\/\nconst VERSION = ("[a-f0-9]{20}");\nconst ASSETS = (\[[^\n]+\]);\n/);
check(m,'Invalid generated service worker header');
const version=JSON.parse(m[1]),assets=JSON.parse(m[2]),expected=new Set(['sw.js']);
check(assets.length>0,'Empty app shell');
for(const {path:relative,sha256} of assets){
 check(typeof relative==='string'&&/^(?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]+$/.test(relative)&&relative.split('/').every(segment=>!segment.startsWith('.')),'Invalid asset path');
 check(!expected.has(relative)&&/^[a-f0-9]{64}$/.test(sha256),'Duplicate or invalid asset hash');
 check(['index.html','style.css','manifest.webmanifest'].includes(relative)||/^(?:src|fonts|icons)\//.test(relative),'Unexpected cached asset');
 const generated=path.join(dist,relative),source=path.join(root,relative);
 const st=await lstat(generated);check(st.isFile()&&!st.isSymbolicLink(),'Nonregular generated asset '+relative);
 const b=await readFile(generated);check(sum(b)===sha256&&sum(await readFile(source))===sha256,'Asset digest mismatch '+relative);
 expected.add(relative);
}
const srcHeaders=await readFile(path.join(root,'_headers'),'utf8');
check((await readFile(path.join(dist,'_headers'),'utf8'))===srcHeaders,'Deployment headers mismatch');
expected.add('_headers');
async function walk(dir,prefix=''){
 let flat=[];
 for(const entry of await readdir(dir,{withFileTypes:true})){
  const rel=prefix+entry.name;check(!entry.isSymbolicLink(),'Unexpected symlink '+rel);
  if(entry.isDirectory())flat=flat.concat(await walk(path.join(dir,entry.name),rel+'/'));
  else{check(entry.isFile(),'Unexpected nonregular output '+rel);flat.push(rel);}
 }
 return flat;
}
const actual=await walk(dist);
check(actual.length===expected.size&&actual.every(x=>expected.has(x)),'Unexpected or missing generated files');
const status=JSON.parse(await readFile(path.join(root,'docs/STATUS.json'),'utf8'));
check(status.schemaVersion===1&&status.product==='EatTrio'&&Array.isArray(status.features),'Invalid status document');
const ids=new Set();
const states=new Set(['live-verified','live-browser-verified','live-route-unaccepted','staged-not-enabled','candidate-compiled','planned']);
for(const f of status.features){
 check(typeof f.id==='string'&&!ids.has(f.id)&&states.has(f.state)&&typeof f.evidence==='string','Invalid feature status');ids.add(f.id);
 for(const relative of f.files||[]){
  check(typeof relative==='string'&&!path.isAbsolute(relative)&&!relative.split('/').includes('..'),'Unsafe evidence path');
  check((await lstat(path.join(root,relative))).isFile(),'Evidence file not found '+relative);
 }
}
check(status.judging.criteria.reduce((sum,c)=>sum+c.weight,0)===100&&status.judging.selfScore===null,'Invalid or self-scored judging rubric');
for(const c of status.judging.criteria)check((await lstat(path.join(root,c.evidence))).isFile(),'Judge evidence missing '+c.evidence);
console.log(JSON.stringify({status:'PASS',appShellVersion:version,cachedAssets:assets.length,generatedFiles:actual.length,serviceWorkerSha256:sum(worker),statusFeatures:ids.size,providerCalls:0}));
