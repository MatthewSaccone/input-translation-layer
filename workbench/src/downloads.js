// Reads the download server's manifest.json (built by scripts/build-manifest.mjs).
// Without VITE_DOWNLOAD_BASE the pages say the server is not configured rather
// than listing files that do not exist.
export const DOWNLOAD_BASE = (import.meta.env?.VITE_DOWNLOAD_BASE || '').replace(/\/$/, '');
export const downloadsConfigured = Boolean(DOWNLOAD_BASE) || import.meta.env?.VITE_TEST_REPOSITORY === 'true';

export function formatBytes(n) {
  if (!Number.isFinite(n) || n < 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0, v = n;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${i === 0 ? v : v.toFixed(v >= 100 ? 0 : 1)} ${units[i]}`;
}

export function fileUrl(path, base = DOWNLOAD_BASE) {
  return `${base}/${path.split('/').map(encodeURIComponent).join('/')}`;
}

// Accepts only the manifest format this platform writes.
export function parseManifest(data) {
  if (data?.format !== 'hu-lab.downloads' || data.version !== 1 || !Array.isArray(data.items)) throw new Error('The download server returned an unexpected manifest.');
  return data.items.filter(i => i && typeof i.id === 'string' && Array.isArray(i.files));
}

// Model files reach this computer only through the HU LAB desktop app (and its desktop
// preview). The website itself has no download-to-this-machine route for models.
export const localModelDownloads = import.meta.env?.VITE_DESKTOP_PREVIEW === 'true'
  || (typeof window !== 'undefined' && Boolean(window.webkit?.messageHandlers?.hulabDesktop));
