import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {reviewPresentation,recoveryState,defaultTurnAction} from '../chat/simple-flow.js';
const valid={execution_ready:false,eligible:true,validation_valid:true,request:{algorithm_id:'rl_diffusion',operation:'sample'},preview:{issues:[],status:'review_preview_only'},resource_issues:[],mode:'openai_api'};
test('valid review explicitly says no new results and does not claim execution',()=>{
 const status=reviewPresentation(valid);assert.equal(status.kind,'reviewed');assert.equal(status.eligible,true);assert.match(status.message,/No new results were produced/);
});
test('unsupported operation and historical eligible training both remain unsupported',()=>{
 for(const eligible of [true,false]){const review={...valid,eligible,request:{algorithm_id:'rl_diffusion',operation:'train'}};const status=reviewPresentation(review);assert.equal(status.kind,'unsupported');assert.equal(status.eligible,false);assert.match(status.message,/not supported/);assert.equal(defaultTurnAction([{review}],'openai_api'),'new');}
});
test('missing resource metadata is distinct from invalid input',()=>{
 const resource=reviewPresentation({...valid,eligible:false,resource_issues:['Missing reference']});assert.equal(resource.kind,'resource_blocked');assert.deepEqual(resource.issues,['Missing reference']);
 const invalid=reviewPresentation({...valid,eligible:false,validation_valid:false,preview:{issues:['Missing input','Missing input']}});assert.equal(invalid.kind,'clarification');assert.deepEqual(invalid.issues,['Missing input']);assert.match(invalid.next,/clarification/);
 assert.match(reviewPresentation({...valid,eligible:false,validation_valid:false,mode:'offline_fixture'}).next,/replacement/);
});
test('unexpected execution or contradictory eligibility is refused',()=>{
 for(const review of [null,{...valid,execution_ready:true},{...valid,validation_valid:false},{...valid,resource_issues:['missing']},{...valid,preview:{...valid.preview,status:'completed'}}])assert.throws(()=>reviewPresentation(review));
});
test('recovery compares saved revision without claiming the submission succeeded',()=>{
 assert.equal(recoveryState({revision:2,turns:[]},2),'unchanged');assert.equal(recoveryState({revision:3,turns:[]},2),'changed');for(const record of [null,{revision:1,turns:[]},{revision:3},{revision:'3',turns:[]}])assert.throws(()=>recoveryState(record,2));
});
test('interrupted submission requires read-only reload and never retries the write automatically',()=>{
 const page=fs.readFileSync(new URL('../chat/page.js',import.meta.url),'utf8');
 const recovery=page.slice(page.indexOf('function showRecovery'),page.indexOf("$('composer').onsubmit"));
 assert.match(recovery,/await api\.conversation\(pending.id\)/);assert.doesNotMatch(recovery,/api\.(turn|approve|complete|queue)\(/);assert.match(page,/if\(!online\|\|busy\|\|recovery\)return/);assert.match(page,/if\(eligible&&data.preview_id&&approve\)/);assert.match(page,/conversation list could not be refreshed/);
});

test('eligible preview advisory issues do not block rendering or imply execution',()=>{
 const reviewed=reviewPresentation({...valid,preview:{...valid.preview,issues:['Native compatibility not assessed']}});
 assert.equal(reviewed.kind,'reviewed');assert.match(reviewed.message,/No new results were produced/);
 const page=fs.readFileSync(new URL('../chat/page.js',import.meta.url),'utf8');assert.match(page,/if\(eligible\)messages\(advanced,'Review limitations',data.preview.issues\)/);
});
