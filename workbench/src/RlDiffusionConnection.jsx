import React, {useCallback, useEffect, useState} from 'react';
import {Button} from './Button';
import {useApp} from './App';
import {useLocale} from './i18n';
import {AGENT_TEMPLATES, activateAgentTemplate, newId, useAgents} from './agentStore';
import {clusterRequest, computeCanadaRoute} from './ComputeCanadaPanel';
import {OWNER_STATUS_EVENT} from './ownerMacAmp.js';
import {readOwnerStatus} from './ownerTurns.js';
import {describeRlDiffusionStatus} from './ownerRuns.js';

export function RlDiffusionConnection() {
  const {language, t} = useLocale();
  const {navigate, notify} = useApp();
  const agents = useAgents();
  const zh = language === 'zh';
  const L = (cn, en) => (zh ? cn : en);

  const [ownerStatus, setOwnerStatus] = useState(null);
  const [cluster, setCluster] = useState(null);
  const [busy, setBusy] = useState(false);
  const [startingChat, setStartingChat] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const next = await readOwnerStatus();
      setOwnerStatus(next);
      if (next.computeCanada?.available) {
        try {
          setCluster(await clusterRequest({action: 'state', language}));
        } catch {
          setCluster(null);
        }
      } else {
        setCluster(null);
      }
    } catch {
      setError(L('无法读取 RL-Diffusion 连接状态。请重新登录或重试。', 'Could not read RL-Diffusion status. Sign in again or retry.'));
    } finally {
      setBusy(false);
    }
  }, [language, zh]);

  useEffect(() => {
    void refresh();
    const onRefresh = () => { void refresh(); };
    window.addEventListener('focus', onRefresh);
    window.addEventListener(OWNER_STATUS_EVENT, onRefresh);
    return () => {
      window.removeEventListener('focus', onRefresh);
      window.removeEventListener(OWNER_STATUS_EVENT, onRefresh);
    };
  }, [refresh]);

  async function openRlChat() {
    if (startingChat) return;
    const template = AGENT_TEMPLATES.find(item => item.id === 'rl-diffusion-sampling');
    if (!template) return;
    setStartingChat(true);
    try {
      const agent = activateAgentTemplate(template, agents, t);
      const res = await fetch('/api/hulab/owner-chats/' + encodeURIComponent(newId('chat')) + '/agent', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({agent_id: agent.id, agent_name: agent.name, revision: 0}),
      });
      if (res.ok) {
        const updated = await res.json();
        if (updated?.id) {
          navigate('agent-chat/' + encodeURIComponent(agent.id) + '/' + encodeURIComponent(updated.id));
          return;
        }
      }
      navigate('agent-chat/' + encodeURIComponent(agent.id));
    } catch {
      notify(L('无法打开 RL-Diffusion 对话。', 'Could not open an RL-Diffusion chat.'));
    } finally {
      setStartingChat(false);
    }
  }

  const info = describeRlDiffusionStatus(ownerStatus, language);
  const deployment = cluster?.deployments?.find(entry => entry.id === 'rl-diffusion') || null;
  const sessionJob = (cluster?.jobs || []).find(job => !job.finished && /RL-Diffusion/i.test(job.summary || '')) || null;
  const showCluster = ownerStatus?.computeCanada?.available === true;

  return (
    <div className="platform-openai-availability" aria-label={L('RL-Diffusion 连接', 'RL-Diffusion connection')}>
      <strong>{L('RL-Diffusion 连接', 'RL-Diffusion connection')}</strong>
      <p role="status"><strong>{info.headline}</strong></p>
      <p className="muted">{info.detail}</p>
      {showCluster && cluster && (
        <p className="muted">
          {cluster.connection === 'connected'
            ? L(`Nibi 账号：${cluster.destination}`, `Nibi account: ${cluster.destination}`)
            : L('Nibi：未连接', 'Nibi: not connected')}
          {cluster.settings?.allocation ? ` · ${L('分配账户', 'Allocation')}: ${cluster.settings.allocation}` : ''}
          {deployment ? ` · ${deployment.deployed ? L('模型已部署', 'Model deployed') : L('模型未部署', 'Model not deployed')}` : ''}
          {sessionJob ? ` · ${L(`GPU 会话 #${sessionJob.slurmID} (${sessionJob.label})`, `GPU session #${sessionJob.slurmID} (${sessionJob.label})`)}` : ''}
        </p>
      )}
      {showCluster && deployment?.detail && (
        <p className="muted">{deployment.detail}</p>
      )}
      {showCluster && deployment?.localProblem && (
        <p className="ac-error" role="alert">{deployment.localProblem}</p>
      )}
      {ownerStatus?.nativeExecution === true && info.ready && ownerStatus?.chatAvailable === false && (
        <p className="ac-error" role="alert">
          {L('后端尚未配置 OPENAI_API_KEY（根目录 .env），研究对话暂时无法解析请求。',
             'OPENAI_API_KEY is not configured in the server .env, so research chat cannot interpret requests yet.')}
        </p>
      )}
      {error && <p role="alert" className="ac-error">{error}</p>}
      <div className="api-key-actions">
        {showCluster && (
          <Button type="button" primary={!info.ready} onClick={() => navigate(computeCanadaRoute)}>
            {L('打开 Compute Canada 设置', 'Open Compute Canada settings')}
          </Button>
        )}
        <Button type="button" primary={info.ready} disabled={startingChat} onClick={() => void openRlChat()}>
          {L('打开 RL-Diffusion Agent 对话', 'Open RL-Diffusion Agent chat')}
        </Button>
        <Button type="button" disabled={busy} onClick={() => void refresh()}>
          {L('检查状态', 'Check status')}
        </Button>
      </div>
    </div>
  );
}
