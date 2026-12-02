import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createReviewProxy} from '../local-review/proxy.mjs';
import {createReviewClient} from '../local-review/client.js';
const id='a'.repeat(32);
const listen=server=>new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve(server.address().port)));
const close=server=>new Promise(resolve=>server.close(resolve));
let backend,front,backendPort,frontPort,base,origin,last,proxy;
before(async()=>{
 backend=http.createServer((req,res)=>{last={url:req.url,method:req.method,headers:req.headers};res.setHeader('Content-Type','application/json');if(req.url==='/jobs/'+id+'/complete-mock'){res.statusCode=409;res.end(JSON.stringify({detail:'Only queued mock jobs can complete'}));}else res.end(JSON.stringify({ok:true}));});
 backendPort=await listen(backend);
 front=http.createServer((req,res)=>proxy(req,res,()=>{res.statusCode=404;res.end();}));frontPort=await listen(front);base=`http://127.0.0.1:${frontPort}`;origin=base;proxy=createReviewProxy({frontendPort:frontPort,backendPort});
});
after(async()=>{await close(front);if(backend.listening)await close(backend);});
const request=(path,options={})=>fetch(base+'/local-review-api'+path,options);
test('allowed reads are forwarded to the fixed loopback backend',async()=>{
 for(const path of ['/health','/resources','/resources/inventory','/algorithms/registry','/experiments/activity','/integrations/mac-amp/status','/integrations/rl-diffusion/status','/integrations/rl-diffusion/runs','/experiments/standalone','/experiments/results','/integrations/rl-diffusion/interface-review','/jobs',`/jobs/${id}`,`/jobs/${id}/events`,`/jobs/${id}/results`]){const res=await request(path);assert.equal(res.status,200);assert.equal(last.url,path);assert.equal(last.headers.host,`127.0.0.1:${backendPort}`);assert.equal(res.headers.get('cache-control'),'no-store');}
});
test('proxy rewrites only trusted origin and strips cookies and authorization',async()=>{
 const res=await request('/health',{headers:{origin,cookie:'session=secret',authorization:'Bearer secret'}});assert.equal(res.status,200);assert.equal(last.headers.origin,`http://127.0.0.1:${backendPort}`);assert.equal(last.headers.cookie,undefined);assert.equal(last.headers.authorization,undefined);
});
test('foreign origins, alternate host, and cross-site fetch are rejected',async()=>{
 assert.equal((await request('/health',{headers:{origin:'https://example.invalid'}})).status,403);
 assert.equal((await request('/health',{headers:{'sec-fetch-site':'cross-site'}})).status,403);
 const status=await new Promise((resolve,reject)=>http.get(base+'/local-review-api/health',{headers:{host:'localhost:'+frontPort}},res=>{res.resume();resolve(res.statusCode);}).on('error',reject));assert.equal(status,400);
});
test('unlisted paths, query strings and unsupported methods are blocked',async()=>{
 for(const path of ['/openapi.json','/resources/inventory?dir=x','/resources/inventory/file','/translate','/algorithms/registry?x=1','/experiments/activity?x=1','/algorithms/registry/launch','/integrations/mac-amp/status?x=1','/integrations/mac-amp/launch','/integrations/rl-diffusion/status?dir=x','/integrations/rl-diffusion/launch','/integrations/rl-diffusion/runs?dir=x','/experiments/results?dir=x','/experiments/results/samples.json','/integrations/rl-diffusion/interface-review?dir=x','/integrations/rl-diffusion/runs/test/samples.json','/jobs?x=1','/jobs/not-an-id','/jobs/'+id+'/execute'])assert.equal((await request(path)).status,404);
 for(const path of ['/resources/inventory','/algorithms/registry','/experiments/activity','/experiments/results','/integrations/rl-diffusion/interface-review'])assert.equal((await request(path,{method:'POST',headers:{origin,'X-Review-Mode':'mock'}})).status,404);
 assert.equal((await request('/jobs',{method:'POST',headers:{origin,'X-Review-Mode':'mock'}})).status,404);
 assert.equal((await request('/integrations/mac-amp/status',{method:'POST',headers:{origin,'X-Review-Mode':'mock'}})).status,404);
 assert.equal((await request('/integrations/rl-diffusion/status',{method:'POST',headers:{origin,'X-Review-Mode':'mock'}})).status,404);
 assert.equal((await request('/integrations/rl-diffusion/runs',{method:'POST',headers:{origin,'X-Review-Mode':'mock'}})).status,404);
});
test('mock completion requires trusted origin and explicit header; preserves backend conflict',async()=>{
 const path='/jobs/'+id+'/complete-mock';
 assert.equal((await request(path,{method:'POST',headers:{origin}})).status,403);
 assert.equal((await request(path,{method:'POST',headers:{'X-Review-Mode':'mock'}})).status,403);
 assert.equal((await request(path,{method:'POST',headers:{origin,'X-Review-Mode':'mock'},body:'unexpected'})).status,400);
 const res=await request(path,{method:'POST',headers:{origin,'X-Review-Mode':'mock'}});assert.equal(res.status,409);assert.equal(last.headers['x-review-mode'],'mock');assert.equal(last.headers['content-length'],'0');assert.equal((await res.json()).detail,'Only queued mock jobs can complete');
});
test('client uses relative endpoints, no credentials, and mock-only completion header',async()=>{
 const calls=[];const client=createReviewClient(async(path,options)=>{calls.push([path,options]);return new Response('{}',{status:200});});await client.health();await client.jobs();await client.resources();await client.job(id);await client.events(id);await client.results(id);await client.complete(id);
 assert.deepEqual(calls.map(x=>x[0]),['/health','/jobs','/resources',`/jobs/${id}`,`/jobs/${id}/events`,`/jobs/${id}/results`,`/jobs/${id}/complete-mock`].map(x=>'/local-review-api'+x));assert.ok(calls.every(x=>x[1].credentials==='omit'&&x[1].cache==='no-store'));assert.equal(calls.at(-1)[1].headers['X-Review-Mode'],'mock');assert.equal(calls.at(-1)[1].body,undefined);assert.throws(()=>client.job('../health'),/Invalid review job ID/);
});
test('client reports backend errors and invalid JSON',async()=>{
 const client=createReviewClient(async()=>new Response('{"detail":"unavailable"}',{status:503}));await assert.rejects(client.health(),/unavailable/);
 const invalid=createReviewClient(async()=>new Response('not JSON',{status:200}));await assert.rejects(invalid.health(),/Invalid review API response/);
});
test('snapshot is a fixed same-origin inventory-only write without body',async()=>{
 const path='/experiments/standalone/snapshot';
 assert.equal((await request(path,{method:'POST',headers:{origin,'X-Review-Mode':'mock'}})).status,403);
 assert.equal((await request(path,{method:'POST',headers:{'X-Review-Mode':'inventory'}})).status,403);
 assert.equal((await request(path,{method:'POST',headers:{origin,'X-Review-Mode':'inventory'},body:'data'})).status,400);
 assert.equal((await request(path+'?dir=other',{method:'POST',headers:{origin,'X-Review-Mode':'inventory'}})).status,404);
 assert.equal((await request(path,{method:'POST',headers:{origin,'X-Review-Mode':'inventory'}})).status,200);
 assert.equal(last.headers['x-review-mode'],'inventory');assert.equal(last.headers['content-length'],'0');
 assert.equal((await request('/conversations',{method:'POST',headers:{origin,'X-Review-Mode':'inventory'}})).status,403);
});
test('administrative review requires fixed same-origin JSON and explicit notes mode',async()=>{
 const path='/experiments/review-notes', body=JSON.stringify({run_id:'20261202T202121_712999Z',revision:0,label:'follow_up',note:'Fixture'}), headers={origin,'Content-Type':'application/json','X-Review-Mode':'notes'};
 assert.equal((await request(path,{method:'POST',headers,body})).status,200);
 assert.equal(last.url,path);assert.equal(last.headers['x-review-mode'],'notes');assert.equal(last.headers.origin,`http://127.0.0.1:${backendPort}`);
 assert.equal((await request(path,{method:'POST',headers:{...headers,'X-Review-Mode':'mock'},body})).status,403);
 assert.equal((await request(path,{method:'POST',headers:{...headers,origin:'https://foreign.invalid'},body})).status,403);
 assert.equal((await request(path,{method:'POST',headers,body:'x'.repeat(17000)})).status,400);
 assert.equal((await request(path+'?x=1',{method:'POST',headers,body})).status,404);
 assert.equal((await request(path)).status,404);
});
test('mock cancellation and timeline use fixed routes and explicit write mode',async()=>{
 const path=`/jobs/${id}/cancel-mock`;
 assert.equal((await request(path,{method:'POST',headers:{origin}})).status,403);
 assert.equal((await request(path,{method:'POST',headers:{origin,'X-Review-Mode':'mock'},body:'x'})).status,400);
 assert.equal((await request(path,{method:'POST',headers:{origin,'X-Review-Mode':'mock'}})).status,200);
 assert.equal(last.url,path);
 assert.equal((await request(`/jobs/${id}/timeline`)).status,200);
 const calls=[];const api=createReviewClient(async(url,options)=>{calls.push([url,options]);return {ok:true,json:async()=>({ok:true})};});
 await api.cancel(id);await api.timeline(id);
 assert.equal(calls[0][0],'/local-review-api'+path);
 assert.equal(calls[0][1].headers['X-Review-Mode'],'mock');
 assert.equal(calls[0][1].body,undefined);
 assert.equal(calls[1][0],`/local-review-api/jobs/${id}/timeline`);
});

test('demo workflow routes require explicit same-origin demo JSON and reject arbitrary routes',async()=>{
 const path='/demo-workflows', headers={origin,'Content-Type':'application/json','X-Review-Mode':'demo'},body=JSON.stringify({template:'success'});
 assert.equal((await request(path)).status,200);
 assert.equal((await request(path,{method:'POST',headers,body})).status,200);assert.equal(last.headers['x-review-mode'],'demo');
 assert.equal((await request(path,{method:'POST',headers:{...headers,'X-Review-Mode':'mock'},body})).status,403);
 assert.equal((await request(path,{method:'POST',headers:{...headers,origin:'https://foreign.invalid'},body})).status,403);
 assert.equal((await request(path,{method:'POST',headers,body:'x'.repeat(17000)})).status,400);
 assert.equal((await request(`${path}/${id}/action`,{method:'POST',headers,body:JSON.stringify({revision:0,action:'start'})})).status,200);
 assert.equal((await request(`${path}/${id}/execute`,{method:'POST',headers,body})).status,404);
});

test('unavailable backend returns controlled 503',async()=>{
 await close(backend);const res=await request('/health');assert.equal(res.status,503);assert.match((await res.json()).detail,/unavailable/);
});

