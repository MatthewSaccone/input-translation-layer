import test from 'node:test';
import assert from 'node:assert/strict';
import {createReviewClient} from '../local-review/client.js';
import {registryMarkup,activityMarkup,filterActivity} from '../platform/registry-activity.js';
import {sidebar} from '../platform/shell.js';
test('registry and activity client reads use fixed local routes',async()=>{
 const calls=[];const c=createReviewClient(async(path,opts)=>{calls.push([path,opts]);return new Response('{}');});await c.algorithmRegistry();await c.experimentActivity();
 assert.deepEqual(calls.map(x=>x[0]),['/local-review-api/algorithms/registry','/local-review-api/experiments/activity']);assert.ok(calls.every(x=>!x[1].method&&x[1].credentials==='omit'));
});
test('registry renders escaped fields and readiness distinct from execution',()=>{
 const html=registryMarkup({name:'<script>',reference_package:'demo',integration_method:'local_bundle_inventory',compatibility:'native_contract_mismatch',runtime_observation:{status:'bundle_verified',native_ready:true,verified_count:15,expected_count:15,private_environment_present:true},review_contracts:[{operation:'sample',parameters:['n_samples'],required_inputs:['model_ref'],allowed_inputs:['model_ref'],resource_metadata_counts:{model_ref:2}}]});
 assert.match(html,/&lt;script&gt;/);assert.ok(!html.includes('<script>'));assert.match(html,/15\/15/);assert.match(html,/Disabled/);assert.match(html,/model_ref: 2/);
});
test('activity filters keep distinct sources and escape metadata',()=>{
 const mock={kind:'mock_review',source_id:'<script>',status:'completed_mock',algorithm_id:'mac_amp'};
 const obs={kind:'standalone_observation',source_id:'run',algorithm_id:'rl_diffusion',status:'observed_in_current_scan',artifact_count:5,artifact_observation:'current_scan'};
 assert.deepEqual(filterActivity([mock,obs],'rl_diffusion','all'),[obs]);assert.deepEqual(filterActivity([mock,obs],'','mock_review'),[mock]);
 assert.match(activityMarkup(mock),/simulated, no model invoked/);assert.match(activityMarkup(mock),/&lt;script&gt;/);assert.match(activityMarkup(obs),/not a platform job/);assert.match(activityMarkup(obs),/Not assessed/);
 assert.match(sidebar('activity'),/href="\/workspace.html#activity" aria-current="page"/);assert.match(sidebar('algorithm-registry'),/href="\/workspace.html#algorithm-registry" aria-current="page"/);
});
