import {test} from 'node:test';import assert from 'node:assert/strict';
import {createReviewClient} from '../local-review/client.js';
import {resourceMarkup} from '../platform/local-resources.js';
import {registryMarkup} from '../platform/registry-activity.js';
import {sidebar} from '../platform/shell.js';
test('local resource inventory uses fixed read-only route and has navigation',async()=>{
 const calls=[];const client=createReviewClient(async(path,opts)=>{calls.push([path,opts]);return new Response('{}');});await client.localResourceInventory();assert.equal(calls[0][0],'/local-review-api/resources/inventory');assert.equal(calls[0][1].method,undefined);assert.equal(calls[0][1].credentials,'omit');assert.match(sidebar('local-resources'),/href="\/workspace.html#local-resources" aria-current="page"/);
});
test('file evidence is escaped and is not a compatibility claim',()=>{
 const html=resourceMarkup({algorithm_id:'<script>',directory_status:'observed',files:[{name:'<img>',status:'matches_lfs_pointer_size',size_bytes:134,expected_bytes:340569639}],logical_registrations:{model_ref:1}});assert.match(html,/&lt;script&gt;/);assert.match(html,/&lt;img&gt;/);assert.match(html,/weights not verified/);assert.match(html,/not assessed/);assert.match(html,/Logical review registrations/);
});
test('native scope distinguishes unsupported training from review contracts',()=>{
 const html=registryMarkup({name:'RL-Diffusion',reference_package:'demo',integration_method:'inventory',compatibility:'native_contract_mismatch',runtime_observation:{status:'bundle_verified',native_ready:null},native_scope:{scope:'standalone_inference_demo',operations:[{review_operation:'train',compatibility:'not_provided_by_demo'}]},review_contracts:[]});assert.match(html,/not provided by demo/);assert.match(html,/Native argument mapping/);assert.match(html,/Not implemented/);
});
