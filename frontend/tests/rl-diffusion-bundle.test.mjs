import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createReviewClient} from '../local-review/client.js';

test('RL-Diffusion status uses fixed read-only route', async()=>{
 const calls=[];const client=createReviewClient(async(url,options)=>{calls.push({url,options});return {ok:true,json:async()=>({execution_enabled:false})};});
 assert.equal((await client.rlDiffusionStatus()).execution_enabled,false);
 assert.deepEqual(calls,[{url:'/local-review-api/integrations/rl-diffusion/status',options:{cache:'no-store',credentials:'omit'}}]);
});
test('Settings labels inventory separately from scientific readiness',()=>{
 const s=fs.readFileSync(new URL('../platform/workspace.js',import.meta.url),'utf8');
 assert.match(s,/RL-Diffusion demo package/);assert.match(s,/rlDiffusionStatus\(\)/);assert.match(s,/dependencies unverified/);assert.match(s,/No model loading or generation/);
});
