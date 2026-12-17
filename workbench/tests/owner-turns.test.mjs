import test from 'node:test';
import assert from 'node:assert/strict';
import {readOwnerStatus,sendOwnerTurn,newRequestId} from '../src/ownerTurns.js';

const reply=(status,body)=>({ok:status>=200&&status<300,status,json:async()=>body});

test('status maps only the documented fields and defaults to unavailable',async()=>{
  let seen;
  const ok=await readOwnerStatus(async(url,options)=>{seen={url,options};return reply(200,{chat_available:true,native_execution:true,algorithms:{rl_diffusion:{ready:true}},extra:1});});
  assert.equal(seen.url,'/api/hulab/owner-status');assert.equal(seen.options.method,'GET');assert.equal(seen.options.credentials,'same-origin');
  assert.deepEqual(ok,{chatAvailable:true,nativeExecution:true,algorithms:{rl_diffusion:{ready:true}},computeCanada:{available:false,ready:false,reason:''}});
  const off=await readOwnerStatus(async()=>reply(200,{chat_available:'yes'}));
  assert.deepEqual(off,{chatAvailable:false,nativeExecution:false,algorithms:{},computeCanada:{available:false,ready:false,reason:''}});
  await assert.rejects(readOwnerStatus(async()=>reply(401,{})));
});

test('a turn posts exactly the allowed fields to the authenticated route',async()=>{
  let seen;
  const chat={id:'chat-a-b1',revision:3};
  const data=await sendOwnerTurn(async(url,options)=>{seen={url,options};return reply(200,{id:chat.id,messages:[]});},chat,'Generate 2 molecules','zh','req-12345678');
  assert.equal(seen.url,'/api/hulab/owner-chats/chat-a-b1/turn');
  assert.equal(seen.options.method,'POST');assert.equal(seen.options.credentials,'same-origin');
  assert.deepEqual(JSON.parse(seen.options.body),{text:'Generate 2 molecules',language:'zh',revision:3,request_id:'req-12345678'});
  assert.equal(data.id,chat.id);
});

test('unknown languages fall back to English and request ids are unique',async()=>{
  let body;
  await sendOwnerTurn(async(u,o)=>{body=JSON.parse(o.body);return reply(200,{});},{id:'chat-a-b1'},'x','fr');
  assert.equal(body.language,'en');assert.equal(body.revision,0);
  assert.notEqual(newRequestId(),newRequestId());
});

test('server failures surface their message and code, never a raw body',async()=>{
  await assert.rejects(sendOwnerTurn(async()=>reply(409,{error:'A research run is already in progress.',code:'run_in_progress',secret:'x'}),{id:'chat-a-b1'},'x','en'),
    e=>e.message==='A research run is already in progress.'&&e.code==='run_in_progress'&&e.status===409&&!JSON.stringify(e).includes('secret'));
  await assert.rejects(sendOwnerTurn(async()=>({ok:false,status:502,json:async()=>{throw new Error('not json');}}),{id:'chat-a-b1'},'x','en'),
    e=>e.message==='The research request could not be submitted.'&&e.code==='');
});
