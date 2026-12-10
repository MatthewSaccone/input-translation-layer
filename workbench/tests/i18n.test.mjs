import test from 'node:test';
import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {translate} from '../src/translate.js';
import {parseAgent,serialiseAgent} from '../src/agentStore.js';
import {applications} from '../src/applicationCatalog.js';
import {flowAriaLabels} from '../src/flowAriaLabels.js';
const {parse}=createRequire(import.meta.url)('@babel/parser');

test('static translated interface messages have Chinese text, preserving scientific identifiers',async()=>{
 const identifiers=new Set(['HU LAB','MOSA','Tanimoto','cLogP','TPSA','SHA-256','SMILES','RDKit','GitHub','SMI','MOL','SDF','Agent','https://github.com/…','embeddings_round03.npz','EXP-024']);
 const missing=[];
 for(const file of (await readdir(new URL('../src/',import.meta.url))).filter(name=>name.endsWith('.jsx'))){
  const tree=parse(await readFile(new URL('../src/'+file,import.meta.url),'utf8'),{sourceType:'module',plugins:['jsx']});
  function visit(node){
   if(!node||typeof node!=='object')return;
   if(node.type==='CallExpression'&&node.callee.type==='Identifier'&&node.callee.name==='t'&&node.arguments[0]?.type==='StringLiteral'){
    const value=node.arguments[0].value;
    if(/[A-Za-z]{3}/.test(value)&&!identifiers.has(value.trim())&&translate(value,'zh')===value)missing.push(`${file}:${node.loc.start.line} ${value}`);
   }
   for(const [key,value]of Object.entries(node)){
    if(['loc','extra','start','end'].includes(key))continue;
    if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')visit(value);
   }
  }
  visit(tree);
 }
 assert.deepEqual(missing,[]);
});

test('dynamic result summaries localize without changing IDs, numbers or source content',()=>{
 assert.equal(translate('3 / 4 molecules calculated','zh'),'已计算 3 / 4 个分子');
 assert.equal(translate('2 / 4 molecules match','zh'),'2 / 4 个分子匹配');
 assert.equal(translate('2 unique of 4','zh'),'4 个分子中有 2 个唯一结构');
 assert.equal(translate('Failed: MOSA run stopped.','zh'),'失败：MOSA 运行已停止。');
 assert.equal(translate('Valid structure','zh'),'结构有效');
 assert.equal(translate({en:'English label',zh:'中文标签'},'en'),'English label');
 assert.equal(translate({en:'English label',zh:'中文标签'},'zh'),'中文标签');
 const element={type:'span',props:{children:'User content'}};
 assert.equal(translate(element,'zh'),element);
 for(const value of ['weights/extended_39500','preset_id','Saved conversation text','用户写下的内容'])assert.equal(translate(value,'en'),value);
});

test('all application names, categories and descriptions have Chinese and English presentations',()=>{
 for(const app of applications)for(const field of ['name','category','description']){
  assert.equal(translate(app[field],'en'),app[field]);
  assert.notEqual(translate(app[field],'zh'),app[field],`${app.id}.${field}`);
 }
});

test('workflow canvas keyboard help and movement announcements follow the selected language',()=>{
 const en=flowAriaLabels(value=>translate(value,'en'));
 const zh=flowAriaLabels(value=>translate(value,'zh'));
 for(const [key,value]of Object.entries(en))if(typeof value==='string')assert.notEqual(zh[key],value,key);
 const position={direction:'left',x:100,y:250};
 assert.match(en['node.a11yDescription.ariaLiveMessage'](position),/Moved selected node left/);
 assert.match(zh['node.a11yDescription.ariaLiveMessage'](position),/向左.*x 100, y 250/);
});

test('English and Chinese MOSA agents import with the same executable tools and chosen adapter',async()=>{
 for(const language of ['en','zh']){
  const source=await readFile(new URL(`../examples/agents/mosa.${language}.agent.json`,import.meta.url),'utf8');
  const agent=parseAgent(source,'mosa-'+language);
  assert.deepEqual(agent.tools,['model:mosa','app:validation']);
  assert.equal(agent.model,'gpt-6.1-sol');
  assert.match(agent.instructions,/weights\/extended_39500/);
  assert.deepEqual(serialiseAgent(agent).tools.map(tool=>tool.id),['mosa','validation']);
  if(language==='en'){
   assert.doesNotMatch(agent.name+agent.description+agent.instructions,/\p{Script=Han}/u);
   assert.match(agent.instructions,/Always respond in English/);
  }else assert.match(agent.instructions,/始终使用中文回复/);
 }
});
