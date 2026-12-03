import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {informationCommand,informationReply} from '../chat/conversation-help.js';
import {defaultTurnAction,displayCommand} from '../chat/simple-flow.js';
const valid={execution_ready:false,eligible:true,validation_valid:true,request:{algorithm_id:'rl_diffusion',operation:'sample'},preview:{issues:[],status:'review_preview_only'},resource_issues:[],mode:'openai_api'};
const last=review=>[{review}];
test('recognizes bounded local informational phrases with case and punctuation',()=>{
 for(const [prompt,kind] of [['  WHAT can you do? ','capabilities'],['Hello!','greeting'],['thank you.','thanks'],['Why didn’t I get results?','status'],['What is missing?','explanation'],['How do I view results?','results']])assert.equal(informationCommand(prompt),kind);
});
test('does not intercept compound research requests, clarification answers, display actions or arbitrary input',()=>{
 for(const prompt of ['Hello, generate new results','help me generate a molecule','thank you, use my previous request','what is missing? use the previous input','yes','16','show previous RL-Diffusion results','show saved result references','',null,{},'a'.repeat(201)])assert.equal(informationCommand(prompt),null);
 assert.equal(displayCommand('show previous RL-Diffusion results'),'previous_results');
});
test('capabilities and status explicitly distinguish review from native execution',()=>{
 assert.match(informationReply('capabilities'),/MAC-AMP and RL-Diffusion/);
 assert.match(informationReply('capabilities'),/Native scientific execution is not connected/);
 assert.match(informationReply('status'),/placeholders/);
 assert.match(informationReply('status'),/Neither is a new scientific result/);
 assert.match(informationReply('results'),/Show previously viewed experiments/);
});
test('contextual explanations distinguish reviewed, unsupported, resource and clarification states',()=>{
 assert.match(informationReply('explanation',last(valid)),/passed review/);
 assert.match(informationReply('explanation',last({...valid,request:{algorithm_id:'rl_diffusion',operation:'train'}})),/does not support/);
 assert.match(informationReply('explanation',last({...valid,eligible:false,resource_issues:['Missing metadata']})),/resource metadata/);
 const incomplete={...valid,eligible:false,validation_valid:false};
 assert.match(informationReply('explanation',last(incomplete)),/needs clarification/);
 assert.equal(defaultTurnAction(last(incomplete),'openai_api'),'followup');
 assert.match(informationReply('explanation',last({...valid,execution_ready:true})),/cannot verify/);
 assert.match(informationReply('explanation',[]),/no saved request/);
 assert.match(informationReply('explanation',null),/no saved request/);
 assert.equal(informationReply('arbitrary'),null);
});
test('local information branch is before review submission, preserves mode, uses text nodes and makes no API calls',()=>{
 const page=fs.readFileSync(new URL('../chat/page.js',import.meta.url),'utf8');
 const branch=page.slice(page.indexOf(" const information=mode==='retry'?null:informationCommand(prompt);"),page.indexOf(' const refs=selectedResources();',page.indexOf(' const information=')));
 assert.match(branch,/mode==='retry'\?null:informationCommand\(prompt\)/);
 assert.match(branch,/informationReply\(information,conversation\?\.turns\)/);
 assert.match(branch,/el\('p',prompt\)/);assert.match(branch,/note\(reply\)/);assert.match(branch,/return;/);
 assert.doesNotMatch(branch,/api\.|updateModes|setOutput|innerHTML|conversation\s*=/);
 assert.ok(page.indexOf(' const information=')<page.indexOf('await api.turn('));
 const module=fs.readFileSync(new URL('../chat/conversation-help.js',import.meta.url),'utf8');
 assert.doesNotMatch(module,/\bfetch\s*\(|localStorage|sessionStorage|api\./);
});
