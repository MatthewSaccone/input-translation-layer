import test from 'node:test';
import assert from 'node:assert/strict';
import {createReviewClient} from '../local-review/client.js';
import {filterResults,resultMarkup,interfaceMarkup} from '../platform/experiment-results.js';
import {sidebar} from '../platform/shell.js';

const obs={artifact_count:1,expected_count:5,total_bytes:10,artifacts:[{name:'samples.json',format:'JSON',status:'present',size_bytes:10}]};
const records=[{run_id:'abc',current_inventory:obs,saved_inventory:null},{run_id:'def',current_inventory:null,saved_inventory:obs}];
test('metadata results use fixed relative read-only routes',async()=>{
 const calls=[];const c=createReviewClient(async(url,opts)=>{calls.push([url,opts]);return new Response('{}',{status:200});});
 await c.experimentResults();await c.rlDiffusionInterfaceReview();
 assert.deepEqual(calls.map(x=>x[0]),['/local-review-api/experiments/results','/local-review-api/integrations/rl-diffusion/interface-review']);
 assert.ok(calls.every(x=>!x[1].method&&x[1].credentials==='omit'));
});
test('filter results by identifier and observation type',()=>{
 assert.equal(filterResults(records,' ABC ','current').length,1);
 assert.equal(filterResults(records,'abc','saved').length,0);
 assert.deepEqual(filterResults(records,'','saved'),[records[1]]);
});
test('results and compatibility text escape metadata and avoid scientific claims',()=>{
 const markup=resultMarkup({...records[0],run_id:'<script>',availability:'observed_in_current_scan'});
 assert.ok(!markup.includes('<script>'));assert.match(markup,/&lt;script&gt;/);
 assert.match(markup,/Not assessed/);assert.match(markup,/Not tracked by platform/);
 assert.match(markup,/No observation available/);
 assert.match(interfaceMarkup({reference_package:'<img>',review_operations:['sample'],findings:[{area:'Test',detail:'<script>'}]}),/&lt;script&gt;/);
 assert.match(sidebar('experiment-results'),/href="\/workspace.html#experiment-results" aria-current="page"/);
 assert.match(sidebar('experiment-results'),/href="\/review.html"/);
});
