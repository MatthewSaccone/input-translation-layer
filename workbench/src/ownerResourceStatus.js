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

function runtimeSuffix(modelId, runtimeStatus, zh) {
  if (!runtimeStatus || runtimeStatus.nativeExecution !== true) {
    return zh ? '运行未连接' : 'Runtime not connected';
  }
  if (modelId === 'rl-diffusion') {
    const algo = runtimeStatus.algorithms?.rl_diffusion;
    const cc = runtimeStatus.computeCanada;
    if (cc?.available === true || algo?.execution === 'compute_canada') {
      const ready = cc?.ready === true && algo?.ready !== false;
      return ready
        ? (zh ? 'Compute Canada (Nibi) 已就绪' : 'Ready on Compute Canada (Nibi)')
        : (zh ? '需要配置 Compute Canada' : 'Compute Canada setup needed');
    }
    return algo?.ready === true
      ? (zh ? '本地运行时已就绪' : 'Local runtime ready')
      : (zh ? '本地运行时未就绪' : 'Local runtime not ready');
  }
  if (modelId === 'mac-amp') {
    return runtimeStatus.algorithms?.mac_amp?.ready === true
      ? (zh ? 'MAC-AMP 已连接' : 'MAC-AMP connected')
      : (zh ? 'MAC-AMP 未连接' : 'MAC-AMP not connected');
  }
  return zh ? '运行未连接' : 'Runtime not connected';
}

export function ownerCatalogLabel(modelId, snapshot, language, runtimeStatus = snapshot?.runtimeStatus) {
  const zh = language === 'zh';
  const id = OWNER_IDS.get(modelId);
  const suffix = runtimeSuffix(modelId, runtimeStatus, zh);
  if (!id) return zh ? `仅目录资料 · ${suffix}` : `Catalog reference · ${suffix}`;
  if (snapshot.phase === 'loading') return zh ? '正在读取本地状态…' : 'Reading local status…';
  if (snapshot.phase !== 'ready' || !snapshot.entries?.has(id)) {
    return zh ? `本地状态未知 · ${suffix}` : `Local status unknown · ${suffix}`;
  }
  return snapshot.entries.get(id)
    ? (zh ? `检测到本地目录 · ${suffix}` : `Local directory detected · ${suffix}`)
    : (zh ? `未检测到已知目录 · ${suffix}` : `Known directory not detected · ${suffix}`);
}
