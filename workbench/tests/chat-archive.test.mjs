import test from 'node:test';
import assert from 'node:assert/strict';
import {textSnapshot} from '../src/chatArchive.js';
import {readOnlyRoute} from '../scripts/review-preview-routes.mjs';
import {Readable} from 'node:stream';
const chat={id:'browser',agentId:'direct',title:'Project',messages:[{role:'user',content:'hello'},{role:'assistant',content:[{type:'text',text:'hi'}]}],tools:{}};
const snapshot={title:'Project',messages:[{role:'user',text:'hello'},{role:'assistant',text:'hi'}]};
const token='test-token',key='a'.repeat(64);
test('plain direct transcript only',()=>{
 assert.deepEqual(textSnapshot(chat),snapshot);
 for(const bad of [{...chat,agentId:'agent'},{...chat,pending:{id:'x'}},{...chat,tools:{x:{}}},{...chat,messages:[{role:'user',content:'hi',uploads:[{}]}]},{...chat,messages:[{role:'assistant',content:[{type:'tool_use'}]}]}])assert.equal(textSnapshot(bad),null);
});
async function req(url,method='GET',headers={},body='',fetcher){
 const req=Readable.from(body?[body]:[]);Object.assign(req,{url,method,headers:{host:'127.0.0.1:4173',...headers}});
 let status,data;const res={setHeader(){},writeHead(s){status=s;},end(b){data=JSON.parse(b);}};
 await readOnlyRoute(req,res,()=>assert.fail('must not fall through'),fetcher);
 return {status,data};
}
test('archive proxy permits only explicit bounded local snapshots',async()=>{
 process.env.HULAB_ARCHIVE_TOKEN=token;
 const h={'x-hulab-archive':'1','content-type':'application/json'};
 const fail=()=>assert.fail('must not forward');
 try{
  assert.equal((await req('/api/hulab/chat-archive','GET',{},'',fail)).status,403);
  assert.equal((await req('/api/hulab/chat-archive','POST',{...h,origin:'https://foreign.invalid'},JSON.stringify(snapshot),fail)).status,403);
  assert.equal((await req('/api/hulab/chat-archive','POST',h,JSON.stringify({...snapshot,tools:{}}),fail)).status,400);
  assert.equal((await req('/api/hulab/chat-archive','POST',h,'x'.repeat(131073),fail)).status,400);
  const r=await req('/api/hulab/chat-archive','POST',h,JSON.stringify(snapshot),async(url,opts)=>{
   assert.equal(url,'http://127.0.0.1:8765/chat-archive');assert.equal(opts.headers['X-HULAB-Archive-Token'],token);assert.deepEqual(JSON.parse(opts.body),snapshot);return {ok:true,json:async()=>({id:key,saved_at:'2026-12-09',already_saved:false,private:'discard'})};
  });assert.deepEqual(r.data,{id:key,saved_at:'2026-12-09',already_saved:false});
  assert.equal((await req('/api/hulab/chat-archive/'+key,'GET',h,'',async()=>({ok:true,json:async()=>({snapshot:{id:'b'.repeat(64),saved_at:'2026-12-09',...snapshot}})}))).status,503);
 }finally{delete process.env.HULAB_ARCHIVE_TOKEN;}
});
