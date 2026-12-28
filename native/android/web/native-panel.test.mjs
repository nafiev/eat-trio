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

// Native active feed only: zero is an actual measurement, not missing.
test('active feed rejects missing opt-in, revocation, stale and mismatched observations',async()=>{
 const {activeFeed}=await import('./native-panel.mjs');
 const date='2026-12-28',zoneId='Asia/Bangkok',readAt='2026-12-28T10:00:00Z',now=Date.parse(readAt)+10;
 const base={date,zoneId,status:{status:'available',grantedActive:true},record:{snapshot:{date,zoneId,activeKcal:0,readAt},stale:false},validated:true,enabled:true,now,failure:'ready'};
 assert.equal(activeFeed(base).kcal,0);assert.equal(activeFeed(base).status,'ready');
 for(const [delta,state] of [[{enabled:false},'disabled'],[{status:{status:'available',grantedActive:false}},'permission-denied'],[{validated:false},'stale'],[{record:{...base.record,stale:true}},'stale'],[{date:'2026-12-27'},'stale'],[{zoneId:'UTC'},'stale'],[{now:now+16*60000},'stale'],[{now:now-100},'stale'],[{failure:'permission-denied'},'permission-denied'],[{failure:'error'},'error'],[{failure:'no-data'},'no-data'],[{record:{snapshot:{...base.record.snapshot,activeKcal:null}}},'no-data'],[{record:{snapshot:{...base.record.snapshot,activeKcal:-1}}},'error']]){
  const got=activeFeed({...base,...delta});assert.equal(got.status,state);assert.equal(got.kcal,null);assert.equal(got.readAt,null);assert.equal(got.source,'health-connect');
 }
});
test('native work queue drains before latest selected-date request; no overlapping read',async()=>{
 const {latestNativeTask}=await import('./native-panel.mjs');let gen=1,release;const log=[];let concurrent=0,max=0;
 const q=latestNativeTask(async j=>{concurrent++;max=Math.max(max,concurrent);log.push(j.date);if(j.date==='a')await new Promise(r=>release=r);concurrent--;},j=>j.gen===gen);
 const first=q.schedule({gen,date:'a'});gen++;q.clear();q.schedule({gen,date:'b'});q.schedule({gen,date:'c'});release();await first;
 assert.deepEqual(log,['a','c']);assert.equal(max,1);
});

test('explicit shared Auto enables first use or re-requests revoked permission; off-date/hidden ignored',async()=>{
 const {explicitAutoMethod,activeFeed}=await import('./native-panel.mjs');
 const date='2026-12-28',zoneId='Asia/Bangkok',readAt='2026-12-28T10:00:00Z';
 const base={requestedDate:date,selectedDate:date,hidden:false,enabled:false,permissionActive:false};
 assert.equal(explicitAutoMethod(base),'requestConsent');
 assert.equal(explicitAutoMethod({...base,enabled:true}),'requestConsent');
 assert.equal(explicitAutoMethod({...base,enabled:true,permissionActive:true}),'autoRead');
 assert.equal(explicitAutoMethod({...base,permissionActive:true}),'requestConsent');
 assert.equal(explicitAutoMethod({...base,hidden:true}),null);
 assert.equal(explicitAutoMethod({...base,requestedDate:'2026-12-27'}),null);
 assert.equal(explicitAutoMethod({...base,selectedDate:null,requestedDate:null}),null);
 const detail=activeFeed({date,zoneId,status:{status:'available',grantedActive:true,grantedTotal:false},record:{snapshot:{date,zoneId,activeKcal:120,totalKcal:null,readAt},stale:false},validated:true,enabled:true,now:Date.parse(readAt),failure:'ready'});
 assert.equal(detail.status,'ready');assert.equal(detail.kcal,120);
});
