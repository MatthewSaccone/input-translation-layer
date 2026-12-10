import test from 'node:test';
import assert from 'node:assert/strict';
import {readRunInventory} from '../src/ownerRunInventory.js';
const empty={status:'ok',runs:[],truncated:false,execution_enabled:false,scientific_validation:'not_assessed'};
test('fixed metadata-only request',async()=>{
  const result=await readRunInventory(async(url,options)=>{
    assert.equal(url,'/api/hulab/owner-run-inventory');assert.equal(options.method,'GET');assert.equal(options.credentials,'same-origin');assert.equal(options.cache,'no-store');return {ok:true,json:async()=>empty};
  });assert.deepEqual(result,empty);
});
test('reject unauthorized or execution-enabled response',async()=>{
  await assert.rejects(readRunInventory(async()=>({ok:false})));
  await assert.rejects(readRunInventory(async()=>({ok:true,json:async()=>({...empty,execution_enabled:true})})));
});
test('reject malformed record',async()=>{
  await assert.rejects(readRunInventory(async()=>({ok:true,json:async()=>({...empty,runs:[{}]})})));
});
