// Run history for the workbench: every run the viewer starts from a tool or a
// workflow, kept in this browser's localStorage. Automatic example runs when a
// page opens are not recorded, so the counts only reflect the viewer's own runs.
import {useEffect,useState} from 'react';

const KEY = 'hu-run-history';
const EVENT = 'hu-run-change';
export const MAX_RUNS = 60;
// A run still marked "running" after this long was cut off (tab closed, reload).
export const STALE_MS = 15 * 60 * 1000;

export function readRuns(storage = globalThis.localStorage) {
  try {
    const list = JSON.parse(storage?.getItem(KEY) || '[]');
    return Array.isArray(list) ? list.filter(r => r && typeof r.id === 'string' && typeof r.startedAt === 'number') : [];
  } catch { return []; }
}
function writeRuns(list) {
  try { globalThis.localStorage?.setItem(KEY, JSON.stringify(list)); } catch { /* still updates this visit */ }
  globalThis.dispatchEvent?.(new CustomEvent(EVENT, {detail: list}));
}

// Pure helpers, tested without a browser.
export const addRun = (list, run) => [run, ...list.filter(r => r.id !== run.id)].slice(0, MAX_RUNS);
export const patchRun = (list, id, patch) => list.map(r => r.id === id ? {...r, ...patch} : r);
export const markStale = (list, now = Date.now()) => list.map(r => r.status === 'running' && now - r.startedAt > STALE_MS ? {...r, status: 'interrupted'} : r);

export function summarise(list, now = Date.now()) {
  const day = new Date(now); day.setHours(0, 0, 0, 0);
  const today = list.filter(r => r.startedAt >= day.getTime());
  return {
    running: list.filter(r => r.status === 'running').length,
    today: today.length,
    done: today.filter(r => r.status === 'done').length,
    failed: today.filter(r => r.status === 'failed' || r.status === 'interrupted').length,
  };
}

let counter = 0;
// Starts a run record and returns a function that finishes it.
// kind: 'tool' | 'workflow'; ref: tool id or my-workflow id; route: where "Open" goes.
export function startRun({kind, ref, name, route, inCount}) {
  const id = `run-${Date.now().toString(36)}-${(counter++).toString(36)}`;
  const startedAt = Date.now();
  writeRuns(addRun(readRuns(), {id, kind, ref, name, route, status: 'running', startedAt, inCount: inCount ?? null}));
  return (outcome = {}) => {
    const {error, ...rest} = outcome;
    writeRuns(patchRun(readRuns(), id, {status: error ? 'failed' : 'done', endedAt: Date.now(), ...(error ? {error: String(error)} : {}), ...rest}));
  };
}

export function clearRuns() { writeRuns([]); }

export function useRuns() {
  const [list, setList] = useState(() => markStale(readRuns()));
  useEffect(() => {
    const onChange = e => setList(markStale(e.detail || []));
    const onStorage = e => { if (e.key === KEY) setList(markStale(readRuns())); };
    window.addEventListener(EVENT, onChange);
    window.addEventListener('storage', onStorage);
    return () => { window.removeEventListener(EVENT, onChange); window.removeEventListener('storage', onStorage); };
  }, []);
  return list;
}
