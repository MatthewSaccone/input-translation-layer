import test from 'node:test';
import assert from 'node:assert/strict';
import {readOnlyRoute} from '../scripts/review-preview-routes.mjs';

async function request(url,method='GET',headers={},fetcher){
  let status,body,nextCalled=false;const responseHeaders={};
  const res={setHeader(k,v){responseHeaders[k]=v;},writeHead(s,h){status=s;Object.assign(responseHeaders,h);},end(b){body=JSON.parse(b);}};
  await readOnlyRoute({url,method,headers:{host:'127.0.0.1:4173',...headers}},res,()=>{nextCalled=true;},fetcher);
  return {status,body,nextCalled,responseHeaders};
}
test('local preview supplies synthetic user only',async()=>{
  const r=await request('/api/auth/get-session');assert.equal(r.status,200);assert.equal(r.body.user.id,'local-preview');
  assert.equal((await request('/api/auth/sign-up/email','POST')).status,503);
  assert.equal((await request('/api/auth/sign-in/email','POST')).status,503);
});
test('public host and cross-origin requests are rejected',async()=>{
  assert.equal((await request('/api/auth/get-session','GET',{host:'example.com'})).status,403);
  assert.equal((await request('/api/auth/get-session','GET',{origin:'https://example.com'})).status,403);
  assert.equal((await request('/api/auth/get-session','GET',{'sec-fetch-site':'cross-site'})).status,403);
});
test('native, provider, upload and unknown API requests are not forwarded',async()=>{
  const forbidden=()=>{throw Error('unexpected forwarding');};
  for(const route of ['/api/local/compute-canada','/api/platform/openai/responses','/native/execute','/api/unknown','/api/hulab/review-summary']){
    const r=await request(route,'POST',{},forbidden);assert.equal(r.status,503,route);
  }
  assert.equal((await request('/models/sample/file','PUT',{},forbidden)).status,405);
  assert.equal((await request('/api/platform/openai','GET',{},forbidden)).body.configured,false);
});
test('summary passes only validated aggregate fields through one fixed read-only URL',async()=>{
  const r=await request('/api/hulab/review-summary','GET',{},async(url,options)=>{
    assert.equal(url,'http://127.0.0.1:8765/summary');assert.equal(options.method,'GET');assert.equal(options.redirect,'error');
    return {ok:true,json:async()=>({mode:'review_only',execution_enabled:false,storage:'available',saved_conversations:4,mock_review_jobs:3,private:'discard'})};
  });
  assert.deepEqual(r.body,{mode:'review_only',execution_enabled:false,storage:'available',saved_conversations:4,mock_review_jobs:3});
  assert.equal((await request('/api/hulab/review-summary?url=http://example.com')).status,503);
});
test('unavailable or non-review backend is reported without guessing',async()=>{
  for(const fetcher of [async()=>{throw Error('offline')},async()=>({ok:true,json:async()=>({mode:'native',execution_enabled:true,storage:'available'})})]){
    assert.equal((await request('/api/hulab/review-summary','GET',{},fetcher)).status,503);
  }
});
test('static assets remain available with loopback-only network policy',async()=>{
  const r=await request('/src/main.jsx');assert.equal(r.nextCalled,true);
  assert.match(r.responseHeaders['Content-Security-Policy'],/connect-src 'self' ws:\/\/127\.0\.0\.1:4173/);
  assert.equal(r.responseHeaders['X-Frame-Options'],'DENY');
});

const cid='a'.repeat(32), historyHeaders={'x-hulab-history':'1'};
const historyRow={id:cid,title:'Earlier note',updated_at:'2026-12-01',turn_count:1};
const historyBase={mode:'review_only',execution_enabled:false,storage:'available'};
test('history list requires explicit local read, validates and strips extra fields',async()=>{
  const fail=()=>assert.fail('must not forward');
  assert.equal((await request('/api/hulab/history','GET',{},fail)).status,403);
  assert.equal((await request('/api/hulab/history','GET',{...historyHeaders,origin:'https://other.invalid'},fail)).status,403);
  const r=await request('/api/hulab/history','GET',historyHeaders,async(url,options)=>{
    assert.equal(url,'http://127.0.0.1:8765/history');assert.equal(options.method,'GET');assert.equal(options.redirect,'error');assert.equal(options.headers['X-HULAB-History'],'1');
    return {ok:true,json:async()=>({...historyBase,limit:100,conversations:[{...historyRow,review:'excluded'}],private:'excluded'})};
  });
  assert.deepEqual(r.body,{...historyBase,limit:100,conversations:[historyRow]});
  for(const path of ['/api/hulab/history?x=y','/api/hulab/history/bad','/api/hulab/history/'+cid+'/extra'])assert.equal((await request(path,'GET',historyHeaders,fail)).status,503);
  assert.equal((await request('/api/hulab/history','POST',historyHeaders,fail)).status,503);
});
test('history detail is scoped to the selected conversation and original messages',async()=>{
  const row={id:cid,title:'Note',updated_at:'2026-12-01'};
  const data={...historyBase,limit:50,conversation:row,turns:[{revision:1,prompt:'Original',truncated:0,review:'excluded'}]};
  const r=await request('/api/hulab/history/'+cid,'GET',historyHeaders,async(url)=>{
    assert.equal(url,'http://127.0.0.1:8765/history/'+cid);return {ok:true,json:async()=>data};
  });
  assert.deepEqual(r.body,{...data,turns:[{revision:1,prompt:'Original',truncated:false}]});
  for(const bad of [{...data,conversation:{...row,id:'b'.repeat(32)}},{...data,execution_enabled:true},{...data,turns:[{revision:1,prompt:'x'.repeat(8001),truncated:0}]}]){
    assert.equal((await request('/api/hulab/history/'+cid,'GET',historyHeaders,async()=>({ok:true,json:async()=>bad}))).status,503);
  }
});
test('history missing and disconnected states are explicit',async()=>{
  const r=await request('/api/hulab/history','GET',historyHeaders,async()=>({ok:true,json:async()=>({...historyBase,storage:'not_present'})}));
  assert.deepEqual(r.body,{...historyBase,storage:'not_present'});
  assert.equal((await request('/api/hulab/history','GET',historyHeaders,async()=>{throw Error('offline')})).status,503);
});
