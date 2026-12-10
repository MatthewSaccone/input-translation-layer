import {useEffect, useState} from 'react';
import {DOWNLOAD_BASE, downloadsConfigured, parseManifest} from './downloads';
import {clusterRequest, desktopPreview} from './ComputeCanadaPanel';

const empty = status => ({status, items: []});

async function readManifest() {
  if (desktopPreview) {
    try {
      const result = await clusterRequest({action: 'repositoryManifest'});
      if (result.status === 'sign-in-required') return empty(result.status);
      return {status: 'ready', items: parseManifest(result.manifest)};
    } catch (error) {
      if (error.status === 401) return empty('preview-unpaired');
      if (error.status === 503) return empty('desktop-unavailable');
      throw error;
    }
  }

  const response = await fetch(`${DOWNLOAD_BASE}/manifest.json`, {cache: 'no-cache'});
  if (response.status === 401) return empty('sign-in-required');
  if (!response.ok) throw new Error('The download server did not return manifest.json.');
  return {status: 'ready', items: parseManifest(await response.json())};
}

export function useManifest() {
  const [state, setState] = useState(() => empty(downloadsConfigured ? 'loading' : 'unconfigured'));
  useEffect(() => {
    if (!downloadsConfigured) return;
    let version = 0;
    async function refresh(event) {
      const current = ++version;
      if (event?.type === 'hulab-repository-change') {
        setState(previous => previous.status === 'error' ? empty('loading') : previous);
      }
      try {
        const result = await readManifest();
        if (current === version) setState(result);
      } catch (error) {
        if (current === version) {
          setState({...empty('error'), error: error instanceof TypeError ? 'The download server could not be reached.' : error.message});
        }
      }
    }
    refresh();
    window.addEventListener('hulab-repository-change', refresh);
    if (desktopPreview) window.addEventListener('focus', refresh);
    return () => {
      version++;
      window.removeEventListener('hulab-repository-change', refresh);
      if (desktopPreview) window.removeEventListener('focus', refresh);
    };
  }, []);
  return state;
}

export function retryManifest() {
  window.dispatchEvent(new Event('hulab-repository-change'));
}

export function manifestStatusMessage(status, zh) {
  switch (status) {
    case 'sign-in-required':
      if (desktopPreview) return zh ? '在 HU LAB 桌面版登录后，这里会显示实验室文件包。' : 'Sign in to HU LAB on the desktop to see lab file packages here.';
      return zh ? '登录 HU LAB 后即可查看实验室文件包。' : 'Sign in to HU LAB to see lab file packages.';
    case 'preview-unpaired':
      return zh ? '请使用配对链接打开本地预览，以读取桌面版的文件清单。' : 'Open the local preview using its pairing link to read the desktop file list.';
    case 'desktop-unavailable':
      return zh ? '打开 HU LAB 桌面版后，即可读取文件清单。' : 'Open the HU LAB desktop app to read the file list.';
    case 'error':
      return zh ? '暂时无法读取实验室文件包。' : 'Lab file packages are temporarily unavailable.';
    default:
      return '';
  }
}
