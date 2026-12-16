import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {clearMacAmpConnection,describeMacAmp,normalizeMacAmp,readMacAmpConnection,saveMacAmpConnection,startMacAmp,stopMacAmp} from '../src/ownerMacAmp.js';

const reply=(status,body)=>async(url,options)=>({ok:status<400,status,json:async()=>body,url,options});

test('normalizes the server status and never trusts missing fields',()=>{
  assert.deepEqual(normalizeMacAmp({enabled:true,link_set:true,key_set:false,ready:false,reason:'x'}),
    {enabled:true,linkSet:true,keySet:false,ready:false,reason:'x',launcher:{available:false,state:'stopped',detail:''}});
  assert.deepEqual(normalizeMacAmp(null),{enabled:false,linkSet:false,keySet:false,ready:false,reason:'',launcher:{available:false,state:'stopped',detail:''}});
  assert.equal(normalizeMacAmp({launcher:{available:true,state:'exploding'}}).launcher.state,'stopped');
  assert.equal(normalizeMacAmp({ready:'yes'}).ready,false);
});

test('save sends only non-empty fields, trimmed, to the same-origin route',async()=>{
  let seen;
  const fetcher=async(url,options)=>{seen={url,options};return {ok:true,json:async()=>({enabled:true,link_set:true,key_set:true,ready:true})};};
  const status=await saveMacAmpConnection(fetcher,{link:'  http://127.0.0.1:1/#access_token=t  ',apiKey:''});
  assert.equal(seen.url,'/api/hulab/macamp-connection');
  assert.equal(seen.options.method,'PUT');
  assert.equal(seen.options.credentials,'same-origin');
  assert.deepEqual(JSON.parse(seen.options.body),{link:'http://127.0.0.1:1/#access_token=t'});
  assert.equal(status.ready,true);
});

test('save with nothing entered does not call the server',async()=>{
  let called=false;
  await assert.rejects(saveMacAmpConnection(async()=>{called=true;},{link:' ',apiKey:''}),/Enter the MAC-AMP link/);
  assert.equal(called,false);
});

test('server errors surface only the server message, never a response body',async()=>{
  await assert.rejects(saveMacAmpConnection(reply(400,{error:'That does not look like an API key.'}),{apiKey:'x y'}),
    e=>e.message==='That does not look like an API key.'&&e.status===400);
  await assert.rejects(readMacAmpConnection(reply(500,'<html>secret</html>')),e=>e.message==='The MAC-AMP connection could not be updated.');
});

test('read and clear use GET and DELETE',async()=>{
  const methods=[];
  const fetcher=async(url,options)=>{methods.push(options.method);return {ok:true,json:async()=>({enabled:true})};};
  await readMacAmpConnection(fetcher);await clearMacAmpConnection(fetcher);
  assert.deepEqual(methods,['GET','DELETE']);
});

test('status text distinguishes disabled, empty, ready and not ready',()=>{
  assert.equal(describeMacAmp(null),'');
  assert.equal(describeMacAmp(normalizeMacAmp({enabled:false})),'');
  assert.match(describeMacAmp(normalizeMacAmp({enabled:true})),/Not connected/);
  assert.match(describeMacAmp(normalizeMacAmp({enabled:true,link_set:true,key_set:true,ready:true})),/Connected/);
  assert.equal(describeMacAmp(normalizeMacAmp({enabled:true,link_set:true,key_set:false,reason:'No OpenAI API key is set for MAC-AMP.'})),
    'No OpenAI API key is set for MAC-AMP.');
});

test('start and stop POST to their own routes',async()=>{
  const seen=[];
  const fetcher=async(url,options)=>{seen.push([options.method,url]);return {ok:true,json:async()=>({enabled:true,launcher:{available:true,state:'starting'}})};};
  const status=await startMacAmp(fetcher);await stopMacAmp(fetcher);
  assert.deepEqual(seen,[['POST','/api/hulab/macamp-connection/start'],['POST','/api/hulab/macamp-connection/stop']]);
  assert.equal(status.launcher.state,'starting');
});

test('a Busy refusal from stop shows the server message',async()=>{
  await assert.rejects(stopMacAmp(reply(409,{error:'A MAC-AMP run is in progress; stopping the service now would destroy it.'})),/in progress/);
});

test('managed launcher states are described honestly',()=>{
  const s=(launcher,extra={})=>normalizeMacAmp({enabled:true,launcher:{available:true,...launcher},...extra});
  assert.match(describeMacAmp(s({state:'starting'})),/Starting MAC-AMP/);
  assert.equal(describeMacAmp(s({state:'failed',detail:'WSL is not installed'})),'MAC-AMP could not start: WSL is not installed');
  assert.match(describeMacAmp(s({state:'stopped'})),/Press Start MAC-AMP/);
  assert.match(describeMacAmp(s({state:'running'},{link_set:true,key_set:true,ready:true})),/Connected/);
  assert.equal(describeMacAmp(s({state:'running'},{link_set:true,key_set:false,reason:'No OpenAI API key is set for MAC-AMP.'})),'No OpenAI API key is set for MAC-AMP.');
});

test('ModelSettings renders MacAmpConnection inside the ownerMode branch',async()=>{
  const source=await readFile(new URL('../src/ModelSettings.jsx',import.meta.url),'utf8');
  const start=source.indexOf('if(ownerMode)return');
  const end=source.indexOf('</section>;',start);
  assert.ok(start!==-1&&end!==-1,'Expected ownerMode branch in ModelSettings.jsx');
  assert.ok(source.slice(start,end).includes('<MacAmpConnection/>'));
});
