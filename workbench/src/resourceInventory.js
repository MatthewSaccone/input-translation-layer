import {useEffect, useState} from 'react';

const KEY = 'hu-acquired-resources';
const CHANGE = 'hu-acquired-resources-change';
const FILE_KINDS = new Set(['model', 'dataset', 'workflow', 'agent']);
const RESOURCE_KINDS = new Set([...FILE_KINDS, 'app']);

export const resourceKey = ({kind, id}) => kind + ':' + id;

export function attachPackages(catalog, packages) {
  const files = new Map(packages.filter(item => FILE_KINDS.has(item.kind) && item.files?.length).map(item => [resourceKey(item), item]));
  const catalogKeys = new Set(catalog.map(resourceKey));
  const resources = catalog.map(item => {
    const exact = files.get(resourceKey(item));
    const alias = item.kind === 'model' && !exact && [...files.values()].find(file =>
      file.kind === 'model' && file.id !== 'mosa-release' && file.model === item.id && !catalogKeys.has(resourceKey(file)));
    const fileItem = exact || alias;
    if (!fileItem) return item;
    files.delete(resourceKey(fileItem));
    return {...item, fileItem};
  });
  return resources;
}

export function splitResources(catalog, acquired) {
  // Older versions could save a model's catalog entry without downloading files.
  const installed = acquired.filter(entry => entry.kind !== 'model' || entry.downloaded);
  const byKey = new Map(catalog.map(item => [resourceKey(item), item]));
  const owned = new Set(installed.map(resourceKey));
  return {
    store: catalog.filter(item => !owned.has(resourceKey(item))),
    library: installed.map(entry => ({...byKey.get(resourceKey(entry)), ...entry})),
  };
}

export function readAcquired(storage = globalThis.localStorage) {
  try {
    const list = JSON.parse(storage?.getItem(KEY) || '[]');
    return Array.isArray(list) ? list.filter(item => item && RESOURCE_KINDS.has(item.kind) && typeof item.id === 'string') : [];
  } catch { return []; }
}

function writeAcquired(list) {
  localStorage.setItem(KEY, JSON.stringify(list));
  window.dispatchEvent(new CustomEvent(CHANGE, {detail:list}));
}

export function useAcquiredResources() {
  const [list, setList] = useState(() => readAcquired());
  useEffect(() => {
    const change = event => setList(event.detail);
    const storage = event => { if (event.key === KEY || event.key === null) setList(readAcquired()); };
    window.addEventListener(CHANGE, change);
    window.addEventListener('storage', storage);
    return () => {
      window.removeEventListener(CHANGE, change);
      window.removeEventListener('storage', storage);
    };
  }, []);
  return {
    list,
    add: entry => {
      const current = readAcquired();
      if (!current.some(item => resourceKey(item) === resourceKey(entry))) writeAcquired([entry, ...current]);
    },
    remove: entry => writeAcquired(readAcquired().filter(item => resourceKey(item) !== resourceKey(entry))),
  };
}
