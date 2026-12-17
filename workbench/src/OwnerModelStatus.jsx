import React, {useCallback, useEffect, useRef, useState} from 'react';
import {useLocale} from './i18n';
import {OwnerRunInventory} from './OwnerRunInventory.jsx';
import {MacAmpConnection} from './MacAmpConnection.js';
import {RlDiffusionConnection} from './RlDiffusionConnection.jsx';
import {RLDiffusionPanel} from './RLDiffusionResult';
import {OWNER_STATUS_EVENT} from './ownerMacAmp.js';
import {readOwnerStatus} from './ownerTurns.js';
import {describeRlDiffusionStatus, normalizeOwnerRlDiffusionRun, readNativeRun, readNativeRuns} from './ownerRuns.js';
import {ownerResourceId, readModelPreference, saveModelPreference} from './ownerModelPreferences.js';

function OwnerVerifiedRlRuns() {
  const {language} = useLocale();
  const L = (cn, en) => (language === 'zh' ? cn : en);
  const [runs, setRuns] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [openId, setOpenId] = useState('');
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const list = await readNativeRuns('rl_diffusion');
      setRuns(list);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  async function inspectRun(runId) {
    if (openId === runId) {
      setOpenId('');
      setDetail(null);
      return;
    }
    setOpenId(runId);
    setDetail(null);
    setDetailLoading(true);
    try {
      const rec = await readNativeRun(runId);
      setDetail(normalizeOwnerRlDiffusionRun(rec));
    } catch {
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  }

  return (
    <section aria-label={L('已验证的 RL-Diffusion 运行记录', 'Verified RL-Diffusion runs')}>
      <h3>{L('已验证的 RL-Diffusion 运行记录', 'Verified RL-Diffusion runs')}</h3>
      <p className="muted">
        {L('仅展示通过输出校验的真实运行，可展开查看 2D/3D 分子结构并导出 SMILES/SDF。',
           'Shows verified runs from this workbench. Expand any completed run to inspect 2D/3D structures and export SMILES or SDF.')}
      </p>
      <button type="button" className="market-pill" disabled={loading} onClick={() => void refresh()}>
        {loading ? L('正在刷新…', 'Refreshing…') : L('刷新运行记录', 'Refresh runs')}
      </button>
      {error && <p role="alert">{L('无法读取运行记录。', 'Could not load verified runs.')}</p>}
      {!loading && !error && Array.isArray(runs) && runs.length === 0 && (
        <p className="muted">{L('还没有 RL-Diffusion 运行记录。在 Agent Chat 中使用 RL-Diffusion Agent 运行一次即可显示。',
          'No RL-Diffusion runs recorded yet. Run one from Agent Chat with the RL-Diffusion Agent.')}</p>
      )}
      {Array.isArray(runs) && runs.length > 0 && (
        <ul style={{listStyle: 'none', padding: 0, display: 'grid', gap: 10, marginTop: 12}}>
          {runs.map(run => {
            const verified = run.state === 'COMPLETE_VERIFIED';
            const expanded = openId === run.run_id;
            return (
              <li key={run.run_id} style={{borderTop: '1px solid currentColor', paddingTop: 10}}>
                <div style={{display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8}}>
                  <div>
                    <strong>{run.cluster_job ? `Slurm ${run.cluster_job}` : String(run.run_id).slice(0, 8)}</strong>
                    {' · '}
                    <span>{run.state}</span>
                    {verified && run.num_generated != null && (
                      <span> · {run.num_valid ?? 0}/{run.num_generated} {L('有效', 'valid')}</span>
                    )}
                    <p className="muted" style={{margin: '4px 0 0'}}>
                      {run.execution === 'compute_canada' ? 'Compute Canada (Nibi)' : L('本地 GPU', 'Local GPU')}
                      {run.gpu ? ` · ${run.gpu}` : ''}
                      {run.created_at ? ` · ${new Date(run.created_at).toLocaleString(language === 'zh' ? 'zh-CN' : 'en')}` : ''}
                    </p>
                  </div>
                  {verified && (
                    <button type="button" className="market-pill" onClick={() => void inspectRun(run.run_id)}>
                      {expanded ? L('收起结构', 'Hide structures') : L('查看结构', 'Inspect structures')}
                    </button>
                  )}
                </div>
                {expanded && (
                  <div style={{marginTop: 12}}>
                    {detailLoading && <p role="status">{L('正在加载分子结构…', 'Loading structures…')}</p>}
                    {!detailLoading && detail && <RLDiffusionPanel result={detail} />}
                    {!detailLoading && !detail && (
                      <p role="status">{L('此次运行没有可展示的有效分子结构。', 'No valid molecular structures are available for this run.')}</p>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

// Mounted by model ID, so an old request can never update another model page.
export function OwnerModelStatus({modelId}) {
  const {language} = useLocale();
  const L = (cn, en) => (language === 'zh' ? cn : en);
  const [state, setState] = useState({phase: 'loading'});
  const [ownerStatus, setOwnerStatus] = useState(null);
  const request = useRef(null);
  const supported = Boolean(ownerResourceId(modelId));

  async function update(saved) {
    if (!supported || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setState({phase: 'loading'});
    try {
      const preference = saved === undefined
        ? await readModelPreference(modelId, globalThis.fetch, controller.signal)
        : await saveModelPreference(modelId, saved, globalThis.fetch, controller.signal);
      if (request.current === controller) setState({phase: 'ready', preference});
    } catch {
      if (request.current === controller) setState({phase: 'error'});
    } finally {
      if (request.current === controller) request.current = null;
    }
  }

  useEffect(() => {
    if (supported) void update();
    return () => { request.current?.abort(); request.current = null; };
  }, [modelId]);

  useEffect(() => {
    let active = true;
    const loadStatus = () => {
      readOwnerStatus().then(next => { if (active) setOwnerStatus(next); }).catch(() => { if (active) setOwnerStatus(null); });
    };
    loadStatus();
    window.addEventListener('focus', loadStatus);
    window.addEventListener(OWNER_STATUS_EVENT, loadStatus);
    return () => {
      active = false;
      window.removeEventListener('focus', loadStatus);
      window.removeEventListener(OWNER_STATUS_EVENT, loadStatus);
    };
  }, [modelId]);

  let runtimeHeadline = L('科研模型运行尚未连接。', 'Research model execution is not connected.');
  if (ownerStatus?.nativeExecution === true) {
    if (modelId === 'rl-diffusion') {
      runtimeHeadline = describeRlDiffusionStatus(ownerStatus, language).headline;
    } else if (modelId === 'mac-amp') {
      const mac = ownerStatus.algorithms?.mac_amp;
      runtimeHeadline = mac?.ready
        ? L('MAC-AMP 本地服务已连接并就绪。', 'MAC-AMP local service connected and ready.')
        : (mac?.reason || L('MAC-AMP 尚未连接。', 'MAC-AMP is not connected yet.'));
    }
  }

  return (
    <section className="integration-page" aria-label={L('本地状态', 'Local status')}>
      <h3>{L('运行与本地状态', 'Runtime & local status')}</h3>
      <p role="status">{runtimeHeadline}</p>
      <p>{L('目录存在不代表安装完成、兼容性或运行就绪。收藏只保存资源偏好。', 'Directory presence does not establish installation, compatibility or runtime readiness. Saving stores a resource preference only.')}</p>
      {!supported ? <p>{L('此模型仅提供目录资料。', 'This model is available as a catalog reference only.')}</p> : <>
        {state.phase === 'loading' && <p role="status">{L('正在读取本地状态…', 'Reading local status…')}</p>}
        {state.phase === 'error' && <p role="alert">{L('无法确认本地状态。请重新登录或刷新。', 'Local status could not be confirmed. Sign in again or refresh.')}</p>}
        {state.phase === 'ready' && <>
          <p>{state.preference.directoryPresent ? L('检测到本地目录', 'Local directory detected') : L('未检测到已知目录', 'Known directory not detected')}</p>
          <p>{state.preference.saved ? L('已收藏', 'Saved resource') : L('未收藏', 'Resource not saved')}</p>
          <button type="button" className="market-pill" onClick={() => void update(!state.preference.saved)}>{state.preference.saved ? L('取消收藏', 'Remove saved resource') : L('收藏资源', 'Save resource')}</button>{' '}
        </>}
        <button type="button" className="market-pill" disabled={state.phase === 'loading'} onClick={() => void update()}>{L('刷新', 'Refresh')}</button>
      </>}
      {modelId === 'rl-diffusion' && <>
        <RlDiffusionConnection />
        <OwnerVerifiedRlRuns />
        <OwnerRunInventory />
      </>}
      {modelId === 'mac-amp' && <MacAmpConnection />}
    </section>
  );
}
