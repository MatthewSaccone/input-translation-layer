import {useEffect, useRef, useState} from 'react';
import {clusterRequest, desktopPreview} from './ComputeCanadaPanel';

const previewResources = {postMessage: resource => clusterRequest({action: 'resource', resource})};

export function useDownloadedResources({enabled = true, downloadDone = false, notify} = {}) {
  const bridge = window.webkit?.messageHandlers?.hulabResources || (desktopPreview ? previewResources : null);
  const [downloaded, setDownloaded] = useState([]);
  const [ready, setReady] = useState(!bridge);
  const onError = useRef(notify);
  useEffect(() => { onError.current = notify; }, [notify]);
  useEffect(() => {
    if (!bridge || !enabled) return;
    let active = true;
    let revision = 0;
    const refresh = async () => {
      const request = ++revision;
      try {
        const entries = await bridge.postMessage({action:'list'});
        if (active && request === revision) { setDownloaded(entries); setReady(true); }
      } catch (error) {
        if (active && request === revision) {
          setReady(true);
          if (!desktopPreview) onError.current?.(error.message || String(error));
        }
      }
    };
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('hulab-local-resources-change', refresh);
    return () => {
      active = false;
      window.removeEventListener('focus', refresh);
      window.removeEventListener('hulab-local-resources-change', refresh);
    };
  }, [bridge, enabled, downloadDone]);
  return {bridge, downloaded, setDownloaded, ready};
}
