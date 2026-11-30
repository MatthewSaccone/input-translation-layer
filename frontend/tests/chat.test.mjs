import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createReviewProxy} from '../local-review/proxy.mjs';
import {createReviewClient} from '../local-review/client.js';
const listen=server=>new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve(server.address().port)));
const close=server=>new Promise(resolve=>server.close(resolve));
test('chat client posts prompt and selected metadata; queue accepts token only',async()=>{
 const calls=[];const client=createReviewClient(async(path,options)=>{calls.push([path,options]);return new Response('{}');});
 await client.capabilities();await client.preview('example',['ref']);await client.queue('a'.repeat(32));
 assert.deepEqual(calls.map(c=>c[0]),['/local-review-api/chat/capabilities','/local-review-api/chat/preview','/local-review-api/chat/previews/'+'a'.repeat(32)+'/queue']);
 assert.deepEqual(JSON.parse(calls[1][1].body),{prompt:'example',resource_refs:['ref']});assert.equal(calls[1][1].headers['X-Review-Mode'],'mock');assert.equal(calls[2][1].body,undefined);assert.throws(()=>client.queue('../jobs'),/Invalid/);
});
test('chat proxy forwards bounded JSON to fixed backend and rejects untrusted writes',async()=>{
 let received;const back=http.createServer((req,res)=>{let body='';req.on('data',chunk=>body+=chunk);req.on('end',()=>{received={path:req.url,headers:req.headers,body};res.setHeader('Content-Type','application/json');res.end('{}');});});
 const backendPort=await listen(back);let proxy;const front=http.createServer((req,res)=>proxy(req,res,()=>{res.statusCode=404;res.end();}));const frontendPort=await listen(front);proxy=createReviewProxy({frontendPort,backendPort});const base=`http://127.0.0.1:${frontendPort}`;
 const send=(path,body,headers={})=>fetch(base+'/local-review-api'+path,{method:'POST',headers:{origin:base,'X-Review-Mode':'mock','Content-Type':'application/json',...headers},body});
 try{const body=JSON.stringify({prompt:'example',resource_refs:[]});assert.equal((await send('/chat/preview',body)).status,200);assert.equal(received.body,body);assert.equal(received.headers.origin,`http://127.0.0.1:${backendPort}`);assert.equal((await send('/chat/preview',body,{origin:'https://example.invalid'})).status,403);assert.equal((await send('/chat/preview',body,{'X-Review-Mode':'other'})).status,403);assert.equal((await send('/chat/preview','x'.repeat(16385))).status,400);assert.equal((await send('/chat/preview',body,{'Content-Type':'text/plain'})).status,415);assert.equal((await send('/chat/previews/'+'a'.repeat(32)+'/queue',body)).status,400);assert.equal((await send('/chat/previews/'+'a'.repeat(32)+'/queue',undefined)).status,200);}
 finally{await close(front);await close(back);}
});
