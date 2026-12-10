// Where uploaded datasets live. Phase 1 keeps them in this browser only
// (IndexedDB, because a compound table is far bigger than localStorage holds),
// so nothing a researcher uploads leaves the machine. A cloud copy through the
// repository service is a later phase; `storage` on every record says which it is.
//
// A dataset is split in two: a small `meta` record (what lists and pickers
// show) and its `content` (rows or raw text), loaded only when something opens it.
import {useEffect, useState} from 'react';
import {checkRows, defaultDatasetName, inspectFile} from './datasetImport.js';

export const DATASET_FORMAT = 'hu-lab.dataset';
export const DATASET_VERSION = 1;
export const DB_NAME = 'hulab-datasets';
export const EVENT = 'hu-datasets-change';

export const newDatasetId = (now = Date.now()) => `ds-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

/** Splits an inspection plus the person's choices into the two stored records. */
export function makeDataset({name, kind, fields = [], mapping = {structure: '', name: '', values: []},
  rows = [], text = '', source = {}, origin = 'upload', id, now = Date.now()}) {
  const check = rows.length ? checkRows(rows, mapping) : null;
  const meta = {
    format: DATASET_FORMAT, version: DATASET_VERSION,
    id: id || newDatasetId(now), name: String(name || 'Dataset').trim() || 'Dataset',
    kind, fields, mapping, origin, storage: 'local',
    rowCount: rows.length, columnCount: fields.length,
    byteSize: source.bytes ?? text.length,
    source: {filename: source.filename || '', bytes: source.bytes ?? text.length},
    check: check && {total: check.total, usable: check.usable, missing: check.missing.length,
      duplicateNames: check.duplicateNames.length, nonNumeric: Object.keys(check.nonNumeric).length, ok: check.ok},
    createdAt: now, updatedAt: now,
  };
  return {meta, content: {id: meta.id, rows, text}};
}

/** One line for a list card: "分子列表 · 128 行 · 本机". */
export function datasetLine(meta, zh) {
  const rows = meta.rowCount ? (zh ? `${meta.rowCount} 行` : `${meta.rowCount} rows`) : (zh ? '单个结构' : 'single structure');
  const place = meta.storage === 'local' ? (zh ? '本机' : 'On this device') : meta.storage === 'server' ? (zh ? '服务器' : 'Server') : (zh ? '云端' : 'Cloud');
  return `${rows} · ${place}`;
}

export const sortDatasets = list => [...list].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

// An in-memory backend, used by tests and as the fallback when IndexedDB is
// blocked (private windows, storage turned off).
export function memoryBackend() {
  const meta = new Map(), content = new Map();
  return {
    kind: 'memory',
    async list() { return [...meta.values()]; },
    async get(id) { return meta.has(id) ? {meta: meta.get(id), content: content.get(id) || {id, rows: [], text: ''}} : null; },
    async put(record) { meta.set(record.meta.id, record.meta); content.set(record.meta.id, record.content); },
    async remove(id) { meta.delete(id); content.delete(id); },
  };
}

function open(name = DB_NAME, factory = globalThis.indexedDB) {
  return new Promise((resolve, reject) => {
    if (!factory) { reject(new Error('IndexedDB is not available in this browser.')); return; }
    const request = factory.open(name, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', {keyPath: 'id'});
      if (!db.objectStoreNames.contains('content')) db.createObjectStore('content', {keyPath: 'id'});
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB could not be opened.'));
  });
}
const done = request => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

export function indexedDBBackend(name = DB_NAME, factory = globalThis.indexedDB) {
  const withDB = async (stores, mode, run) => {
    const db = await open(name, factory);
    try {
      const tx=db.transaction(stores,mode);
      const complete=new Promise((resolve,reject)=>{
        tx.oncomplete=resolve;
        tx.onabort=()=>reject(tx.error || new Error('Dataset transaction aborted.'));
      });
      const [result]=await Promise.all([run(tx),complete]);
      return result;
    } finally { db.close(); }
  };
  return {
    kind: 'indexeddb',
    list: () => withDB(['meta'], 'readonly', tx => done(tx.objectStore('meta').getAll())),
    get: id => withDB(['meta', 'content'], 'readonly', async tx => {
      const [meta,content]=await Promise.all(['meta','content'].map(store=>done(tx.objectStore(store).get(id))));
      return meta ? {meta, content: content || {id, rows: [], text: ''}} : null;
    }),
    put: record => withDB(['meta', 'content'], 'readwrite', async tx => {
      await Promise.all(['meta','content'].map(store=>done(tx.objectStore(store).put(record[store]))));
    }),
    remove: id => withDB(['meta', 'content'], 'readwrite', async tx => {
      await Promise.all(['meta','content'].map(store=>done(tx.objectStore(store).delete(id))));
    }),
  };
}

/** The store every page uses: a backend plus a change event, so lists agree. */
export function createDatasetStore(backend) {
  const announce = () => globalThis.dispatchEvent?.(new CustomEvent(EVENT));
  return {
    backend,
    list: () => backend.list().then(sortDatasets),
    load: id => backend.get(id),
    async save(record) { await backend.put(record); announce(); return record.meta; },
    async rename(id, name, now = Date.now()) {
      const found = await backend.get(id);
      if (!found) return null;
      const meta = {...found.meta, name: String(name).trim() || found.meta.name, updatedAt: now};
      await backend.put({meta, content: found.content});
      announce();
      return meta;
    },
    async remove(id) { await backend.remove(id); announce(); },
  };
}

let fallback = false;
export const datasetStore = createDatasetStore({
  kind: 'auto',
  async list() { return run(b => b.list(), []); },
  async get(id) { return run(b => b.get(id), null); },
  async put(record) { return run(b => b.put(record)); },
  async remove(id) { return run(b => b.remove(id)); },
});
const memory = memoryBackend();
async function run(fn, onFail) {
  if (fallback) return fn(memory);
  try { return await fn(indexedDBBackend()); } catch { fallback = true; return fn(memory); }
}
/** True once IndexedDB refused and datasets are only kept for this visit. */
export const datasetsAreTemporary = () => fallback;

/** The dataset list for a page, kept in step with every other page. */
export function useDatasets(store = datasetStore) {
  const [state, setState] = useState({status: 'loading', list: []});
  useEffect(() => {
    let live = true;
    const read = () => store.list().then(list => { if (live) setState({status: 'ready', list}); })
      .catch(() => { if (live) setState({status: 'error', list: []}); });
    read();
    globalThis.addEventListener?.(EVENT, read);
    return () => { live = false; globalThis.removeEventListener?.(EVENT, read); };
  }, [store]);
  return state;
}

/**
 * A file dropped in the chat composer becomes a dataset, so the agent can query
 * it instead of reading a wall of text. Returns the saved meta record.
 */
export async function datasetFromFile(file, store = datasetStore) {
  const text = await file.text();
  const found = inspectFile(text, file.name, file.size);
  const record = makeDataset({
    name: defaultDatasetName(file.name), kind: found.kind, fields: found.fields,
    mapping: found.mapping, rows: found.rows, text: found.text,
    source: {filename: file.name, bytes: file.size}, origin: 'chat',
  });
  await store.save(record);
  return record.meta;
}
