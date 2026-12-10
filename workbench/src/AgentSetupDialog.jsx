import React, {useEffect, useRef, useState} from 'react';
import {formatBytes} from './downloads';
import {useLocale} from './i18n';
import {Button} from './Button';
import {PlatformDialog} from './PlatformDialog';

async function readSetup(bridge, model) {
  try {
    return await bridge.postMessage({action:'modelSetupStatus', model});
  } catch (error) {
    // Released desktop clients can still open their native setup page.
    if (!/unknown|unsupported|unrecognized/i.test(error?.message || String(error))) throw error;
    const caps = await bridge.postMessage({action:'modelCapabilities', model});
    const place = caps.locations?.find(p => p.id === 'local');
    if (!place) throw error;
    return {legacy:true, ready:place.available, signedIn:place.signedIn, weights:caps.weightsAvailable,
      environment:caps.environmentReady, problem:place.problem, cluster:caps.locations.find(p => p.id === 'compute-canada')};
  }
}

export function AgentSetupDialog({agent, model, bridge, cluster, onCluster, onDeploy, onSettings, onDetails, onChat, onClose}) {
  const {language} = useLocale();
  const tr = (zh,en) => language === 'zh' ? zh : en;
  const [status,setStatus] = useState(null), [error,setError] = useState('');
  const [actionError,setActionError] = useState('');
  const [waiting,setWaiting] = useState(''), [starting,setStarting] = useState(false);
  const [revision,setRevision] = useState(0);
  const launch = useRef(onChat);
  useEffect(() => { launch.current = onChat; }, [onChat]);
  useEffect(() => {
    if (!bridge) return;
    let active = true, timer;
    async function refresh() {
      try {
        const next = await readSetup(bridge,model.id);
        if (active) { setStatus(next); setError(''); }
      } catch (e) {
        if (active) { setStatus(null); setError(e.message || String(e)); }
      } finally {
        if (active) timer = setTimeout(refresh, 2500);
      }
    }
    refresh();
    return () => {active = false; clearTimeout(timer);};
  }, [bridge,model.id,revision]);
  const remote = status?.cluster;
  useEffect(() => {
    if ((waiting === 'local' && status?.ready) || (waiting === 'compute-canada' && remote?.available)) {
      setWaiting('');
      launch.current(waiting);
    }
  }, [waiting,status?.ready,remote?.available]);
  async function prepare() {
    setStarting(true); setActionError('');
    try {
      if (status.legacy) { onDetails(); return; }
      const next = await bridge.postMessage({action:'prepareLocalModel', model:model.id});
      setStatus(next); setWaiting('local'); setRevision(i=>i+1);
    } catch (e) { setActionError(e.message || String(e)); }
    finally { setStarting(false); }
  }
  const missing = [];
  if (status?.weights === false) missing.push(tr('模型权重','model weights'));
  if (status?.release === false) missing.push(tr('MOSA 运行文件','MOSA runtime files'));
  if (status?.environment === false) missing.push(tr('Python 运行环境','Python environment'));
  let remoteText, remoteAction, remoteLabel;
  if (!bridge) {
    remoteText = tr('请在 HU LAB 桌面版登录 Alliance 并部署模型。','Sign in to Alliance and deploy the model in the HU LAB desktop app.');
  } else if (!cluster) {
    remoteText = tr('正在检查集群连接…','Checking the cluster connection…');
  } else if (!cluster.destination) {
    remoteText = tr('尚未配置 Alliance 账号。','Alliance account is not configured.');
    remoteAction = onSettings; remoteLabel = tr('设置账号','Set up account');
  } else if (cluster.connection === 'connecting') {
    remoteText = tr('请完成 Duo 登录。','Complete Duo sign-in.');
  } else if (cluster.connection !== 'connected') {
    remoteText = cluster.failure || cluster.destination;
    remoteAction = () => onCluster('connect'); remoteLabel = tr('连接 Alliance','Connect to Alliance');
  } else if (cluster.deployProgress?.model === model.id) {
    remoteText = cluster.deployProgress.label;
  } else if (!cluster.deploymentsLoaded) {
    remoteText = tr('正在检查部署…','Checking deployment…');
  } else if (!cluster.deployments?.some(entry=>entry.id===model.id)) {
    remoteText = tr('尚未部署；模型将安装在集群。','Model not deployed. It will be installed on the cluster.');
    remoteAction = async () => { if (await onDeploy(model)) setWaiting('compute-canada'); };
    remoteLabel = tr('部署模型','Deploy model');
  } else if (remote?.available) {
    remoteText = tr('已就绪 · 在集群排队运行','Ready · runs as a queued cluster job');
    remoteAction = () => onChat('compute-canada'); remoteLabel = tr('开始聊天','Start chat');
  } else {
    remoteText = remote?.problem || tr('正在检查运行配置…','Checking run settings…');
    if (remote?.problem) { remoteAction = onSettings; remoteLabel = tr('去设置','Settings'); }
  }
  const weightSize = model.fileItem?.size;
  return <PlatformDialog title={agent.name} icon="Robot" onClose={onClose}
    description={tr('已加入我的仓库。请选择模型运行位置。','Added to your repository. Choose where to run the model.')} actions={<>
      <Button type="button" onClick={onClose}>{tr('稍后设置','Set up later')}</Button>
      {!bridge && <Button type="button" primary onClick={()=>onChat('')}>{tr('进入网页聊天','Open web chat')}</Button>}
    </>}>
    <ul className="market-destinations">
      <li><span><strong>{tr('这台 Mac','This Mac')}</strong>
        <small>{!bridge ? tr('网页聊天可规划任务。本机推理请打开 HU LAB 桌面版。','Web chat can plan a run. Open HU LAB desktop for local inference.')
          : !status ? (error || tr('正在检查本机…','Checking this Mac…'))
          : !status.signedIn ? tr('请先登录 HU LAB 桌面版。','Sign in to HU LAB desktop first.')
          : status.ready ? tr('已就绪 · 使用本机已安装的模型和环境','Ready · using the installed model and environment')
          : status.progress || status.problem || (tr('待准备：','To install: ') + missing.join(language === 'zh' ? '、' : ', '))}</small>
        {status && !status.ready && !status.weights && weightSize > 0 && <small>{tr('模型包 ','Model download ')}{formatBytes(weightSize)}{tr('，运行环境另计。','. Runtime packages are additional.')}</small>}
        {status?.error && !status.ready && !status.busy && <small role="alert">{status.error}</small>}
      </span>
      {!bridge ? <Button type="button" onClick={onDetails}>{tr('模型详情','Model details')}</Button>
        : status?.ready ? <Button type="button" onClick={()=>onChat('local')}>{tr('开始聊天','Start chat')}</Button>
        : status?.signedIn && <Button type="button" disabled={starting||status.busy} onClick={prepare}>{status.busy ? tr('准备中…','Preparing…') : status.legacy ? tr('前往准备','Open setup') : tr('安装并准备','Install and set up')}</Button>}
      </li>
      <li><span><strong>Alliance Canada</strong><small>{remoteText}</small></span>
        {remoteAction && <Button type="button" disabled={starting||Boolean(cluster?.busy && remote?.signedIn)} onClick={async ()=>{
          setStarting(true);
          try { await remoteAction(); } finally { setStarting(false); }
        }}>{remoteLabel}</Button>}
      </li>
    </ul>
    {actionError && <p role="alert">{actionError}</p>}
  </PlatformDialog>;
}
