// Local synthetic integration fixture ONLY. Exact gateway, real SQLite SQL,
// mocked external bindings/fetch, no secret/real provider/network upstream.
import http from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import assert from 'node:assert/strict';
import {makeGateway} from '../api/gateway.mjs';
import {estimateCloudflareGemmaPhoto,CF_PHOTO_MODEL} from '../api/PHOTO_cloudflare.mjs';
import {estimateCloudflareGemmaText} from '../api/TEXT_cloudflare.mjs';
const mode=process.argv[2],port=Number(process.argv[3]);
assert.ok(['enabled','disabled','cap'].includes(mode));
assert.ok(Number.isInteger(port)&&port>1024);
const origin='http://127.0.0.1:'+port,production='https://eat-trio.pages.dev',root=resolve('dist');
const db=new DatabaseSync(':memory:');
db.exec(await readFile(new URL('../api/schema.sql',import.meta.url),'utf8'));
db.exec(await readFile(new URL('../api/groq-schema.sql',import.meta.url),'utf8'));
let ms=Date.parse('2026-12-28T00:00:01.000Z');
if(mode==='cap')db.prepare("UPDATE eattrio_ai_text_quota SET lifetime_calls=29,lifetime_units=29,day_calls=29,day_utc='2026-12-28' WHERE provider='text'").run();
const reads=()=>Object.fromEntries(db.prepare('SELECT provider,lifetime_calls,lifetime_units,day_calls FROM eattrio_ai_quota UNION ALL SELECT provider,lifetime_calls,lifetime_units,day_calls FROM eattrio_ai_text_quota').all().map(x=>[x.provider,x]));
const evidence={primary:[],groq:[],clientPosts:[],errors:[]};
const fakeKey='synthetic-not-a-real-key-123456789',result={name:'Synthetic meal',kcal:150,protein:10,fiber:3,portionLabel:'2 eggs',uncertainty:'Egg size and preparation unknown'};
const env={EATTRIO_AI_ENABLE:'1',EATTRIO_CF_WORKERS_FREE_CONFIRMED:'1',EATTRIO_VOICE_PROVIDER:'cloudflare-whisper-v3-turbo',EATTRIO_GROQ_ENABLE:'1',EATTRIO_GROQ_FREE_CONFIRMED:'1',EATTRIO_GROQ_NO_PAYMENT_CONFIRMED:'1',EATTRIO_GROQ_ZDR_CONFIRMED:'1',EATTRIO_GROQ_DEDICATED_KEY_CONFIRMED:'1',...(mode==='disabled'?{}:{EATTRIO_GROQ_API_KEY:fakeKey}),EATTRIO_GROQ_ALLOWED_MODELS:'openai/gpt-oss-120b,whisper-large-v3',
 EATTRIO_AI_QUOTA:{prepare(sql){const stmt=db.prepare(sql);return {async all(){return {success:true,results:stmt.all()};},async first(){return stmt.get();},bind(...params){return {async first(){return stmt.get(...params);}};}};}},
 AI:{async run(model,input){
   const kind=model===CF_PHOTO_MODEL?'text':'voice';
   try{assert.ok(reads()[kind].lifetime_calls>=1);if(kind==='text'){assert.ok(input.messages[1].content.includes('Synthetic'));assert.equal(input.store,false);}else{assert.equal(input.task,'transcribe');assert.equal(typeof input.audio,'string');assert.equal(input.language,undefined);}}
   catch(err){evidence.errors.push('primary-contract');throw err;}
   evidence.primary.push(kind);throw Object.assign(Error('synthetic capacity'),{status:429});
 }}
};
const gateway=makeGateway({photoHandler:estimateCloudflareGemmaPhoto,textHandler:estimateCloudflareGemmaText,requiredVoiceProvider:'cloudflare-whisper-v3-turbo',clock:()=>new Date(ms),fetchImpl:async(url,opts)=>{
 const row=db.prepare('SELECT * FROM eattrio_groq_quota WHERE id=1').get();
 try{
  assert.equal(opts.method,'POST');assert.equal(opts.headers.Authorization,'Bearer '+fakeKey);assert.equal(opts.redirect,'error');assert.ok(opts.signal);assert.ok(row.lifetime_calls>evidence.groq.length);assert.equal(row.last_ms,ms);
  if(url==='https://api.groq.com/openai/v1/chat/completions'){
   const payload=JSON.parse(opts.body);assert.equal(payload.model,'openai/gpt-oss-120b');assert.equal(payload.response_format.json_schema.strict,true);assert.equal(payload.stream,false);assert.equal(payload.tools,undefined);assert.equal(payload.service_tier,undefined);assert.match(payload.messages[1].content,/Synthetic/);assert.ok(reads().text.lifetime_calls>=2);
   evidence.groq.push('text');return Response.json({model:payload.model,choices:[{finish_reason:'stop',message:{content:JSON.stringify(result)}}]});
  }
  assert.equal(url,'https://api.groq.com/openai/v1/audio/transcriptions');assert.equal(opts.body.get('model'),'whisper-large-v3');assert.equal(opts.body.get('response_format'),'verbose_json');assert.equal(opts.body.get('language'),null);
  const audio=Buffer.from(await opts.body.get('file').arrayBuffer());assert.equal(audio.toString('ascii',0,4),'RIFF');assert.equal(audio.readUInt32LE(24),16000);assert.ok(reads().voice.lifetime_calls>=2);assert.ok(row.day_audio_seconds>=10);
  evidence.groq.push('voice');return Response.json({text:'Synthetic eggs',language:'english',segments:[{avg_logprob:-0.1}]});
 }catch(err){evidence.errors.push('groq-contract');throw err;}
}});
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.webmanifest':'application/manifest+json','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.ttf':'font/ttf','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8'};
const server=http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,origin);
  if(url.pathname==='/__evidence'){
   const body=JSON.stringify({ms,aggregate:reads(),groqLedger:db.prepare('SELECT * FROM eattrio_groq_quota').get(),...evidence});
   res.writeHead(200,{'Content-Type':'application/json'});return res.end(body);
  }
  if(url.pathname==='/__advance'&&req.method==='POST'){
   const delta=Number(url.searchParams.get('ms'));assert.ok(delta===64999||delta===1);
   ms+=delta;res.writeHead(204);return res.end();
  }
  if(url.pathname.startsWith('/api/')){
   const headers=new Headers(req.headers);const chunks=[];let size=0;
   if(req.method==='POST'){assert.equal(headers.get('Origin'),origin);headers.set('Origin',production);for await(const c of req){size+=c.length;assert.ok(size<=2120000);chunks.push(c);}
    evidence.clientPosts.push({path:url.pathname,consent:headers.get('X-EatTrio-Consent'),model:headers.get('X-EatTrio-Fallback-Model')});
   }
   // Exactly one fixture-only origin translation so production gateway's
   // fixed host/Origin checks remain intact; actual browser origin asserted.
   const r=new Request(production+url.pathname+url.search,{method:req.method,headers,...(req.method==='POST'?{body:Buffer.concat(chunks)}:{})});
   const reply=await gateway.fetch(r,env);
   res.writeHead(reply.status,Object.fromEntries(reply.headers));return res.end(Buffer.from(await reply.arrayBuffer()));
  }
  const rel=decodeURIComponent(url.pathname).replace(/^\/+/, '')||'index.html',target=resolve(root,rel);
  assert.ok(target.startsWith(root+sep));const file=await readFile(target);
  res.writeHead(200,{'Content-Type':types[extname(target)]||'application/octet-stream','Cache-Control':'no-store'});res.end(file);
 }catch(e){if(urlPath(req).startsWith('/api/')||urlPath(req).startsWith('/__'))evidence.errors.push('http-fixture-contract');res.writeHead(404);res.end('Not found');}
});
function urlPath(req){return String(req.url).split('?')[0];}
server.listen(port,'127.0.0.1',()=>console.log('READY'));
