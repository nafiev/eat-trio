import test from 'node:test';
import assert from 'node:assert/strict';
import {bridgeTimeout,connectBridge,parseStatus,computePreview,NATIVE_ORIGIN,mountNativePanel} from './native-panel.mjs';
const createBridge=()=>{let listener;return {sent:[],postMessage(s){this.sent.push(JSON.parse(s));},addEventListener(_,fn){listener=fn;},removeEventListener(){listener=null;},reply(obj){listener?.({data:JSON.stringify(obj)});}}};
const status=(request,extra={})=>({version:1,id:request.id,method:request.method,status:'available',grantedTotal:true,grantedActive:false,zoneId:'Asia/Bangkok',...extra});
test('no bridge on public site or missing interface; public mount performs no resources or DOM calls',async()=>{const b=createBridge();assert.equal(connectBridge('https://eat-trio.example',b),null);assert.equal(connectBridge(NATIVE_ORIGIN,null),null);assert.equal(await mountNativePanel({location:{origin:'https://eat-trio.example'},EatTrioNative:b},null),false);assert.equal(b.sent.length,0);});
test('status requires exact matching ID, method, allowed enums, booleans and valid timezone',()=>{const r={id:'x',method:'status'};assert.equal(parseStatus(JSON.stringify(status(r)),r).grantedTotal,true);for(const extra of [{id:'z'},{method:'requestConsent'},{grantedTotal:'yes'},{status:'bad'},{zoneId:'nonsense'},{adversarial:'markup'},{status:'unavailable'}])assert.throws(()=>parseStatus(JSON.stringify(status(r,extra)),r));});
test('only matching current reply completes; stale replies cancelled including date switch',async()=>{const b=createBridge();let n=0;const c=connectBridge(NATIVE_ORIGIN,b,{timeout:100,idFactory:()=>String(++n)});const old=c.request('readSelectedDay','2026-12-24',(raw,r)=>({raw,r}));const rejected=assert.rejects(old,/Cancelled/);c.cancel();await rejected;const next=c.request('readSelectedDay','2026-12-25',(raw,r)=>({raw,r}));b.reply({id:'1',method:'readSelectedDay'});b.reply({id:'2',method:'status'});b.reply({id:'2',method:'readSelectedDay'});assert.equal((await next).r.date,'2026-12-25');assert.deepEqual(b.sent,[{version:1,id:'1',method:'readSelectedDay',date:'2026-12-24'},{version:1,id:'2',method:'readSelectedDay',date:'2026-12-25'}]);c.dispose();});
test('invalid request date rejected and mismatched timeouts settle',async()=>{const b=createBridge();const c=connectBridge(NATIVE_ORIGIN,b,{timeout:10,idFactory:()=>String(1)});await assert.rejects(c.request('readSelectedDay','2026-02-30',()=>{}));assert.equal(b.sent.length,0);await assert.rejects(c.request('status',null,parseStatus),/timed out/);c.dispose();});
test('native preview distinct, only explicit effective total and comparable intake',()=>{const summary={count:2,unknown:{kcal:0},intake:{kcal:1500},complete:true};const effective={source:'health-connect',record:{kcal:2000,type:'total',coverage:'whole-day'}};const input={summary,effective,date:'2026-12-24',today:'2026-12-25'};assert.equal(computePreview(input),-500);assert.equal(computePreview({...input,effective:{source:'manual',record:effective.record}}),null);assert.equal(computePreview({...input,effective:{...effective,record:{...effective.record,type:'active'}}}),null);assert.equal(computePreview({...input,summary:{...summary,complete:false}}),null);assert.equal(computePreview({...input,summary:{...summary,unknown:{kcal:1}}}),null);assert.equal(computePreview({...input,summary:{...summary,count:0,complete:false,intake:{kcal:0}}}),null);assert.equal(computePreview({...input,summary:{...summary,count:0,complete:true,intake:{kcal:0}}}),-2000);});
test('native panel chooses selected date and anchor on current home, history and expenditure screens only',async()=>{
 const {selectedNativeDay}=await import('./native-panel.mjs');
 assert.equal(typeof selectedNativeDay,'function');
 for(const [view,anchor] of [['home','.energy-summary'],['history','.history-expenditure'],['expenditure','.form-card']]){
  const mockDate={getAttribute:k=>k==='datetime'?'2026-12-24':null};
  const target={tag:'anchor'};
  const page={querySelector(q){return q==='.masthead-date[datetime]'?mockDate:q===anchor?target:null;}};
  const app={querySelector(q){return q==='.page-'+view?page:null;}};
  assert.deepEqual(selectedNativeDay(app),{date:'2026-12-24',anchor:target,view});
 }
 assert.equal(selectedNativeDay({querySelector(){return null;}}),null);
});

test('selected-day bridge timeout leaves delivery margin after 45s native deadline',()=>{
 assert.equal(bridgeTimeout('status'),20000);
 assert.equal(bridgeTimeout('readSelectedDay'),55000);
 assert.ok(bridgeTimeout('readSelectedDay')>45000);
 assert.equal(bridgeTimeout('requestConsent'),120000);
 assert.equal(bridgeTimeout('readSelectedDay',10),10);
});
