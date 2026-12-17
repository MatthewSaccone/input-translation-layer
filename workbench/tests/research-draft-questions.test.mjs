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
  const macEn=researchDraftQuestions('en','MAC-AMP Agent');
  const macZh=researchDraftQuestions('zh','MAC-AMP Agent');
  assert.equal(macEn.length,3);assert.equal(macZh.length,3);
  assert.ok(macEn.every(q=>/e\.\s*coli|escherichia coli/i.test(q)));
  assert.ok(macZh.every(q=>/大肠杆菌|e\.\s*coli|escherichia coli/i.test(q)));
  const rlEn=researchDraftQuestions('en','RL-Diffusion Agent');
  assert.equal(rlEn.length,3);
  assert.ok(rlEn.every(q=>/molecules/i.test(q)));
});

test('account suggestions populate the composer, never submit a turn',async()=>{
  const source=await readFile(new URL('../src/AgentChat.jsx',import.meta.url),'utf8');
  const line=source.split('\n').find(x=>x.includes('researchDraftQuestions(language, agent.name).map'));
  assert.ok(line,'Expected AgentChat.jsx to pass agent.name to researchDraftQuestions');
  assert.ok(line.includes('ownerMode&&canEditDraft&&!direct'));
  assert.ok(line.includes('setDraft(question)'));
  assert.ok(!line.includes('send('));
  // Sending is allowed only when the server reports a verified runtime and a saved draft agent.
  assert.ok(source.includes('const canSend=ownerMode?canResearch&&'));
  assert.ok(source.includes('const canResearch=researchAvailable&&Boolean(chat?.isDraft)&&!researchActive'));
  assert.ok(source.includes("chats.status?.chatAvailable===true"));
  assert.ok(source.includes('if(!ownerMode||canSend)send(draft)'));
  // Owner-mode sends go through the authenticated turn route, never a browser-side provider call.
  assert.ok(source.includes('await chats.sendTurn(chat,value,language)'));
});
