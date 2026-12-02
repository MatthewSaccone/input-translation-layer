import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createReviewClient} from '../local-review/client.js';
import {sidebar} from '../platform/shell.js';

test('standalone inventory requests only fixed read endpoint',async()=>{
 const calls=[]; const c=createReviewClient(async(url,options)=>{calls.push({url,options});return {ok:true,json:async()=>({runs:[]})};});
 assert.deepEqual((await c.rlDiffusionRuns()).runs,[]);
 assert.deepEqual(calls,[{url:'/local-review-api/integrations/rl-diffusion/runs',options:{cache:'no-store',credentials:'omit'}}]);
});
test('standalone records are separate from mock review jobs',()=>{
 assert.match(sidebar('standalone-runs'),/href="\/workspace.html#standalone-runs" aria-current="page"/);
 assert.match(sidebar('standalone-runs'),/href="\/review.html"/);
 const s=fs.readFileSync(new URL('../platform/workspace.js',import.meta.url),'utf8');
 assert.match(s,/rlDiffusionRuns\(\)/);assert.match(s,/Scientific validation not assessed/);assert.match(s,/not a platform execution record/);
});

test('saved records use separate fixed endpoints and explicit inventory header',async()=>{
 const calls=[];const client=createReviewClient(async(path,options)=>{calls.push([path,options]);return new Response('{}',{status:200});});
 await client.standaloneExperiments();await client.snapshotStandaloneExperiments();
 assert.equal(calls[0][0],'/local-review-api/experiments/standalone');
 assert.equal(calls[1][0],'/local-review-api/experiments/standalone/snapshot');
 assert.equal(calls[1][1].method,'POST');assert.equal(calls[1][1].headers['X-Review-Mode'],'inventory');assert.equal(calls[1][1].body,undefined);
 const s=fs.readFileSync(new URL('../platform/workspace.js',import.meta.url),'utf8');
 assert.match(s,/Saved experiment records/);assert.match(s,/not a live file availability check/);
});
