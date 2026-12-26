import test from 'node:test';
import assert from 'node:assert/strict';
import {resultObject,CF_PHOTO_MODEL} from './PHOTO_cloudflare.mjs';
import {estimateCloudflareGemmaText} from './TEXT_cloudflare.mjs';
import {makeGateway} from './gateway.mjs';
const valid={name:'Eggs',kcal:140,protein:12,fiber:0,portionLabel:'2 eggs',uncertainty:'Size estimated'};
const choice=(reason='stop',content=JSON.stringify(valid))=>({model:CF_PHOTO_MODEL,choices:[{finish_reason:reason,message:{content}}]});
const cases=[
 [{response:'x'.repeat(66000)},'PHOTO_PROVIDER_SIZE'],
 [{model:'PRIVATE_MARKER',response:valid},'PHOTO_PROVIDER_MODEL_MISMATCH'],
 [{choices:[]},'PHOTO_PROVIDER_CHOICE_COUNT'],
 [choice('length'),'PHOTO_PROVIDER_FINISH_LENGTH'],
 [choice('content_filter'),'PHOTO_PROVIDER_FINISH_FILTER'],
 [choice('tool_calls'),'PHOTO_PROVIDER_FINISH_TOOL'],
 [choice('PRIVATE_MARKER'),'PHOTO_PROVIDER_FINISH_UNKNOWN'],
 [choice('stop',null),'PHOTO_PROVIDER_CONTENT'],
 [choice('stop','PRIVATE_MARKER'),'PHOTO_PROVIDER_JSON_INVALID'],
 [{response:{...valid,extra:'PRIVATE_MARKER'}},'PHOTO_ESTIMATE_KEYS'],
 [{response:{...valid,uncertainty:5}},'PHOTO_ESTIMATE_UNCERTAINTY'],
 [{response:{...valid,kcal:'140'}},'PHOTO_ESTIMATE_KCAL'],
 [{response:{...valid,uncertainty:'low'}},'PHOTO_ESTIMATE_GENERIC'],
 [{response:{...valid,kcal:null,protein:null,fiber:null}},'PHOTO_ESTIMATE_UNKNOWN']
];
test('each rejection has static stage code and no provider data',()=>{for(const [x,code] of cases)assert.throws(()=>resultObject(x),e=>e.code===code&&!String(e).includes('PRIVATE_MARKER'));assert.deepEqual(resultObject(choice()),valid);});
test('text HTTP errors expose only normalized safe stage code',async()=>{const g=makeGateway({textHandler:estimateCloudflareGemmaText});const base='https://eat-trio.pages.dev';for(const [x,code] of cases){const env={EATTRIO_AI_ENABLE:'1',EATTRIO_CF_WORKERS_FREE_CONFIRMED:'1',AI:{run:async()=>x},EATTRIO_AI_QUOTA:{prepare:()=>({bind:()=>({first:async()=>({lifetime_calls:1})})})}};const r=await g.fetch(new Request(base+'/api/analyze-text',{method:'POST',headers:{Origin:base,'Content-Type':'application/json','X-EatTrio-Consent':'text'},body:JSON.stringify({text:'2 eggs',consent:true})}),env);const body=await r.json();assert.equal(body.code,code);assert.ok([422,502].includes(r.status));assert.doesNotMatch(JSON.stringify(body),/PRIVATE_MARKER/);}});
