import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {observedResults,observedResultLines} from '../chat/observed-results.js';
import {createReviewClient} from '../local-review/client.js';
const names=['molecules.sdf','molecules.smi','molecules_grid.png','samples.json','samples.xyz'];
const inv=(kind)=>({kind,artifact_count:5,expected_count:5,total_bytes:50,artifacts:names.map(name=>({name,status:'present',size_bytes:10,content:'ignored'}))});
const record=(id='20261202T202121_712999Z')=>({run_id:id,algorithm_id:'rl_diffusion',origin:'standalone_directory',availability:'observed_in_current_scan',execution_status:'not_tracked',scientific_validation:'not_assessed',current_inventory:inv('current_scan'),saved_inventory:inv('saved_observation'),administrative_review:{note:'private note'}});
const payload=(records=[record()])=>({schema_version:'1.0',source:'standalone_metadata',execution_enabled:false,scientific_validation:'not_assessed',live_status:'ok',saved_status:'ok',truncated:false,records});
test('chat selects real observations and projects only inventory metadata',()=>{
 const r=observedResults(payload([record('20261201T202121_712999Z'),record()]));assert.equal(r.records[0].run_id,'20261202T202121_712999Z');const text=observedResultLines(r.records[0]).join('\n');assert.match(text,/5\/5 non-empty files, 50 bytes/);assert.match(text,/external to platform/);assert.match(text,/molecules_grid.png/);assert.doesNotMatch(JSON.stringify(r),/private note|ignored/);
});
test('saved-only, missing and incomplete inventories are not current results',()=>{
 const row=record();row.current_inventory=null;row.availability='current_availability_unknown';const data=payload([row]);data.live_status='directory_unavailable';data.truncated=true;const result=observedResults(data);assert.equal(result.scanAvailable,false);assert.equal(result.truncated,true);assert.match(observedResultLines(result.records[0]).join('\n'),/Current scan: unavailable/);assert.equal(observedResults(payload([])).records.length,0);
 const incomplete=record();incomplete.current_inventory.artifacts[0].status='empty';incomplete.current_inventory.artifacts[0].size_bytes=0;incomplete.current_inventory.artifact_count=4;incomplete.current_inventory.total_bytes=40;assert.match(observedResultLines(observedResults(payload([incomplete])).records[0]).join('\n'),/4\/5/);
});
test('unexpected job, inconsistent file metadata and duplicate records are rejected',()=>{
 assert.throws(()=>observedResults({...payload(),execution_enabled:true}));const row=record();row.current_inventory.total_bytes=51;assert.throws(()=>observedResults(payload([row])));assert.throws(()=>observedResults(payload([record(),record()])));assert.throws(()=>observedResults(payload([{...record(),run_id:'../secret'}])));
});
test('Agent Builder observation action uses fixed read-only API and safe DOM rendering',async()=>{
 const calls=[];const api=createReviewClient(async(path,options)=>{calls.push([path,options]);return new Response(JSON.stringify(payload()));});await api.experimentResults();assert.equal(calls[0][0],'/local-review-api/experiments/results');assert.equal(calls[0][1].method,undefined);assert.equal(calls[0][1].credentials,'omit');
 const page=fs.readFileSync(new URL('../chat/page.js',import.meta.url),'utf8');const html=fs.readFileSync(new URL('../assistant.html',import.meta.url),'utf8');assert.match(html,/id="inspect-observed-results" type="button" disabled/);const inspection=page.slice(page.indexOf('function renderObservation'),page.indexOf('function showJob'));assert.match(inspection,/api\.experimentResults\(\)/);assert.match(inspection,/observedResultLines/);assert.doesNotMatch(inspection,/innerHTML|api\.turn\(|api\.complete\(|api\.approve\(/);
});
test('run identifiers must be literal strings rather than coercible values',()=>{
 assert.throws(()=>observedResults(payload([{...record(),run_id:['20261202T202121_712999Z']}])));
});
