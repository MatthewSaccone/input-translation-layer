// "My" models and applications: what the viewer has added from Explore.
// Kept in this browser's localStorage. Every component using the hook hears
// changes from the others, so a button on a card and the sidebar page agree.
import {useEffect,useState} from 'react';

const KEYS = {models: 'hu-my-models', apps: 'hu-my-apps', datasets: 'hu-my-datasets'};
const EVENT = 'hu-my-change';

export function readMine(kind, storage = globalThis.localStorage) {
  try {
    const list = JSON.parse(storage?.getItem(KEYS[kind]) || '[]');
    return Array.isArray(list) ? list.filter(x => x && typeof x.id === 'string') : [];
  } catch { return []; }
}
function writeMine(kind, list) {
  try { globalThis.localStorage?.setItem(KEYS[kind], JSON.stringify(list)); } catch { /* still updates this visit */ }
  globalThis.dispatchEvent?.(new CustomEvent(EVENT, {detail: {kind, list}}));
}

// Pure helpers, tested without a browser.
export const addItem = (list, id, now = Date.now()) => list.some(x => x.id === id) ? list : [{id, addedAt: now}, ...list];
export const removeItem = (list, id) => list.filter(x => x.id !== id);

export function useMine(kind) {
  const [list, setList] = useState(() => readMine(kind));
  useEffect(() => {
    const onChange = e => { if (e.detail?.kind === kind) setList(e.detail.list); };
    const onStorage = e => { if (e.key === KEYS[kind]) setList(readMine(kind)); };
    window.addEventListener(EVENT, onChange);
    window.addEventListener('storage', onStorage);
    return () => { window.removeEventListener(EVENT, onChange); window.removeEventListener('storage', onStorage); };
  }, [kind]);
  return {
    list,
    has: id => list.some(x => x.id === id),
    add: id => { const next = addItem(readMine(kind), id); setList(next); writeMine(kind, next); },
    remove: id => { const next = removeItem(readMine(kind), id); setList(next); writeMine(kind, next); },
  };
}
