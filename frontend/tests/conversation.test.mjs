import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import {createReviewClient} from '../local-review/client.js';
import {createReviewProxy} from '../local-review/proxy.mjs';
const id='a'.repeat(32);
const listen=server=>new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve(server.address().port)));
const close=server=>new Promise(resolve=>server.close(resolve));

test('conversation client sends revision, selected resources and explicit action; approval sends revision only',async()=>{
 const calls=[];const api=createReviewClient(async(path,options)=>{calls.push([path,options]);return new Response('{}');});
 await api.conversations();await api.createConversation();await api.conversation(id);await api.turn(id,1,'Retry with selected resources',['ref'],'retry');await api.approve(id,2);
 assert.deepEqual(calls.map(([path])=>path),['/conversations','/conversations',`/conversations/${id}`,`/conversations/${id}/turns`,`/conversations/${id}/approve`].map(x=>'/local-review-api'+x));
 assert.equal(calls[1][1].headers['X-Review-Mode'],'mock');assert.equal(calls[1][1].body,undefined);
 assert.deepEqual(JSON.parse(calls[3][1].body),{revision:1,prompt:'Retry with selected resources',resource_refs:['ref'],action:'retry'});
 assert.deepEqual(JSON.parse(calls[4][1].body),{revision:2});assert.throws(()=>api.conversation('../jobs'),/Invalid/);
});

test('proxy permits only conversation routes with same-origin explicit bounded writes',async()=>{
 let received;const back=http.createServer((req,res)=>{let body='';req.on('data',x=>body+=x);req.on('end',()=>{received={path:req.url,headers:req.headers,body};res.setHeader('Content-Type','application/json');res.end('{}');});});
 const backendPort=await listen(back);let proxy;const front=http.createServer((req,res)=>proxy(req,res,()=>{res.statusCode=404;res.end();}));const frontendPort=await listen(front);proxy=createReviewProxy({frontendPort,backendPort});const base=`http://127.0.0.1:${frontendPort}`;
 const send=(path,body,headers={})=>fetch(base+'/local-review-api'+path,{method:'POST',headers:{origin:base,'X-Review-Mode':'mock','Content-Type':'application/json',...headers},body});
 try{assert.equal((await fetch(base+'/local-review-api/conversations')).status,200);assert.equal((await send('/conversations')).status,200);assert.equal((await fetch(base+`/local-review-api/conversations/${id}`)).status,200);
 const body=JSON.stringify({revision:0,prompt:'example',resource_refs:[],action:'new'});assert.equal((await send(`/conversations/${id}/turns`,body,{cookie:'secret=ignore',authorization:'Bearer secret'})).status,200);assert.equal(received.body,body);assert.equal(received.headers.cookie,undefined);assert.equal(received.headers.authorization,undefined);assert.equal(received.headers.origin,`http://127.0.0.1:${backendPort}`);
 assert.equal((await send(`/conversations/${id}/approve`,JSON.stringify({revision:1}))).status,200);
 assert.equal((await send(`/conversations/${id}/turns`,body,{origin:'https://example.invalid'})).status,403);assert.equal((await send(`/conversations/${id}/turns`,body,{'X-Review-Mode':'wrong'})).status,403);assert.equal((await send(`/conversations/${id}/turns`,'x'.repeat(16385))).status,400);assert.equal((await send(`/conversations/${id}/approve`)).status,400);assert.equal((await send(`/conversations/${id}/turns`,body,{'Content-Type':'text/plain'})).status,415);assert.equal((await send(`/conversations/${id}/execute`,body)).status,404);assert.equal((await send('/conversations',body)).status,400);
 }finally{await close(front);await close(back);}
});

test('agent builder contains conversation history, explicit request modes and preserved output inspector',()=>{
 const html=fs.readFileSync(new URL('../assistant.html',import.meta.url),'utf8');const shell=fs.readFileSync(new URL('../platform/shell.js',import.meta.url),'utf8');for(const key of ['conversation-select','turn-action','new-chat','output-content','resource-picker'])assert.match(html,new RegExp(`id="${key}"`));for(const mode of ['new','replace','followup','retry'])assert.match(html,new RegExp(`value="${mode}"`));assert.match(shell,/#chat-history/);
});
