import test from 'node:test';
import assert from 'node:assert/strict';
import {estimateCloudflareGemmaPhoto,CF_PHOTO_MODEL} from './PHOTO_cloudflare.mjs';
const image='data:image/jpeg;base64,/9j/wAALCAABAAEBAREA/9oACAEBAAA/AAH/2Q==';
const input={image,note:'Synthetic bowl',consent:true};
const out={name:'Synthetic bowl',kcal:0,protein:12.5,fiber:null,portionLabel:'One bowl',uncertainty:'Fiber unknown.'};
const enabled={EATTRIO_CF_WORKERS_FREE_CONFIRMED:'1'};
function h({permit=true,answer={model:CF_PHOTO_MODEL,choices:[{finish_reason:'stop',message:{content:JSON.stringify(out)}}]}}={}){
 let calls=[],reserve=0;
 return {calls,get reserve(){return reserve},options:{env:{...enabled,AI:{run:async(...args)=>{calls.push(args);return answer}}},reserveQuota:async(kind,n)=>{assert.equal(kind,'photo');assert.equal(n,1);reserve++;return permit}}};
}
test('requires real server free attestation, binding, consent, atomic quota and valid JPEG',async()=>{
 const m=h();
 await assert.rejects(estimateCloudflareGemmaPhoto(input,{...m.options,env:{AI:m.options.env.AI}}));
 await assert.rejects(estimateCloudflareGemmaPhoto({...input,consent:false},m.options));
 await assert.rejects(estimateCloudflareGemmaPhoto({...input,image:'data:image/jpeg;base64,AAAA'},m.options));
 assert.equal(m.reserve,0);assert.equal(m.calls.length,0);
 const denied=h({permit:false});await assert.rejects(estimateCloudflareGemmaPhoto(input,denied.options));assert.equal(denied.calls.length,0);
});
test('one pinned Worker binding call, standard vision content, no stateful storage/tools/fallback, validated result',async()=>{
 const m=h();assert.deepEqual(await estimateCloudflareGemmaPhoto(input,m.options),out);
 assert.equal(m.reserve,1);assert.equal(m.calls.length,1);
 const [model,args]=m.calls[0];
 assert.equal(model,CF_PHOTO_MODEL);
 assert.equal(args.store,false);assert.equal(args.stream,false);assert.equal(args.max_completion_tokens,700);assert.equal(args.messages[1].content[1].image_url.url,image);
 assert.equal('gateway' in args,false);assert.equal('tools' in args,false);
});
test('documented structured response object is accepted; malformed/different model/unknown values rejected',async()=>{
 const m=h({answer:{response:out}});assert.deepEqual(await estimateCloudflareGemmaPhoto(input,m.options),out);
 for(const answer of [{response:{...out,fiber:-5}},{response:{...out,kcal:null,protein:null,fiber:null}},{model:'different',choices:[{finish_reason:'stop',message:{content:JSON.stringify(out)}}]},{response:'not JSON'}]){
  const a=h({answer});await assert.rejects(estimateCloudflareGemmaPhoto(input,a.options));assert.equal(a.calls.length,1);
 }
});
