import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initialTheme} from '../src/themePreference.js';

test('local preview components preserve Chinese text and explicit archive imports', async () => {
  const summary=await readFile(new URL('../src/LocalReviewSummary.jsx',import.meta.url),'utf8');
  const archive=await readFile(new URL('../src/ChatArchive.jsx',import.meta.url),'utf8');
  for(const source of [summary,archive]){
    assert.match(source,/\p{Script=Han}/u);
    assert.doesNotMatch(source,/\uFFFD|[\u0080-\u009F]|æœ¬åœ°/u);
  }
  assert.match(summary,/from ['"]\.\/ChatArchive\.jsx['"]/);
  assert.match(archive,/from ['"]\.\/chatArchive\.js['"]/);
});

test('theme preference defaults safely without a Vite server', () => {
  const saved=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  try{
    for (const [value,expected] of [[null,'light'],['dark','dark'],['light','light'],['invalid','light']]){
      Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>value}});
      assert.equal(initialTheme(),expected);
    }
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>{throw Error('blocked')}}});
    assert.equal(initialTheme(),'light');
  } finally {
    if(saved)Object.defineProperty(globalThis,'localStorage',saved);else delete globalThis.localStorage;
  }
});
