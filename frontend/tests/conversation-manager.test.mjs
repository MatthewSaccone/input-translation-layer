import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {cleanTitle,readPreference,writePreference,historyView} from '../chat/conversation-manager.js';
const a='a'.repeat(32),b='b'.repeat(32),c='c'.repeat(32);
const rows=[{id:a,title:'First review'},{id:b,title:'Second review'},{id:c,title:'Third review'}];
function memory(){const m=new Map();return {m,getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)};}
test('rename is scoped to a single conversation and blank restores the original title',()=>{
 const s=memory();writePreference(s,a,{title:'  Meeting notes  '});assert.deepEqual(readPreference(s,a),{title:'Meeting notes',archived:false});assert.deepEqual(readPreference(s,b),{title:'',archived:false});
 assert.equal(historyView(rows,id=>readPreference(s,id)).entries[0].title,'Meeting notes');
 writePreference(s,a,{title:''});assert.equal(historyView(rows,id=>readPreference(s,id)).entries[0].title,'First review');assert.equal(rows[0].title,'First review');
});
test('search matches renamed and original titles case-insensitively, keeping the active conversation selectable',()=>{
 const s=memory();writePreference(s,b,{title:'Presentation'});const view=options=>historyView(rows,id=>readPreference(s,id),options);
 assert.deepEqual(view({query:'  PRESENTATION '}).entries.map(x=>x.id),[b]);assert.deepEqual(view({query:'second'}).entries.map(x=>x.id),[b]);assert.deepEqual(view({query:'not found',active:c}).entries.map(x=>x.id),[c]);
});
test('archive is reversible, preserves names and keeps an archived active chat visible until switching',()=>{
 const s=memory();writePreference(s,b,{title:'Keep this'});writePreference(s,b,{archived:true});const view=options=>historyView(rows,id=>readPreference(s,id),options);
 assert.deepEqual(view({}).entries.map(x=>x.id),[a,c]);assert.equal(view({}).archivedCount,1);assert.deepEqual(view({active:b}).entries.map(x=>x.id),[a,b,c]);assert.equal(view({showArchived:true}).entries[1].archived,true);
 writePreference(s,b,{archived:false});assert.equal(view({}).entries[1].title,'Keep this');assert.equal(view({}).archivedCount,0);assert.equal(rows.length,3);
});
test('invalid identifiers, multiline titles, excess lengths and nonboolean archive values fail without modifying preferences',()=>{
 const s=memory();writePreference(s,a,{title:'Original'});const before=[...s.m.entries()];
 for(const input of ['a'.repeat(81),'line\nline',null])assert.throws(()=>cleanTitle(input));assert.throws(()=>writePreference(s,'../bad',{title:'bad'}));assert.throws(()=>writePreference(s,a,{archived:'true'}));assert.deepEqual([...s.m.entries()],before);
});
test('malformed or inaccessible local storage falls back to server titles without hiding history',()=>{
 const s=memory();writePreference(s,a,{title:'Local'});const k=[...s.m.keys()][0];s.setItem(k,'{');assert.throws(()=>writePreference(s,a,{archived:true}));assert.equal(s.getItem(k),'{');
 const v=historyView([...rows,rows[0],{id:'bad',title:'Bad'}],id=>readPreference(s,id));assert.equal(v.unavailable,true);assert.equal(v.entries.length,3);assert.equal(v.entries[0].title,'First review');
 const failed=historyView(rows,()=>{throw Error('denied');});assert.equal(failed.entries.length,3);assert.equal(failed.unavailable,true);
 assert.throws(()=>writePreference({getItem:()=>null,setItem:()=>{throw Error('quota');}},a,{title:'New'}));
});
test('management is collapsed, local-only, guarded during recovery, and archive requires confirmation',()=>{
 const html=fs.readFileSync(new URL('../assistant.html',import.meta.url),'utf8');const p=fs.readFileSync(new URL('../chat/page.js',import.meta.url),'utf8');
 assert.match(html,/<details id="chat-management" class="chat-management">/);for(const id of ['chat-search','show-archived','chat-title','save-chat-title','archive-chat'])assert.match(html,new RegExp(`id="${id}"`));
 const branch=p.slice(p.indexOf("$('save-chat-title').onclick"),p.indexOf('async function renderConversation'));
 assert.match(branch,/if\(busy\|\|!online\|\|recovery\|\|!conversation\)return/);assert.match(branch,/!archived&&!window.confirm/);assert.match(branch,/writePreference\(localStorage/);assert.doesNotMatch(branch,/api\.|fetch\(|innerHTML|removeItem/);
 assert.match(p,/if\(saved&&conversationRows.some\(row=>row.id===saved\)\)/);assert.match(p,/resetMessages\(\);syncManagement\(\)/);assert.match(p,/option=el\('option',row.title/);
});
