import test from 'node:test';
import assert from 'node:assert/strict';
import {renderScreen} from '../src/screens.js';
import {renderCapture} from '../src/capture.js';
import {todayKey} from '../src/domain.js';
const date=todayKey(),stamp=new Date().toISOString();
const draft={id:'m1',name:'Synthetic',note:'Test',mode:'photo',date,time:'12:30',assetId:null,portion:{amount:1,baseAmount:1,unit:'serving'},base:{kcal:null,protein:null,fiber:null},provenance:{kcal:'unknown',protein:'unknown',fiber:'unknown'},createdAt:stamp,updatedAt:stamp,revision:1};
const state={version:1,meals:[],drafts:[draft],favorites:[],expenditures:[],days:[],assets:[],receipts:[]};
const s=(view,x={})=>renderScreen({state,date,view,targets:{kcal:2000,protein:75,fiber:25},...x});
const c=(view,x={})=>renderCapture({state,date,view,activeDraftId:'m1',...x});
test('true Settings action is primary and backup file choice explicitly changes after preview',()=>{
 assert.match(s('ai-settings'),/class="btn btn-primary" data-action="check-ai-availability"/);
 assert.match(s('backup'),/class="file-choice-primary"[^>]*id="backup-file"/);
 assert.match(s('backup',{backupPreview:{added:1,duplicates:0,conflicts:1}}),/class="file-choice-secondary"[^>]*id="backup-file"/);
 assert.match(s('backup',{backupPreview:{added:1,duplicates:0,conflicts:1}}),/class="btn btn-gold"[^>]*data-action="restore"[^>]*disabled/);
});
test('Camera is primary on source screen, gallery alternative and manual fallback secondary',()=>{
 const h=c('photo-source');
 assert.match(h,/class="photo-choice photo-choice-primary" for="camera-file"/);
 assert.match(h,/class="photo-choice photo-choice-secondary" for="photo-file"/);
 assert.match(h,/class="secondary"[^>]+data-action="to-review"/);
});
test('destructive actions explicitly marked; capture retry saving a real primary',()=>{
 const h=s('target-settings');assert.match(h,/class="btn btn-danger"[^>]*data-action="clear-targets"/);
 assert.match(c('review',{notice:'Draft not saved: synthetic'}),/class="primary"[^>]+data-action="retry-draft-save"/);
});
