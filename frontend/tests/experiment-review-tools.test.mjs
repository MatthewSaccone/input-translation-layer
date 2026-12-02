import test from 'node:test';
import assert from 'node:assert/strict';
import {compareInventories,metadataReport} from '../platform/experiment-review-tools.js';
import {resultMarkup} from '../platform/experiment-results.js';
import {createReviewClient} from '../local-review/client.js';
const run_id='20261202T202121_712999Z';
const old={artifacts:[{name:'samples.json',status:'present',size_bytes:10,content:'not exported'}]};
const current={artifacts:[{name:'samples.json',status:'empty',size_bytes:0}]};
test('metadata comparisons distinguish unknown, matching and changed evidence',()=>{
 assert.equal(compareInventories(null,old).state,'unavailable');assert.equal(compareInventories(old,old).state,'matches');
 assert.deepEqual(compareInventories(current,old),{state:'changed',changes:[{name:'samples.json',before:{status:'present',size_bytes:10},after:{status:'empty',size_bytes:0}}]});
});
test('export contains inventory metadata only, not notes or arbitrary fields',()=>{
 const report=metadataReport({run_id,current_inventory:current,saved_inventory:old,administrative_review:{note:'private'},scientific_validation:'valid',path:'private'});
 const text=JSON.stringify(report);assert.ok(!text.includes('private'));assert.ok(!text.includes('not exported'));assert.equal(report.scientific_validation,'not_assessed');assert.throws(()=>metadataReport({run_id:'../outside'}));
});
test('notes escape text and require a saved observation',()=>{
 const r={run_id,current_inventory:current,saved_inventory:old,administrative_review:{revision:1,label:'follow_up',note:'</textarea><script>'}};
 const html=resultMarkup(r);assert.match(html,/&lt;\/textarea&gt;&lt;script&gt;/);assert.ok(!html.includes('<script>'));assert.match(html,/Inventory changes/);assert.match(html,/Save review/);assert.doesNotMatch(resultMarkup({...r,saved_inventory:null}),/Save review/);
});
test('notes client uses explicit local write with revision',async()=>{
 let call;const c=createReviewClient(async(url,opts)=>{call={url,opts};return new Response('{}');});await c.saveExperimentReview(run_id,1,'follow_up','Note');assert.equal(call.url,'/local-review-api/experiments/review-notes');assert.equal(call.opts.headers['X-Review-Mode'],'notes');assert.equal(JSON.parse(call.opts.body).revision,1);assert.equal(call.opts.credentials,'omit');
});
