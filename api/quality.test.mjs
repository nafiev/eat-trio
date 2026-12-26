import test from 'node:test';
import assert from 'node:assert/strict';
import {validatePhotoOutput,PHOTO_SYSTEM_PROMPT} from './PHOTO_gemma.mjs';
import {TEXT_SYSTEM_PROMPT} from './TEXT_cloudflare.mjs';
const valid={name:'Eggs and toast',kcal:265,protein:13,fiber:4.5,portionLabel:'2 eggs, 1 slice toast',uncertainty:'Bread size and cooking oil not specified.'};
test('reject hollow confidence labels and portion defaults, preserve genuine portion and short reason',()=>{
 for(const bad of ['low','High.','medium confidence','низкая','высокая уверенность','unknown'])assert.throws(()=>validatePhotoOutput({...valid,uncertainty:bad}));
 for(const bad of ['1 serving','one serving','serving','1 portion','1 порция','одна порция'])assert.throws(()=>validatePhotoOutput({...valid,portionLabel:bad}));
 assert.deepEqual(validatePhotoOutput(valid),valid);
 assert.equal(validatePhotoOutput({...valid,portionLabel:'One bowl',uncertainty:'Fiber unknown.'}).portionLabel,'One bowl');
 assert.equal(validatePhotoOutput({...valid,portionLabel:'1 порция (~200 г)',uncertainty:'Неизвестно количество масла.'}).portionLabel,'1 порция (~200 г)');
});
test('independent prompts require item quantities and uncertainty cause',()=>{
 for(const prompt of [PHOTO_SYSTEM_PROMPT,TEXT_SYSTEM_PROMPT]){assert.match(prompt,/portionLabel/);assert.match(prompt,/uncertainty/);assert.match(prompt,/not.*confidence/i);assert.match(prompt,/quantity|quantities/i);assert.match(prompt,/Russian/i);}
 assert.match(PHOTO_SYSTEM_PROMPT,/visible.*note/i);assert.match(PHOTO_SYSTEM_PROMPT,/oil/i);
});
test('strict JSON schema is actually sent on both Cloudflare estimate routes',async()=>{
 const {estimateCloudflareGemmaText}=await import('./TEXT_cloudflare.mjs');
 const {estimateCloudflareGemmaPhoto}=await import('./PHOTO_cloudflare.mjs');
 const seen=[],env={EATTRIO_CF_WORKERS_FREE_CONFIRMED:'1',AI:{run:async(model,args)=>{seen.push(args.response_format);return {response:valid}}}};
 const reserveQuota=async()=>true;
 await estimateCloudflareGemmaText({text:'2 eggs and toast',consent:true},{env,reserveQuota});
 await estimateCloudflareGemmaPhoto({image:'data:image/jpeg;base64,/9j/wAALCAABAAEBAREA/9oACAEBAAA/AAH/2Q==',consent:true},{env,reserveQuota});
 for(const f of seen){assert.equal(f.type,'json_schema');assert.equal(f.json_schema.strict,true);const s=f.json_schema.schema;assert.equal(s.additionalProperties,false);assert.deepEqual(s.required,['name','kcal','protein','fiber','portionLabel','uncertainty']);assert.deepEqual(Object.keys(s.properties),s.required);assert.deepEqual(s.properties.kcal.type,['number','null']);}
});
