// Agent Chat conversations stay in this browser's localStorage.
// A conversation keeps the exact Messages API history (assistant content is
// appended unchanged, never edited) plus what each tool call showed on screen.
import {useEffect,useState} from 'react';

const KEY = 'hu-agent-chats';
const EVENT = 'hu-agent-chats-change';
// Direct chats use their own history identity without creating a saved Agent.
export const DIRECT_CHAT_ID = 'direct';
export function directChatAgent(model, localMosa = false) {
  return {id: DIRECT_CHAT_ID, name: 'HU LAB', description: '', model, instructions: '', tools: localMosa ? ['model:mosa'] : []};
}

// Only the transcript changes order. API history keeps each call beside its tool result.
export function chatDisplayMessages(messages, tools) {
  const rows = [];
  let turnStart = 0;
  for (const [index, {role, content, uploads}] of messages.entries()) {
    if (role === 'user') {
      if (typeof content === 'string') {
        rows.push({index, role, content, ...(uploads?.length?{uploads}:{})});
        turnStart = rows.length;
      }
      continue;
    }
    const blocks = typeof content === 'string' ? [{type: 'text', text: content}] :
      (content || []).filter(b => ['text', 'tool_use', 'mcp_tool_use', 'mcp_tool_result'].includes(b.type));
    const isAnswer = blocks.some(b => b.type === 'text' && b.text.trim()) &&
      !blocks.some(b => b.type === 'tool_use' || b.type === 'mcp_tool_use');
    if (isAnswer) {
      const results = [];
      for (let i = turnStart; i < rows.length; i++) {
        rows[i].content = rows[i].content.filter(block => {
          const view = block.type === 'tool_use' && tools?.[block.id];
          if (view?.kind !== 'result' || view.status !== 'done') return true;
          results.push(block);
          return false;
        });
      }
      blocks.push(...results);
    }
    rows.push({index, role, content: blocks});
    if (isAnswer) turnStart = rows.length;
  }
  return rows.filter(row => row.role === 'user' || row.content.some(b => b.type !== 'mcp_tool_result'));
}

let memoryChats;
let storageError = false;

export function readChats(storage = globalThis.localStorage) {
  try {
    const list = JSON.parse(storage?.getItem(KEY) || '[]');
    return Array.isArray(list) ? list.filter(c => c && typeof c.id === 'string' && Array.isArray(c.messages)) : [];
  } catch { return []; }
}
export function persistChats(list, storage = globalThis.localStorage) {
  try {
    if (!storage) return false;
    storage.setItem(KEY, JSON.stringify(list));
    return true;
  } catch { return false; }
}
function writeChats(list) {
  memoryChats = list;
  storageError = !persistChats(list);
  globalThis.dispatchEvent?.(new CustomEvent(EVENT, {detail: {list, storageError}}));
  return !storageError;
}

export function blankChat(id, agentId, now = Date.now()) {
  return {id, agentId, title: '', messages: [], tools: {}, createdAt: now, updatedAt: now};
}
const FILLER = /^(?:(?:hi|hello|hey|please|can you|could you|would you|help me(?: to)?|i want(?: you)? to|i would like to|i'd like to)\b[\s,!.:]*)+/i;
function topicTitle(text) {
  const words = text.replace(/\s+/g, ' ').trim();
  let title = words.replace(FILLER, '').replace(/^[ ,.!?:]+|[ ,.!?:]+$/g, '') || words;
  if (title.length > 48) title = title.slice(0, 49).replace(/ [^ ]*$/, '').slice(0, 48).replace(/[ ,.;:]+$/, '') + '…';
  return title.charAt(0).toUpperCase() + title.slice(1);
}
export function chatTitle(chat) {
  if (chat.title) return chat.title;
  const first = chat.messages.find(m => m.role === 'user' && typeof m.content === 'string');
  return first ? topicTitle(first.content||first.uploads?.[0]?.name||'') : '';
}

export function useChats() {
  const [list, setList] = useState(() => memoryChats ?? (memoryChats = readChats()));
  const [saveFailed, setSaveFailed] = useState(storageError);
  useEffect(() => {
    const onChange = e => { setList(e.detail.list); setSaveFailed(e.detail.storageError); };
    const onStorage = e => { if (e.key === KEY && !storageError) { memoryChats = readChats(); setList(memoryChats); } };
    window.addEventListener(EVENT, onChange);
    window.addEventListener('storage', onStorage);
    return () => { window.removeEventListener(EVENT, onChange); window.removeEventListener('storage', onStorage); };
  }, []);
  const commit = next => { setList(next); return writeChats(next); };
  return {
    list, saveFailed,
    get: id => list.find(c => c.id === id),
    save: chat => { const rest = (memoryChats ?? readChats()).filter(c => c.id !== chat.id); commit([{...chat, updatedAt: Date.now()}, ...rest]); },
    remove: id => commit((memoryChats ?? readChats()).filter(c => c.id !== id)),
  };
}
