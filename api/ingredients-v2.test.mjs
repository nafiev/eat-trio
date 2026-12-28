import test from 'node:test';
import assert from 'node:assert/strict';
import {makeGateway,LIMITS} from './gateway.mjs';
import {estimateIngredientsV2,INGREDIENT_MODEL} from './INGREDIENT_cloudflare.mjs';
import {estimateCloudflareGemmaText} from './TEXT_cloudflare.mjs';
import {estimateCloudflareGemmaPhoto} from './PHOTO_cloudflare.mjs';
import {validIngredientEstimate} from '../src/ingredient-estimate.js';
const base='https://eat-trio.pages.dev',image='data:image/jpeg;base64,/9j/wAALCAABAAEBAREA/9oACAEBAAA/AAH/2Q==';
const row={name:'Synthetic rice',grams:100,per100g:{kcal:120,protein:3,fiber:null,fat:0,carbs:25}};
const v2={name:'Synthetic meal',ingredients:[row],uncertainty:'Weight and density estimated; fiber unknown.'};
const legacy={name:'Synthetic meal',kcal:120,protein:3,fiber:null,portionLabel:'100 g rice (estimated)',uncertainty:'Fiber unknown.'};
const date='2026-12-28',clock=()=>new Date(date+'T12:00:00Z');
function fixture({ready=true,free=true,fail=false,corrupt=false}={}){
 let counts={text:0,photo:0,voice:0},calls=[],sqls=[];
 const db={prepare(sql){sqls.push(sql);if(sql.startsWith('SELECT'))return {all:async()=>({results:Object.keys(counts).map(provider=>({provider,lifetime_calls:counts[provider],lifetime_units:counts[provider],day_utc:date,day_calls:counts[provider]}))})};
 return {bind(units,day,kind,maxCalls,maxUnits,maxDaily){return {first:async()=>{assert.equal(units,1);assert.equal(day,date);assert.equal(maxDaily,LIMITS[kind].daily);if(fail||counts[kind]>=maxDaily)return null;counts[kind]++;return {lifetime_calls:counts[kind]};}}}}}};
 const env={EATTRIO_AI_ENABLE:'1',EATTRIO_CF_WORKERS_FREE_CONFIRMED:free?'1':'0',EATTRIO_INGREDIENTS_V2_ENABLE:ready?'1':'0',EATTRIO_AI_QUOTA:db,AI:{run:async(model,args)=>{
  assert.equal(model,INGREDIENT_MODEL);assert.equal(args.store,false);assert.equal(args.stream,false);assert.equal('tools'in args,false);assert.equal('gateway'in args,false);calls.push(args);
  const ingredients=args.response_format.json_schema.name==='eattrio_ingredients_v2';
  return {model,choices:[{finish_reason:'stop',message:{content:JSON.stringify(ingredients?(corrupt?{...v2,ingredients:[{...row,grams:-1}]}:v2):legacy)}}]};
 }}};
 const gateway=makeGateway({clock,ingredientsHandler:estimateIngredientsV2,textHandler:estimateCloudflareGemmaText,photoHandler:estimateCloudflareGemmaPhoto});
 function request(path,kind,payload,extra={}){return new Request(base+path,{method:'POST',headers:{Origin:base,'X-EatTrio-Consent':kind,'Content-Type':'application/json',...extra},body:JSON.stringify(payload)});}
 const get=path=>gateway.fetch(new Request(base+path),env),post=(...args)=>gateway.fetch(request(...args),env);
 return {get,post,calls,counts,sqls,env};
}
test('legacy capabilities and text/photo response remain exact; new explicit V2 consumes same quotas',async()=>{
 const f=fixture(),old=await (await f.get('/api/capabilities')).json();assert.equal(old.version,undefined);assert.equal(old.model,undefined);assert.equal(old.textConfigured,true);
 const cap=await(await f.get('/api/v2/capabilities')).json();assert.equal(cap.version,2);assert.equal(cap.model,INGREDIENT_MODEL);assert.equal(cap.textConfigured,true);assert.equal(cap.photoConfigured,true);assert.equal(f.calls.length,0);
 for(const kind of ['text','photo']){
  const payload=kind==='text'?{text:'Synthetic rice',consent:true}:{image,note:'Synthetic rice',consent:true};
  assert.deepEqual(await(await f.post('/api/analyze-'+kind,kind,payload)).json(),legacy);
  assert.deepEqual(await(await f.post('/api/v2/analyze-'+kind,kind,payload)).json(),v2);
  assert.equal(f.counts[kind],2);
 }
 assert.equal(f.calls.length,4);assert.ok(f.sqls.some(s=>s.startsWith('UPDATE eattrio_ai_text_quota')));assert.ok(f.sqls.some(s=>s.startsWith('UPDATE eattrio_ai_quota')));
 assert.equal(f.calls[0].max_completion_tokens,700);assert.equal(f.calls[1].max_completion_tokens,2400);
});
test('disabled V2, missing Free, no consent, cross-origin and invalid input never reserve or call',async()=>{
 for(const opts of [{ready:false},{free:false}]){
  const f=fixture(opts),c=await(await f.get('/api/v2/capabilities')).json();assert.equal(c.model,null);assert.equal(c.textConfigured,false);
  assert.equal((await f.post('/api/v2/analyze-text','text',{text:'Synthetic',consent:true})).status,503);assert.equal(f.calls.length,0);assert.equal(f.counts.text,0);
 }
 const f=fixture();for(const [kind,payload,header] of [['text',{text:'Synthetic',consent:false},{}],['text',{text:'Synthetic',consent:true},{Origin:'https://evil.test'}],['photo',{image:'bad',consent:true},{}],['text',{text:'',consent:true},{}]])assert.ok([400,403].includes((await f.post('/api/v2/analyze-'+kind,kind,payload,header)).status));assert.equal(f.calls.length,0);assert.equal(f.counts.text+f.counts.photo,0);
 assert.equal((await f.post('/api/v2/fallback-analyze-text','groq-text',{text:'Synthetic',consent:true})).status,404);
});
test('quota exhausted prevents model call; malformed output consumes once, never retries or leaks',async()=>{
 const f=fixture({fail:true});assert.equal((await f.post('/api/v2/analyze-text','text',{text:'Synthetic',consent:true})).status,503);assert.equal(f.calls.length,0);
 const g=fixture({corrupt:true}),r=await g.post('/api/v2/analyze-text','text',{text:'Synthetic',consent:true});assert.equal(r.status,502);assert.equal((await r.json()).code,'AI_PROVIDER_INVALID');assert.equal(g.calls.length,1);assert.equal(g.counts.text,1);
});
test('ingredient validation: unknown/zero distinct, strict keys, bounds, finite weights and totals',()=>{
 assert.equal(validIngredientEstimate(v2),true);
 assert.equal(validIngredientEstimate({...v2,ingredients:[{name:'Unknown',grams:null,per100g:{kcal:null,protein:null,fiber:null,fat:null,carbs:null}}]}),true);
 for(const bad of [{...v2,extra:1},{...v2,ingredients:[]},{...v2,ingredients:Array(31).fill(row)},{...v2,ingredients:[{...row,grams:Infinity}]},{...v2,ingredients:[{...row,per100g:{...row.per100g,fat:-1}}]},{...v2,ingredients:[{...row,per100g:{...row.per100g,carbs:101}}]},{...v2,ingredients:[{...row,grams:100000,per100g:{...row.per100g,kcal:1000}}]}])assert.equal(validIngredientEstimate(bad),false);
});
