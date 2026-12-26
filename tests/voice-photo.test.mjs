import test from 'node:test';
import assert from 'node:assert/strict';
import {createVoiceController,wavFromAudioBuffer,voiceSupport} from '../src/voice.js';
import {analyzePhoto} from '../src/photo-ai.js';
const photoPrepare=async blob=>({mime:'image/jpeg',data:btoa(String.fromCharCode(...new Uint8Array(await blob.arrayBuffer())))});
const audioBuffer=(duration=1,rate=48000)=>({duration,sampleRate:rate,length:Math.floor(rate*duration),numberOfChannels:1,getChannelData(){return new Float32Array(this.length).fill(.5);}});
test('bounded mono PCM16 WAV exact header/data 16kHz 45s max',async()=>{const wav=wavFromAudioBuffer(audioBuffer(45.1));assert.equal(wav.type,'audio/wav');assert.equal(wav.size,1440044);const raw=await wav.arrayBuffer(),v=new DataView(raw);assert.equal(v.getUint32(24,true),16000);assert.equal(v.getUint16(22,true),1);assert.equal(v.getUint16(34,true),16);assert.equal(v.getUint32(40,true),1440000);assert.throws(()=>wavFromAudioBuffer(audioBuffer(46)));});
function fixture({deny=false,online=true,delay=false}={}){
 let calls=[],stops=0,released;const env={isSecureContext:true,navigator:{onLine:online,mediaDevices:{getUserMedia:()=>deny?Promise.reject(Object.assign(Error('denied'),{name:'NotAllowedError'})):delay?new Promise(r=>released=r):Promise.resolve(stream)}},MediaRecorder:class{static isTypeSupported(){return true;} constructor(){this.state='inactive';this.mimeType='audio/webm;codecs=opus';}start(){this.state='recording';}stop(){this.state='inactive';this.ondataavailable?.({data:new Blob(['fake audio'])});this.onstop?.();}},AudioContext:class{async decodeAudioData(){return audioBuffer(.25);}async close(){}},fetch:async(url,options)=>{if(url==='/api/capabilities')return Response.json({voiceConfigured:true,voiceProvider:'cloudflare-whisper-v3-turbo'});calls.push({url,options});return new Response(JSON.stringify({text:'Synthetic meal'}),{status:200});}};
 const stream={getTracks:()=>[{stop:()=>stops++}]};return {env,calls,stops:()=>stops,release:()=>released(stream)};
}
test('record stop local, explicit upload once WAV consent, editable transcript only applies after selection',async()=>{
 const f=fixture(),applied=[];const c=createVoiceController({env:f.env,onTranscript:(text,id)=>applied.push([text,id])});assert.equal(await c.start('draft'),true);assert.equal(await c.start('other'),false);assert.equal(f.calls.length,0);c.stop();assert.equal(c.state().status,'recorded');assert.equal(f.calls.length,0);assert.equal(await c.send('other'),false);assert.equal(await c.send('draft'),true);assert.equal(f.calls.length,1);const {url,options}=f.calls[0];assert.equal(url,'/api/transcribe');assert.equal(options.headers['X-EatTrio-Consent'],'voice');assert.equal(options.headers['X-EatTrio-Voice-Provider'],'cloudflare-whisper-v3-turbo');assert.equal(options.body.type,'audio/wav');assert.equal(options.body.size,8044);assert.equal(applied.length,0);c.edit('Edited meal');assert.equal(c.use('draft'),true);assert.deepEqual(applied,[['Edited meal','draft']]);assert.equal(await c.send('draft'),false);assert.ok(f.stops()>0);
});
test('denied and unsupported fallback; cancel during permission releases late stream; offline no send',async()=>{
 const d=fixture({deny:true}),denied=createVoiceController({env:d.env});assert.equal(await denied.start('x'),false);assert.match(denied.state().message,/denied/);assert.equal(voiceSupport({}),false);
 const a=fixture({delay:true}),cancel=createVoiceController({env:a.env});const start=cancel.start('x');cancel.cancel();a.release();assert.equal(await start,false);assert.equal(a.stops(),1);
 const o=fixture({online:false}),offline=createVoiceController({env:o.env});await offline.start('x');offline.stop();assert.equal(await offline.send('x'),false);assert.equal(o.calls.length,0);offline.cancel();
});
test('photo explicit consent only, exact asset and note, bounded estimate',async()=>{
 const asset={mime:'image/jpeg',data:'/9j/wAALCAABAAEBAREA/9oACAEBAAA/AAH/2Q=='},result={name:'Meal',kcal:150,protein:12,fiber:0,portionLabel:'pictured serving',uncertainty:'approximate'},calls=[];
 const fetcher=async(url,options)=>{if(url==='/api/capabilities')return Response.json({photoConfigured:true});calls.push({url,options});return new Response(JSON.stringify(result));};
 await assert.rejects(analyzePhoto({prepare:photoPrepare,asset,note:'note',consent:false,fetcher}));assert.equal(calls.length,0);
 assert.deepEqual(await analyzePhoto({prepare:photoPrepare,asset,note:'note',consent:true,fetcher}),result);
 assert.deepEqual(JSON.parse(calls[0].options.body),{image:'data:image/jpeg;base64,/9j/wAALCAABAAEBAREA/9oACAEBAAA/AAH/2Q==',note:'note',consent:true});assert.equal(calls[0].options.headers['X-EatTrio-Consent'],'photo');
 await assert.rejects(analyzePhoto({prepare:photoPrepare,asset,note:'',consent:true,fetcher:async url=>url==='/api/capabilities'?Response.json({photoConfigured:true}):Response.json({...result,kcal:-1})}));
 await assert.rejects(analyzePhoto({prepare:photoPrepare,asset,note:'',consent:true,fetcher:async()=>new Response('{}',{status:503})}));
});

test('static capability fallback blocks POST and retains local recording',async()=>{const f=fixture();f.env.fetch=async(url,o)=>{f.calls.push({url,method:o.method});return new Response('<html>static fallback</html>',{headers:{'Content-Type':'text/html'}});};const c=createVoiceController({env:f.env});await c.start('d');c.stop();assert.equal(await c.send('d'),false);assert.equal(c.state().status,'recorded');assert.deepEqual(f.calls,[{url:'/api/capabilities',method:'GET'}]);c.cancel();const calls=[];await assert.rejects(analyzePhoto({prepare:photoPrepare,asset:{mime:'image/jpeg',data:'/9j/wAALCAABAAEBAREA/9oACAEBAAA/AAH/2Q=='},note:'',consent:true,fetcher:async(url,o)=>{calls.push({url,method:o.method});return Response.json({photoConfigured:false});}}));assert.deepEqual(calls,[{url:'/api/capabilities',method:'GET'}]);});

test('partial provider estimate keeps unknown metrics, rejects all unknown or oversized note',async()=>{const a={mime:'image/jpeg',data:'/9j/wAALCAABAAEBAREA/9oACAEBAAA/AAH/2Q=='},r={name:'Meal',kcal:0,protein:null,fiber:null,portionLabel:'serving',uncertainty:'uncertain'},fetcher=async url=>url==='/api/capabilities'?Response.json({photoConfigured:true}):Response.json(r);assert.deepEqual(await analyzePhoto({prepare:photoPrepare,asset:a,note:'',consent:true,fetcher}),r);await assert.rejects(analyzePhoto({prepare:photoPrepare,asset:a,note:'x'.repeat(1201),consent:true,fetcher}));r.kcal=null;await assert.rejects(analyzePhoto({prepare:photoPrepare,asset:a,note:'',consent:true,fetcher}));});
test('failed voice POST leaves recording available with no automatic retry',async()=>{const f=fixture();f.env.fetch=async(url,o)=>{if(url==='/api/capabilities')return Response.json({voiceConfigured:true,voiceProvider:'cloudflare-whisper-v3-turbo'});f.calls.push(url);return Response.json({error:'unavailable'},{status:503});};const c=createVoiceController({env:f.env});await c.start('d');c.stop();assert.equal(await c.send('d'),false);assert.equal(c.state().status,'recorded');assert.equal(f.calls.length,1);c.cancel();});

test('free-form meal description needs no prefilled nutrition; explicit consent and same-origin exact text only',async()=>{
 const {analyzeText}=await import('../src/photo-ai.js');
 const result={name:'Eggs and apple',kcal:240,protein:13,fiber:4,portionLabel:'Two large eggs and a medium apple',uncertainty:'Size and preparation assumed'},calls=[];
 const fetcher=async(url,options)=>{calls.push({url,options});return Response.json(url==='/api/capabilities'?{textConfigured:true}:result);};
 await assert.rejects(analyzeText({text:'Two eggs and an apple',consent:false,fetcher}));
 assert.equal(calls.length,0);
 const phrase='Съел два яйца и одно яблоко';
 assert.deepEqual(await analyzeText({text:phrase,consent:true,fetcher}),result);
 assert.equal(calls.length,2);
 assert.equal(calls[1].url,'/api/analyze-text');
 assert.equal(calls[1].options.headers['X-EatTrio-Consent'],'text');
 assert.equal(calls[1].options.credentials,'omit');
 assert.deepEqual(JSON.parse(calls[1].options.body),{text:phrase,consent:true});
});
test('text capability false or malformed/missing estimates fail closed; no retry or false numbers',async()=>{
 const {analyzeText}=await import('../src/photo-ai.js');let posts=0;
 await assert.rejects(analyzeText({text:'two eggs',consent:true,fetcher:async(url,o)=>{if(o.method==='POST')posts++;return Response.json({textConfigured:false})}}));
 assert.equal(posts,0);
 await assert.rejects(analyzeText({text:'two eggs',consent:true,fetcher:async(url,o)=>{if(o.method==='POST'){posts++;return Response.json({name:'fake'}, {status:200});}return Response.json({textConfigured:true});}}));
 assert.equal(posts,1);
 await assert.rejects(analyzeText({text:'  ',consent:true,fetcher:async()=>{throw Error('should not fetch')}}));
});

test('voice upload fails closed when the configured provider differs from the disclosed speech model',async()=>{
 const f=fixture();f.env.fetch=async(url,o)=>{f.calls.push({url,method:o.method});return Response.json({voiceConfigured:true,voiceProvider:'cloudflare-nova3'});};
 const c=createVoiceController({env:f.env});await c.start('d');c.stop();assert.equal(await c.send('d'),false);assert.equal(c.state().status,'recorded');assert.deepEqual(f.calls,[{url:'/api/capabilities',method:'GET'}]);c.cancel();
});

test('voice review retains only temporary playback, shows provider-reported language/uncertainty, re-record or use frees old audio',async()=>{
 const f=fixture();let created=0,released=[];f.env.URL={createObjectURL(){return 'blob:synthetic-'+(++created)},revokeObjectURL(x){released.push(x)}};f.env.fetch=async(url,o)=>url==='/api/capabilities'?Response.json({voiceConfigured:true,voiceProvider:'cloudflare-whisper-v3-turbo'}):Response.json({text:'Два яйца',detection:{language:'ru',needsReview:true}});
 const applied=[],c=createVoiceController({env:f.env,onTranscript:(x,id)=>applied.push([x,id])});await c.start('d');c.stop();assert.equal(await c.send('d'),true);assert.equal(c.state().audioUrl,'blob:synthetic-1');assert.deepEqual(c.state().detection,{language:'ru',needsReview:true});assert.match(c.state().message,/may be inaccurate/);assert.deepEqual(released,[]);assert.equal(await c.send('d'),false);assert.equal(applied.length,0);
 await c.start('d');assert.deepEqual(released,['blob:synthetic-1']);assert.equal(c.state().detection,null);c.stop();await c.send('d');c.edit('Два варёных яйца');c.use('d');assert.deepEqual(applied,[['Два варёных яйца','d']]);assert.deepEqual(released,['blob:synthetic-1','blob:synthetic-2']);assert.equal(c.state().detection,null);
});

test('successful transcription immediately supplies the editable description once without compulsory add action',async()=>{
 const f=fixture(),applied=[];
 const c=createVoiceController({env:f.env,onTranscriptReady:(x,id)=>{applied.push([x,id]);return true;},onTranscript:()=>{throw Error('duplicate apply')}});
 await c.start('d');c.stop();assert.equal(await c.send('d'),true);
 assert.deepEqual(applied,[['Synthetic meal','d']]);assert.equal(c.state().transcriptApplied,true);assert.equal(c.state().status,'review');
 assert.equal(c.use('d'),false);assert.equal(await c.send('d'),false);assert.equal(f.calls.length,1);c.cancel();
 assert.equal(c.state().transcriptApplied,false);
});

test('revoking remembered permission during preflight prevents text, photo and voice POST without losing recording',async()=>{
 const {analyzeText}=await import('../src/photo-ai.js');let permitted=true,posts=0;
 const fetcher=async(url,opt)=>{if(opt.method==='POST'){posts++;return Response.json({});}permitted=false;return Response.json({textConfigured:true,photoConfigured:true})};
 await assert.rejects(analyzeText({text:'two eggs',consent:true,authorize:()=>permitted,fetcher}),e=>e.code==='AI_CONSENT');assert.equal(posts,0);
 permitted=true;
 await assert.rejects(analyzePhoto({prepare:photoPrepare,asset:{mime:'image/jpeg',data:'/9j/wAALCAABAAEBAREA/9oACAEBAAA/AAH/2Q=='},note:'',consent:true,authorize:()=>permitted,fetcher}),e=>e.code==='AI_CONSENT');assert.equal(posts,0);
 const f=fixture();let allowed=true;f.env.fetch=async(url,opt)=>{if(opt.method==='POST'){posts++;return Response.json({});}allowed=false;return Response.json({voiceConfigured:true,voiceProvider:'cloudflare-whisper-v3-turbo'});};
 const c=createVoiceController({env:f.env});await c.start('d');c.stop();assert.equal(await c.send('d',()=>allowed),false);assert.equal(c.state().status,'recorded');assert.equal(posts,0);c.cancel();
});
