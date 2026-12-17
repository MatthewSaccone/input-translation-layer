// Authenticated read-only access to verified native runs (RL-Diffusion results & 3D SDFs)
// plus pure status-description helpers for owner mode.
const RUN_ID_RE = /^[0-9a-fA-F-]{8,64}$/;

export function validRunId(runId) {
  return typeof runId === 'string' && RUN_ID_RE.test(runId);
}

export async function readNativeRuns(algorithm = 'rl_diffusion', fetcher = globalThis.fetch, signal) {
  const query = algorithm ? `?algorithm=${encodeURIComponent(algorithm)}` : '';
  const response = await fetcher(`/api/hulab/native-runs${query}`, {
    method: 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
    signal,
  });
  if (!response.ok) throw new Error('Verified runs unavailable.');
  const data = await response.json();
  if (!Array.isArray(data?.runs)) throw new Error('Invalid verified runs response.');
  return data.runs;
}

export async function readNativeRun(runId, fetcher = globalThis.fetch, signal) {
  if (!validRunId(runId)) throw new Error('Invalid run identifier.');
  const response = await fetcher(`/api/hulab/native-runs/${encodeURIComponent(runId)}`, {
    method: 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
    signal,
  });
  if (!response.ok) throw new Error('Run details unavailable.');
  const data = await response.json();
  if (!data || typeof data !== 'object' || data.run_id !== runId) {
    throw new Error('Invalid run details response.');
  }
  return data;
}

export async function readNativeRunSDF(runId, fetcher = globalThis.fetch, signal) {
  if (!validRunId(runId)) throw new Error('Invalid run identifier.');
  const response = await fetcher(`/api/hulab/native-runs/${encodeURIComponent(runId)}/sdf`, {
    method: 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
    signal,
  });
  if (!response.ok) throw new Error('3D coordinates unavailable.');
  return response.text();
}

function finiteMetrics(obj) {
  const out = {};
  if (!obj || typeof obj !== 'object') return out;
  for (const [key, value] of Object.entries(obj)) {
    if (typeof value === 'number' && Number.isFinite(value)) out[key] = value;
  }
  return out;
}

/**
 * Convert a verified backend RL-Diffusion native run record into the normalized shape
 * expected by RLDiffusionSummary and RLDiffusionPanel.
 */
export function normalizeOwnerRlDiffusionRun(record) {
  if (!record || record.algorithm_id !== 'rl_diffusion' || record.state !== 'COMPLETE_VERIFIED') {
    return null;
  }
  const result = record.result && typeof record.result === 'object' ? record.result : null;
  if (!result || !Array.isArray(result.molecules)) return null;

  const molecules = [];
  result.molecules.forEach((row, position) => {
    if (!row || row.valid === false) return;
    const smiles = typeof row.smiles === 'string' ? row.smiles.trim() : '';
    if (!smiles) return;
    const rawIndex = Number.isInteger(row.index) ? row.index : position;
    molecules.push({
      index: rawIndex + 1,
      sampleIndex: rawIndex,
      label: '',
      smiles,
      plan: '',
      molblock: '',
      metrics: finiteMetrics(row.conditioning_targets),
      flags: Array.isArray(row.flags) ? row.flags.filter(f => typeof f === 'string') : [],
    });
  });
  if (!molecules.length) return null;

  const mapped = record.mapped_request && typeof record.mapped_request === 'object' ? record.mapped_request : {};
  const params = {};
  if (Number.isInteger(result.num_generated)) params.count = result.num_generated;
  else if (Number.isInteger(mapped.num_molecules)) params.count = mapped.num_molecules;
  if (Number.isInteger(mapped.batch_size)) params.batch_size = mapped.batch_size;
  if (Number.isInteger(result.seed)) params.seed = result.seed;
  else if (Number.isInteger(mapped.seed)) params.seed = mapped.seed;
  if (Number.isInteger(mapped.num_atoms)) params.num_atoms = mapped.num_atoms;

  const targets = finiteMetrics(
    result.condition_overrides && Object.keys(result.condition_overrides).length
      ? result.condition_overrides
      : mapped.conditions
  );
  const execution = record.execution || record.provenance?.execution || 'local';
  const source = execution === 'compute_canada' ? 'cluster' : 'local';
  const clusterJob = result.cluster_job || record.provenance?.cluster?.slurm_job || '';
  const displayRunId = clusterJob ? `Slurm ${clusterJob}` : String(record.run_id || '').slice(0, 8);

  return {
    model: 'rl-diffusion',
    modelName: 'RL-Diffusion',
    source,
    runId: displayRunId,
    params,
    targets,
    conditions: [],
    sourceMolecule: '',
    request: null,
    molecules,
    requested: Number(result.num_generated) || molecules.length,
    note: '',
    raw: {
      ownerRunId: record.run_id,
      hasSdf: record.has_sdf === true,
      clusterJob: clusterJob || null,
      gpu: result.gpu || record.provenance?.cluster?.gpu || null,
      device: result.device || null,
      rdkitValidityPercent: result.rdkit_validity_percent ?? null,
    },
  };
}

/**
 * Pure bilingual status description for RL-Diffusion in owner mode.
 */
export function describeRlDiffusionStatus(ownerStatus, language = 'en') {
  const zh = language === 'zh';
  const L = (cn, en) => (zh ? cn : en);
  if (!ownerStatus || ownerStatus.nativeExecution !== true) {
    return {
      ready: false,
      execution: 'none',
      needsClusterSetup: false,
      allocation: '',
      headline: L('原生研究运行时未连接', 'Native research runtime not connected'),
      detail: L('请使用启用研究运行时的本地工作台启动应用。', 'Start the workbench with native research execution attached.'),
    };
  }
  const algo = ownerStatus.algorithms?.rl_diffusion || {};
  const cc = ownerStatus.computeCanada || {};
  const remote = cc.available === true || algo.execution === 'compute_canada';
  const allocation = cc.allocation || algo.allocation || '';

  if (remote) {
    const ready = cc.ready === true && algo.ready !== false;
    if (ready) {
      return {
        ready: true,
        execution: 'compute_canada',
        needsClusterSetup: false,
        allocation,
        headline: L('已就绪 · Compute Canada (Nibi)', 'Ready · Compute Canada (Nibi)'),
        detail: allocation
          ? L(`已连接 Nibi 并完成部署验证（分配账户：${allocation}）。在 Agent Chat 中确认计划后提交到共享 H100 GPU 会话。`,
              `Connected to Nibi with a verified deployment (allocation: ${allocation}). Confirmed Agent Chat plans run on the shared H100 GPU session.`)
          : L('已连接 Nibi 并完成部署验证。在 Agent Chat 中确认计划后提交到共享 H100 GPU 会话。',
              'Connected to Nibi with a verified deployment. Confirmed Agent Chat plans run on the shared H100 GPU session.'),
      };
    }
    return {
      ready: false,
      execution: 'compute_canada',
      needsClusterSetup: true,
      allocation,
      headline: L('需要配置 Compute Canada (Nibi)', 'Compute Canada (Nibi) setup required'),
      detail: algo.reason || cc.reason || L('请在「设置 → Compute Canada」中连接账号、选择分配账户并部署 RL-Diffusion。',
        'Open Settings → Compute Canada to connect, choose an allocation, and deploy RL-Diffusion.'),
    };
  }

  if (algo.ready === true) {
    return {
      ready: true,
      execution: 'local',
      needsClusterSetup: false,
      allocation: '',
      headline: L('已就绪 · 本地 GPU', 'Ready · Local GPU'),
      detail: L('本地 RL-Diffusion 包和检查点已验证，可在 Agent Chat 中运行。',
        'Local RL-Diffusion package and checkpoint verified; ready to run from Agent Chat.'),
    };
  }
  return {
    ready: false,
    execution: 'local',
    needsClusterSetup: false,
    allocation: '',
    headline: L('RL-Diffusion 未就绪', 'RL-Diffusion not ready'),
    detail: algo.reason || L('未检测到完整的 RL-Diffusion 本地包或 CUDA 环境。',
      'RL-Diffusion package or CUDA runtime is not ready.'),
  };
}
