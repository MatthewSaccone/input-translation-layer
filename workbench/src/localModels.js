import {useEffect, useState} from 'react';

const initialModels = () => Array.isArray(window.__HULAB_LOCAL_MODELS__) ? window.__HULAB_LOCAL_MODELS__ : [];

export function useLocalModels() {
  const [models, setModels] = useState(initialModels);
  useEffect(() => {
    const bridge = window.webkit?.messageHandlers?.hulabResources;
    if (!bridge) return;
    let active = true;
    let generation = 0;
    const refresh = async () => {
      const request = ++generation;
      try {
        const ids = await bridge.postMessage({action:'localModels'});
        if (active && request === generation && Array.isArray(ids)) {
          setModels(ids.filter(id => typeof id === 'string'));
        }
      } catch {
        if (active && request === generation) setModels([]);
      }
    };
    const visible = () => { if (!document.hidden) refresh(); };
    refresh();
    window.addEventListener('hulab-local-resources-change', refresh);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', visible);
    return () => {
      active = false;
      window.removeEventListener('hulab-local-resources-change', refresh);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', visible);
    };
  }, []);
  return models;
}
