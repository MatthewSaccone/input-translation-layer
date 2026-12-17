import {useEffect, useState} from 'react';
import {readOwnerResourceStatus} from './ownerResourceStatus.js';
import {readOwnerStatus} from './ownerTurns.js';
import {OWNER_STATUS_EVENT} from './ownerMacAmp.js';

export const ownerMode = import.meta.env.VITE_HULAB_OWNER === 'true';

// One read per mounted page; refresh on focus and runtime status changes. No native bridge calls or writes.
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
      setSnapshot(prev => prev.phase === 'ready' ? prev : {phase:'loading'});
      try {
        const [entries, runtimeStatus] = await Promise.all([
          readOwnerResourceStatus(globalThis.fetch, request.signal),
          readOwnerStatus(globalThis.fetch, request.signal).catch(() => null),
        ]);
        if (active && controller === request) setSnapshot({phase:'ready', entries, runtimeStatus});
      } catch {
        if (active && controller === request) setSnapshot({phase:'unavailable'});
      }
    }
    void refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener(OWNER_STATUS_EVENT, refresh);
    return () => {
      active = false;
      controller?.abort();
      window.removeEventListener('focus', refresh);
      window.removeEventListener(OWNER_STATUS_EVENT, refresh);
    };
  }, [enabled]);
  return snapshot;
}
