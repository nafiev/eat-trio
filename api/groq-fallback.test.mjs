import test from 'node:test';
import assert from 'node:assert/strict';
import {makeGateway} from './gateway.mjs';
const BASE='https://eat-trio.pages.dev',clock=()=>new Date('2026-12-27T00:00:01Z');
const out={name:'Eggs',kcal:150,protein:12,fiber:0,portionLabel:'2 eggs',uncertainty:'Egg size unknown'};
const jpg='data:image/jpeg;base64,/9j/wAALCAABAAEBAREA/9oACAEBAAA/AAH/2Q==';
function wav(){const b=new Uint8Array(32044),v=new DataView(b.buffer);for(const [at,s] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])b.set(new TextEncoder().encode(s),at);for(const [at,n] of [[4,32036],[16,16],[24,16000],[28,32000],[40,32000]])v.setUint32(at,n,true);for(const [at,n] of [[20,1],[22,1],[32,2],[34,16]])v.setUint16(at,n,true);return b;}
function fixture({preview=false,aggregate=true,gate=true}={}){
 const calls=[];const env={EATTRIO_AI_ENABLE:'1',EATTRIO_GROQ_ENABLE:'1',EATTRIO_GROQ_FREE_CONFIRMED:'1',EATTRIO_GROQ_NO_PAYMENT_CONFIRMED:'1',EATTRIO_GROQ_ZDR_CONFIRMED:'1',EATTRIO_GROQ_DEDICATED_KEY_CONFIRMED:'1',EATTRIO_GROQ_API_KEY:'synthetic-not-a-real-key-123456789',EATTRIO_GROQ_ALLOWED_MODELS:'openai/gpt-oss-120b,whisper-large-v3'+(preview?',qwen/qwen3.8-27b':''),EATTRIO_GROQ_PHOTO_PREVIEW:preview?'1':'0',
 EATTRIO_AI_QUOTA:{prepare(sql){return{async first(){return {id:1}},async all(){return{results:['text','voice','photo'].map(provider=>({provider,lifetime_calls:0,lifetime_units:0,day_utc:'',day_calls:0}))}},bind(...args){return{async first(){calls.push({sql,args});return /groq_quota/.test(sql)?(gate?{lifetime_calls:1}:null):(aggregate?{lifetime_calls:1}:null);}}}}}}};
 return {calls,env};
}
function req(kind,body=kind==='text'?{text:'2 eggs',consent:true}:kind==='photo'?{image:jpg,consent:true}:wav(),headers={}){
 return new Request(BASE+'/api/fallback-'+({text:'analyze-text',photo:'analyze-photo',voice:'transcribe'}[kind]),{method:'POST',headers:{Origin:BASE,'X-EatTrio-Consent':'groq-'+kind,'Content-Type':kind==='voice'?'audio/wav':'application/json',...headers},body:kind==='voice'?body:JSON.stringify(body)});
}
function good(model='openai/gpt-oss-120b'){return Response.json({model,choices:[{finish_reason:'stop',message:{content:JSON.stringify(out)}}]});}
test('explicit fallback disabled by default, all attestations and purpose consent required',async()=>{
 let posts=0;const g=makeGateway({clock,fetchImpl:async()=>{posts++;return good();}});
 for(const k of ['EATTRIO_AI_ENABLE','EATTRIO_GROQ_ENABLE','EATTRIO_GROQ_FREE_CONFIRMED','EATTRIO_GROQ_NO_PAYMENT_CONFIRMED','EATTRIO_GROQ_ZDR_CONFIRMED','EATTRIO_GROQ_DEDICATED_KEY_CONFIRMED','EATTRIO_GROQ_API_KEY','EATTRIO_GROQ_ALLOWED_MODELS']){
  const f=fixture();delete f.env[k];assert.equal((await g.fetch(req('text'),f.env)).status,503);assert.equal(f.calls.length,0);
 }
 const f=fixture();for(const h of [{Origin:'https://other.example'},{'X-EatTrio-Consent':''},{'X-EatTrio-Consent':'voice'}])assert.equal((await g.fetch(req('text',undefined,h),f.env)).status,403);
 assert.equal(posts,0);assert.equal(f.calls.length,0);
});
test('capability safe model ids only, no preview or secret by default',async()=>{
 const f=fixture(),g=makeGateway({clock});const r=await g.fetch(new Request(BASE+'/api/capabilities'),f.env);const b=await r.json();
 assert.deepEqual(b.fallback,{text:{configured:true,model:'openai/gpt-oss-120b'},voice:{configured:true,model:'whisper-large-v3'},photo:{configured:false,model:null,preview:true}});
 assert.doesNotMatch(JSON.stringify(b),/synthetic-not|API_KEY/);assert.equal(f.calls.length,0);
});
test('text one pinned strict request after separate atomic and global reservation, no tool/fallback',async()=>{
 const f=fixture();let posts=0;const g=makeGateway({clock,fetchImpl:async(url,opt)=>{
  posts++;assert.equal(f.calls.length,2);assert.match(f.calls[0].sql,/groq_quota/);assert.match(f.calls[1].sql,/eattrio_ai_text_quota/);
  assert.equal(url,'https://api.groq.com/openai/v1/chat/completions');assert.equal(opt.redirect,'error');assert.ok(opt.signal);
  const x=JSON.parse(opt.body);assert.equal(x.model,'openai/gpt-oss-120b');assert.equal(x.response_format.json_schema.strict,true);assert.equal(x.reasoning_effort,'low');assert.equal(x.stream,false);assert.equal(x.tools,undefined);assert.equal(x.service_tier,undefined);
  return good();
 }});
 const r=await g.fetch(req('text'),f.env);assert.equal(r.status,200);assert.deepEqual(await r.json(),out);assert.equal(posts,1);
});
test('preview separate flag, exact allowlist, photo consent and size before reservations',async()=>{
 const f=fixture();let posts=0;const g=makeGateway({clock,fetchImpl:async(_u,o)=>{posts++;const b=JSON.parse(o.body);assert.equal(b.model,'qwen/qwen3.8-27b');assert.equal(b.messages[1].content[1].image_url.url,jpg);return good(b.model);}});
 assert.equal((await g.fetch(req('photo'),f.env)).status,503);assert.equal(f.calls.length,0);
 const p=fixture({preview:true});assert.equal((await g.fetch(req('photo',{image:'bad',consent:true}),p.env)).status,400);assert.equal(p.calls.length,0);
 assert.equal((await g.fetch(req('photo'),p.env)).status,200);assert.equal(posts,1);
});
test('voice multipart WAV and automatic actual-language transcript, min10s Groq charge reservation',async()=>{
 const f=fixture();const g=makeGateway({clock,fetchImpl:async(url,o)=>{
 assert.equal(url,'https://api.groq.com/openai/v1/audio/transcriptions');assert.equal(o.body.get('model'),'whisper-large-v3');assert.equal(o.body.get('response_format'),'verbose_json');assert.equal(o.body.get('language'),null);assert.equal(o.body.get('file').size,32044);assert.equal(o.redirect,'error');
 assert.ok(f.calls[0].args.includes(10));assert.equal(f.calls[1].args[0],1);
 return Response.json({text:'Два яйца.',language:'russian',segments:[{avg_logprob:-1.2}]});
 }});const r=await g.fetch(req('voice'),f.env);assert.equal(r.status,200);assert.deepEqual(await r.json(),{text:'Два яйца.',detection:{language:'ru',needsReview:true}});
});
test('separate gate or global budget denies outbound call, invalid body does not reserve',async()=>{
 let posts=0;const g=makeGateway({clock,fetchImpl:async()=>{posts++;return good();}});
 for(const f of [fixture({gate:false}),fixture({aggregate:false})])assert.notEqual((await g.fetch(req('text'),f.env)).status,200);
 const f=fixture();assert.equal((await g.fetch(req('text',{text:'食'.repeat(2000),consent:true}),f.env)).status,400);assert.equal(f.calls.length,0);
 assert.equal(posts,0);
});
test('upstream 429/402/timeout/invalid model/tool/JSON no retry or contents',async()=>{
 for(const response of [new Response('PRIVATE',{status:429}),new Response('PRIVATE',{status:402}),good('wrong/model'),Response.json({model:'openai/gpt-oss-120b',choices:[{finish_reason:'tool_calls',message:{content:'PRIVATE'}}]}),null]){
 const f=fixture();let posts=0;const g=makeGateway({clock,fetchImpl:async()=>{posts++;if(!response)throw Error('PRIVATE');return response;}});
 const r=await g.fetch(req('text'),f.env);assert.notEqual(r.status,200);assert.doesNotMatch(await r.text(),/PRIVATE/);assert.equal(posts,1);
 }
});
test('invalid exact fallback model or unknown allowlist rejected, no primary auto-fallback',async()=>{
 const f=fixture();let posts=0;const g=makeGateway({clock,fetchImpl:async()=>{posts++;return good();}});
 assert.equal((await g.fetch(req('text',undefined,{'X-EatTrio-Fallback-Model':'anything'}),f.env)).status,403);
 f.env.EATTRIO_GROQ_ALLOWED_MODELS+=',paid-unknown';assert.equal((await g.fetch(req('text'),f.env)).status,503);assert.equal(posts,0);
});
test('malformed budget storage or unknown schema does not contact provider',async()=>{
 const f=fixture();f.env.EATTRIO_AI_QUOTA={prepare(){throw Error('PRIVATE')}};
 let posts=0;const r=await makeGateway({clock,fetchImpl:async()=>{posts++;return good();}}).fetch(req('text'),f.env);
 assert.equal(r.status,503);assert.equal((await r.json()).code,'AI_QUOTA_UNAVAILABLE');assert.equal(posts,0);
});
