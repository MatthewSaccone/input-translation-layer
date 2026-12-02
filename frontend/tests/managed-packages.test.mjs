import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {packageMarkup,loadPackageCatalog} from '../platform/managed-packages.js';
test('package declarations escape text and do not expose execution controls',()=>{
 const html=packageMarkup({name:'<script>',algorithm_id:'fixture_tool',reference_release:'1',location_mode:'managed_local',directory_status:'directory_present',review_adapter_registered:false});
 assert.match(html,/&lt;script&gt;/);assert.ok(!html.includes('<script>'));assert.match(html,/Declaration only/);assert.match(html,/Disabled/);assert.ok(!html.includes('<button'));
});
test('Models loads live metadata with unavailable fallback',async()=>{
 const section={innerHTML:''};await loadPackageCatalog(section,{algorithmRegistry:async()=>({schema_version:'1.0',execution_enabled:false,registered_packages:[{name:'Fixture tool'}]})});assert.match(section.innerHTML,/Fixture tool/);
 await loadPackageCatalog(section,{algorithmRegistry:async()=>{throw Error('fixture')}});assert.match(section.innerHTML,/Reference catalog below is still available/);
 assert.match(readFileSync(new URL('../platform/workspace.js',import.meta.url),'utf8'),/loadPackageCatalog\(\$\('managed-packages'\)/);
});
test('Vite filesystem scope is explicitly limited to frontend directory',()=>{
 assert.match(readFileSync(new URL('../vite.config.mjs',import.meta.url),'utf8'),/fs:\{strict:true, allow:\[fileURLToPath\(new URL\('\.', import.meta.url\)\)\]\}/);
});
