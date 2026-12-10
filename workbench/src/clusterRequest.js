import {previewHeaders} from './desktopPreview.js';

const nativeToken = globalThis.document?.querySelector('meta[name="hulab-cluster-token"]')?.content;
export const nativeCluster = Boolean(nativeToken && window.webkit?.messageHandlers?.hulabCluster);
async function request(body) {
  if (nativeCluster) return window.webkit.messageHandlers.hulabCluster.postMessage({...body, token:nativeToken});
  const response = await fetch('/api/local/compute-canada', {
    method: 'POST', headers: {'Content-Type': 'application/json', ...previewHeaders()}, body: JSON.stringify(body),
  });
  const payload = await response.json();
  if (!response.ok) {
    const error = new Error(payload.error);
    error.status = response.status;
    throw error;
  }
  return payload.data;
}

/** The same typed cluster actions for other pages (the resource page's Alliance deploy). */
export const clusterRequest = body => request(body);

