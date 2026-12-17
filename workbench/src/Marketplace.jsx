import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Icon, useApp} from './App';
import {Button} from './Button';
import {PlatformDialog} from './PlatformDialog';
import {useLocale} from './i18n';
import {CAPABILITIES, capabilityItems} from './capabilities';
import {useAgents, AGENT_TEMPLATES, activateAgentTemplate, agentFromTemplate, newId} from './agentStore';
import {useMyWorkflows} from './workflowStore';
import {useFlows} from './flowStore';
import {formatBytes} from './downloads';
import {manifestStatusMessage, retryManifest, useManifest} from './useRepositoryManifest';
import {FileTable} from './DownloadPages';
import {attachPackages, resourceKey, splitResources, useAcquiredResources} from './resourceInventory';
import {text as docText} from './docs';
import {builtinPackage,builtinId,builtinName,installBuiltin} from './builtinDatasets';
import {datasetStore,useDatasets} from './datasetStore';
import {datasetBriefs} from './datasetBriefs';
import {agentPortrait} from './agentPortrait';
import {useDownloadedResources} from './useDownloadedResources';
import {chatModelBridge} from './desktopPreview';
import {AgentSetupDialog} from './AgentSetupDialog';
import {ResourceAvatar} from './Avatar';
import {clusterRequest, computeCanadaRoute, desktopPreview, nativeCluster} from './ComputeCanadaPanel';
import {runsLocally} from '../science/js/modelCatalog';
import {ownerMode,useOwnerResourceStatus} from './useOwnerResourceStatus.js';
import {ownerCatalogLabel} from './ownerResourceStatus.js';
import './marketplace.css';

const clusterAvailable = nativeCluster || desktopPreview || ownerMode;

const CATEGORIES = [
  ['all', '全部资源', 'All resources'],
  ['model', '模型', 'Models'],
  ['workflow', '工作流', 'Workflows'],
  ['dataset', '数据集', 'Datasets'],
  ['agent', 'Agent', 'Agents'],
  ['app', '工具', 'Tools'],
];
const nameOf = item => item.model?.name || item.workflow?.name || item.dataset?.name ||
  item.app?.name || item.template?.name || item.agent?.name || item.flow?.name ||
  item.configured?.name || item.fileItem?.name || item.name || item.id;
const rowKey = item => item.agent ? 'created-agent:' + item.id
  : item.flow ? 'canvas-workflow:' + item.id
  : item.configured ? 'configured-workflow:' + item.id : resourceKey(item);

function ResourceArt({item, size}) {
  if (item.kind === 'agent') return <img className="market-agent-art" src={agentPortrait(item.id)} alt="" />;
  return <ResourceAvatar kind={item.kind} id={item.id} size={size} />;
}

function ResourceMeta({item, children}) {
  const icon = item.model ? CAPABILITIES.find(group => group.id === item.cap)?.icon : item.app?.icon;
  return <small className="market-resource-meta">
    {icon && <Icon name={icon} size={12} />}
    <span>{children}</span>
  </small>;
}

export function Marketplace({onBack}) {
  return <ResourceBrowser onBack={onBack} />;
}

export function ResourceRepository() {
  return <ResourceBrowser inventory />;
}

/** The Get button of one model, for its detail page: the same Get → where → progress → done flow as Resources. */
export function ModelGetButton({modelId}) {
  if (ownerMode) return null;
  return <ResourceBrowser modelControl={modelId} />;
}

function DeleteResourceDialog({name, downloaded, pending, error, onCancel, onDelete}) {
  const {language, t} = useLocale();
  const zh = language === 'zh';
  return <PlatformDialog title={zh ? '删除资源' : 'Delete resource'} size="small" onClose={onCancel}
    closeDisabled={Boolean(pending)} dismissOnBackdrop={false} actions={<>
      <Button type="button" data-dialog-focus disabled={pending} onClick={onCancel}>{t('Cancel')}</Button>
      <Button type="button" className="platform-dialog-danger" disabled={pending} onClick={onDelete}>
        {zh ? '确认删除' : 'Confirm delete'}
      </Button>
    </>}>
    <p>{downloaded
      ? (zh ? '将此资源的本机文件移到废纸篓？' : 'Move this resource’s local files to the Trash?')
      : (zh ? '从我的仓库删除此资源？' : 'Delete this resource from My repository?')} <strong>{name}</strong></p>
    {error && <p role="alert" className="market-delete">{error}</p>}
  </PlatformDialog>;
}

/** App Store-style progress on the Get button: the ring fills, a tap stops it. */
function ProgressRing({fraction, label, stopLabel, onStop}) {
  const radius = 11, circumference = 2 * Math.PI * radius;
  const indeterminate = fraction == null;
  const percent = indeterminate ? '' : ' ' + Math.round(fraction * 100) + '%';
  return <button type="button" className={'market-ring' + (indeterminate ? ' is-indeterminate' : '')}
    aria-label={label + percent + ' · ' + stopLabel} title={label + percent} onClick={onStop}>
    <svg viewBox="0 0 28 28" aria-hidden="true">
      <circle className="market-ring-track" cx="14" cy="14" r={radius} />
      <circle className="market-ring-bar" cx="14" cy="14" r={radius} strokeDasharray={circumference}
        strokeDashoffset={indeterminate ? circumference * .72 : circumference * (1 - Math.max(.03, fraction))} />
      <rect x="10.5" y="10.5" width="7" height="7" rx="1.5" />
    </svg>
  </button>;
}

/** Where to put a model: this Mac (only for models that run here) or the user's Alliance account. */
function DeployDialog({item, title, canLocal, cluster, pending, onLocal, onCluster, onConnect, onCancelConnect, onSettings, onClose}) {
  const {language} = useLocale();
  const local = (cn, en) => language === 'zh' ? cn : en;
  const pkg = item.kind === 'dataset' && builtinPackage(item.id);
  const size = pkg ? formatBytes(pkg.bytes) : item.fileItem?.size ? formatBytes(item.fileItem.size) : '';
  const deployed = pkg ? item.serverCopy : cluster?.deployments?.some(entry => entry.id === item.id && entry.deployed);
  const otherTask = cluster?.busy && !cluster?.deployProgress ? cluster.busy
    : cluster?.deployProgress && cluster.deployProgress.model !== item.id ? local('另一个模型正在部署。', 'Another model is being deployed.') : '';
  // The Alliance line: what state the account is in, and the one button that moves it forward.
  let note, action = null;
  if (!clusterAvailable) note = local('请在 HU LAB 本地 App 中部署到集群。', 'Deploy to the cluster from the HU LAB desktop app.');
  else if (!cluster) note = local('正在读取 Alliance 账号…', 'Reading your Alliance account…');
  else if (!cluster.destination) {
    note = local('还没有设置 Alliance 账号。', 'No Alliance account is set up yet.');
    action = [local('去设置账号', 'Set up account'), onSettings, false];
  } else if (cluster.connection === 'connecting') {
    note = local('请在手机上确认 Duo 登录…', 'Approve the Duo prompt on your phone…');
    action = [local('取消', 'Cancel'), onCancelConnect, false];
  } else if (cluster.connection !== 'connected') {
    note = cluster.failure || local(`连接 ${cluster.destination}，需要一次 Duo 确认。`, `Connect to ${cluster.destination}; one Duo approval.`);
    action = [local('连接 Alliance', 'Connect'), onConnect, false];
  } else {
    if (pkg) {
      note = otherTask || (deployed ? local('此版本已在服务器上。','This version is on the server.') : 'Alliance · ' + formatBytes(pkg.bytes));
      action = [local('下载到服务器','Download to server'), onCluster, Boolean(otherTask || deployed || pending)];
    } else {
    note = otherTask || (deployed ? local('已部署，', 'Deployed. ') : '') + `${cluster.displayRoot ?? `~/${cluster.root}`}/models/${item.id}`;
    action = [deployed ? local('重新部署', 'Redeploy') : local('部署', 'Deploy'), onCluster, Boolean(otherTask)];
    }
  }
  return <PlatformDialog title={`${local('获取', 'Get')} ${title}`} icon={pkg?'Database':'Cube'} onClose={onClose} closeDisabled={Boolean(pending)}
    description={pkg ? local(`${pkg.rows.toLocaleString()} 行 · ${size}。选择数据保存位置。`,`${pkg.rows.toLocaleString()} rows · ${size}. Choose where to save the data.`) : canLocal ? local('选择部署位置。', 'Choose where to put it.')
      : local('这个模型只有在线版本，不能在本机运行，可以部署到你的 Alliance 账号。', 'This model only runs online, so it can be deployed to your Alliance account.')}>
    <ul className="market-destinations">
      {canLocal && <li>
        <span><strong>{pkg?local('下载到本机','Download to this device'):local('部署到本机', 'This Mac')}</strong>
          <small>{item.downloaded ? local('已在本机。', 'Already on this Mac.') : local(`下载到这台 Mac${size ? '，' + size : ''}。`, `Download to this Mac${size ? ', ' + size : ''}.`)}</small></span>
        <Button type="button" disabled={item.downloaded||Boolean(pending)} onClick={onLocal}>{local('下载', 'Download')}</Button>
      </li>}
      <li>
        <span><strong>{pkg?local('下载到服务器 · Alliance Canada','Server · Alliance Canada'):local('部署到 Alliance Canada', 'Alliance Canada')}</strong><small>{note}</small></span>
        {action && <Button type="button" disabled={action[2]} onClick={action[1]}>{action[0]}</Button>}
      </li>
    </ul>
  </PlatformDialog>;
}

function ResourceBrowser({onBack, inventory, modelControl}) {
  const {language, t} = useLocale();
  const {navigate, notify} = useApp();
  const manifest = useManifest();
  const ownerStatus = useOwnerResourceStatus(!modelControl);
  const acquired = useAcquiredResources();
  const localData = useDatasets();
  const [serverCopies,setServerCopies] = useState(null);
  const [dataRevision,setDataRevision] = useState(0);
  const agents = useAgents();
  const flows = useFlows();
  const workflows = useMyWorkflows();
  const [kind, setKind] = useState('all');
  const [query, setQuery] = useState('');
  const [expandedFiles, setExpandedFiles] = useState(null);
  const [pending, setPending] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [setup, setSetup] = useState(null);
  const [chooser, setChooser] = useState(null);
  const [cluster, setCluster] = useState(null);
  const [localProgress, setLocalProgress] = useState(null);
  const [watchedDownload, setWatchedDownload] = useState(null);
  const [deployWatch, setDeployWatch] = useState(null);
  const scroller = useRef(null);
  const filters = useRef(null);
  const progressVersion = useRef(0);
  const zh = language === 'zh';
  const local = (cn, en) => zh ? cn : en;
  const repositoryStatus = manifestStatusMessage(manifest.status, zh);
  const downloading = Boolean(localProgress?.active);
  const downloadDone = localProgress?.result === 'done';
  const {bridge, downloaded, setDownloaded, ready} = useDownloadedResources({downloadDone, notify});

  useEffect(() => {
    if (!bridge) return;
    let active = true;
    const refresh = async () => {
      const version = ++progressVersion.current;
      try {
        const progress = await bridge.postMessage({action:'downloadProgress', language});
        if (active && version === progressVersion.current) setLocalProgress(progress);
      } catch {}
    };
    refresh();
    window.addEventListener('focus', refresh);
    const timer = downloading ? setInterval(refresh, 800) : null;
    return () => {
      active = false;
      if (timer) clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [bridge, downloading, language]);

  useEffect(() => {
    if (!watchedDownload || downloading || !localProgress?.result) return;
    if (watchedDownload.token !== localProgress.transferId) {
      setWatchedDownload(null);
      return;
    }
    if (downloadDone) notify((zh ? '已获取 · ' : 'Acquired · ') + watchedDownload.name);
    else if (localProgress.result === 'cancelled') notify(zh ? '下载已取消。' : 'Download cancelled.');
    else notify(localProgress.status);
    setWatchedDownload(null);
  }, [downloadDone, downloading, localProgress, notify, watchedDownload, zh]);

  // Alliance state, polled while something there is moving (a deploy, a Duo sign-in, the chooser).
  const clusterMoving = Boolean(cluster?.deployProgress || deployWatch || chooser || setup || cluster?.connection === 'connecting'
    || (cluster?.connection === 'connected' && !cluster?.deploymentsLoaded));
  useEffect(() => {
    if (!clusterAvailable) return;
    let active = true;
    const tick = () => clusterRequest({action:'state', language}).then(snapshot => { if (active) setCluster(snapshot); }).catch(() => {});
    tick();
    if (!clusterMoving) {
      window.addEventListener('focus', tick);
      return () => { active = false; window.removeEventListener('focus', tick); };
    }
    const timer = setInterval(tick, 1200);
    return () => { active = false; clearInterval(timer); };
  }, [clusterMoving, language]);
  useEffect(() => {
    if (cluster?.connection === 'connected' && !cluster.deploymentsLoaded && !cluster.busy)
      clusterRequest({action:'refreshDeployments', language}).then(setCluster).catch(() => {});
  }, [cluster?.connection, cluster?.deploymentsLoaded]);
  useEffect(() => {
    if (!clusterAvailable || !(chooser || setup)) return;
    let active = true;
    clusterRequest({action:'checkConnection', language}).then(snapshot => { if (active) setCluster(snapshot); }).catch(() => {});
    return () => { active = false; };
  }, [chooser, setup, language]);
  useEffect(() => {
    if (!deployWatch || !cluster || cluster.deployProgress || cluster.busy) return;
    const done = cluster.deployments?.some(entry => entry.id === deployWatch.id && entry.deployed);
    notify(done ? local('已部署到 Alliance · ', 'Deployed on Alliance · ') + deployWatch.name
      : cluster.message || local('部署没有完成。', 'The deployment did not finish.'));
    setDeployWatch(null);
  }, [cluster, deployWatch]);

  const serverScope = cluster?.connection === 'connected' ? JSON.stringify([cluster.destination,cluster.root,cluster.displayRoot]) : '';
  useEffect(()=>{
    if (!serverScope) return;
    let live=true;
    const read=()=>clusterRequest({action:'serverDatasets'}).then(result=>{
      if(live)setServerCopies({scope:serverScope,ids:result.datasets});
    }).catch(()=>{if(live)setServerCopies(null);});
    read();
    window.addEventListener('focus',read);
    return ()=>{live=false;window.removeEventListener('focus',read);};
  },[serverScope,dataRevision]);
  const onServer = serverScope && serverCopies?.scope===serverScope ? serverCopies.ids : [];
  const catalog = useMemo(() => attachPackages([
    ...capabilityItems().flatMap(group => group.items),
    ...AGENT_TEMPLATES.map(template => ({kind:'agent', id:template.id, template})),
  ], manifest.items), [manifest.items]);
  const owned = new Map(acquired.list.map(entry => [resourceKey(entry), entry]));
  for (const entry of downloaded) owned.set(resourceKey(entry), {...entry, downloaded:true});
  for (const id of onServer) owned.set('dataset:'+id,{kind:'dataset',id,...owned.get('dataset:'+id),serverCopy:true});
  for (const meta of localData.list.filter(row=>row.origin==='builtin')) {
    const id=meta.source.packageId;
    owned.set('dataset:'+id,{...owned.get('dataset:'+id),kind:'dataset',id,localCopy:true});
  }
  const resources = splitResources(catalog, [...owned.values()]);
  const installedAgents = new Set(agents.list.map(a => a.id));
  const installedTemplate = item => (item.template?.runtimeModel || item.template?.startInChat) && installedAgents.has('resource-' + item.id);
  const created = [
    ...agents.list.map(agent => ({kind:'agent', id:agent.id, agent})),
    ...flows.list.map(flow => ({kind:'workflow', id:flow.id, flow})),
    ...workflows.list.map(configured => ({kind:'workflow', id:configured.id, configured})),
  ];
  // Models stay on the store page once they are somewhere, with access to their details and any remaining download locations.
  const deployedIDs = new Set((cluster?.deployments || []).filter(entry => entry.deployed).map(entry => entry.id));
  const storeItems = catalog.flatMap(item => item.kind==='dataset' && builtinPackage(item.id)
    ? [{...item,...owned.get(resourceKey(item))}]
    : item.kind==='dataset' && !item.fileItem ? [] : item.kind !== 'model' ? (resources.store.includes(item) && !installedTemplate(item) ? [item] : [])
    : [{...item, downloaded:Boolean(owned.get(resourceKey(item))?.downloaded), deployed:deployedIDs.has(item.id)}]);
  const all = inventory ? [...created, ...resources.library.filter(item=>!installedTemplate(item))] : ready ? storeItems : [];
  const categoryName = type => CATEGORIES.find(([id]) => id === type)[zh ? 1 : 2];
  const name = item => item.kind==='dataset' && builtinPackage(item.id) ? builtinName(builtinPackage(item.id),zh) : item.workflow || item.app || item.template ? t(nameOf(item)) : nameOf(item);
  const datasetIntro = item => item.dataset ? docText(datasetBriefs[item.id] || item.dataset.description, language) : '';
  const description = item => item.agent?.description || item.fileItem?.description || item.description || (item.dataset
    ? docText(item.dataset.description, language)
    : t(item.workflow?.summary || item.app?.description || item.template?.description || item.model?.task || ''));
  const meta = item => {
    if (ownerMode && item.kind === 'model') return ownerCatalogLabel(item.id, ownerStatus, language);
    if (item.template?.runtimeModel || item.template?.startInChat || (item.agent && item.id === 'resource-' + item.agent.templateId)) return local('模型 Agent', 'Model agent');
    if (item.agent || item.flow) return local('我构建的', 'Built by me');
    if (item.configured) return local('已配置的工作流', 'Configured workflow');
    const progress = progressFor(item);
    if (progress) return progress.label;
    if (item.model && (item.downloaded || item.deployed)) return [item.downloaded && local('已下载到本机', 'On this Mac'),
      item.deployed && local('已部署到 Alliance', 'On Alliance')].filter(Boolean).join(' · ');
    if (item.kind==='dataset' && builtinPackage(item.id)) return [builtinPackage(item.id).rows.toLocaleString()+local(' 行',' rows'),
      item.localCopy && local('已在本机','On this device'),item.serverCopy && local('已在服务器','On server')].filter(Boolean).join(' · ');
    if (item.downloaded) return local('已下载到本机', 'Downloaded to this Mac');
    if (item.fileItem) return local('实验室文件包', 'Lab file package') + ' · ' + formatBytes(item.fileItem.size);
    if (item.template) return local('Agent 模板', 'Agent template');
    if (item.workflow) return local('工作流模板', 'Workflow template');
    if (item.dataset) return local('公开数据来源', 'Public data source');
    if (item.model) return local('模型资料', 'Model reference');
    return categoryName(item.kind);
  };

  function setupAgent(template, saved) {
    const agent = saved || activateAgentTemplate(template, agents, t);
    setSetup({agent, modelId:template.runtimeModel});
  }

  async function startAgent(template) {
    const agent = activateAgentTemplate(template, agents, t);
    if (ownerMode) {
      try {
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
      } catch {
        // Fall through to unsaved draft route where user can click Save agent selection.
      }
    }
    navigate('agent-chat/' + encodeURIComponent(agent.id));
  }

  async function acquire(item) {
    if (pending || downloading) return;
    const key = resourceKey(item);
    setPending(key);
    try {
      if(item.kind==='dataset' && builtinPackage(item.id)){
        await installBuiltin(item.id,zh);
        notify(local('已下载到「我的数据」 · ','Saved in My data · ')+name(item));setChooser(null);return;
      }
      if (item.template?.startInChat) { await startAgent(item.template); return; }
      if (item.template?.runtimeModel) {
        if (ownerMode) { await startAgent(item.template); return; }
        setupAgent(item.template); return;
      }
      if (item.kind === 'model') {
        if (!bridge) throw new Error(local('网页版不会把模型下载到本机，请在 HU LAB 桌面 App 中获取。', 'The website does not download models to this computer. Get them in the HU LAB desktop app.'));
        if (manifest.status !== 'ready') throw new Error(local('请先重试读取模型下载文件。', 'Retry loading the model download files first.'));
        if (!item.fileItem) throw new Error(local('此模型暂未提供下载文件。', 'Download files are not available for this model.'));
      }
      if (bridge && item.fileItem) {
        const progress = await bridge.postMessage({action:'startDownload', kind:item.kind, id:item.id, packageId:item.fileItem.id, language});
        if (progress.transferId) {
          progressVersion.current++;
          setLocalProgress(progress);
          setWatchedDownload({token:progress.transferId, name:name(item)});
          return;
        }
        setDownloaded(await bridge.postMessage({action:'list'}));
      } else {
        acquired.add({kind:item.kind, id:item.id, name:nameOf(item), description:item.fileItem?.description});
      }
      notify(local('已获取 · ', 'Acquired · ') + name(item));
    } catch (error) {
      notify(error.message || String(error));
    } finally {
      setPending(null);
    }
  }

  function progressFor(item) {
    if (downloading && localProgress.key === resourceKey(item)) {
      return {fraction:localProgress.fraction || 0, label:localProgress.status || local('正在下载…', 'Downloading…'),
        stop:() => bridge.postMessage({action:'cancelDownload', transferId:localProgress.transferId})
          .catch(error => notify(error.message || String(error)))};
    }
    const deploying = item.kind === 'model' && cluster?.deployProgress?.model === item.id ? cluster.deployProgress : null;
    if (deploying) {
      return {fraction:deploying.fraction, label:'Alliance · ' + deploying.label,
        stop:() => clusterRequest({action:'cancelDeploy', language}).then(setCluster).catch(error => notify(error.message || String(error)))};
    }
    return null;
  }

  async function clusterAction(action, extra = {}) {
    try {
      const snapshot = await clusterRequest({action, language, ...extra});
      setCluster(snapshot);
      return snapshot;
    } catch (error) {
      notify(error.message || String(error));
      return null;
    }
  }

  async function deployToCluster(item) {
    const pkg=item.kind==='dataset' && builtinPackage(item.id);
    if(pkg) {
      setPending(resourceKey(item));
      try {
        const response=await clusterRequest({action:'installDataset',datasetId:item.id,version:pkg.sha256,language});
        if(!response.installed)throw new Error(local('服务器未确认下载。','Server did not confirm installation.'));
        setDataRevision(n=>n+1);setChooser(null);notify(local('已下载到服务器 · ','Saved on server · ')+name(item));
      }catch(error){notify(error.message||String(error));}
      finally{setPending(null);}
      return;
    }
    setChooser(null);
    const snapshot = await clusterAction('deploy', {modelId:item.id, packageId:item.fileItem?.id || ''});
    if (snapshot) setDeployWatch({id:item.id, name:name(item)});
    return snapshot;
  }

  async function remove(item) {
    if (pending) return;
    setPending(resourceKey(item));
    setDeleteError('');
    try {
      if (item.agent) {
        const source = item.agent.templateId && {kind:'agent', id:item.agent.templateId};
        if (source && item.id === 'resource-' + source.id && acquired.list.some(entry=>resourceKey(entry)===resourceKey(source))) {
          acquired.remove(source);
        }
        agents.remove(item.id);
      }
      else if (item.flow) flows.remove(item.id);
      else if (item.configured) workflows.remove(item.id);
      else if (item.localCopy) {await datasetStore.remove(builtinId(item.id));acquired.remove(item);}
      else if (item.downloaded) setDownloaded(await bridge.postMessage({action:'remove', kind:item.kind, id:item.id, packageId:item.packageId}));
      else acquired.remove(item);
      setConfirm(null);
    } catch (error) {
      setDeleteError(error.message || String(error));
    } finally {
      setPending(null);
    }
  }

  async function open(item) {
    if(item.kind==='dataset' && builtinPackage(item.id)){
      if(item.localCopy)navigate('my-data',{state:{datasetId:builtinId(item.id)}});else setChooser(item);
      return;
    }
    const template = item.template || (item.agent && AGENT_TEMPLATES.find(t=>t.id === item.agent.templateId));
    if (template?.startInChat && !item.agent) {
      try { await startAgent(template); } catch (error) { notify(error.message); }
      return;
    }
    if (!ownerMode && template?.runtimeModel && (!item.agent || item.agent.tools.includes('model:' + template.runtimeModel))) {
      try { setupAgent(template, item.agent); } catch (error) { notify(error.message); }
      return;
    }
    if (ownerMode && template?.runtimeModel && !item.agent) {
      try { await startAgent(template); } catch (error) { notify(error.message); }
      return;
    }
    if (item.agent) navigate('agent-chat/' + encodeURIComponent(item.id));
    else if (item.flow) navigate('workflow-builder/' + encodeURIComponent(item.id));
    else if (item.configured) navigate('my-workflows/' + encodeURIComponent(item.id));
    else if (item.model) navigate('model/' + item.id);
    else if (item.app) navigate(item.app.route);
    else if (item.workflow) {
      const entry = workflows.list.find(workflow => workflow.templateId === item.id) || workflows.add(item.workflow);
      navigate('my-workflows/' + encodeURIComponent(entry.id));
    } else if (item.template) {
      const agentDraft={...agentFromTemplate(item.template,newId()),name:name(item),description:description(item)};
      navigate('agent-builder/new',{state:{agentDraft}});
    } else if (item.downloaded) {
      try { await bridge.postMessage({action:'reveal', kind:item.kind, id:item.id, packageId:item.packageId}); }
      catch (error) { notify(error.message || String(error)); }
    } else if (item.fileItem) {
      setExpandedFiles(expandedFiles === resourceKey(item) ? null : resourceKey(item));
    } else if (item.dataset?.url) window.open(item.dataset.url, '_blank', 'noopener');
    else if (item.dataset) navigate('datasets');
  }

  function acquireButton(item, featured = false) {
    if (ownerMode && item.kind==='model') return null;
    const progress = progressFor(item);
    if (progress) return <ProgressRing fraction={progress.fraction} label={name(item) + ' · ' + progress.label}
      stopLabel={local('点按停止', 'Tap to stop')} onStop={progress.stop} />;
    if (item.kind === 'model' && (item.downloaded || item.deployed)) {
      const more = (bridge && (item.model && runsLocally(item.model)) && !item.downloaded) || (clusterAvailable && !item.deployed);
      return <>
        {more && item.fileItem && <button className="market-pill market-more" type="button" disabled={Boolean(pending) || downloading}
          aria-label={local('获取', 'Get') + ' · ' + name(item)} onClick={() => setChooser(item)}>{local('获取', 'Get')}</button>}
        {modelControl && <span className="market-pill market-owned" role="status">{local('已获取', 'Acquired')}</span>}
      </>;
    }
    const working = pending === resourceKey(item);
    const isModel = item.kind === 'model';
    const isBuiltin=item.kind==='dataset' && builtinPackage(item.id);
    const waitingForFiles = !isBuiltin && (isModel || item.kind === 'dataset') && manifest.status === 'loading';
    const unavailable = isModel && !waitingForFiles && !item.fileItem;
    const label = working ? local('获取中…', 'Getting…')
      : waitingForFiles ? local('读取中…', 'Loading…')
      : unavailable && manifest.status === 'sign-in-required' ? local('需登录', 'Sign-in required')
      : unavailable && repositoryStatus ? local('暂不可用', 'Temporarily unavailable')
      : unavailable ? local('暂无下载', 'Unavailable') : item.template?.startInChat ? local('开始聊天', 'Start chat') : local('获取', 'Get');
    return <button className="market-pill" type="button" disabled={Boolean(pending) || downloading || waitingForFiles || unavailable}
      aria-label={featured ? label + ' · ' + name(item) + local('（精选）', ' (featured)') : label + ' · ' + name(item)}
      onClick={() => isBuiltin || (isModel && bridge) ? setChooser(item) : acquire(item)}>{label}</button>;
  }

  function catalogActions(item, featured = false) {
    const acquire = item.model?.id === 'graphban' ? null : acquireButton(item, featured);
    if (!item.model) return acquire;
    return <span className="market-row-actions">{acquire}
      <button className="market-pill" type="button" aria-label={local('详情', 'Details') + ' · ' + name(item)}
        onClick={() => open(item)}>{local('详情', 'Details')}</button>
    </span>;
  }

  function choose(type, restoreFocus = false) {
    setKind(type);
    scroller.current?.scrollTo({top:0});
    if (restoreFocus) filters.current?.querySelector('[data-category="' + type + '"]')?.focus({preventScroll:true});
  }

  const deployDialog = chooser && <DeployDialog item={chooser.kind==='dataset'?{...chooser,downloaded:owned.get(resourceKey(chooser))?.localCopy,serverCopy:onServer.includes(chooser.id)}:chooser} title={name(chooser)} cluster={cluster}
    pending={pending} canLocal={Boolean(chooser.kind==='dataset' || (bridge && chooser.model && runsLocally(chooser.model)))}
    onLocal={() => { const item = chooser; if(item.kind!=='dataset')setChooser(null); acquire(item); }}
    onCluster={() => deployToCluster(chooser)}
    onConnect={() => clusterAction('connect')} onCancelConnect={() => clusterAction('cancelConnect')}
    onSettings={() => { setChooser(null); navigate(computeCanadaRoute); }} onClose={() => setChooser(null)} />;

  const setupModel = setup && catalog.find(entry=>entry.kind === 'model' && entry.id === setup.modelId);
  const agentDialog = setupModel && <AgentSetupDialog key={setup.agent.id} agent={setup.agent} model={setupModel}
    bridge={chatModelBridge()} cluster={cluster} onCluster={clusterAction} onDeploy={deployToCluster}
    onSettings={()=>navigate(computeCanadaRoute)} onDetails={()=>navigate('model/' + setupModel.id)}
    onClose={()=>setSetup(null)} onChat={location=>{
      const agent = agents.get(setup.agent.id);
      if (!agent) { setSetup(null); return; }
      agents.save({...agent,runLocation:location});
      setSetup(null);
      navigate('agent-chat/' + encodeURIComponent(agent.id));
    }}/>;

  if (modelControl) {
    const item = storeItems.find(entry => entry.kind === 'model' && entry.id === modelControl);
    return item ? <span className="model-get">{ready ? <span className="market-row-actions">{acquireButton(item)}</span>
      : <button className="market-pill" type="button" disabled>{local('读取中…', 'Loading…')}</button>}{deployDialog}</span> : null;
  }

  const term = query.trim().toLocaleLowerCase();
  const overview = !inventory && kind === 'all' && !term && all.length > 0;
  const sections = CATEGORIES.slice(1).map(([id]) => {
    const resources = all.filter(item => item.kind === id);
    return {id, total:resources.length, items:resources.filter(item =>
      [item.id, nameOf(item), name(item), meta(item), datasetIntro(item), description(item)].some(value => String(value || '').toLocaleLowerCase().includes(term)))};
  });
  const visible = sections.filter(section => (kind === 'all' || section.id === kind) && section.items.length);
  const picks = Array.from({length:3}, (_, index) => sections.map(section => section.items[index]))
    .flat().filter(Boolean).slice(0, 12);
  const featured = [
    [all.find(item => item.kind === 'model' && item.id === 'mosa'), 'models-molecular-hero-v1.jpg'],
    [all.find(item => item.template), 'applications-tools-hero-v1.jpg'],
  ].filter(([item]) => item);

  function row(item, ordinal) {
    const key = rowKey(item);
    const expanded = expandedFiles === key;
    const intro = datasetIntro(item);
    const filesOnly = !item.downloaded && item.fileItem && !item.model && !item.workflow && !item.template;
    const openLabel = item.kind==='dataset' && builtinPackage(item.id) ? (item.localCopy ? local('打开','Open') : local('获取','Get')) : filesOnly ? t(expanded ? 'Hide files' : 'Show files')
      : item.downloaded && !item.model && !item.workflow && !item.template ? local('在 Finder 中显示', 'Show in Finder')
      : item.dataset?.url && !item.downloaded ? local('数据来源', 'Data source') : local('打开', 'Open');
    const openable = item.agent || item.flow || item.configured || item.model || item.app || item.workflow || item.template || item.downloaded || item.fileItem || item.dataset;
    return <li className={inventory && filesOnly ? 'resource-files-row' : undefined} key={key}>
      <div className="market-row">
        <div className="market-row-art"><ResourceArt item={item} size={36} /></div>
        {ordinal != null && <span className="market-rank" aria-hidden="true">{ordinal}</span>}
        <div className="market-row-body">
          <span className="market-row-copy"><strong title={name(item)}>{item.model
            ? <button type="button" className="market-resource-title" onClick={() => open(item)}>{name(item)}</button>
             : name(item)}</strong>
            {intro && <small className="market-dataset-intro">{intro}</small>}
            {(!intro || (item.dataset && builtinPackage(item.id)) || item.fileItem || item.downloaded || progressFor(item)) && <ResourceMeta item={item}>{meta(item)}</ResourceMeta>}
          </span>
          {inventory ? <div className="market-row-actions">
            {item.agent && <button className="market-pill" type="button" aria-label={local('编辑', 'Edit') + ' · ' + name(item)}
              onClick={() => navigate('agent-builder/' + encodeURIComponent(item.id))}>{local('编辑', 'Edit')}</button>}
            {openable && <button className="market-pill" type="button" aria-expanded={filesOnly ? expanded : undefined}
              aria-label={openLabel + ' · ' + name(item)} onClick={() => open(item)}>{openLabel}</button>}
            {(!desktopPreview || !item.downloaded) && (!item.serverCopy || item.localCopy) && <button className="market-pill market-delete" type="button" disabled={Boolean(pending)}
              aria-label={local('删除', 'Delete') + ' · ' + name(item)} onClick={() => { setDeleteError(''); setConfirm(item); }}>{local('删除', 'Delete')}</button>}
          </div> : catalogActions(item)}
        </div>
      </div>
      {inventory && filesOnly && expanded && <FileTable files={item.fileItem.files} />}
    </li>;
  }

  return <div className="market-page" ref={scroller}>
    {onBack && <button type="button" className="market-back" aria-label={local('返回', 'Back')} onClick={onBack}><Icon name="ChevronLeft" size={18} /></button>}
    <div className="market-inner">
      <header className="market-head">
        <h1>{inventory ? local('我的仓库', 'My repository') : local('资源', 'Resources')}</h1>
        <label className="market-search"><Icon name="Search" size={17} />
          <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder={local('搜索资源', 'Search resources')} aria-label={inventory ? local('搜索仓库', 'Search repository') : local('搜索资源', 'Search resources')} />
        </label>
      </header>
      <nav className="market-filters" ref={filters} aria-label={local('资源分类', 'Resource categories')}>
        {CATEGORIES.map(([id, cn, en]) => <button key={id} data-category={id} type="button" aria-pressed={kind === id} onClick={() => choose(id)}>
          {local(cn, en)}{id !== 'all' && <small>{sections.find(section => section.id === id).total}</small>}
        </button>)}
      </nav>
      {!inventory && repositoryStatus && <div className="resource-repository-status">
        <span role="status">{repositoryStatus}</span>
        {manifest.status === 'error' && <button className="market-pill" type="button" onClick={retryManifest}>{local('重试', 'Retry')}</button>}
      </div>}
      {confirm && <DeleteResourceDialog name={name(confirm)} downloaded={confirm.downloaded} pending={Boolean(pending)} error={deleteError}
        onCancel={() => setConfirm(null)} onDelete={() => remove(confirm)} />}
      {deployDialog}
      {agentDialog}
      {overview && <>
        {featured.length > 0 && <section className="market-featured" aria-label={local('精选推荐', 'Featured resources')}>
          {featured.map(([item, image]) => <article className={'market-feature kind-' + item.kind} key={resourceKey(item)}>
            <img className="market-feature-scene" src={`${import.meta.env.BASE_URL}assets/backgrounds/${image}`} alt="" />
            <div className="market-feature-copy"><small>HU LAB</small><h2>{name(item)}</h2><p>{description(item)}</p></div>
            <div className="market-feature-bar">
              <div className="market-feature-art"><ResourceArt item={item} size={40} /></div>
              <div className="market-feature-meta"><strong>{name(item)}</strong><ResourceMeta item={item}>{meta(item)}</ResourceMeta></div>
              {catalogActions(item, true)}
            </div>
          </article>)}
        </section>}
        <section className="market-shelf">
          <div className="market-shelf-head"><h2>{local('精选资源', 'Highlights')}</h2></div>
          <ol className="market-rows market-highlight">{picks.map((item, index) => row(item, index + 1))}</ol>
        </section>
      </>}
      {visible.length ? visible.map(section => <section className="market-shelf" key={section.id}>
        <div className="market-shelf-head">
          <h2>{categoryName(section.id)}</h2>
          {overview && section.items.length > 6 && <button type="button" onClick={() => choose(section.id, true)} aria-label={local('查看全部', 'View all') + ' · ' + categoryName(section.id)}>
            {local('全部', 'View all')} <Icon name="ChevronRight" size={14} />
          </button>}
        </div>
        <ul className="market-rows">{(overview ? section.items.slice(0, 6) : section.items).map(item => row(item))}</ul>
      </section>) : <p className="market-empty" role="status">{!ready ? local('正在读取我的仓库…', 'Reading My repository…')
        : inventory && !all.length ? local('仓库里还没有资源。可以从资源页获取，或在构建里创建。', 'No resources yet. Get resources from Resources or create them in Build.')
        : local('没有找到匹配的资源', 'No matching resources')}</p>}
    </div>
  </div>;
}
