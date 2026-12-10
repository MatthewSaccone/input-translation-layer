import test from 'node:test';
import assert from 'node:assert/strict';
import {ownerResourceId,modelPreferenceFromInventory,readModelPreference,saveModelPreference} from '../src/ownerModelPreferences.js';
const row=(saved=false)=>({id:'mac_amp',saved,directory_present:true,execution_enabled:true});
const response=(resources)=>({ok:true,json:async()=>({resources})});

test('maps only known catalog IDs and ignores unrelated runtime data',()=>{
  assert.equal(ownerResourceId('mac-amp'),'mac_amp');
  assert.equal(ownerResourceId('rl-diffusion'),'rl_diffusion');
  assert.equal(ownerResourceId('other'),null);
  assert.deepEqual(modelPreferenceFromInventory({resources:[row()]},'mac-amp'),{saved:false,directoryPresent:true});
});
test('read is an authenticated same-origin GET with no body',async()=>{
  assert.deepEqual(await readModelPreference('mac-amp',async(url,options)=>{
    assert.equal(url,'/api/hulab/owner-resources');assert.equal(options.method,'GET');
    assert.equal(options.credentials,'same-origin');assert.equal(options.body,undefined);
    return response([row()]);
  }),{saved:false,directoryPresent:true});
});
test('write saves only the resource preference and confirms server response',async()=>{
  assert.deepEqual(await saveModelPreference('mac-amp',true,async(url,options)=>{
    assert.equal(url,'/api/hulab/owner-resources/mac_amp');assert.equal(options.method,'PUT');
    assert.equal(options.credentials,'same-origin');assert.deepEqual(JSON.parse(options.body),{saved:true});
    return response([row(true)]);
  }),{saved:true,directoryPresent:true});
  await assert.rejects(saveModelPreference('mac-amp',true,async()=>response([row(false)])),/not confirmed/);
});
test('invalid or unknown requests cannot perform a write',async()=>{
  const fail=()=>assert.fail('request should not happen');
  await assert.rejects(saveModelPreference('unknown',true,fail),/Invalid/);
  await assert.rejects(saveModelPreference('mac-amp','true',fail),/Invalid/);
  await assert.rejects(readModelPreference('unknown',fail),/Catalog-only/);
});
test('rejects ambiguous and malformed or unauthorized responses',async()=>{
  await assert.rejects(readModelPreference('mac-amp',async()=>response([row(),row()])),/Invalid/);
  await assert.rejects(readModelPreference('mac-amp',async()=>response([{...row(),saved:'true'}])),/Invalid/);
  await assert.rejects(readModelPreference('mac-amp',async()=>({ok:false,status:401})),/unavailable/);
});
