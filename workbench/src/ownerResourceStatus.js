// Display-only adapter between the existing owner resource API and upstream catalog IDs.
// Do not infer installation, compatibility, or execution from directory presence.
const OWNER_IDS = new Map([['mac-amp','mac_amp'], ['rl-diffusion','rl_diffusion']]);

export async function readOwnerResourceStatus(fetcher = globalThis.fetch, signal) {
  const response = await fetcher('/api/hulab/owner-resources', {
    method:'GET', credentials:'same-origin', cache:'no-store', signal,
  });
  if (!response.ok) throw new Error('Resource inventory unavailable');
  const body = await response.json();
  if (!Array.isArray(body?.resources)) throw new Error('Invalid resource inventory');
  const result = new Map();
  for (const row of body.resources) {
    if (!row || ![...OWNER_IDS.values()].includes(row.id)) continue;
    if (result.has(row.id) || typeof row.directory_present !== 'boolean') {
      throw new Error('Invalid resource inventory entry');
    }
    result.set(row.id, row.directory_present);
  }
  return result;
}

export function ownerCatalogLabel(modelId, snapshot, language) {
  const zh = language === 'zh';
  const id = OWNER_IDS.get(modelId);
  if (!id) return zh ? '仅目录资料 · 运行未连接' : 'Catalog reference · Runtime not connected';
  if (snapshot.phase === 'loading') return zh ? '正在读取本地状态…' : 'Reading local status…';
  if (snapshot.phase !== 'ready' || !snapshot.entries?.has(id)) {
    return zh ? '本地状态未知 · 运行未连接' : 'Local status unknown · Runtime not connected';
  }
  return snapshot.entries.get(id)
    ? (zh ? '检测到本地目录 · 运行未连接' : 'Local directory detected · Runtime not connected')
    : (zh ? '未检测到已知目录 · 运行未连接' : 'Known directory not detected · Runtime not connected');
}
