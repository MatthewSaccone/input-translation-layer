import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createReviewClient} from '../local-review/client.js';
import {progress,elapsed,actionLabels} from '../platform/demo-workflows.js';
import {readFileSync} from 'node:fs';
test('fixed demo client routes and explicit bounded action payload',async()=>{
 const calls=[];const id='a'.repeat(32);const api=createReviewClient(async(url,opts)=>{calls.push([url,opts]);return new Response('{}');});
 await api.demoWorkflows();await api.demoWorkflow(id);await api.createDemoWorkflow('success');await api.demoWorkflowAction(id,1,'advance');
 assert.deepEqual(calls.map(x=>x[0]),['/demo-workflows',`/demo-workflows/${id}`,'/demo-workflows',`/demo-workflows/${id}/action`].map(x=>'/local-review-api'+x));
 assert.deepEqual(JSON.parse(calls[3][1].body),{revision:1,action:'advance'});assert.equal(calls[3][1].headers['X-Review-Mode'],'demo');assert.equal(calls[3][1].credentials,'omit');assert.throws(()=>api.demoWorkflow('../health'));
});
test('progress is stage completion, not scientific runtime; UI uses text nodes and route cleanup',()=>{
 assert.equal(progress({completed_stages:1,total_stages:4}),'1/4 stages completed');assert.equal(elapsed({created_at:'2026-01-01T00:00:00Z',updated_at:'2026-01-01T00:00:02Z'}),'2 s between first and latest recorded event');assert.equal(elapsed({created_at:'x'}),'Unknown recorded duration');
 assert.deepEqual(Object.keys(actionLabels),['start','advance','retry','cancel']);
 const page=readFileSync(new URL('../platform/demo-workflows.js',import.meta.url),'utf8');assert.match(page,/textContent=text/);assert.match(page,/clearInterval\(timer\)/);assert.match(page,/no model or background task runs/);
 const workspace=readFileSync(new URL('../platform/workspace.js',import.meta.url),'utf8');assert.match(workspace,/disposePage\(\)/);assert.match(workspace,/renderDemoWorkflows/);
});
