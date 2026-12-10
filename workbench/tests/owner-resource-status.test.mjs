import test from 'node:test';
import assert from 'node:assert/strict';
import {readOwnerResourceStatus,ownerCatalogLabel} from '../src/ownerResourceStatus.js';

const response = resources => ({ok:true,json:async()=>({resources})});

test('reads authenticated inventory using GET only, ignoring extra fields', async()=>{
  let calls = 0;
  const entries = await readOwnerResourceStatus(async(url,options)=>{
    calls++;
    assert.equal(url,'/api/hulab/owner-resources');
    assert.equal(options.method,'GET');
    assert.equal(options.credentials,'same-origin');
    assert.equal(options.cache,'no-store');
    assert.equal(options.body,undefined);
    return response([{id:'mac_amp',directory_present:true,execution_enabled:true,saved:true},
      {id:'rl_diffusion',directory_present:false},{id:'other',directory_present:true}]);
  });
  assert.equal(calls,1);
  assert.deepEqual([...entries],[['mac_amp',true],['rl_diffusion',false]]);
  const state={phase:'ready',entries};
  assert.equal(ownerCatalogLabel('mac-amp',state,'en'),'Local directory detected · Runtime not connected');
  assert.equal(ownerCatalogLabel('rl-diffusion',state,'en'),'Known directory not detected · Runtime not connected');
  assert.equal(ownerCatalogLabel('mosa',state,'en'),'Catalog reference · Runtime not connected');
});

test('loading, authentication failure, missing data, and Chinese text are distinct',()=>{
  assert.match(ownerCatalogLabel('mac-amp',{phase:'loading'},'en'),/Reading/);
  assert.match(ownerCatalogLabel('mac-amp',{phase:'unavailable'},'en'),/unknown/);
  assert.match(ownerCatalogLabel('rl-diffusion',{phase:'ready',entries:new Map()},'en'),/unknown/);
  assert.equal(ownerCatalogLabel('mac-amp',{phase:'ready',entries:new Map([['mac_amp',true]])},'zh'),'检测到本地目录 · 运行未连接');
});

test('rejects failed, malformed, ambiguous, and nonboolean inventory responses',async()=>{
  await assert.rejects(readOwnerResourceStatus(async()=>({ok:false,status:401})),/unavailable/);
  await assert.rejects(readOwnerResourceStatus(async()=>({ok:true,json:async()=>({})})),/Invalid/);
  await assert.rejects(readOwnerResourceStatus(async()=>response([{id:'mac_amp',directory_present:'false'}])),/Invalid/);
  await assert.rejects(readOwnerResourceStatus(async()=>response([{id:'mac_amp',directory_present:true},{id:'mac_amp',directory_present:false}])),/Invalid/);
});
