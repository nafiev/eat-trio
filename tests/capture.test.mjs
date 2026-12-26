import test from 'node:test';
import assert from 'node:assert/strict';
import {renderCapture, inspectImage, prepareImage} from '../src/capture.js';

const png=(w,h)=>{
 const p=new Uint8Array(33);p.set([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]);
 let v=new DataView(p.buffer);v.setUint32(16,w);v.setUint32(20,h);p[24]=8;p[25]=2;return p;
};
const draft={id:'d',name:'<script>',note:'<img src=x>',mode:'photo',date:'2026-12-26',time:'18:23',assetId:'a',portion:{amount:150,baseAmount:100,unit:'g'},base:{kcal:120,protein:0,fiber:null},provenance:{kcal:'label',protein:'manual',fiber:'unknown'}};
const ctx={state:{drafts:[draft],assets:[{id:'a',mime:'image/jpeg',data:'/9j/2Q=='}]},date:'2026-12-26',activeDraftId:'d'};
const render=(view,d=draft,asset=ctx.state.assets[0])=>renderCapture({...ctx,view,state:{drafts:[d],assets:[asset]}});
test('chooser separates camera and gallery and bounds file types',()=>{const h=render('photo-source');assert.match(h,/id="camera-file"[^>]*capture="environment"/);assert.match(h,/id="photo-file"/);assert.match(h,/image\/jpeg,image\/png,image\/webp/);assert.doesNotMatch(h,/accept="image\/\*"/);});
test('draft is escaped, safe local asset shown, unsupported assets suppressed',()=>{const h=render('capture');assert.match(h,/data:image\/jpeg;base64,/);assert.match(h,/&lt;img src=x&gt;/);assert.match(h,/data-action="to-review"/);assert.doesNotMatch(render('capture',draft,{id:'a',mime:'image/svg+xml',data:'PHN2Zz4='}),/data:image/);});
test('voice recording is explicit with editable manual fallback',()=>{const h=renderCapture({...ctx,view:'capture',voiceState:{status:'idle',supported:true,online:true},state:{drafts:[{...draft,mode:'voice'}],assets:[]}});assert.match(h,/Record audio/);assert.doesNotMatch(h,/Whisper/);const recorded=renderCapture({...ctx,view:'capture',consents:{voice:false},voiceState:{status:'recorded',supported:true,online:true},state:{drafts:[{...draft,mode:'voice'}],assets:[]}});assert.match(recorded,/Whisper/);assert.match(recorded,/data-action="enable-voice-send"/);assert.match(h,/data-draft-field="note"/);assert.doesNotMatch(h,/keyboard microphone/);});
test('review separates known zero from unknown and has one commit path',()=>{const h=render('review');assert.match(h,/180/);assert.match(h,/value="0"/);assert.match(h,/Unknown/);assert.match(h,/data-draft-field="portion.baseAmount"/);assert.match(h,/data-draft-field="provenance.kcal"/);assert.equal((h.match(/data-action="save-meal"/g)||[]).length,1);});
test('recovery remains not logged and provides deliberate resume/discard',()=>{const h=render('draft-restore');assert.match(h,/Not logged/);assert.match(h,/data-action="resume"/);assert.match(h,/data-action="discard-draft"/);assert.doesNotMatch(h,/data-action="save-meal"/);});
test('reads each supported magic and dimensions, rejects type mismatch and pixels before decode',()=>{
 assert.deepEqual(inspectImage(png(10,12),'image/png'),{mime:'image/png',width:10,height:12});
 assert.deepEqual(inspectImage(Uint8Array.from([255,216,255,192,0,11,8,0,12,0,10,1,1,17,0,255,217]),'image/jpeg'),{mime:'image/jpeg',width:10,height:12});
 const webp=Uint8Array.from([82,73,70,70,22,0,0,0,87,69,66,80,86,80,56,76,10,0,0,0,47,9,192,2,0,0,0,0,0,0]);
 assert.deepEqual(inspectImage(webp,'image/webp'),{mime:'image/webp',width:10,height:12});
 assert.throws(()=>inspectImage(png(10,12),'image/jpeg'),/format/i);
 assert.throws(()=>inspectImage(png(6000,5000),'image/png'),/dimensions/i);
 assert.throws(()=>inspectImage(Uint8Array.from([255,216,255,217]),'image/jpeg'),/corrupt/i);
});
test('no decode needed for oversized originals',async()=>{await assert.rejects(prepareImage({size:12*1024*1024+1,arrayBuffer(){throw Error('unexpected read')}}),/12 MiB/);});
test('bounded preparation uses decoded pixels and only emits a fresh JPEG',async t=>{
 const img=new File([png(4000,3000)],'photo.png',{type:'image/png'});
 let draw, closed=false, encodes=0;
 const bitmap={width:4000,height:3000,close(){closed=true}};
 const ctx={fillRect(){},drawImage(im,x,y,w,h){draw=[im,x,y,w,h]}};
 const canvas={width:0,height:0,getContext(){return ctx},toBlob(cb,mime,q){
   encodes++;assert.equal(mime,'image/jpeg');assert.ok(q<=0.88);
   cb(new Blob([Uint8Array.from(atob('/9j/wAALCAABAAEBAREA/9oACAEBAAA/AAH/2Q=='),c=>c.charCodeAt(0))],{type:mime}));
 }};
 const orig1=globalThis.createImageBitmap,orig2=globalThis.document;
 t.after(()=>{if(orig1===undefined)delete globalThis.createImageBitmap;else globalThis.createImageBitmap=orig1;
  if(orig2===undefined)delete globalThis.document;else globalThis.document=orig2;});
 globalThis.createImageBitmap=async (blob,opts)=>{assert.equal(blob.type,'image/png');assert.equal(opts.imageOrientation,'from-image');return bitmap};
 globalThis.document={createElement(tag){assert.equal(tag,'canvas');return canvas}};
 assert.deepEqual(await prepareImage(img),{mime:'image/jpeg',data:'/9j/wAALCAABAAEBAREA/9oACAEBAAA/AAH/2Q=='});
 assert.deepEqual(draw,[bitmap,0,0,1280,960]);assert.ok(closed);assert.equal(encodes,1);
});
test('all capture headers use approved lockup without replacing Back control',()=>{
 for(const view of ['photo-source','capture','review','draft-restore']){
  const h=render(view);assert.match(h,/data-action="back-draft"/);assert.match(h,/button[^>]+data-action="today"[^>]+aria-label="EatTrio — go to Today"[^>]*><img[^>]+src="\.\/icons\/brand-lockup.svg"[^>]+alt=""/);
 }
});
test('text and voice capture both offer the same separate consent-aware estimation action and manual fallback without mandatory name or numbers',()=>{
 for(const mode of ['text','voice']){
  const h=renderCapture({...ctx,view:'capture',state:{drafts:[{...draft,mode,name:'',note:'two eggs and an apple',assetId:null}],assets:[]},voiceState:{supported:true}});
  assert.match(h,/data-action="enable-analyze-text"/);assert.match(h,/Enable &amp; estimate/);
  assert.match(h,/Gemma/);
  assert.match(h,/data-action="to-review"/);
  assert.doesNotMatch(h,/No automatic nutrition estimate is available/);
 }
});
test('review makes AI reference portion and assumptions visible without a false measurement claim',()=>{
 const h=render('review',{...draft,note:'Two eggs\n\nAI estimate assumptions: two large eggs; oil unknown.'});
 assert.match(h,/AI estimate assumptions/);
 assert.match(h,/source/);
 assert.match(h,/data-action="save-meal"/);
});

test('voice transcript review offers local playback, record again, automatic reported language and no mandatory language picker',()=>{
 const h=renderCapture({...ctx,view:'capture',voiceState:{status:'review',supported:true,online:true,transcript:'Два яйца',detection:{language:'ru',needsReview:true},message:'Recognition may be inaccurate.',audioUrl:'blob:synthetic'},state:{drafts:[{...draft,mode:'voice'}],assets:[]}});
 assert.match(h,/Detected language: Russian/);assert.match(h,/Play recorded audio locally/);assert.match(h,/Record again/);assert.match(h,/Add transcript/);assert.match(h,/Replace description/);assert.match(h,/Recognition may be inaccurate/);assert.doesNotMatch(h,/<select/);
});
