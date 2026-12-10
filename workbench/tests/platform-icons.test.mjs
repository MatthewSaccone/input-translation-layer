import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PLATFORM_ICONS,PLATFORM_ICON_ASSETS,iconAssetPath} from '../src/platformIcons.js';

const root=new URL('../',import.meta.url);
test('all literal UI icon references resolve to generated artwork',async()=>{
 const sources=(await readdir(new URL('src/',root))).filter(f=>/\.(jsx|js)$/.test(f));
 const used=new Set();
 for(const source of sources){
  if(source==='platformIcons.js')continue;
  const text=await readFile(new URL('src/'+source,root),'utf8');
  for(const match of text.matchAll(/(?:<Icon(?:Button)?\s+name=|\bicon=)["']([A-Z]\w+)["']/g))used.add(match[1]);
  for(const match of text.matchAll(/\bicon:\s*["']([A-Z]\w+)["']/g))used.add(match[1]);
  assert.ok(!text.includes('@tabler/icons-react'),source+' still bypasses the generated icon system');
 }
 assert.ok(used.size>50,'inventory unexpectedly empty');
 for(const name of used)assert.ok(PLATFORM_ICONS[name],name+' is missing');
});

test('every generated icon has a complete transparent PNG at the published path',async()=>{
 for(const asset of PLATFORM_ICON_ASSETS){
  const png=await readFile(new URL('public/'+iconAssetPath(asset),root));
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a',asset);
  const width=png.readUInt32BE(16),height=png.readUInt32BE(20);
  assert.equal(Math.max(width,height),160,asset+' longest edge');
  assert.ok(Math.min(width,height)>=40,asset+' has an unusable aspect ratio');
  assert.equal(png[25],6,asset+' must retain RGBA transparency');
  assert.equal(png.subarray(-8,-4).toString(),'IEND',asset+' is incomplete');
 }
});
