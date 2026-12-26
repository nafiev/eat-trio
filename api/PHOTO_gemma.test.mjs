import test from 'node:test';
import assert from 'node:assert/strict';
import {estimateGemmaPhoto, PHOTO_MODEL} from './PHOTO_gemma.mjs';
const image='data:image/jpeg;base64,/9j/wAALCAABAAEBAREA/9oACAEBAAA/AAH/2Q==';
const input={image,note:'One synthetic bowl',consent:true};
const env={EATTRIO_OPENROUTER_GEMMA_KEY:'mock-key',EATTRIO_GEMMA_STRICT_ZDR_CONFIRMED:'1'};
const endpoint={name:'Test provider | '+PHOTO_MODEL,model_id:PHOTO_MODEL,tag:'test-zdr',provider_name:'Test provider',service_tier:'default',status:0,pricing:{prompt:'0',completion:'0'},safety_retention:false,supported_parameters:['max_tokens','temperature','response_format']};
const output={name:'Synthetic bowl',kcal:0,protein:12.5,fiber:null,portionLabel:'One bowl, photo estimate',uncertainty:'Fiber is unknown.'};
function harness({endpoints=[endpoint],zdr=[endpoint],modelOutput=output,responseModel=PHOTO_MODEL,cost=0,permit=true}={}){
 const calls=[];let reserves=0;
 return {calls,get reserves(){return reserves},options:{env,reserveQuota:async(kind,n)=>{assert.equal(kind,'photo');assert.equal(n,1);reserves++;return permit},fetchImpl:async(url,options)=>{
   calls.push({url:String(url),options});
   if(String(url).endsWith('/endpoints/zdr'))return Response.json({data:zdr});
   if(String(url).endsWith('/endpoints'))return Response.json({data:{id:PHOTO_MODEL,endpoints}});
   return Response.json({model:responseModel,usage:{cost},choices:[{finish_reason:'stop',message:{content:JSON.stringify(modelOutput)}}]});
 }}};
}
test('no key, no enable, no consent, malformed JPEG or unavailable quota means no inference',async()=>{
 const h=harness();
 await assert.rejects(estimateGemmaPhoto(input,{...h.options,env:{}}));
 await assert.rejects(estimateGemmaPhoto({...input,consent:false},h.options));
 await assert.rejects(estimateGemmaPhoto({...input,image:'data:image/jpeg;base64,AAAA'},h.options));
 assert.equal(h.calls.length,0);
 const denied=harness({permit:false});
 await assert.rejects(estimateGemmaPhoto(input,denied.options));
 assert.ok(denied.calls.every(x=>x.options.method!=='POST'));
});
test('actual current policy (no exact ZDR route) fails closed with no photo upload',async()=>{
 const h=harness({zdr:[]});
 await assert.rejects(estimateGemmaPhoto(input,h.options),e=>e.code==='PHOTO_FREE_PRIVATE_UNAVAILABLE');
 assert.equal(h.calls.filter(x=>x.options.method==='POST').length,0);
 assert.equal(h.reserves,0);
});
test('nonzero or safety-retention endpoint fails before POST',async()=>{
 for(const endpointChange of [{pricing:{prompt:'0',completion:'0.00001'}},{safety_retention:true}]){
  const e={...endpoint,...endpointChange};const h=harness({endpoints:[e],zdr:[e]});
  await assert.rejects(estimateGemmaPhoto(input,h.options));
  assert.ok(h.calls.every(x=>x.options.method!=='POST'));
 }
});
test('strict mock route sends exact free model, guards, bounded request and returns valid null/zero fields',async()=>{
 const h=harness();
 const result=await estimateGemmaPhoto(input,h.options);
 assert.deepEqual(result,output);
 assert.equal(h.reserves,1);
 const post=h.calls.find(x=>x.options.method==='POST');
 const payload=JSON.parse(post.options.body);
 assert.equal(payload.model,PHOTO_MODEL);
 assert.deepEqual(payload.provider.only,['test-zdr']);
 assert.equal(payload.provider.zdr,true);
 assert.equal(payload.provider.data_collection,'deny');assert.equal(payload.provider.allow_fallbacks,false);
 assert.deepEqual(payload.provider.max_price,{prompt:0,completion:0,image:0,request:0});
 assert.equal(payload.messages[1].content[1].image_url.url,image);
});
test('nonzero reported cost, wrong model, invalid or wholly unknown values fail closed',async()=>{
 for(const change of [{cost:0.01},{responseModel:'wrong'},{modelOutput:{...output,fiber:-1}},{modelOutput:{...output,kcal:null,protein:null,fiber:null}}]){
  const h=harness(change);
  await assert.rejects(estimateGemmaPhoto(input,h.options));
  assert.equal(h.calls.filter(x=>x.options.method==='POST').length,1);
 }
});
