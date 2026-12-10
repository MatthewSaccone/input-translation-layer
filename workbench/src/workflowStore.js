// "My workflows": copies of library templates the viewer has added, with their
// own parameters and last-run summary. Kept in this browser's localStorage;
// nothing is sent to a server, and the page still works if storage is blocked.
import {useCallback,useState} from 'react';
import {TEMPLATES,instantiate} from '../science/js/workflowEngine.js';

const KEY = 'hu-workflows';

// Rebuilds a saved entry against its template so an older save picks up new
// default parameters, and drops entries whose template no longer matches.
export function restoreEntry(entry) {
  const template = TEMPLATES.find(t => t.id === entry?.templateId);
  if (!template || !Array.isArray(entry.steps) || entry.steps.length !== template.steps.length) return null;
  if (entry.steps.some((s, i) => s.kind !== template.steps[i].kind)) return null;
  const steps = instantiate(template).map((s, i) => ({...s, id: `${entry.id}-${i}`, params: {...s.params, ...entry.steps[i].params}}));
  return {id: String(entry.id), templateId: template.id, name: String(entry.name || template.name), steps, createdAt: entry.createdAt || Date.now(), updatedAt: entry.updatedAt || entry.createdAt || Date.now(), lastRun: entry.lastRun || null};
}

export function readStore(storage = globalThis.localStorage) {
  try { const list = JSON.parse(storage?.getItem(KEY) || '[]'); return Array.isArray(list) ? list.map(restoreEntry).filter(Boolean) : []; }
  catch { return []; }
}
function writeStore(list, storage = globalThis.localStorage) {
  try { storage?.setItem(KEY, JSON.stringify(list.map(e => ({...e, steps: e.steps.map(s => ({kind: s.kind, params: s.params}))})))); } catch { /* still usable for this visit */ }
}

const newId = () => `wf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
export function createEntry(template, existing = [], steps = null) {
  const id = newId();
  const taken = new Set(existing.map(e => e.name));
  let name = template.name, n = 2;
  while (taken.has(name)) name = `${template.name} ${n++}`;
  const base = steps || instantiate(template);
  return {id, templateId: template.id, name, steps: base.map((s, i) => ({...s, id: `${id}-${i}`})), createdAt: Date.now(), updatedAt: Date.now(), lastRun: null};
}

export function useMyWorkflows() {
  const [list, setList] = useState(() => readStore());
  const commit = useCallback(fn => setList(prev => { const next = fn(prev); writeStore(next); return next; }), []);
  return {
    list,
    add: (template, steps) => { const entry = createEntry(template, list, steps); commit(prev => [entry, ...prev]); return entry; },
    update: (id, patch) => commit(prev => prev.map(e => e.id === id ? {...e, ...patch, updatedAt: Date.now()} : e)),
    remove: id => commit(prev => prev.filter(e => e.id !== id)),
  };
}

// Names start as the template's English name (plus a number for copies) and
// are shown translated until the viewer renames the workflow.
export function displayName(entry, template, t) {
  return entry.name.startsWith(template.name) ? t(template.name) + entry.name.slice(template.name.length) : entry.name;
}
