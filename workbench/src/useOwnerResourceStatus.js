import {useEffect, useState} from 'react';
import {readOwnerResourceStatus} from './ownerResourceStatus.js';

export const ownerMode = import.meta.env.VITE_HULAB_OWNER === 'true';

// One read per mounted page; refresh on focus. No native bridge calls or writes.
export function useOwnerResourceStatus(enabled = true) {
  const [snapshot, setSnapshot] = useState({phase:'loading'});
  useEffect(() => {
    if (!ownerMode || !enabled) return;
    let active = true;
    let controller;
    async function refresh() {
      controller?.abort();
      const request = new AbortController();
      controller = request;
      setSnapshot({phase:'loading'});
      try {
        const entries = await readOwnerResourceStatus(globalThis.fetch, request.signal);
        if (active && controller === request) setSnapshot({phase:'ready', entries});
      } catch {
        if (active && controller === request) setSnapshot({phase:'unavailable'});
      }
    }
    void refresh();
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      controller?.abort();
      window.removeEventListener('focus', refresh);
    };
  }, [enabled]);
  return snapshot;
}
