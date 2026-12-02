import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createReviewClient} from '../local-review/client.js';

test('MAC-AMP status client uses only the fixed read-only local route',async()=>{
 const calls=[];const client=createReviewClient(async (url,options)=>{calls.push({url,options});return {ok:true,json:async()=>({status:'connected',execution_enabled:false})};});
 assert.equal((await client.macAmpStatus()).execution_enabled,false);
 assert.deepEqual(calls,[{url:'/local-review-api/integrations/mac-amp/status',options:{cache:'no-store',credentials:'omit'}}]);
});
test('workspace exposes the MAC-AMP runtime check and no launch action',()=>{
 const source=fs.readFileSync(new URL('../platform/workspace.js',import.meta.url),'utf8');assert.match(source,/MAC-AMP native connection/);assert.match(source,/Native execution is not enabled/);assert.match(source,/macAmpStatus\(\)/);
});
