import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {researchDraftQuestions} from '../src/researchDraftQuestions.js';

test('research questions are static bilingual drafts',()=>{
  const en=researchDraftQuestions('en'),zh=researchDraftQuestions('zh');
  assert.equal(en.length,3);assert.equal(zh.length,3);
  assert.ok(en.every(q=>typeof q==='string'&&q.endsWith('?')));
  assert.ok(zh.every(q=>/[\u4e00-\u9fff]/u.test(q)&&q.endsWith('？')));
  assert.ok(en.every(q=>!q.startsWith('/help')));
});

test('account suggestions populate the composer, never submit a turn',async()=>{
  const source=await readFile(new URL('../src/AgentChat.jsx',import.meta.url),'utf8');
  const line=source.split('\n').find(x=>x.includes('researchDraftQuestions(language).map'));
  assert.ok(line.includes('ownerMode&&canEditDraft&&!direct'));
  assert.ok(line.includes('setDraft(question)'));
  assert.ok(!line.includes('send('));
  assert.ok(source.includes('const canSend=!ownerMode&&'));
  assert.ok(source.includes('if(!ownerMode)send(draft)'));
});
