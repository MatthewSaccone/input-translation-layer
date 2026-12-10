export const desktopPreview = import.meta.env?.VITE_DESKTOP_PREVIEW === 'true';
let previewKey = '';
if (desktopPreview && import.meta.env?.VITE_LOCAL_REVIEW !== 'true') {
  const pairing = new URLSearchParams(location.hash.slice(1)).get('preview-key');
  try {
    if (pairing) localStorage.setItem('hulab-preview-key', pairing);
    previewKey = pairing ?? localStorage.getItem('hulab-preview-key') ?? '';
  } catch { previewKey = pairing ?? ''; }
  if (pairing) history.replaceState(null, '', location.pathname + location.search);
}

export const previewHeaders = () => desktopPreview ? {'X-HULab-Preview-Key': previewKey} : {};

const previewModelBridge = {
  pairedPreview: true,
  async postMessage(message) {
    const jobAction=['clusterLogin','clusterJobs','jobStatus','jobResult','fetchJob','openJobResult','cancelJob'].includes(message.action);
    if (!jobAction && (!['mosa', 'rl-diffusion', 'graphban'].includes(message.model) || !['modelCapabilities', 'runLocations', 'runModel', 'cancelModel', 'open', 'modelSetupStatus', 'prepareLocalModel', 'resultSDF'].includes(message.action))) {
      throw new Error('The local preview supports local research models on this Mac.');
    }
    const response = await fetch('/api/local/compute-canada', {
      method: 'POST', headers: {'Content-Type': 'application/json', ...previewHeaders()},
      body: JSON.stringify({action: jobAction ? 'previewJob' : message.model === 'mosa' ? 'localMosa' : 'localResearchModel', message}),
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || 'The HU LAB desktop app is unavailable.');
    return payload.data;
  },
};

export function chatModelBridge() {
  if (import.meta.env?.VITE_LOCAL_REVIEW === 'true') return undefined;
  return globalThis.window?.webkit?.messageHandlers?.hulabResources ?? (desktopPreview && previewKey ? previewModelBridge : undefined);
}
