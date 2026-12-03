import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {readInformation,saveInformation,clearDraft,promoteDraft,informationExchanges} from '../chat/information-history.js';
const a='a'.repeat(32),b='b'.repeat(32);
function memory(){const m=new Map();return {m,getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};}
const valid={execution_ready:false,eligible:true,validation_valid:true,request:{algorithm_id:'rl_diffusion',operation:'sample'},preview:{issues:[],status:'review_preview_only'},resource_issues:[],mode:'openai_api'};
test('local help is scoped by conversation and keeps only recognized phrases and review anchors',()=>{
 const s=memory();saveInformation(s,a,'Hello!',0);saveInformation(s,b,'What can you do?',0);saveInformation(s,a,'What is missing?',3);
 assert.deepEqual(readInformation(s,a),[{after:0,prompt:'Hello!'},{after:3,prompt:'What is missing?'}]);assert.deepEqual(readInformation(s,b),[{after:0,prompt:'What can you do?'}]);
 assert.throws(()=>saveInformation(s,a,'Hello, submit a new request',3));assert.throws(()=>saveInformation(s,'../invalid','Hello',0));
});
test('draft survives tab reload, is transferred to newly saved conversation once, and new chat clears only draft',()=>{
 const session=memory(),local=memory();saveInformation(session,null,'Hi',0);assert.deepEqual(readInformation(session,null),[{after:0,prompt:'Hi'}]);
 promoteDraft(session,local,a);assert.deepEqual(readInformation(local,a),[{after:0,prompt:'Hi'}]);assert.deepEqual(readInformation(session,null),[]);
 promoteDraft(session,local,a);assert.equal(readInformation(local,a).length,1);saveInformation(session,null,'Thanks',0);clearDraft(session);assert.equal(readInformation(local,a).length,1);assert.equal(readInformation(session,null).length,0);
 assert.throws(()=>saveInformation(session,null,'Hi',1));
});
test('chronological anchors retain contextual explanations after later review and approval revision gaps',()=>{
 const turns=[{revision:1,review:{...valid,eligible:false,validation_valid:false}},{revision:3,review:valid}];
 const {byAnchor,omitted}=informationExchanges([{after:0,prompt:'What is missing?'},{after:1,prompt:'What is missing?'},{after:1,prompt:'Thanks'},{after:3,prompt:'What is missing?'}],turns);
 assert.equal(omitted,0);assert.match(byAnchor.get(0)[0].reply,/no saved request/);assert.match(byAnchor.get(1)[0].reply,/needs clarification/);assert.match(byAnchor.get(1)[1].reply,/welcome/);assert.match(byAnchor.get(3)[0].reply,/passed review/);
 assert.equal(turns[0].review.eligible,false);
});
test('unknown anchors are not assigned to another review; malformed history is rejected',()=>{
 const {byAnchor,omitted}=informationExchanges([{after:99,prompt:'What is missing?'}],[{revision:1,review:valid}]);assert.equal(omitted,1);assert.equal(byAnchor.size,0);
 const s=memory();saveInformation(s,a,'Hi',0);const k=[...s.m.keys()][0];s.setItem(k,'{');assert.throws(()=>readInformation(s,a));assert.throws(()=>saveInformation(s,a,'Thanks',0));assert.equal(s.getItem(k),'{');
 s.setItem(k,JSON.stringify([{after:0,prompt:'<script>bad</script>'}]));assert.throws(()=>readInformation(s,a));
});
test('history is bounded and a failed draft promotion preserves the original draft',()=>{
 const session=memory(),local=memory();for(let i=0;i<45;i++)saveInformation(local,a,'Hello',i);assert.equal(readInformation(local,a).length,40);assert.equal(readInformation(local,a)[0].after,5);
 saveInformation(session,null,'Hi',0);assert.throws(()=>promoteDraft(session,local,a));assert.equal(readInformation(session,null).length,1);
 assert.throws(()=>promoteDraft(session,{getItem:()=>null,setItem:()=>{throw Error('quota');}},b));assert.equal(readInformation(session,null).length,1);
});
test('page restores local informational exchanges around saved review turns without changing review modes or issuing requests',()=>{
 const p=fs.readFileSync(new URL('../chat/page.js',import.meta.url),'utf8');
 assert.match(p,/showInformationAt\(informationHistory,0\);for\(const turn of record.turns\)/);assert.match(p,/showInformationAt\(informationHistory,turn.revision\)/);assert.match(p,/else restoreDraftInformation\(\)/);assert.match(p,/promoteDraft\(sessionStorage,localStorage,conversation.id\)/);assert.match(p,/clearDraft\(sessionStorage\)/);
 const branch=p.slice(p.indexOf(' const information='),p.indexOf(' const refs=selectedResources();',p.indexOf(' const information=')));assert.match(branch,/rememberInformation\(prompt\)/);assert.doesNotMatch(branch,/api\.|updateModes|innerHTML/);
 const helper=p.slice(p.indexOf('function rememberInformation'),p.indexOf('function details'));assert.doesNotMatch(helper,/api\.|fetch\(|innerHTML/);
});
